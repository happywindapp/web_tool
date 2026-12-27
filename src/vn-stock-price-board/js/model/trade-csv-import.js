// Pure: broker / exported CSV text (comma, semicolon, tab; pasted from Excel) → checked ledger rows, and CSV export of the ledger.
const TradeCsv = (() => {
  const COLS = ["date", "type", "sym", "qty", "price", "fee", "tax"], NEED = COLS.slice(0, 5);
  const HEAD = { date: /ngay|date/, type: /^(loai|mua|lenh|side|type|giao dich$)/, sym: /^(ma|ma ck|ma cp|ma chung khoan|symbol|ticker|code|stock)$/,
    qty: /so luong|khoi luong|^kl|^sl|^so cp|qty|quantity|volume|shares/, price: /^(don )?gia\b(?! (tri|von))|price/, fee: /^phi|fee/, tax: /^thue|tax/ };

  function cells(line, sep) {
    const out = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c !== '"') cur += c; else if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else if (c === '"' && !cur.trim()) { q = true; cur = ""; }
      else if (c === sep) { out.push(cur.trim()); cur = ""; } else cur += c;
    }
    return [...out, cur.trim()];
  }
  const separator = lines => ["\t", ";", ","].find(s => lines.some(l => cells(l, s).length >= NEED.length)) || ",";

  const isType = v => !!TradeInput.type(v, "BUY");
  // Several columns can match: "khớp" / trade date wins, the type column is the one whose cells read as types, then the first.
  function mapHeader(row, below) {
    const f = row.map(TradeInput.fold), map = {};
    for (const k of COLS) {
      const hits = f.map((h, i) => HEAD[k].test(h) ? i : -1).filter(i => i >= 0);
      const best = k === "type" ? hits.map(i => [below.filter(r => isType(r[i])).length, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0]?.[1]
        : hits.find(i => (k === "date" ? /giao dich|\bgd\b|khop|trade/ : /khop|matched|executed/).test(f[i])) ?? hits[0];
      if (hits.length) map[k] = best;
    }
    return "sym" in map && "qty" in map ? { map, names: f } : null;
  }

  // unit: "auto" | "k" (thousand đ) | "d" (đồng). → { rows: [{ line, text, entry?, err? }], unit, unsure, missing: [column] }.
  function parse(text, { unit = "auto", today, feePct }) {
    const lines = String(text ?? "").replace(/^\uFEFF/, "").split(/\r\n|\n|\r/).map((t, i) => ({ t, n: i + 1 })).filter(x => x.t.trim());
    const out = { rows: [], unit: unit === "auto" ? "k" : unit, unsure: false, missing: [] };
    if (!lines.length) return out;
    const sep = separator(lines.map(l => l.t)), rows = lines.map(l => ({ n: l.n, t: l.t, c: cells(l.t, sep) }));
    let at = -1, head = null;
    for (let i = 0; i < Math.min(rows.length, 15) && !head; i++) if (!rows[i].c.some(TradeInput.date)) { head = mapHeader(rows[i].c, rows.slice(i + 1).map(r => r.c)); at = i; }
    const map = head ? head.map : Object.fromEntries(COLS.map((k, i) => [k, i]));
    out.missing = NEED.filter(k => !(k in map));
    if (out.missing.length) return out;
    const body = head ? rows.slice(at + 1) : rows, get = (r, k) => k in map ? r.c[map[k]] ?? "" : "";

    const letters = new Set(body.map(r => TradeInput.fold(get(r, "type")))), hasM = letters.has("m") || letters.has("mua") || letters.has("ban"), hasS = letters.has("s") || letters.has("sell") || letters.has("buy");
    const letterB = hasM === hasS ? "" : hasM ? "SELL" : "BUY", typeOf = r => TradeInput.type(get(r, "type"), letterB);
    const priceHead = head ? head.names[map.price] : "";
    if (unit === "auto") {
      const prices = body.filter(r => !["", "DIV_CASH", "DIV_STOCK"].includes(typeOf(r)));
      const bondRow = r => WatchParse.isBond(get(r, "sym").toUpperCase()), clearOf = list => list.map(r => get(r, "price")).filter(p => !TradeInput.isAmbiguous(p)).map(p => TradeInput.number(p)).filter(Number.isFinite);
      const shares = prices.filter(r => !bondRow(r)), clear = clearOf(shares), max = Math.max(0, ...clear), bonds = clearOf(prices.filter(bondRow));
      if (/nghin|thousand|1000|x1,000|\(k\b/.test(priceHead)) out.unit = "k";
      else if (/\((d|dong|vnd)\)/.test(priceHead)) out.unit = "d";
      // Bonds cost from ~50,000 đ to over 100 million đ: a small number is thousand đ, a large one says nothing.
      else if (bonds.some(p => p < 2000)) out.unit = "k";
      else if (!shares.length && prices.length) { out.unit = "d"; out.unsure = bonds.length > 0; }
      // No share trades at 2 million đ, few above 300,000 đ: 300–2,000 could be either unit.
      else { out.unit = max >= 2000 || (!clear.length && shares.length) ? "d" : "k"; out.unsure = out.unit === "k" && max >= 300; }
    }
    const pctCol = k => !!head && k in map && head.names[map[k]].includes("%");
    for (const r of body) {
      const type = typeOf(r), rawDate = get(r, "date"), v = TradeInput.number(get(r, "price"), out.unit === "d");
      const res = TradeInput.build({ sym: get(r, "sym"), date: TradeInput.date(rawDate), type, qty: TradeInput.number(get(r, "qty")), price: out.unit === "d" ? v / 1000 : v,
        fee: get(r, "fee"), tax: get(r, "tax") }, { today, feePct, feeIsPct: pctCol("fee"), taxIsPct: pctCol("tax") });
      if (!letterB && TradeInput.fold(get(r, "type")) === "b") { res.err = "Chữ “B” có thể là Mua hoặc Bán — ghi rõ Mua / Bán trong file"; delete res.entry; }
      if (type === "OPEN" && rawDate && !TradeInput.date(rawDate)) { res.err = "Ngày không hợp lệ (dd/mm/yyyy)"; delete res.entry; }
      out.rows.push({ line: r.n, text: r.t, ...res });
    }
    // Statements are often newest first; same-day trades must keep the order they happened in.
    const dates = out.rows.filter(r => r.entry && r.entry.date).map(r => r.entry.date);
    const steps = dates.slice(1).reduce((n, d, i) => n + (d < dates[i] ? 1 : d > dates[i] ? -1 : 0), 0);
    if (steps > 0) out.rows.reverse();
    return out;
  }

  const key = e => [e.sym, e.date, e.type, e.qty, e.price].join("|");
  // Opening balances that the file's buys most likely already contain (no date, or a date on / after one of those buys).
  const overlaps = (current, rows) => current.filter(e => e.type === "OPEN" && rows.some(r => r.entry && r.entry.type === "BUY" && r.entry.sym === e.sym && (!e.date || r.entry.date <= e.date)));

  // Marks rows already in the ledger (counted, so two equal trades in one file are kept) and sales larger than the holding. drop: ids the import replaces.
  function check(current, rows, skipDup = true, drop = new Set()) {
    const base = current.filter(e => !drop.has(e.id));
    const have = new Map();
    for (const e of current) have.set(key(e), (have.get(key(e)) || 0) + 1);
    const out = rows.map(r => {
      if (!r.entry) return r;
      const n = have.get(key(r.entry)) || 0;
      if (n) have.set(key(r.entry), n - 1);
      return n ? { ...r, dup: true } : r;
    });
    const use = () => out.filter(r => r.entry && !r.err && !(r.dup && skipDup)).map(r => r.entry);
    const bad = new Set(Ledger.newErrors(current, [...base, ...use()]).map(x => x.id));
    for (const r of out) if (r.entry && bad.has(r.entry.id)) r.err = "Bán nhiều hơn số đang giữ";
    const entries = use();
    return { rows: out, entries, breaks: Ledger.newErrors(current, [...base, ...entries]).length > 0 };
  }

  // names: [7 column titles], label(type) → text the parser reads back.
  function build(entries, names, label) {
    const line = e => [TradeInput.dmy(e.date), label(e.type), e.sym, e.qty, e.price, e.fee, e.tax].map(v => /[",;\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(",");
    return "\uFEFF" + [names.join(","), ...entries.map(line)].join("\r\n") + "\r\n";
  }

  return { parse, check, overlaps, build };
})();
