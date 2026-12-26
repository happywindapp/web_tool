// Aggregates quantities (:36B:) and cash amounts (:19A: / :32A:) grouped by MT (with 598 sub-code), skipping ACK/echoes and superseded MT518s (pure, no DOM).
const FinTotals = (() => {
  const parseDec = s => {
    const n = Number(String(s || "").replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  };
  const field = (m, tag, qual) => (m.fields || []).find(f => f.tag === tag && (qual === undefined || f.qual === qual));
  const firstOf = (m, pairs) => {
    for (const [tag, qual] of pairs) { const f = field(m, tag, qual); if (f && f.text && f.text.trim()) return f; }
    return null;
  };
  const sideOf = m => {
    const buse = field(m, "22H", "BUSE");
    if (buse) {
      const code = (buse.text || "").trim().slice(0, 4);
      if (code === "BUYI") return "buy";
      if (code === "SELL") return "sell";
    }
    if (m.b2 && m.b2.mt === "910") return "credit";
    if (m.b2 && m.b2.mt === "900") return "debit";
    return "other";
  };
  const mtKeyOf = m => {
    const mt = m.b2 && m.b2.mt ? m.b2.mt : "";
    if (mt === "598") {
      const sub = field(m, "12");
      const code = sub && sub.text ? sub.text.trim() : "";
      if (code) return `598.${code}`;
    }
    return mt || "?";
  };

  function compute(msgs, vis) {
    const rawIdxs = Array.isArray(vis) ? vis : (msgs || []).map((_, i) => i);
    // Ascending index order ensures the latest MT518 revision wins even when the list is sorted differently.
    const ordered = [...new Set(rawIdxs)].sort((a, b) => a - b);
    const seen518 = new Map();
    const dropIdxs = new Set();
    let replaced = 0;

    for (const i of ordered) {
      const m = msgs && msgs[i];
      if (!m || m.kind === "ack" || m.ackIndex >= 0 || !m.b2 || m.b2.mt !== "518") continue;
      const trrfF = field(m, "20C", "TRRF"), buseF = field(m, "22H", "BUSE"), fnF = field(m, "23G");
      const trrf = trrfF && trrfF.text ? trrfF.text.trim() : "";
      const buse = buseF && buseF.text ? buseF.text.trim().slice(0, 4) : "";
      const fn = fnF && fnF.text ? fnF.text.trim().slice(0, 4) : "";
      if (!trrf || !buse) continue;
      const key = `${trrf}|${buse}`;
      if (seen518.has(key)) { dropIdxs.add(seen518.get(key)); replaced++; }
      if (fn === "CANC") { dropIdxs.add(i); seen518.delete(key); }
      else seen518.set(key, i);
    }

    const groups = new Map();
    let counted = 0, skippedEcho = 0;

    for (const i of ordered) {
      const m = msgs && msgs[i];
      if (!m || m.kind === "ack") continue;
      if (m.ackIndex >= 0) { skippedEcho++; continue; }
      if (dropIdxs.has(i)) continue;

      const side = sideOf(m);
      const q = field(m, "36B");
      const hasQty = q && q.subfields && q.subfields.length >= 2 && q.subfields[0] && Number.isFinite(parseDec(q.subfields[1]));

      const f19 = firstOf(m, [["19A", "SETT"], ["19A"]]);
      const m19 = f19 && f19.subfields && f19.subfields[0] ? /^N?([A-Z]{3})([\d,]+)$/.exec(f19.subfields[0]) : null;
      let ccy = "", amt = NaN;
      if (m19) { ccy = m19[1]; amt = parseDec(m19[2]); }
      else {
        const f32 = field(m, "32A") || field(m, "32B");
        if (f32 && f32.subfields && f32.subfields.length >= 2) {
          ccy = f32.subfields[f32.subfields.length - 2];
          amt = parseDec(f32.subfields[f32.subfields.length - 1]);
        }
      }
      const hasCash = ccy && Number.isFinite(amt);
      if (!hasQty && !hasCash) continue;

      const mt = mtKeyOf(m);
      let g = groups.get(mt);
      if (!g) { g = { mt, count: 0, qty: new Map(), cash: new Map() }; groups.set(mt, g); }
      g.count++;
      counted++;

      if (hasQty) {
        const unit = q.subfields[0], num = parseDec(q.subfields[1]);
        g.qty.set(unit, (g.qty.get(unit) || 0) + num);
      }
      if (hasCash) {
        let entry = g.cash.get(ccy);
        if (!entry) { entry = { ccy, total: 0, buy: 0, sell: 0, credit: 0, debit: 0 }; g.cash.set(ccy, entry); }
        entry.total += amt;
        if (side in entry) entry[side] += amt;
      }
    }

    const byType = [...groups.values()]
      .sort((a, b) => a.mt.localeCompare(b.mt))
      .map(g => ({
        mt: g.mt,
        count: g.count,
        qty: [...g.qty.entries()].map(([unit, total]) => ({ unit, total })).sort((a, b) => a.unit.localeCompare(b.unit)),
        cash: [...g.cash.values()].sort((a, b) => a.ccy.localeCompare(b.ccy)),
      }));

    return { counted, skippedEcho, replaced, byType };
  }

  return { compute };
})();
