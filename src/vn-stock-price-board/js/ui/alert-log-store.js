// The last 100 fired alerts (localStorage "alertLog", newest first): the rule and the price at that moment, not the text, so the log follows the UI language.
const AlertLog = (() => {
  const MAX = 100, num = v => typeof v === "number" && Number.isFinite(v);
  const row = r => r && WatchParse.isSymbol(r.sym) && AlertRule.TYPES.includes(r.type) && num(r.value) && num(r.at) && Math.abs(r.at) <= 8.64e15 && num(r.price) && num(r.pct)
    ? { at: r.at, sym: r.sym, type: r.type, value: r.value, price: r.price, pct: r.pct, ...(TradeInput.date(r.exDate) === r.exDate && num(r.exDays) ? { exDate: r.exDate, exDays: r.exDays } : {}) } : null;
  const all = () => { const v = Prefs.get("alertLog", []); return (Array.isArray(v) ? v : []).map(row).filter(Boolean).slice(0, MAX); };

  function add(hits, quotes) {
    const at = Date.now();
    Prefs.set("alertLog", [...hits.map(h => { const q = quotes.get(h.sym); return row({ ...h, at, price: q.last || q.ref, pct: q.pct }); }).filter(Boolean), ...all()].slice(0, MAX));
  }

  return { all, add, clear: () => Prefs.set("alertLog", []) };
})();
