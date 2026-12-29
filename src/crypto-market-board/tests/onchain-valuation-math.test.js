// Run: node --test src/crypto-market-board/tests/onchain-valuation-math.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = vm.createContext({});
vm.runInContext(
  fs.readFileSync(path.join(__dirname, "../js/model/onchain-valuation-math.js"), "utf8") +
  "\n;globalThis.V = OnchainVal;",
  ctx
);
const V = ctx.V;
const DAY = 86400;
const day = iso => Math.floor(Date.parse(iso + "T00:00:00Z") / 1000);
const plain = v => JSON.parse(JSON.stringify(v));

test("realizedPrice & nupl: BTC 2026-12-23 hand-calculated values", () => {
  // price 46998.79 / mvrv 0.950549 = 49443.83718... ; nupl = 1 - 1/0.950549 = -0.0520236...
  const rp = V.realizedPrice(46998.79, 0.950549);
  const nupl = V.nupl(0.950549);
  assert.equal(Math.round(rp), 49444);
  assert.equal(Number(nupl.toFixed(3)), -0.052);
});

test("realizedPrice & nupl: guard MVRV 0, negative, missing, NaN, Infinity", () => {
  for (const bad of [0, -0.5, null, undefined, NaN, Infinity, -Infinity]) {
    assert.equal(V.realizedPrice(50000, bad), null);
    assert.equal(V.nupl(bad), null);
  }
  for (const badPrice of [0, -1, null, undefined, NaN, Infinity]) {
    assert.equal(V.realizedPrice(badPrice, 1.5), null);
  }
});

test("nuplZone & mvrvZone boundaries", () => {
  assert.equal(V.nuplZone(-0.01).key, "capitulation");
  assert.equal(V.nuplZone(0).key, "hope");
  assert.equal(V.nuplZone(0.249).key, "hope");
  assert.equal(V.nuplZone(0.25).key, "optimism");
  assert.equal(V.nuplZone(0.499).key, "optimism");
  assert.equal(V.nuplZone(0.5).key, "belief");
  assert.equal(V.nuplZone(0.749).key, "belief");
  assert.equal(V.nuplZone(0.75).key, "euphoria");
  assert.equal(V.nuplZone(null), null);

  assert.equal(V.mvrvZone(0.95).key, "undervalued");
  assert.equal(V.mvrvZone(0.95).zone, 0);
  assert.equal(V.mvrvZone(1).key, "neutral");
  assert.equal(V.mvrvZone(3.5).key, "neutral");
  assert.equal(V.mvrvZone(3.51).key, "hot");
  assert.equal(V.mvrvZone(3.51).zone, 4);
  assert.equal(V.mvrvZone(0), null);
});

test("mvrvPercentile: uses history from 2013-01-01 onward only", () => {
  const rows = [
    { t: day("2011-06-01"), price: 10, mvrv: 100 }, // excluded (pre-2013)
    { t: day("2012-12-31"), price: 13, mvrv: 50 },  // excluded (pre-2013)
    { t: day("2013-01-01"), price: 13, mvrv: 1.0 },
    { t: day("2013-01-02"), price: 14, mvrv: 2.0 },
    { t: day("2013-01-03"), price: 15, mvrv: 3.0 },
    { t: day("2013-01-04"), price: 16, mvrv: 4.0 },
  ];
  // 2 of 4 values <= 2.0 => 50%
  assert.equal(V.mvrvPercentile(rows, 2.0), 50);
  // 1 of 4 values <= 1.0 => 25%
  assert.equal(V.mvrvPercentile(rows, 1.0), 25);
  // 4 of 4 values <= 4.0 => 100%
  assert.equal(V.mvrvPercentile(rows, 4.0), 100);
  // 0 of 4 values <= 0.5 => 0%
  assert.equal(V.mvrvPercentile(rows, 0.5), 0);
  assert.equal(V.mvrvPercentile(rows, null), null);
  assert.equal(V.mvrvPercentile([{ t: day("2012-01-01"), price: 5, mvrv: 1 }], 1), null);
});

test("analyzeValuation: sorts, computes derived series, handles latest flash flag", () => {
  const rows = [
    { t: day("2026-12-23"), price: 46998.79, mvrv: 0.950549, flash: true },
    { t: day("2010-07-18"), price: 0.08584, mvrv: 146.04, flash: false },
    { t: day("2026-12-22"), price: 48000, mvrv: 1.2, flash: false },
    { t: day("2026-12-21"), price: 45000, mvrv: 0, flash: false },
  ];
  const res = V.analyzeValuation(rows);
  assert.equal(res.series.length, 4);
  assert.equal(res.now.t, day("2026-12-23"));
  assert.equal(Math.round(res.now.realizedPrice), 49444);
  assert.equal(Number(res.now.nupl.toFixed(3)), -0.052);
  // from 2013: [1.2, 0.950549] => 1 of 2 <= 0.950549 => 50%
  assert.equal(res.now.mvrvPct, 50);
  assert.equal(res.now.mvrvZone.key, "undervalued");
  assert.equal(res.now.nuplZone.key, "capitulation");
  assert.equal(res.now.flash, true);
  // row with mvrv=0 yields null realizedPrice and null nupl
  const zeroRow = res.series.find(r => r.t === day("2026-12-21"));
  assert.equal(zeroRow.realizedPrice, null);
  assert.equal(zeroRow.nupl, null);
});

test("analyzeFlows: 7-day average with empty/missing days never treats gaps as zero", () => {
  const t0 = day("2026-12-01");
  // Day 0..6: 100, 200, (missing day 2), 300, 400, 500, 600
  // Window [0..6] has 6 finite values summing to 2100 => 350
  // Day 7: 700 => window [1..7] = [200, gap, 300, 400, 500, 600, 700] => 2700 / 6 = 450
  const rows = [
    { t: t0, inUsd: 100, outUsd: 0, flash: false },
    { t: t0 + DAY, inUsd: 250, outUsd: 50, flash: false },
    // day 2 missing completely
    { t: t0 + 3 * DAY, inUsd: 300, outUsd: 0, flash: false },
    { t: t0 + 4 * DAY, inUsd: 400, outUsd: 0, flash: false },
    { t: t0 + 5 * DAY, inUsd: 600, outUsd: 100, flash: false },
    { t: t0 + 6 * DAY, inUsd: 600, outUsd: 0, flash: false },
    { t: t0 + 7 * DAY, inUsd: 800, outUsd: 100, flash: true },
  ];
  const res = V.analyzeFlows(rows);
  assert.equal(res.series.length, 8);
  assert.equal(res.series[2].net, null);
  assert.equal(res.series[5].net7d, null);
  assert.equal(res.series[6].net7d, 350);
  assert.equal(res.series[6].net7dCount, 6);
  assert.equal(res.series[7].net7d, 450);
  assert.equal(res.now.net, 700);
  assert.equal(res.now.net7d, 450);
  assert.equal(res.now.flash, true);
});

test("analyzeFlows: row with missing outUsd or all-empty window returns null", () => {
  const t0 = day("2026-12-01");
  const rows = [
    { t: t0, inUsd: 100, outUsd: null, flash: false },
    { t: t0 + 10 * DAY, inUsd: 200, outUsd: 50, flash: false },
  ];
  const res = V.analyzeFlows(rows);
  assert.equal(res.series[0].net, null);
  // Day 10 window [4..10] has only day 10 => 150 / 1 = 150
  assert.equal(res.series[10].net7d, 150);
  // Day 9 window [3..9] has 0 finite values => null
  assert.equal(res.series[9].net7d, null);
  assert.deepEqual(plain(V.analyzeFlows([])), { series: [], now: null });
});

test("CoinMetrics client: string coercion, flash detection, no persist, max 3 pages", async () => {
  const calls = [];
  let page = 0;
  const cmCtx = vm.createContext({
    Http: {
      json: async (url, opt) => {
        calls.push({ url, opt });
        if (url.includes("CapMVRVCur")) {
          return {
            data: [
              { time: "2026-12-23T00:00:00.000000000Z", CapMVRVCur: "0.950549", PriceUSD: "46998.79" },
              { time: "bad-time", CapMVRVCur: "1.2", PriceUSD: "50000" },
              { time: "2026-12-24T00:00:00.000000000Z", CapMVRVCur: "not-a-num", PriceUSD: "" },
              { time: "2026-12-25T00:00:00.000000000Z", CapMVRVCur: "1.0", PriceUSD: "49000", "CapMVRVCur-status": "flash" },
            ],
            next_page_token: `tok-${++page}`,
          };
        }
        return {
          data: [
            { time: "2026-12-28T00:00:00.000000000Z", FlowInExUSD: "1315622095.8", "FlowInExUSD-status": "flash", FlowOutExUSD: "1567083177.1", "FlowOutExUSD-status": "flash" },
          ],
        };
      },
    },
  });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "../js/data/coinmetrics-community-client.js"), "utf8") +
    "\n;globalThis.CM = CoinMetrics;",
    cmCtx
  );
  const val = await cmCtx.CM.valuation("BTC");
  assert.equal(calls.length, 3);
  for (const c of calls) {
    assert.equal(c.opt.ttl, 6 * 3600e3);
    assert.ok(!c.opt.persist);
  }
  assert.equal(calls[0].url.includes("assets=btc"), true);
  assert.equal(calls[1].url.includes("next_page_token=tok-1"), true);
  assert.equal(calls[2].url.includes("next_page_token=tok-2"), true);
  // 2 valid rows per page × 3 pages = 6
  assert.equal(val.length, 6);
  assert.equal(val[0].mvrv, 0.950549);
  assert.equal(val[0].price, 46998.79);
  assert.equal(val[0].flash, false);
  assert.equal(val[1].flash, true);

  calls.length = 0;
  const fl = await cmCtx.CM.flows("eth");
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.includes("assets=eth"));
  assert.ok(calls[0].url.includes("start_time="));
  assert.ok(!calls[0].opt.persist);
  assert.equal(fl.length, 1);
  assert.equal(fl[0].flash, true);
  assert.equal(fl[0].inUsd, 1315622095.8);

  await assert.rejects(() => cmCtx.CM.valuation("sol"));
});
