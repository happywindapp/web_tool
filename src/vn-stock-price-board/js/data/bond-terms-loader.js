// Terms of listed bonds (coupon, maturity, issuer) from VNDirect: asked once per bond and Vietnam date, failures retried after a minute.
const BondInfo = (() => {
  const RETRY = 60e3, CHUNK = 150;
  let map = new Map(), day = "", busy = false, failedAt = 0;
  const listeners = [];

  async function load(syms) {
    busy = true;
    try {
      const rows = await Finfo.bonds(syms);
      // A few unknown codes are normal, a whole tab without terms is a broken reply.
      if (!rows.length && syms.length > 20) throw new Error("empty bond list");
      const by = new Map(rows.map(r => [r.code, r]));
      for (const s of syms) map.set(s, by.has(s) ? BondMath.terms(by.get(s)) : null);
      failedAt = 0;
    } catch (e) { console.warn("BondInfo.load - get bond terms fail", e); failedAt = Date.now(); }
    finally { busy = false; }
    listeners.forEach(f => f());
  }

  // Fills q.bond.terms / q.bondCalc from what is known and asks for the rest.
  function decorate(quotes) {
    if (day !== QuoteModel.vnDate()) { day = QuoteModel.vnDate(); map = new Map(); }
    const bonds = quotes.filter(q => q && q.bond), want = bonds.map(q => q.sym).filter(s => !map.has(s)), today = QuoteModel.vnIso();
    for (const q of bonds) { q.bond.terms = map.get(q.sym) || null; q.bondCalc = BondMath.calc(q.bond.terms, q.last || q.ref, today); }
    if (want.length && !busy && Date.now() - failedAt >= RETRY) load(want.slice(0, CHUNK));
  }

  return { decorate, state: sym => map.has(sym) ? (map.get(sym) ? "ok" : "none") : failedAt ? "error" : "loading", onChange: f => listeners.push(f) };
})();
