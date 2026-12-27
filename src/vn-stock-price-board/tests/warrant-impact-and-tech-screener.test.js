// Pure tests for DerivMath (CW metrics & VN30F basis), Mkt.indexImpact, TechScreen, and QuoteModel + TradingDays holidays.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({});
vm.runInContext([
  read("../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js"),
  read("../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js"),
  read("../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js"),
  read("js/model/watchlist-symbol-parser.js"),
  read("js/model/quote-price-model.js"),
  read("js/model/warrant-and-futures-metrics.js"),
  read("js/model/market-breadth-sectors-and-screener.js"),
  read("js/model/technical-indicators-trend-and-bands.js"),
  read("js/model/technical-indicators-oscillators.js"),
  read("js/model/technical-screener-rules.js"),
].join("\n;\n") + "\n;globalThis.M = { QuoteModel, DerivMath, Mkt, TechScreen };", ctx);
const { QuoteModel, DerivMath, Mkt, TechScreen } = ctx.M;

test("QuoteModel + TradingDays: detects official VN exchange holiday and T+2 settlement date", () => {
  // 2026-04-30 is Reunification Day (Thursday) — exchange closed.
  const holDate = new Date("2026-04-30T10:00:00+07:00");
  assert.equal(QuoteModel.phase(holDate), "holiday");
  assert.equal(QuoteModel.isLive("holiday"), false);
  assert.ok(QuoteModel.holiday(holDate).length > 0);
  // 2026-04-29 (Wed): 30/04 & 01/05 are holidays, 02-03/05 weekend → T+1 is Mon 04/05, T+2 is Tue 05/05.
  const t2 = QuoteModel.settlementDate(new Date("2026-04-29T10:00:00+07:00"));
  assert.equal(t2.iso, "2026-05-05");
});

test("QuoteModel: warrant underlying comes from the code when the feed leaves it empty", () => {
  const und = r => QuoteModel.quote({ sType: "W", ...r }).cw.underlying;
  assert.equal(und({ sym: "CACB2515", CWUnderlying: "" }), "ACB");
  assert.equal(und({ sym: "CACB2515" }), "ACB");
  assert.equal(und({ sym: "CACB2515", CWUnderlying: "FPT" }), "FPT");
  assert.equal(und({ sym: "CODD1", CWUnderlying: "" }), "");
});

test("DerivMath: CW break-even, premium, gearing, moneyness, days left and VN30F basis chart", () => {
  const cw = { sym: "CFPT2601", last: 2.5, ref: 2.4, cw: { underlying: "FPT", issuer: "SSI", strike: 120, ratio: "4:1", lastTrade: "20260615", maturity: "20260619" } };
  const und = { sym: "FPT", last: 128, ref: 126, pct: 1.59 };
  const m = DerivMath.cwMetrics(cw, und, "2026-05-15");
  assert.equal(m.breakEven, 130); // 120 + 2.5 * 4
  assert.ok(Math.abs(m.premiumPct - ((130 / 128 - 1) * 100)) < 1e-6);
  assert.ok(Math.abs(m.gearing - (128 / 10)) < 1e-6);
  assert.equal(m.moneyness, "ITM");
  assert.equal(m.calDays, 31);
  assert.ok(m.tradeDays > 0 && m.tradeDays <= 31);

  const t0 = Math.floor(Date.UTC(2026, 4, 15, 2, 15) / 1000);
  const fBars = [{ time: t0, close: 1320 }, { time: t0 + 60, close: 1322.5 }];
  const vBars = [{ time: t0, close: 1318 }, { time: t0 + 60, close: 1324 }];
  const ser = DerivMath.basisSeries(fBars, vBars);
  assert.equal(ser.pts.length, 2);
  assert.equal(ser.last, -1.5);
  assert.equal(ser.max, 2);
  const svg = DerivMath.basisSvg(ser);
  assert.match(svg, /<path d="M/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test("Mkt.indexImpact: computes HOSE positive & negative point contributors", () => {
  const qs = [
    { sym: "VCB", ex: "HOSE", last: 92, ref: 90, pct: 2.2222 },
    { sym: "VIC", ex: "HOSE", last: 40, ref: 42, pct: -4.7619 },
    { sym: "SHS", ex: "HNX", last: 15, ref: 14, pct: 7.14 },
  ];
  const ratios = new Map([["VCB", { mcap: 500e12 }], ["VIC", { mcap: 150e12 }], ["SHS", { mcap: 12e12 }]]);
  const imp = Mkt.indexImpact(qs, ratios, 1250, 10);
  assert.equal(imp.up.length, 1);
  assert.equal(imp.up[0].sym, "VCB");
  assert.ok(imp.up[0].pts > 0);
  assert.equal(imp.down.length, 1);
  assert.equal(imp.down[0].sym, "VIC");
  assert.ok(imp.down[0].pts < 0);
});

test("TechScreen: computes snapshot (RSI, MA, breakout20, volSpike) and filters", () => {
  const bars = [];
  for (let i = 0; i < 230; i++) {
    const base = 20 + i * 0.1;
    bars.push({ time: 1700000000 + i * 86400, open: base, high: base + 0.3, low: base - 0.3, close: base, volume: 100000 });
  }
  // Sharp final breakout bar with 3x volume.
  const last = bars[bars.length - 1];
  last.close += 3;
  last.volume = 350000;
  const snap = TechScreen.snapshot(bars);
  assert.equal(snap.aboveMa200, true);
  assert.ok(snap.rsi > 60);
  assert.ok(snap.volRatio >= 3);
  assert.ok(snap.signals.some(s => s.kind === "breakout20" && s.barsAgo === 0));
  assert.ok(snap.signals.some(s => s.kind === "volSpike" && s.barsAgo === 0));

  const rows = [{ sym: "AAA", tech: snap }, { sym: "BBB", tech: null }];
  assert.equal(TechScreen.filter(rows, { ma: "above200", volRatioMin: "2", sig: "breakout20", sigDays: "5" }).length, 1);
  assert.equal(TechScreen.filter(rows, { rsiMax: "30" }).length, 0);
});

test("vn30Contracts: this month, next month, next two quarter ends; rolls the day after expiry", () => {
  const codes = d => DerivMath.vn30Contracts(d).map(c => c.code).join();
  assert.equal(codes("2026-12-27"), "41I1H1000,41I1H2000,41I1H3000,41I1H6000");
  assert.equal(codes("2026-12-17"), "41I1GC000,41I1H1000,41I1H3000,41I1H6000");
  assert.equal(codes("2026-12-18"), "41I1H1000,41I1H2000,41I1H3000,41I1H6000");
  assert.equal(codes("2027-02-19"), "41I1H3000,41I1H4000,41I1H6000,41I1H9000");
  assert.equal(codes("2027-09-20"), "41I1HA000,41I1HB000,41I1HC000,41I1J3000");
  assert.equal(DerivMath.vn30Contracts("2026-12-27")[0].name, "VN30F2701");
  assert.equal(codes("bad"), "");
});
