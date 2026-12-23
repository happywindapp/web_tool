// Cross-tool #pako: handoff from bond / derivatives / repo exam exercises to VN Securities Calculator (no network calls).
const ProHandoff = (() => {
  const MAX_URL = 2e6;
  const DERIV_IDS = new Set(["dv-futures", "ps-mtm-margin", "ps-margin-usage", "ps-futures-carry", "ps-futures-bond", "dv-cw", "ps-bsm", "dv-repo"]);
  const EQUITY_IDS = new Set(["px-limits", "px-ex-rights", "px-entitlements", "mg-ratio", "mg-call", "mg-sell-restore"]);
  const FUND_IDS = new Set(["is-nav", "perf-twr-dietz"]);
  let seq = 0;

  const num = x => typeof x === "number" && Number.isFinite(x);
  const pos = x => num(x) && x > 0;
  const freq = m => (["1", "2", "4", "12"].includes(String(m)) ? String(m) : null);

  function addYearsVn(years, now = new Date()) {
    const vn = new Date(now.getTime() + 7 * 3600e3);
    const y = vn.getUTCFullYear(), m = vn.getUTCMonth() + 1, d = Math.min(vn.getUTCDate(), 28);
    const months = Math.max(1, Math.round((pos(years) ? years : 3) * 12));
    const tot = (y * 12 + (m - 1)) + months;
    const my = Math.floor(tot / 12), mm = (tot % 12) + 1;
    const pad = n => String(n).padStart(2, "0");
    const today = `${pad(d)}/${pad(m)}/${y}`;
    return { issue: today, settlement: today, maturity: `${pad(d)}/${pad(mm)}/${my}` };
  }

  const supports = spec => Boolean(spec && (spec.tab === "bond" || DERIV_IDS.has(spec.id) || EQUITY_IDS.has(spec.id) || FUND_IDS.has(spec.id)));

  function payload(spec, vals, now = new Date()) {
    if (!supports(spec)) return null;
    const v = vals || {};
    if (spec.id === "bond-price") {
      const ds = addYearsVn(v.years, now), inp = { settleMode: "direct", ...ds };
      if (pos(v.face)) inp.par = v.face;
      if (num(v.cr) && v.cr >= 0) inp.rate = v.cr;
      if (num(v.y)) inp.yieldRate = v.y;
      if (freq(v.m)) inp.frequency = freq(v.m);
      return { v: 1, tab: "bond", calc: "bond-price-from-yield", inputs: inp };
    }
    if (spec.id === "bond-ytm" || spec.id === "bond-ytm-approx") {
      const ds = addYearsVn(v.years, now), inp = { settleMode: "direct", priceType: "clean", ...ds };
      if (pos(v.face)) inp.par = v.face;
      if (num(v.cr) && v.cr >= 0) inp.rate = v.cr;
      if (pos(v.p)) inp.price = v.p;
      if (freq(v.m)) inp.frequency = freq(v.m);
      return { v: 1, tab: "bond", calc: "bond-yield-from-price", inputs: inp };
    }
    if (spec.id === "bond-floating-coupon") {
      const inp = {};
      if (pos(v.face)) inp.par = v.face;
      if (num(v.ref)) inp.refRate = v.ref;
      if (num(v.mg)) inp.spread = v.mg;
      if (freq(v.m)) inp.frequency = freq(v.m);
      return { v: 1, tab: "bond", calc: "bond-floating", inputs: inp };
    }
    if (spec.id === "bond-accrued") {
      const dateOk = s => typeof s === "string" && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s.trim());
      const inp = { settleMode: "direct", issue: dateOk(v.d0) ? v.d0.trim() : "" };
      if (pos(v.face)) inp.par = v.face;
      if (num(v.cr) && v.cr >= 0) inp.rate = v.cr;
      if (freq(v.m)) inp.frequency = freq(v.m);
      if (dateOk(v.d1)) inp.settlement = v.d1.trim();
      if (dateOk(v.d2)) inp.maturity = v.d2.trim();
      return { v: 1, tab: "bond", calc: "bond-price-from-yield", inputs: inp };
    }
    if (spec.id === "bond-duration") {
      const ds = addYearsVn(v.years, now), inp = { settleMode: "direct", ...ds };
      if (pos(v.face)) inp.par = v.face;
      if (num(v.cr) && v.cr >= 0) inp.rate = v.cr;
      if (num(v.y)) inp.yieldRate = v.y;
      if (freq(v.m)) inp.frequency = freq(v.m);
      return { v: 1, tab: "bond", calc: "bond-duration", inputs: inp };
    }
    if (spec.id === "bond-horizon-return") {
      const inp = {};
      if (pos(v.p)) inp.buyDirty = v.p;
      if (num(v.rr)) inp.reinvestRate = v.rr;
      return { v: 1, tab: "bond", calc: "bond-horizon", inputs: inp };
    }
    if (spec.tab === "bond") {
      const inp = {};
      if (pos(v.face)) inp.par = v.face;
      if (num(v.cr) && v.cr >= 0) inp.rate = v.cr;
      if (num(v.y)) inp.yieldRate = v.y;
      if (freq(v.m)) inp.frequency = freq(v.m);
      return { v: 1, tab: "bond", calc: "bond-price-from-yield", inputs: inp };
    }
    if (spec.id === "dv-futures") {
      const inp = { contract: v.mult === 10000 ? "VGB5" : "VN30F", side: v.side === "short" ? "short" : "long" };
      if (pos(v.n)) inp.contracts = v.n;
      if (pos(v.f0)) inp.entryPrice = v.f0;
      if (pos(v.im)) inp.imRate = v.im;
      if (pos(v.f1)) inp.settlePrices = String(v.f1);
      else if (pos(v.f0)) inp.settlePrices = String(v.f0);
      return { v: 1, tab: "deriv", calc: "dv-futures-mtm", inputs: inp };
    }
    if (spec.id === "ps-mtm-margin") {
      const inp = { contract: "VN30F", side: v.side === "short" ? "short" : "long" };
      if (pos(v.n)) inp.contracts = v.n;
      if (pos(v.f0)) inp.entryPrice = v.f0;
      if (Array.isArray(v.prices) && v.prices.length) inp.settlePrices = v.prices.join(", ");
      return { v: 1, tab: "deriv", calc: "dv-futures-mtm", inputs: inp };
    }
    if (spec.id === "ps-margin-usage") {
      const inp = { contract: "VN30F" };
      if (pos(v.assets)) inp.collateral = v.assets;
      if (pos(v.target)) inp.targetUsage = v.target;
      return { v: 1, tab: "deriv", calc: "dv-futures-margin", inputs: inp };
    }
    if (spec.id === "ps-futures-carry") {
      const inp = { contract: "VN30F", timeMode: "days" };
      if (pos(v.t)) inp.days = Math.max(1, Math.round(v.t * 365));
      if (pos(v.s)) inp.spot = v.s;
      if (num(v.r)) inp.rate = v.r;
      if (num(v.q) && v.q >= 0) inp.divYield = v.q;
      return { v: 1, tab: "deriv", calc: "dv-futures-basis-expiry", inputs: inp };
    }
    if (spec.id === "ps-futures-bond") {
      const inp = { contract: "VGB5", timeMode: "days" };
      if (pos(v.t)) inp.days = Math.max(1, Math.round(v.t * 365));
      if (pos(v.p0)) inp.spot = v.p0;
      if (num(v.r)) inp.rate = v.r;
      if (pos(v.cf)) inp.cf = v.cf;
      return { v: 1, tab: "deriv", calc: "dv-futures-basis-expiry", inputs: inp };
    }
    if (spec.id === "dv-cw") {
      const inp = { type: v.type === "put" ? "put" : "call" };
      if (pos(v.s)) inp.underlyingPrice = v.s;
      if (pos(v.k)) inp.strike = v.k;
      if (pos(v.ratio)) inp.ratio = v.ratio;
      if (pos(v.cw)) inp.cwPrice = v.cw;
      return { v: 1, tab: "deriv", calc: "dv-cw-metrics", inputs: inp };
    }
    if (spec.id === "ps-bsm") {
      const inp = { type: "call", ratio: 1, timeMode: "months" };
      if (pos(v.s0)) inp.s0 = v.s0;
      if (pos(v.k)) inp.strike = v.k;
      if (num(v.r)) inp.r = v.r;
      if (pos(v.sigma)) inp.sigma = v.sigma;
      if (pos(v.months)) inp.months = v.months;
      return { v: 1, tab: "deriv", calc: "dv-cw-bsm", inputs: inp };
    }
    if (spec.id === "dv-repo") {
      const inp = { solveMode: v.find === "rate" ? "implied" : "forward", v1Mode: v.find === "leg1" ? "bond" : "direct", termMode: "days", dayBasis: v.basis === 360 ? "2" : "3" };
      if (v.find === "leg1") { if (pos(v.a1)) inp.dirtyPrice = v.a1; if (num(v.hc) && v.hc >= 0) inp.haircut = v.hc; inp.quantity = 1; }
      else { if (pos(v.a1)) inp.v1Direct = v.a1; if (pos(v.a2)) inp.v2Direct = v.a2; }
      if (num(v.r)) inp.repoRate = v.r;
      if (pos(v.days)) inp.days = v.days;
      return { v: 1, tab: "fund", calc: "fn-repo", inputs: inp };
    }
    if (spec.id === "px-limits") {
      const inp = { exch: ["HOSE", "HNX", "UPCOM"].includes(v.exch) ? v.exch : "HOSE", session: v.day === "first" ? "first" : "normal", kind: "stock", orderMethod: "match" };
      if (pos(v.ref)) inp.ref = v.ref;
      return { v: 1, tab: "equity", calc: "eq-price-limits", inputs: inp };
    }
    if (spec.id === "px-ex-rights") {
      const inp = { mode: "rights", exch: "HOSE", roundToTick: "yes" };
      if (pos(v.p)) inp.prevClose = v.p;
      if (num(v.cash) && v.cash >= 0) inp.cashDiv = v.cash;
      if (num(v.s) && v.s >= 0) inp.bonusRatio = v.s;
      if (num(v.r) && v.r >= 0) inp.rightsRatio = v.r;
      if (pos(v.pr)) inp.issuePrice = v.pr;
      return { v: 1, tab: "equity", calc: "eq-ex-rights", inputs: inp };
    }
    if (spec.id === "px-entitlements") {
      const inp = { cashMode: "pct" };
      if (pos(v.q)) inp.quantity = v.q;
      if (pos(v.par)) inp.par = v.par;
      if (num(v.cash) && v.cash >= 0) inp.cashRate = v.cash;
      if (num(v.tax) && v.tax >= 0) inp.taxRate = v.tax;
      if (pos(v.sa) && num(v.sb) && v.sb >= 0) inp.stockRatio = v.sb / v.sa;
      return { v: 1, tab: "equity", calc: "eq-dividend", inputs: inp };
    }
    if (spec.id === "mg-ratio") {
      const inp = { debtMode: "auto" };
      if (pos(v.q)) inp.quantity = v.q;
      if (pos(v.p0)) inp.buyPrice = v.p0;
      if (pos(v.p1)) inp.currentPrice = v.p1;
      if (pos(v.im)) inp.imr = v.im;
      if (pos(v.mm)) inp.mmr = v.mm;
      return { v: 1, tab: "equity", calc: "eq-margin", inputs: inp };
    }
    if (spec.id === "mg-call" || spec.id === "mg-sell-restore") {
      const inp = { debtMode: "manual" };
      if (spec.id === "mg-sell-restore") {
        if (pos(v.q)) inp.quantity = v.q;
        if (pos(v.p)) inp.currentPrice = v.p;
        if (num(v.debt) && v.debt >= 0) inp.debt = v.debt;
        if (num(v.c) && v.c >= 0) inp.cashBalance = v.c;
      } else {
        inp.quantity = 1;
        if (pos(v.mv)) inp.currentPrice = v.mv;
        if (num(v.debt) && v.debt >= 0) inp.debt = v.debt;
      }
      if (pos(v.mm)) inp.mmr = v.mm;
      return { v: 1, tab: "equity", calc: "eq-margin", inputs: inp };
    }
    if (spec.id === "is-nav") {
      const inp = { mode: "from-assets", buyAmount: "" };
      if (pos(v.assets)) inp.totalAssets = v.assets;
      if (num(v.liab) && v.liab >= 0) inp.totalLiabilities = v.liab;
      if (pos(v.units)) inp.totalUnits = v.units;
      if (pos(v.mp)) inp.marketPrice = v.mp;
      return { v: 1, tab: "fund", calc: "fn-nav-buy", inputs: inp };
    }
    if (spec.id === "perf-twr-dietz") {
      const inp = { perfMode: "twr-returns" };
      if (Array.isArray(v.r) && v.r.length) inp.subReturnsText = v.r.join(", ");
      return { v: 1, tab: "fund", calc: "fn-performance", inputs: inp };
    }
    return null;
  }

  async function buildHref(p) {
    const u = new URL("vn-securities-calculator.html", location.href);
    u.searchParams.set("tab", p.tab);
    u.hash = await ShareCodec.encode(p);
    return u.href.length > MAX_URL ? null : u.href;
  }

  // Link stays without href until ShareCodec.encode resolves so an early click never opens an empty calculator.
  async function render(el, spec, vals) {
    if (!el) return;
    const n = ++seq, p = payload(spec, vals);
    if (!p) { el.innerHTML = ""; return; }
    el.innerHTML = `<a class="btn pro-link" target="_blank" rel="noopener" title="${Dom.esc(T("Mở Máy tính chứng khoán chuyên nghiệp với số liệu hiện tại qua link #pako: (không gửi mạng)"))}">${Dom.esc(T("↗ Mở bản nghiệp vụ"))}</a>`;
    const a = el.firstElementChild;
    let url = null;
    try { url = await buildHref(p); } catch (e) { console.error(e); }
    if (n !== seq || !a || !a.isConnected) return;
    a.href = url || `vn-securities-calculator.html?tab=${encodeURIComponent(p.tab)}&calc=${encodeURIComponent(p.calc)}`;
  }

  return { supports, payload, buildHref, render };
})();
