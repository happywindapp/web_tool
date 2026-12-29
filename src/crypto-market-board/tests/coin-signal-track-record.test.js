// CoinSignals.history + CoinSignalTrack (pure). Run: node --test src/crypto-market-board/tests/coin-signal-track-record.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const stock = ["technical-indicators-trend-and-bands.js", "technical-indicators-oscillators.js", "technical-outlook-scoring.js"]
  .map(f => path.join(__dirname, "../../vn-stock-price-board/js/model", f));
const mine = ["coin-technical-signals.js", "coin-signal-track-record.js"]
  .map(f => path.join(__dirname, "../js/model", f));
const ctx = vm.createContext({});
vm.runInContext(
  stock.concat(mine).map(f => fs.readFileSync(f, "utf8")).join("\n;\n") + "\n;globalThis.M = { TA, CoinSignals, CoinSignalTrack };",
  ctx
);
const { CoinSignals, CoinSignalTrack } = ctx.M;
const plain = x => JSON.parse(JSON.stringify(x));

const DAY = 86400;
const BASE_T = 1700000000;
const mk = (closes, vols = [], start = BASE_T) => closes.map((c, i) => ({
  time: start + i * DAY,
  open: c,
  high: c * 1.005,
  low: c * 0.995,
  close: c,
  volume: vols[i] ?? 1000,
}));
const flat = (n, v = 100) => Array.from({ length: n }, () => v);

// Deterministic synthetic series with exactly 1 golden cross: long decline then steady rally.
const singleGoldenSeries = () => [
  ...Array.from({ length: 220 }, (_, i) => 200 - i * 0.5),
  ...Array.from({ length: 120 }, (_, i) => 90 + i * 2),
];

// Helper: scan every closed bar using CoinSignals.events(prefix, 0) to cross-check history().
function scanEvents(bars, key) {
  const out = [];
  for (let i = 29; i < bars.length; i++) {
    const ev = plain(CoinSignals.events(bars.slice(0, i + 1), 0, [key]));
    if (ev.length) out.push(i);
  }
  return out;
}

test("CoinSignals.history: matches bar-by-bar CoinSignals.events scan for all 11 keys", () => {
  const w = i => Math.sin(i * 0.45) * 8 + Math.cos(i * 0.13) * 14;
  const closes = [
    ...Array.from({ length: 210 }, (_, i) => 180 - i * 0.35 + w(i)),
    ...Array.from({ length: 140 }, (_, i) => 106 + i * 0.8 + w(i + 210)),
  ];
  const vols = closes.map((_, i) => (i % 37 === 0 ? 3500 : 1000));
  const bars = mk(closes, vols);
  const all = plain(CoinSignals.history(bars));
  assert.deepEqual(Object.keys(all).sort(), [...CoinSignals.KEYS].sort());
  for (const k of CoinSignals.KEYS) {
    assert.deepEqual(plain(CoinSignals.history(bars, k)), scanEvents(bars, k), `mismatch on ${k}`);
    assert.deepEqual(all[k], plain(CoinSignals.history(bars, k)), `single-calc mismatch on ${k}`);
  }
  assert.deepEqual(plain(CoinSignals.history(mk(flat(20)), "goldenCross")), []);
  assert.deepEqual(plain(CoinSignals.history(bars, "unknownKey")), []);
});

test("CoinSignalTrack.run: fewer than 260 closed bars returns null", () => {
  assert.equal(CoinSignalTrack.run(mk(flat(259))), null);
  assert.equal(CoinSignalTrack.run([]), null);
  assert.equal(CoinSignalTrack.run(null), null);
  // 260 bars where the last bar is still forming -> 259 closed bars -> null.
  const bars = mk(flat(260));
  const nowStillOpen = (bars[259].time + 3600) * 1000;
  assert.equal(CoinSignalTrack.run(bars, { nowMs: nowStillOpen }), null);
  // Same 260 bars once closed -> valid result.
  assert.ok(CoinSignalTrack.run(bars, { nowMs: (bars[259].time + DAY) * 1000 }) !== null);
});

test("CoinSignalTrack.run: single golden cross series matches exact hand-calculated forward returns and baseline", () => {
  const closes = singleGoldenSeries();
  const bars = mk(closes);
  const gcIdx = plain(CoinSignals.history(bars, "goldenCross"));
  assert.equal(gcIdx.length, 1, "expected exactly 1 golden cross");
  const idx = gcIdx[0];
  const res = CoinSignalTrack.run(bars, { nowMs: (bars[bars.length - 1].time + DAY) * 1000 });
  assert.ok(res);
  assert.equal(res.bars, bars.length);
  const row = res.rows.find(r => r.key === "goldenCross");
  assert.equal(row.dir, "up");
  assert.equal(row.n, 1);
  assert.equal(row.last, bars[idx].time);

  // Hand-check 5 / 20 / 60-day forward returns and "all days" baseline.
  for (const h of [5, 20, 60]) {
    const expectedRet = (closes[idx + h] / closes[idx] - 1) * 100;
    const allRets = [];
    for (let i = 0; i + h < closes.length; i++) allRets.push((closes[i + h] / closes[i] - 1) * 100);
    const baseAvg = allRets.reduce((s, r) => s + r, 0) / allRets.length;
    const s = row.h[h];
    assert.equal(s.n, 1);
    assert.equal(s.nIndep, 1);
    assert.equal(s.lowSample, true, "1 non-overlapping event < 5 must be lowSample");
    assert.ok(Math.abs(s.avg - expectedRet) < 1e-9);
    assert.ok(Math.abs(s.median - expectedRet) < 1e-9);
    assert.equal(s.win, 100);
    assert.ok(Math.abs(res.base[h].avg - baseAvg) < 1e-9);
    assert.ok(Math.abs(s.excess - (expectedRet - baseAvg)) < 1e-9);
  }
});

test("CoinSignalTrack.run: drops unclosed last bar before computing events and baseline", () => {
  const closes = [...flat(260, 100)];
  const vols = [...flat(260, 1000)];
  // Make the last (still-forming) bar a massive volume spike + breakout20.
  closes[259] = 150;
  vols[259] = 5000;
  const bars = mk(closes, vols);
  const stillOpenMs = (bars[259].time + DAY - 1) * 1000;
  // Pass 261 bars with index 260 forming so after dropping bar 260 we still have 260 closed bars.
  const bars261 = mk([...flat(260, 100), 150], [...flat(260, 1000), 5000]);
  const openAt = (bars261[260].time + 100) * 1000;
  const res = CoinSignalTrack.run(bars261, { nowMs: openAt });
  assert.equal(res.bars, 260);
  assert.equal(res.to, bars261[259].time);
  assert.equal(res.rows.find(r => r.key === "volSpike").n, 0);
  assert.equal(res.rows.find(r => r.key === "breakout20").n, 0);
  // Once closed, both appear on the last bar.
  const resClosed = CoinSignalTrack.run(bars261, { nowMs: (bars261[260].time + DAY) * 1000 });
  assert.equal(resClosed.bars, 261);
  assert.equal(resClosed.rows.find(r => r.key === "volSpike").n, 1);
  assert.equal(resClosed.rows.find(r => r.key === "breakout20").n, 1);
  // Timezone shift: tz = +7h (25200s) closes the bar 7h earlier in shifted clock.
  assert.equal(CoinSignalTrack.run(bars, { tz: 25200, nowMs: stillOpenMs - 25200 * 1000 }), null);
});

test("CoinSignalTrack.run: no look-ahead — cutting or mutating future bars never changes earlier signal indices", () => {
  const w = i => Math.sin(i * 0.5) * 10 + Math.cos(i * 0.17) * 12;
  const baseCloses = [
    ...Array.from({ length: 220 }, (_, i) => 180 - i * 0.3 + w(i)),
    ...Array.from({ length: 160 }, (_, i) => 114 + i * 0.6 + w(i + 220)),
  ];
  const baseVols = baseCloses.map((_, i) => (i % 19 === 0 ? 3000 : 1000));
  const full = mk(baseCloses, baseVols);
  const cut = 300;
  const truncated = full.slice(0, cut);
  // Mutate future bars drastically after index `cut - 1`.
  const mutated = full.map((b, i) => (i >= cut ? { ...b, open: b.open * 9, high: b.high * 9, low: b.low * 0.1, close: b.close * 9, volume: b.volume * 50 } : b));

  for (const k of CoinSignals.KEYS) {
    const hTrunc = plain(CoinSignals.history(truncated, k));
    const hFull = plain(CoinSignals.history(full, k)).filter(i => i < cut);
    const hMut = plain(CoinSignals.history(mutated, k)).filter(i => i < cut);
    assert.deepEqual(hFull, hTrunc, `look-ahead vs truncated on ${k}`);
    assert.deepEqual(hMut, hTrunc, `look-ahead vs mutated future on ${k}`);
  }
});

test("CoinSignalTrack.run: down signal win rate counts falling price as correct, flat as not a win, volSpike has null win", () => {
  // Build a series that drops sharply after a death cross so deathCross/crossDown200 have negative forward returns.
  const closes = singleGoldenSeries().map(v => 350 - v);
  const bars = mk(closes);
  const res = CoinSignalTrack.run(bars, { nowMs: (bars[bars.length - 1].time + DAY) * 1000 });
  const dc = res.rows.find(r => r.key === "deathCross");
  assert.equal(dc.dir, "down");
  assert.ok(dc.n >= 1);
  assert.ok(dc.h[20].avg < 0, `expected negative 20d return after deathCross, got ${dc.h[20].avg}`);
  assert.equal(dc.h[20].win, 100, "down signal with negative return should have 100% win rate");

  // volSpike has no direction -> win must be null even when n > 0.
  const flatCloses = flat(280, 100);
  const flatVols = flat(280, 1000);
  flatVols[200] = 3000;
  const volRes = CoinSignalTrack.run(mk(flatCloses, flatVols), { nowMs: (BASE_T + 300 * DAY) * 1000 });
  const vs = volRes.rows.find(r => r.key === "volSpike");
  assert.equal(vs.dir, "none");
  assert.equal(vs.n, 1);
  assert.equal(vs.h[5].avg, 0);
  assert.equal(vs.h[5].win, null);

  // Down signal with flat (0%) forward return must NOT count 0% as a win.
  const flatDownCloses = flat(280, 100);
  // Drop sharply at bar 220 then stay perfectly flat at 80 forever.
  for (let i = 220; i < 280; i++) flatDownCloses[i] = 80;
  const flatDownRes = CoinSignalTrack.run(mk(flatDownCloses), { nowMs: (BASE_T + 300 * DAY) * 1000 });
  const bd = flatDownRes.rows.find(r => r.key === "breakdown20");
  assert.equal(bd.dir, "down");
  assert.equal(bd.n, 1);
  assert.equal(bd.h[5].avg, 0);
  assert.equal(bd.h[5].win, 0, "0% return on a down signal is not a falling-price win");
});

test("CoinSignalTrack.run: non-overlapping count and < 5 lowSample threshold", () => {
  // Trigger volSpike at bars: 50, 52, 56, 70, 71, 90, 110, 130, 150.
  // For N = 5: picked non-overlapping = 50, 56 (gap 6), 70 (14), 90 (20), 110 (20), 130 (20), 150 (20) -> 7 (>= 5, NOT lowSample).
  // For N = 20: picked non-overlapping = 50, 70 (20), 90 (20), 110 (20), 130 (20), 150 (20) -> 6 (>= 5, NOT lowSample).
  // For N = 60: picked non-overlapping = 50, 110 (60) -> 2 (< 5, lowSample).
  // Use steadily rising baseline volume? No, after a spike of 50000 in 20 bars avg rises, so use huge spaced spikes.
  const vols = flat(280, 100);
  const spikes = [50, 52, 56, 70, 71, 90, 110, 130, 150];
  for (const s of spikes) {
    // Keep avg of previous 20 bars small enough that 3000 is always >= 2x avg.
    vols[s] = 3000;
  }
  const bars = mk(flat(280, 100), vols);
  const actual = plain(CoinSignals.history(bars, "volSpike"));
  // Hand-verify which spikes actually satisfy >= 2x trailing 20-bar mean:
  // at 50: avg=100 -> 3000>=200 YES
  // at 52: 1 spike in prev20 -> avg=(19*100+3000)/20=245 -> 3000>=490 YES
  // at 56: 2 spikes -> avg=390 -> 3000>=780 YES
  // at 70: 3 spikes -> avg=535 -> 3000>=1070 YES
  // at 71: 4 spikes -> avg=680 -> 3000>=1360 YES
  // at 90: 2 spikes (70,71) -> avg=390 -> YES
  // at 110: 1 spike (90) -> avg=245 -> YES
  // at 130: 1 spike (110) -> avg=245 -> YES
  // at 150: 1 spike (130) -> avg=245 -> YES
  assert.deepEqual(actual, spikes);
  const res = CoinSignalTrack.run(bars, { nowMs: (BASE_T + 300 * DAY) * 1000 });
  const vs = res.rows.find(r => r.key === "volSpike");
  assert.equal(vs.n, 9);
  assert.equal(vs.h[5].n, 9);
  assert.equal(vs.h[5].nIndep, 7);
  assert.equal(vs.h[5].lowSample, false);
  assert.equal(vs.h[20].nIndep, 6);
  assert.equal(vs.h[20].lowSample, false);
  assert.equal(vs.h[60].nIndep, 2);
  assert.equal(vs.h[60].lowSample, true);
});

test("CoinSignalTrack.run: respects max 5-year window while keeping MA200 warm-up", () => {
  // 2100 days (~5.75 years). Window is last 5 years (~1826.25 days).
  const closes = Array.from({ length: 2100 }, (_, i) => 100 + Math.sin(i / 25) * 20 + i * 0.02);
  const bars = mk(closes);
  const res = CoinSignalTrack.run(bars, { nowMs: (bars[2099].time + DAY) * 1000 });
  const spanDays = (res.to - res.from) / DAY;
  assert.ok(spanDays <= 5 * 365.25 + 1, `expected <= 5Y window, got ${spanDays} days`);
  assert.ok(spanDays >= 5 * 365.25 - 2, `expected ~5Y window, got ${spanDays} days`);
  // Events before the 5Y window must not inflate counts.
  const startIdx = bars.findIndex(b => b.time === res.from);
  for (const r of res.rows) {
    const expected = plain(CoinSignals.history(bars, r.key)).filter(i => i >= startIdx).length;
    assert.equal(r.n, expected, `window count mismatch for ${r.key}`);
  }
});

test("CoinSignalTrack.run: median calculation is exact for even and odd counts", () => {
  // 280 bars: trigger volSpike at 50 (+10% in 5d), 100 (+20% in 5d), 150 (+30% in 5d), 200 (+100% in 5d).
  const closes = flat(280, 100);
  closes[55] = 110;
  closes[105] = 120;
  closes[155] = 130;
  closes[205] = 200;
  const vols = flat(280, 100);
  for (const i of [50, 100, 150, 200]) vols[i] = 1000;
  const res = CoinSignalTrack.run(mk(closes, vols), { nowMs: (BASE_T + 300 * DAY) * 1000 });
  const vs = res.rows.find(r => r.key === "volSpike");
  // Sorted returns at 5d: [10, 20, 30, 100] -> mean = 40, median = (20 + 30) / 2 = 25.
  assert.equal(vs.n, 4);
  assert.ok(Math.abs(vs.h[5].avg - 40) < 1e-9);
  assert.ok(Math.abs(vs.h[5].median - 25) < 1e-9);
});
