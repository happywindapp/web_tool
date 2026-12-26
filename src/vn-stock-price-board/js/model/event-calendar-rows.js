// Pure: VNDirect corporate events → event-calendar rows (group, dividend yield, last day to buy), filter, sort, CSV.
const CalRows = (() => {
  const GROUPS = ["cash", "stock", "issue", "meeting", "status", "listed"];
  const OF = { DIVIDEND: "cash", ADPAYDATE: "cash", STOCKDIV: "stock", KINDDIV: "stock", ISSUE: "issue", MEETING: "meeting", meetingRight: "meeting", POLL: "meeting", LISTED: "listed" };
  // Only these dates are ex-dates: buying on the day itself no longer carries the right.
  const EX = new Set(["DIVIDEND", "STOCKDIV", "KINDDIV", "ISSUE", "meetingRight"]);
  const iso = s => typeof s === "string" && Number.isInteger(TradingDays.fromIso(s)) ? s : "";
  const num = v => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
  const text = v => typeof v === "string" ? v.trim() : "";
  const stem = id => String(id ?? "").replace(/\.[A-Z_]+$/, "");
  const dayBefore = d => { const jd = TradingDays.addTradingDays(d, -1); return jd == null ? "" : TradingDays.toIso(jd); };

  // en: the same events in English, matched by id; a row without a translation keeps its Vietnamese text.
  function build(raw, en = []) {
    const tr = new Map(en.map(x => [stem(x.id), x])), seen = new Set(), out = [];
    for (const r of raw) {
      const id = stem(r.id), date = iso(r.effectiveDate);
      if (!id || seen.has(id) || !date || !WatchParse.isSymbol(r.code)) continue;
      seen.add(id);
      const t = tr.get(id) || r;
      out.push({ id, sym: r.code, type: String(r.type), group: Object.hasOwn(OF, r.type) ? OF[r.type] : "status", date, buyBy: EX.has(r.type) ? dayBefore(date) : "",
        name: text(t.typeDesc) || text(r.typeDesc), note: text(t.note) || text(r.note), dividend: r.type === "DIVIDEND" ? num(r.dividend) : 0, exec: iso(r.actualDate), due: r.type === "ISSUE" ? iso(r.registerEndDate) : "" });
    }
    return out;
  }

  // price in thousand đ, dividend in đ per share → % or null.
  const yieldPct = (row, price) => row.dividend && price > 0 && Number.isFinite(price) ? row.dividend / (price * 1000) * 100 : null;

  // syms: Set of tickers or null for the whole market; off: groups switched off; from / to: inclusive dates.
  const filter = (rows, { syms = null, off = [], from, to }) => rows.filter(r => r.date >= from && r.date <= to && (!syms || syms.has(r.sym)) && !off.includes(r.group));

  // Rows without a value stay last in both directions.
  function sort(rows, key, dir, price) {
    const val = key === "yield" ? r => yieldPct(r, price(r.sym)) : r => r[key] || null, m = rows.map(r => [val(r), r]);
    const tie = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.sym < b.sym ? -1 : a.sym > b.sym ? 1 : 0;
    return m.sort(([a, x], [b, y]) => a === null || b === null ? (a === b ? tie(x, y) : a === null ? 1 : -1) : a < b ? -dir : a > b ? dir : tie(x, y)).map(([, r]) => r);
  }

  // Text cells that a spreadsheet would run as a formula get a leading apostrophe.
  function csv(head, lines) {
    const cell = v => { const s = typeof v === "number" ? String(v) : String(v ?? "").replace(/^[=+\-@]/, "'$&"); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return String.fromCharCode(0xfeff) + [head, ...lines].map(l => l.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  return { GROUPS, build, filter, sort, yieldPct, csv };
})();
