// ?demo=ledger preview: valid sample trades, and nothing personal is read or written. Run: node --test src/vn-stock-price-board/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const FILES = ["../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js", "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js", "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
  "js/model/watchlist-symbol-parser.js", "js/model/quote-price-model.js", "js/model/trade-ledger-replay.js", "js/samples/watchlist-demo-presets.js", "js/samples/sample-trade-ledger.js", "js/ui/watchlist-store.js"];
function page(search, hash = "") {
  const P = "web_tool.vn-stock-price-board.", disk = new Map([[P + "ledger", '"MINE"'], [P + "watch", '["ACB"]'], [P + "theme", '"light"'], [P + "alerts", "[1]"]]), before = JSON.stringify([...disk]);
  const ctx = vm.createContext({ addEventListener() {}, URLSearchParams, structuredClone, location: { search, hash }, localStorage: { getItem: k => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) } });
  vm.runInContext(FILES.map(f => fs.readFileSync(path.join(__dirname, "..", f), "utf8")).join("\n;\n") + "\n;globalThis.M = { SampleLedger, Prefs, Watch, Ledger, TradingDays };", ctx);
  return { ...ctx.M, untouched: () => JSON.stringify([...disk]) === before };
}

test("preview shows the sample and never touches stored data", () => {
  const m = page("?demo=ledger");
  assert.equal(m.SampleLedger.on, true);
  assert.equal(m.Watch.all().join(), "FPT,VCB,HPG,SSI,VNM");
  assert.equal(m.Prefs.get("theme", "auto"), "light");
  assert.equal(m.Prefs.get("alerts", null), null);
  m.Watch.add(["ACB"]); m.Prefs.set("ledger", { v: 1, entries: [] }); m.Prefs.set("alerts", [2]);
  assert.equal(m.Prefs.get("alerts", null)[0], 2);
  assert.ok(m.untouched());
});

test("other links keep the user's own data", () => {
  for (const [s, h] of [["", ""], ["?demo=banks", ""], ["?demo=ledger", "#pako:abc"]]) {
    const m = page(s, h);
    assert.equal(m.SampleLedger.on, false);
    assert.equal(m.Prefs.get("ledger", null), "MINE");
    assert.equal(m.Watch.all().join(), "ACB");
  }
});

test("sample trades are valid on any day: nothing rejected, no oversell, last buy on the previous session", () => {
  const m = page("?demo=ledger");
  for (const today of ["2026-12-27", "2027-01-04", "2027-06-30"]) {
    const rows = m.SampleLedger.entries(today), c = m.Ledger.clean(rows), rep = m.Ledger.replay(c.entries);
    assert.equal(c.rejected.length, 0);
    assert.equal(m.Ledger.newErrors([], c.entries).length, 0);
    assert.equal(rep.FPT.qty, 1000);
    const last = rows.at(-1).date;
    assert.ok(last < today && m.TradingDays.isTradingDay(last).ok, last);
    for (const r of rows) assert.ok(m.TradingDays.isTradingDay(r.date).ok, r.date);
  }
});
