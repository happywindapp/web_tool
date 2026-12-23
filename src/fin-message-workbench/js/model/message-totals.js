// Aggregates quantities (:36B:) and cash amounts (:19A: / :32A:) across filtered messages, skipping ACK and ACK-echoes to avoid double counting (pure, no DOM).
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

  function compute(msgs, vis) {
    const qty = new Map();
    const cash = new Map();
    let counted = 0, skippedEcho = 0;
    const idxs = Array.isArray(vis) ? vis : (msgs || []).map((_, i) => i);

    for (const i of idxs) {
      const m = msgs && msgs[i];
      if (!m || m.kind === "ack") continue;
      if (m.ackIndex >= 0) { skippedEcho++; continue; }

      let hit = false;
      const side = sideOf(m);

      const q = field(m, "36B");
      if (q && q.subfields && q.subfields.length >= 2) {
        const unit = q.subfields[0], num = parseDec(q.subfields[1]);
        if (unit && Number.isFinite(num)) {
          qty.set(unit, (qty.get(unit) || 0) + num);
          hit = true;
        }
      }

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
      if (ccy && Number.isFinite(amt)) {
        let entry = cash.get(ccy);
        if (!entry) { entry = { ccy, total: 0, buy: 0, sell: 0, credit: 0, debit: 0 }; cash.set(ccy, entry); }
        entry.total += amt;
        if (side in entry) entry[side] += amt;
        hit = true;
      }
      if (hit) counted++;
    }

    return {
      counted,
      skippedEcho,
      qty: [...qty.entries()].map(([unit, total]) => ({ unit, total })).sort((a, b) => a.unit.localeCompare(b.unit)),
      cash: [...cash.values()].sort((a, b) => a.ccy.localeCompare(b.ccy)),
    };
  }

  return { compute };
})();
