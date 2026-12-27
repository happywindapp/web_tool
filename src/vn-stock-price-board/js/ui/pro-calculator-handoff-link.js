// Cross-tool #pako: handoff from the symbol detail pane to VN Securities Calculator (carries symbol + price, no network call).
const ProCalcLink = (() => {
  const MAX_URL = 2e6;
  let seq = 0;

  function marketOf(q) {
    if (q.type === "E") return "ETF_CW";
    if (q.ex === "HNX") return "HNX";
    if (q.ex === "UPCOM") return "UPCOM";
    return "HOSE";
  }

  function payload(q) {
    if (!q || !q.sym) return null;
    const p = q.last || q.ref || 0;
    if (q.fut) {
      const inp = { contract: /^41I2|^VN100/i.test(q.sym) ? "VN100F" : "VN30F" };
      if (p > 0) { inp.entryPrice = p; inp.settlePrices = String(p); }
      return { v: 1, tab: "deriv", calc: "dv-futures-mtm", inputs: inp };
    }
    if (q.cw) {
      const inp = {};
      const cwVnd = Math.round(p * 1000);
      if (cwVnd > 0) inp.cwPrice = cwVnd;
      if (q.cw.strike > 0) inp.strike = q.cw.strike < 1000 ? Math.round(q.cw.strike * 1000) : Math.round(q.cw.strike);
      const ratio = parseFloat(String(q.cw.ratio || "").replace(",", ".").split(":")[0]);
      if (Number.isFinite(ratio) && ratio > 0) inp.ratio = ratio;
      return { v: 1, tab: "deriv", calc: "dv-cw-metrics", inputs: inp };
    }
    if (q.bond) {
      // A missing field would be filled with the calculator's sample value → no link instead.
      const t = q.bond.terms;
      if (!t || !(p > 0) || !t.coupon || !t.face || !t.mature || !t.freq) return null;
      const inp = { par: t.face, redemption: "", rate: +(t.coupon / 100).toFixed(6), frequency: String(t.freq), issue: BondMath.dmy(t.issue), firstCoupon: "", maturity: BondMath.dmy(t.mature),
        settleMode: "trade", tradeDate: BondMath.dmy(QuoteModel.vnIso()), tPlus: "1", basis: "3", recordDate: "", priceType: "dirty", price: Math.round(p * 1000) };
      return { v: 1, tab: "bond", calc: "bond-yield-from-price", inputs: inp };
    }
    const pVnd = Math.round(p * 1000);
    const inp = { symbol: q.sym, market: marketOf(q), mode: "roundtrip", quantity: 1000 };
    if (pVnd > 0) { inp.buyPrice = pVnd; inp.sellPrice = pVnd; }
    return { v: 1, tab: "equity", calc: "eq-trade-fee", inputs: inp };
  }

  async function buildHref(q) {
    const p = payload(q);
    if (!p) return null;
    const u = new URL("vn-securities-calculator.html", location.href);
    u.searchParams.set("tab", p.tab);
    u.hash = await ShareCodec.encode(p);
    return u.href.length > MAX_URL ? null : u.href;
  }

  // Keep the link without href until ShareCodec.encode resolves; ignore stale async completions.
  async function attach(el, q) {
    if (!el) return;
    const n = ++seq, p = payload(q);
    if (!p) return;
    let url = null;
    try { url = await buildHref(q); } catch (e) { console.error(e); }
    if (n !== seq || !el.isConnected) return;
    el.href = url || `vn-securities-calculator.html?tab=${encodeURIComponent(p.tab)}&calc=${encodeURIComponent(p.calc)}`;
  }

  return { payload, buildHref, attach };
})();
