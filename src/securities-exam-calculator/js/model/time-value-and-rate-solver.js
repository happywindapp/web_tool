// Time value of money primitives + a bracketing root finder for IRR / YTM / YTC (rates per period, fractions not %).
const Fin = (() => {
  const pv = (fv, r, n) => fv / (1 + r) ** n;
  const fv = (pv0, r, n) => pv0 * (1 + r) ** n;
  const annuityPV = (c, r, n) => (r === 0 ? c * n : c * (1 - (1 + r) ** -n) / r);
  const annuityFV = (c, r, n) => (r === 0 ? c * n : c * ((1 + r) ** n - 1) / r);
  const npv = (r, cfs) => cfs.reduce((s, cf, t) => s + cf / (1 + r) ** t, 0);

  // Root of f on (lo, hi) by bisection after widening; null when no sign change (no real solution).
  function solve(f, lo = -0.99, hi = 1) {
    let flo = f(lo), fhi = f(hi);
    if (flo === 0) return lo;
    if (!(flo * fhi <= 0)) {
      // Scan for the first sign change (handles several roots, e.g. IRR of non-conventional cash flows), then widen upward.
      const step = (hi - lo) / 400, start = lo;
      let a = lo, fa = flo, found = false;
      for (let k = 1; k <= 400 && !found; k++) { const x = start + k * step, fx = f(x); if (fa * fx <= 0) { lo = a; flo = fa; hi = x; fhi = fx; found = true; } else { a = x; fa = fx; } }
      for (let i = 0; i < 60 && !found; i++) { lo = hi; flo = fhi; hi = hi * 2 + 1; fhi = f(hi); found = flo * fhi <= 0; }
    }
    if (!(flo * fhi <= 0)) return null;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (Math.abs(fm) < 1e-12 || hi - lo < 1e-14) return mid;
      if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2;
  }
  // cfs[0] is the outlay at t=0 (negative); rate per period.
  const irr = cfs => solve(r => npv(r, cfs), -0.9999, 1);

  return { pv, fv, annuityPV, annuityFV, npv, solve, irr };
})();
