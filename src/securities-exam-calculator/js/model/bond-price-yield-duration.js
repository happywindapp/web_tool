// Plain-vanilla bond math: price, yield (YTM/YTC), Macaulay/modified duration, convexity; m = coupons per year, rates annual.
const Bond = (() => {
  // Whole coupon periods only; a fractional count would silently change the bond.
  const periods = (years, m) => { const n = Math.round(years * m); if (Math.abs(n - years * m) > 1e-9 || n < 1) throw new RangeError("periods"); return n; };

  function price(face, cRate, y, years, m, redeem = face) {
    const n = periods(years, m), c = face * cRate / m, r = y / m;
    const pvC = Fin.annuityPV(c, r, n), pvF = redeem / (1 + r) ** n;
    return { n, c, r, pvC, pvF, p: pvC + pvF };
  }

  // Annual yield quoted as per-period rate × m (bond-equivalent convention used in the course).
  function yieldOf(p, face, cRate, years, m, redeem = face) {
    const n = periods(years, m), c = face * cRate / m;
    const r = Fin.solve(x => Fin.annuityPV(c, x, n) + redeem / (1 + x) ** n - p, -0.5, 1);
    return r == null ? null : { n, c, r, y: r * m, eff: (1 + r) ** m - 1 };
  }

  // D in years, MD = D / (1 + y/m), K (years²) for ΔP/P ≈ −MD·Δy + ½·K·Δy².
  function duration(face, cRate, y, years, m) {
    const n = periods(years, m), c = face * cRate / m, r = y / m, rows = [];
    let p = 0, wt = 0, cv = 0;
    for (let t = 1; t <= n; t++) {
      const cf = c + (t === n ? face : 0), pv = cf / (1 + r) ** t;
      rows.push({ t, cf, pv });
      p += pv; wt += t * pv; cv += t * (t + 1) * pv;
    }
    const mac = wt / p / m;
    return { n, c, r, rows, p, mac, mod: mac / (1 + r), conv: cv / (p * (1 + r) ** 2) / (m * m) };
  }

  return { periods, price, yieldOf, duration };
})();
