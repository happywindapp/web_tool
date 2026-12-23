// Pure price & funding alert rules: price ≥ / ≤ a level, 24h change ≥ +x % / ≤ −x %, funding 8h ≥ / ≤ x %. An alert fires once, then waits until re-armed.
const AlertRule = (() => {
  const TYPES = { above: "Giá ≥", below: "Giá ≤", pctUp: "24h tăng ≥ %", pctDown: "24h giảm ≥ %", fundingAbove: "Funding 8h ≥ %", fundingBelow: "Funding 8h ≤ %" };
  const isFunding = t => t === "fundingAbove" || t === "fundingBelow";
  const valid = a => !!a && Object.hasOwn(TYPES, a.type) && Number.isFinite(+a.value)
    && (isFunding(a.type) ? Math.abs(+a.value) <= 10 : +a.value > 0 && (a.type.startsWith("pct") ? +a.value <= 1000 : true));

  function hit(a, r) {
    if (!r) return false;
    if (isFunding(a.type)) {
      if (!Number.isFinite(r.funding)) return false;
      return a.type === "fundingAbove" ? r.funding >= a.value : r.funding <= a.value;
    }
    if (!(r.last > 0)) return false;
    if (a.type === "above") return r.last >= a.value;
    if (a.type === "below") return r.last <= a.value;
    if (!Number.isFinite(r.pct)) return false;
    return a.type === "pctUp" ? r.pct >= a.value : r.pct <= -a.value;
  }

  // rows: Map sym → { last, pct, funding? } → { list (fired ones stamped), hits }
  function check(list, rows, now = Date.now()) {
    const hits = [];
    const out = list.map(a => {
      if (a.fired || !hit(a, rows.get(a.sym))) return a;
      const r = rows.get(a.sym);
      const f = { ...a, fired: now };
      hits.push({ ...f, price: r.last, pct: r.pct, funding: r.funding });
      return f;
    });
    return { list: out, hits };
  }

  return { TYPES, isFunding, valid, hit, check };
})();
