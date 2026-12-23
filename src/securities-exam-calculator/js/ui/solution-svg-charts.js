// Lightweight inline SVG diagrams for visual exam exercises (option payoff, binomial tree, bond convexity, cash-flow timeline, call-auction supply/demand).
const SolChart = (() => {
  const esc = s => Dom.esc(String(s ?? ""));
  const W = 520, H = 210, P = { l: 56, r: 22, t: 22, b: 32 };
  const svgWrap = (title, body, h = H) => {
    const d = document.createElement("div");
    d.className = "sol-chart";
    d.innerHTML = `<div class="sol-chart-h">${esc(title)}</div><svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(title)}">${body}</svg>`;
    return d;
  };
  const scale = (v, a, b, x0, x1) => b === a ? (x0 + x1) / 2 : x0 + (v - a) / (b - a) * (x1 - x0);
  const shortNum = n => {
    const a = Math.abs(n);
    if (a >= 1e9) return Num.fmt(n / 1e9, 2) + "B";
    if (a >= 1e6) return Num.fmt(n / 1e6, 2) + "M";
    if (a >= 1e4) return Num.fmt(n / 1e3, 1) + "k";
    return Num.fmt(n, 2);
  };

  function optionPayoff(specId, v) {
    const pf = (t, s, k) => Math.max(t === "call" ? s - k : k - s, 0);
    let legs, spot = v.st ?? v.s ?? v.k1 ?? v.k;
    if (specId === "dv-option") {
      const q = (v.pos === "long" ? 1 : -1) * (v.q || 1);
      legs = [[v.type, q, v.k, v.prem]];
    } else {
      const map = {
        covered: [["stock", 1, 0, v.s0], ["call", -1, v.k1, v.p1]],
        protective: [["stock", 1, 0, v.s0], ["put", 1, v.k1, v.p1]],
        bull: [["call", 1, v.k1, v.p1], ["call", -1, v.k2, v.p2]],
        bear: [["put", 1, v.k2, v.p2], ["put", -1, v.k1, v.p1]],
        straddle: [["call", 1, v.k1, v.p1], ["put", 1, v.k1, v.p2]],
        strangle: [["put", 1, v.k1, v.p1], ["call", 1, v.k2, v.p2]],
      };
      legs = map[v.kind];
    }
    if (!legs) return null;
    const pl = x => legs.reduce((a, [t, q, k, c]) => a + q * ((t === "stock" ? x : pf(t, x, k)) - c), 0);
    const ks = legs.map(l => l[2]).filter(x => x > 0);
    const ref = ks.length ? Math.max(...ks) : (spot || 100);
    const lo = Math.max(0, Math.min(...ks, spot || ref) * 0.7), hi = Math.max(...ks, spot || ref) * 1.3;
    const xs = [...new Set([lo, hi, ...ks.filter(k => k >= lo && k <= hi), ...(spot >= lo && spot <= hi ? [spot] : [])])].sort((a, b) => a - b);
    const dense = [];
    for (let i = 0; i <= 40; i++) dense.push(lo + (hi - lo) * i / 40);
    const allX = [...new Set([...xs, ...dense])].sort((a, b) => a - b);
    const ys = allX.map(pl);
    const yMin = Math.min(0, ...ys), yMax = Math.max(0, ...ys), pad = (yMax - yMin) * 0.14 || 1;
    const ya = yMin - pad, yb = yMax + pad;
    const sx = x => scale(x, lo, hi, P.l, W - P.r), sy = y => scale(y, yb, ya, P.t, H - P.b);
    const y0 = sy(0);
    const pts = allX.map((x, i) => `${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join(" ");
    const posArea = `${sx(allX[0]).toFixed(1)},${y0.toFixed(1)} ` + allX.map((x, i) => `${sx(x).toFixed(1)},${sy(Math.max(0, ys[i])).toFixed(1)}`).join(" ") + ` ${sx(allX[allX.length - 1]).toFixed(1)},${y0.toFixed(1)}`;
    const negArea = `${sx(allX[0]).toFixed(1)},${y0.toFixed(1)} ` + allX.map((x, i) => `${sx(x).toFixed(1)},${sy(Math.min(0, ys[i])).toFixed(1)}`).join(" ") + ` ${sx(allX[allX.length - 1]).toFixed(1)},${y0.toFixed(1)}`;
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/>`;
    g += `<line class="zero" x1="${P.l}" y1="${y0.toFixed(1)}" x2="${W - P.r}" y2="${y0.toFixed(1)}"/>`;
    g += `<polygon class="area-pos" points="${posArea}"/><polygon class="area-neg" points="${negArea}"/>`;
    g += `<polyline class="line-main" points="${pts}"/>`;
    for (const k of [...new Set(ks)]) {
      const kx = sx(k);
      g += `<line class="tick" x1="${kx.toFixed(1)}" y1="${P.t}" x2="${kx.toFixed(1)}" y2="${H - P.b}"/>`;
      g += `<text class="lbl" x="${kx.toFixed(1)}" y="${H - 10}" text-anchor="middle">K=${shortNum(k)}</text>`;
    }
    if (Number.isFinite(spot) && spot >= lo && spot <= hi) {
      const cx = sx(spot), cy = sy(pl(spot));
      g += `<circle class="dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5"/>`;
      g += `<text class="lbl strong" x="${Math.min(W - 55, Math.max(P.l + 30, cx)).toFixed(1)}" y="${Math.max(P.t + 12, cy - 8).toFixed(1)}" text-anchor="middle">ST=${shortNum(spot)} (${shortNum(pl(spot))})</text>`;
    }
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${shortNum(yMax)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${(y0 + 4).toFixed(1)}" text-anchor="end">0</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${H - P.b}" text-anchor="end">${shortNum(yMin)}</text>`;
    return svgWrap(T("Đồ thị lãi / lỗ (Payoff) theo giá đáo hạn ST"), g);
  }

  function binomialTree(v, res) {
    const n = Number(v.n) === 2 ? 2 : 1, u = v.su / v.s, d = v.sd / v.s;
    const pf = x => Math.max(v.type === "call" ? x - v.k : v.k - x, 0);
    const f0 = res.results[0] && res.results[0].v, pi = res.results[1] && res.results[1].v;
    if (!Number.isFinite(f0) || !Number.isFinite(pi)) return null;
    const h = n === 2 ? 220 : 165;
    const node = (x, y, sVal, fVal, tag) =>
      `<rect class="tree-box" x="${x - 54}" y="${y - 20}" width="108" height="40" rx="6"/>` +
      `<text class="lbl strong" x="${x}" y="${y - 4}" text-anchor="middle">${esc(tag)}: ${shortNum(sVal)}</text>` +
      `<text class="lbl" x="${x}" y="${y + 12}" text-anchor="middle">f = ${shortNum(fVal)}</text>`;
    const edge = (x1, y1, x2, y2, lab) =>
      `<line class="tree-edge" x1="${x1 + 54}" y1="${y1}" x2="${x2 - 54}" y2="${y2}"/>` +
      (lab ? `<text class="lbl" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 5}" text-anchor="middle">${esc(lab)}</text>` : "");
    let g = "";
    if (n === 1) {
      g += edge(110, 82, 370, 42, `π=${Num.fmt(pi, 3)}`);
      g += edge(110, 82, 370, 122, `1−π=${Num.fmt(1 - pi, 3)}`);
      g += node(110, 82, v.s, f0, "S0");
      g += node(370, 42, v.su, pf(v.su), "Su");
      g += node(370, 122, v.sd, pf(v.sd), "Sd");
    } else {
      const df = Math.exp(-v.r * v.dt / 12);
      const suu = v.s * u * u, sud = v.s * u * d, sdd = v.s * d * d;
      const fuu = pf(suu), fud = pf(sud), fdd = pf(sdd);
      const fu = df * (pi * fuu + (1 - pi) * fud), fd = df * (pi * fud + (1 - pi) * fdd);
      g += edge(76, 110, 250, 62, `π=${Num.fmt(pi, 2)}`);
      g += edge(76, 110, 250, 158, `1−π`);
      g += edge(250, 62, 434, 34, "") + edge(250, 62, 434, 110, "");
      g += edge(250, 158, 434, 110, "") + edge(250, 158, 434, 186, "");
      g += node(76, 110, v.s, f0, "S0");
      g += node(250, 62, v.su, fu, "Su") + node(250, 158, v.sd, fd, "Sd");
      g += node(434, 34, suu, fuu, "Suu") + node(434, 110, sud, fud, "Sud") + node(434, 186, sdd, fdd, "Sdd");
    }
    return svgWrap(T("Sơ đồ cây nhị thức ({n} giai đoạn)", { n }), g, h);
  }

  function bondCurve(v, res, isYtm) {
    const m = +v.m || 1, y0 = isYtm ? (res.results[0] && res.results[0].v) : v.y;
    if (!Number.isFinite(y0) || !(v.face > 0) || !(v.years > 0)) return null;
    let p0, md;
    try {
      const b0 = Bond.price(v.face, v.cr, y0, v.years, m);
      p0 = b0.p;
      md = Bond.duration(v.face, v.cr, y0, v.years, m).mod;
    } catch { return null; }
    const yLo = Math.max(0.002, y0 - 0.05), yHi = y0 + 0.05, pts = [];
    for (let i = 0; i <= 24; i++) {
      const y = yLo + (yHi - yLo) * i / 24;
      pts.push([y, Bond.price(v.face, v.cr, y, v.years, m).p]);
    }
    const ps = pts.map(x => x[1]), pMin = Math.min(...ps), pMax = Math.max(...ps), pad = (pMax - pMin) * 0.1 || 1;
    const sx = y => scale(y, yLo, yHi, P.l, W - P.r), sy = p => scale(p, pMax + pad, pMin - pad, P.t, H - P.b);
    const tan = y => p0 * (1 - md * (y - y0));
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="ax" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
    g += `<line class="line-tan" x1="${sx(yLo).toFixed(1)}" y1="${sy(tan(yLo)).toFixed(1)}" x2="${sx(yHi).toFixed(1)}" y2="${sy(tan(yHi)).toFixed(1)}"/>`;
    g += `<polyline class="line-main" points="${pts.map(([y, p]) => `${sx(y).toFixed(1)},${sy(p).toFixed(1)}`).join(" ")}"/>`;
    g += `<circle class="dot" cx="${sx(y0).toFixed(1)}" cy="${sy(p0).toFixed(1)}" r="4.5"/>`;
    g += `<text class="lbl strong" x="${sx(y0).toFixed(1)}" y="${Math.max(P.t + 12, sy(p0) - 9).toFixed(1)}" text-anchor="middle">y=${Num.pct(y0, 2)} → P=${shortNum(p0)}</text>`;
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">${Num.pct(yLo, 1)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">${Num.pct(yHi, 1)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${shortNum(pMax)}</text><text class="lbl" x="${P.l - 6}" y="${H - P.b}" text-anchor="end">${shortNum(pMin)}</text>`;
    g += `<text class="lbl" x="${W - P.r}" y="${P.t + 10}" text-anchor="end">${esc(T("Đường liền: giá thực · Nét đứt: tiếp tuyến Duration"))}</text>`;
    return svgWrap(T("Đường cong Giá – Lợi suất trái phiếu (Convexity vs Duration)"), g);
  }

  function cashflowTimeline(cfs) {
    if (!Array.isArray(cfs) || cfs.length < 2 || cfs.length > 25) return null;
    const maxAbs = Math.max(...cfs.map(Math.abs)) || 1, mid = 95, maxH = 60, h = 190;
    const step = (W - P.l - P.r) / Math.max(cfs.length - 1, 1);
    let g = `<line class="zero" x1="${P.l - 10}" y1="${mid}" x2="${W - P.r + 10}" y2="${mid}"/>`;
    const bw = Math.min(24, step * 0.45);
    cfs.forEach((c, i) => {
      const x = P.l + i * step, bh = Math.abs(c) / maxAbs * maxH, y = c >= 0 ? mid - bh : mid;
      g += `<rect class="${c >= 0 ? "bar-pos" : "bar-neg"}" x="${(x - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="2"/>`;
      g += `<text class="lbl" x="${x.toFixed(1)}" y="${c >= 0 ? (y - 5).toFixed(1) : (y + bh + 12).toFixed(1)}" text-anchor="middle">${shortNum(c)}</text>`;
      g += `<text class="lbl" x="${x.toFixed(1)}" y="${h - 8}" text-anchor="middle">t=${i}</text>`;
    });
    return svgWrap(T("Trục thời gian dòng tiền (CF theo kỳ)"), g, h);
  }

  function callAuctionChart(table, matchPrice, unit) {
    if (!table || table.length < 2) return null;
    const sorted = [...table].sort((a, b) => a.p - b.p);
    const maxV = Math.max(...sorted.map(x => Math.max(x.cb, x.cs))) || 1;
    const pMin = sorted[0].p, pMax = sorted[sorted.length - 1].p;
    const sx = p => scale(p, pMin, pMax, P.l, W - P.r), sy = v => scale(v, maxV * 1.1, 0, P.t, H - P.b);
    const buyPts = sorted.map(x => `${sx(x.p).toFixed(1)},${sy(x.cb).toFixed(1)}`).join(" ");
    const sellPts = sorted.map(x => `${sx(x.p).toFixed(1)},${sy(x.cs).toFixed(1)}`).join(" ");
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="ax" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
    g += `<polyline class="line-buy" points="${buyPts}"/><polyline class="line-sell" points="${sellPts}"/>`;
    if (matchPrice != null) {
      const row = sorted.find(x => x.p === matchPrice);
      if (row) {
        const mx = sx(matchPrice), my = sy(row.match);
        g += `<line class="tick" x1="${mx.toFixed(1)}" y1="${P.t}" x2="${mx.toFixed(1)}" y2="${H - P.b}"/>`;
        g += `<circle class="dot" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="4.5"/>`;
        g += `<text class="lbl strong" x="${Math.min(W - 60, Math.max(P.l + 45, mx)).toFixed(1)}" y="${Math.max(P.t + 12, my - 8).toFixed(1)}" text-anchor="middle">${Num.fmt(matchPrice / unit, 4)} (${shortNum(row.match)})</text>`;
      }
    }
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">${Num.fmt(pMin / unit, 4)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">${Num.fmt(pMax / unit, 4)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${shortNum(maxV)}</text>`;
    g += `<text class="lbl" x="${W - P.r}" y="${P.t + 10}" text-anchor="end">${esc(T("Xanh: Mua cộng dồn · Đỏ: Bán cộng dồn"))}</text>`;
    return svgWrap(T("Biểu đồ cung – cầu cộng dồn (ATO / ATC)"), g);
  }

  function render(spec, vals, res) {
    if (!spec || !res || res.errors.length) return null;
    if (spec.id === "ps-option-strategy" || spec.id === "dv-option") return optionPayoff(spec.id, vals);
    if (spec.id === "ps-binomial") return binomialTree(vals, res);
    if (spec.id === "bond-price" || spec.id === "bond-duration") return bondCurve(vals, res, false);
    if (spec.id === "bond-ytm") return bondCurve(vals, res, true);
    if (spec.id === "tvm-npv-irr" || spec.id === "adv-payback-bc") return cashflowTimeline(vals.cfs);
    return null;
  }

  return { render, callAuctionChart };
})();
