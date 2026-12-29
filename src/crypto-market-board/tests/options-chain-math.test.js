// Unit tests for Deribit options chain maths (hand-calculated 4-strike chain, fresh BTC fixture, OI=0, same-day expiry, ATM IV, DVOL) and client.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const loadModel = () => {
  const ctx = vm.createContext({ Date, Math, Number, Set, Map, Array, Object, String, RegExp, JSON });
  vm.runInContext(read("js/model/options-chain-math.js") + "\n;globalThis.OptionsMath = OptionsMath;", ctx);
  return ctx.OptionsMath;
};

const OptionsMath = loadModel();
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/deribit-btc-options-2026-12-29.json"), "utf8"));

const independentMaxPain = strikes => {
  const total = strikes.reduce((s, x) => s + x.callOI + x.putOI, 0);
  if (total <= 0) return null;
  let best = null;
  for (const cand of strikes) {
    let pain = 0;
    for (const s of strikes) {
      pain += s.callOI * Math.max(cand.strike - s.strike, 0) + s.putOI * Math.max(s.strike - cand.strike, 0);
    }
    if (!best || pain < best.pain || (pain === best.pain && cand.strike < best.strike)) best = { strike: cand.strike, pain };
  }
  return best.strike;
};

test("parseName: valid names, expiry 08:00 UTC, invalid names rejected", () => {
  const c = OptionsMath.parseName("BTC-26MAR27-82000-C");
  assert.deepEqual({ ...c }, {
    currency: "BTC",
    expiry: "26MAR27",
    expiryMs: Date.UTC(2027, 2, 26, 8, 0, 0),
    strike: 82000,
    side: "C",
  });
  const p = OptionsMath.parseName("ETH-2JAN27-1420-P");
  assert.equal(p.currency, "ETH");
  assert.equal(p.expiryMs, Date.UTC(2027, 0, 2, 8, 0, 0));
  assert.equal(p.strike, 1420);
  assert.equal(p.side, "P");
  for (const bad of ["", null, "BTC-PERPETUAL", "BTC-26MAR27-FUT", "BTC-29FEB26-50000-C", "BTC-32JAN27-50000-C", "BTC-26MAR27-0-C", "BTC-26MAR27--100-P", "SOL_USDC-26MAR27-150-C"]) {
    assert.equal(OptionsMath.parseName(bad), null, `should reject ${bad}`);
  }
});

test("maxPain & analyzeBook: hand-calculated 4-strike chain", () => {
  // Strikes 100, 110, 120, 130
  // K=100: call=0, put=10*10 + 20*30 = 700
  // K=110: call=10*10=100, put=20*20=400 => 500
  // K=120: call=10*20 + 5*10=250, put=20*10=200 => 450 (min)
  // K=130: call=10*30 + 5*20 + 15*10=550, put=0 => 550
  const rows = [
    { instrument_name: "BTC-29JAN27-100-C", open_interest: 10, volume: 2, mark_iv: 50, underlying_price: 115 },
    { instrument_name: "BTC-29JAN27-110-C", open_interest: 5, volume: 1, mark_iv: 60, underlying_price: 115 },
    { instrument_name: "BTC-29JAN27-110-P", open_interest: 10, volume: 3, mark_iv: 64, underlying_price: 115 },
    { instrument_name: "BTC-29JAN27-120-C", open_interest: 15, volume: 4, mark_iv: 70, underlying_price: 115 },
    { instrument_name: "BTC-29JAN27-130-P", open_interest: 20, volume: 5, mark_iv: 80, underlying_price: 115 },
    { instrument_name: "BTC-BAD-NAME", open_interest: 99, volume: 99, mark_iv: 99, underlying_price: 115 },
  ];
  const now = Date.UTC(2027, 0, 19, 8, 0, 0); // exactly 10 days left
  const res = OptionsMath.analyzeBook(rows, now, "BTC");
  assert.equal(res.skipped, 1);
  assert.equal(res.count, 5);
  assert.equal(res.expiries.length, 1);
  const ex = res.expiries[0];
  assert.equal(ex.callOI, 30);
  assert.equal(ex.putOI, 30);
  assert.equal(ex.pcOi, 1);
  assert.equal(ex.callVol, 7);
  assert.equal(ex.putVol, 8);
  assert.equal(ex.pcVol, 8 / 7);
  assert.equal(ex.maxPain, 120);
  assert.equal(ex.distPct, (120 - 115) / 115 * 100);
  // ATM IV at spot=115: strike 110 avg(60,64)=62, strike 120 = 70 => linear midpoint 66
  assert.ok(Math.abs(ex.iv - 66) < 1e-9, `expected 66 got ${ex.iv}`);
  // Implied move for 10 days: 66 * sqrt(10 / 365)
  assert.ok(Math.abs(ex.movePct - 66 * Math.sqrt(10 / 365)) < 1e-9);
});

test("analyzeBook: OI = 0 expiry returns maxPain null and zero-OI ratios null", () => {
  const rows = [
    { instrument_name: "BTC-31DEC27-50000-C", open_interest: 0, volume: 0, mark_iv: 55, underlying_price: 50000 },
    { instrument_name: "BTC-31DEC27-60000-P", open_interest: 0, volume: 0, mark_iv: 58, underlying_price: 50000 },
  ];
  const res = OptionsMath.analyzeBook(rows, Date.UTC(2026, 11, 29, 0, 0, 0), "BTC");
  const ex = res.expiries[0];
  assert.equal(ex.totalOI, 0);
  assert.equal(ex.maxPain, null);
  assert.equal(ex.distPct, null);
  assert.equal(ex.pcOi, null);
  assert.equal(ex.pcVol, null);
});

test("analyzeBook: same-day expiry handles before and after 08:00 UTC safely", () => {
  const rows = [
    { instrument_name: "BTC-30DEC26-48000-C", open_interest: 10, volume: 1, mark_iv: 50, underlying_price: 48000 },
    { instrument_name: "BTC-30DEC26-48000-P", open_interest: 12, volume: 2, mark_iv: 50, underlying_price: 48000 },
  ];
  const before = OptionsMath.analyzeBook(rows, Date.UTC(2026, 11, 30, 4, 0, 0), "BTC").expiries[0];
  assert.equal(before.expired, false);
  assert.ok(Math.abs(before.daysLeft - 4 / 24) < 1e-9);
  assert.ok(Math.abs(before.movePct - 50 * Math.sqrt((4 / 24) / 365)) < 1e-9);

  const after = OptionsMath.analyzeBook(rows, Date.UTC(2026, 11, 30, 10, 0, 0), "BTC").expiries[0];
  assert.equal(after.expired, true);
  assert.equal(after.daysLeft, 0);
  assert.equal(after.movePct, null);
});

test("analyzeBook: fresh Deribit BTC fixture matches independent maxPain and exact counts", () => {
  const now = Date.parse(fixture.capturedAt);
  const res = OptionsMath.analyzeBook(fixture.book, now, "BTC");
  assert.equal(res.skipped, 0);
  assert.equal(res.count, 334);
  assert.equal(res.expiries.length, 3);
  const byExp = new Map(res.expiries.map(x => [x.expiry, x]));

  const mar = byExp.get("26MAR27");
  assert.equal(mar.count, 132);
  assert.ok(Math.abs(mar.callOI - 60045.7) < 1e-6);
  assert.ok(Math.abs(mar.putOI - 33374.9) < 1e-6);
  assert.ok(Math.abs(mar.pcOi - 33374.9 / 60045.7) < 1e-6);
  assert.equal(mar.maxPain, 55000);
  assert.equal(mar.maxPain, independentMaxPain(mar.strikes));

  const jan = byExp.get("29JAN27");
  assert.equal(jan.count, 152);
  assert.ok(Math.abs(jan.pcOi - 38281.9 / 46715.0) < 1e-6);
  assert.equal(jan.maxPain, 52000);
  assert.equal(jan.maxPain, independentMaxPain(jan.strikes));

  const dec = byExp.get("31DEC27");
  assert.equal(dec.count, 50);
  assert.equal(dec.maxPain, 44000); // lowest strike in exact tie (44k/46k/48k)
  assert.equal(dec.maxPain, independentMaxPain(dec.strikes));

  // Nearest expiry >= 7 days should be 29JAN27 (~30.65 days left)
  assert.equal(res.nearest7d.expiry, "29JAN27");
  assert.ok(res.nearest7d.daysLeft >= 7);
  assert.ok(res.nearest7d.iv > 0 && res.nearest7d.movePct > 0);
});

test("analyzeDvol: computes current, min, max and percentile on fixture", () => {
  const d = OptionsMath.analyzeDvol(fixture.dvol);
  assert.equal(d.series.length, 366);
  assert.equal(d.current, 60.23);
  assert.equal(d.min, 33.59);
  assert.equal(d.max, 132.15);
  assert.ok(Math.abs(d.percentile - (339 / 366 * 100)) < 0.01);
  assert.equal(OptionsMath.analyzeDvol([]), null);
  assert.equal(OptionsMath.analyzeDvol([[1, 0, 0, 0, NaN]]), null);
});

test("DeribitOptions client: validates currency, unwraps result, uses TTL", async () => {
  const calls = [];
  const ctx = vm.createContext({
    Date: { now: () => 1798562400000 },
    Math, Set, Array, Number, Object, String, Error,
    Http: {
      json: async (url, opt) => {
        calls.push({ url, opt });
        if (url.includes("get_book_summary_by_currency")) return { result: [{ instrument_name: "BTC-29JAN27-50000-C" }] };
        return { result: { data: [[1798502400000, 60, 61, 59, 60.23]] } };
      },
    },
  });
  vm.runInContext(read("js/data/deribit-options-client.js") + "\n;globalThis.DeribitOptions = DeribitOptions;", ctx);
  const b = await ctx.DeribitOptions.book("btc");
  assert.equal(b.length, 1);
  assert.equal(calls[0].opt.ttl, 60000);
  assert.match(calls[0].url, /^https:\/\/www\.deribit\.com\/api\/v2\/public\/get_book_summary_by_currency\?currency=BTC&kind=option$/);

  const dv = await ctx.DeribitOptions.dvol("ETH");
  assert.equal(dv.length, 1);
  assert.equal(calls[1].opt.ttl, 600000);
  assert.match(calls[1].url, /get_volatility_index_data\?currency=ETH&start_timestamp=\d+&end_timestamp=\d+&resolution=1D$/);

  await assert.rejects(() => ctx.DeribitOptions.book("SOL"), /Unsupported/);
});
