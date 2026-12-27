// Lightweight inline SVG diagrams for visual exam exercises (options/CW, binomial tree, bond convexity, cash-flow timeline, call-auction, efficient frontier/CAL, SML, EBIT-EPS, normal/VaR, NPV crossover, margin call, sensitivity curve).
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
  const clampX = x => Math.min(W - 60, Math.max(P.l + 42, x));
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
    } else if (specId === "dv-cw") {
      const r = v.ratio > 0 ? v.ratio : 1, q = v.q > 0 ? v.q : 1;
      legs = [[v.type, q / r, v.k, v.cw * r]];
      spot = v.s;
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
    const dense = [];
    for (let i = 0; i <= 40; i++) dense.push(lo + (hi - lo) * i / 40);
    const allX = [...new Set([lo, hi, ...ks.filter(k => k >= lo && k <= hi), ...(spot >= lo && spot <= hi ? [spot] : []), ...dense])].sort((a, b) => a - b);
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
      g += `<text class="lbl strong" x="${clampX(cx).toFixed(1)}" y="${Math.max(P.t + 12, cy - 8).toFixed(1)}" text-anchor="middle">ST=${shortNum(spot)} (${shortNum(pl(spot))})</text>`;
    }
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${shortNum(yMax)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${(y0 + 4).toFixed(1)}" text-anchor="end">0</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${H - P.b}" text-anchor="end">${shortNum(yMin)}</text>`;
    return svgWrap(specId === "dv-cw" ? T("Đồ thị lãi / lỗ chứng quyền (CW) theo giá cổ phiếu cơ sở") : T("Đồ thị lãi / lỗ (Payoff) theo giá đáo hạn ST"), g);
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
      p0 = Bond.price(v.face, v.cr, y0, v.years, m).p;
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
    g += `<text class="lbl strong" x="${clampX(sx(y0)).toFixed(1)}" y="${Math.max(P.t + 12, sy(p0) - 9).toFixed(1)}" text-anchor="middle">y=${Num.pct(y0, 2)} → P=${shortNum(p0)}</text>`;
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

  // 1) Efficient Frontier (2 assets) or CAL/CML line.
  function frontierChart(specId, v, res) {
    if (specId === "risk-cml-cal" || specId === "risk-utility-cal") {
      const rf = v.rf, e = v.e, sd = v.sd;
      if (!(sd > 0)) return null;
      const wStar = specId === "risk-utility-cal" ? res.results[0].v : res.results[3].v;
      const sStar = Math.abs(wStar) * sd, eStar = rf + wStar * (e - rf);
      const sMax = Math.max(sd, sStar, 0.05) * 1.25;
      const eTop = Math.max(rf, e, eStar, rf + sMax * (e - rf) / sd), eBot = Math.min(rf, e, eStar, 0);
      const pad = (eTop - eBot) * 0.14 || 0.02;
      const sx = x => scale(x, 0, sMax, P.l, W - P.r), sy = y => scale(y, eTop + pad, eBot - pad, P.t, H - P.b);
      let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="ax" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
      g += `<line class="line-main" x1="${sx(0).toFixed(1)}" y1="${sy(rf).toFixed(1)}" x2="${sx(sMax).toFixed(1)}" y2="${sy(rf + (e - rf) * (sMax / sd)).toFixed(1)}"/>`;
      g += `<circle class="dot-alt" cx="${sx(sd).toFixed(1)}" cy="${sy(e).toFixed(1)}" r="4"/>`;
      g += `<text class="lbl" x="${clampX(sx(sd)).toFixed(1)}" y="${(sy(e) + 14).toFixed(1)}" text-anchor="middle">P (${Num.pct(sd, 1)}, ${Num.pct(e, 1)})</text>`;
      if (Number.isFinite(sStar) && sStar >= 0 && sStar <= sMax) {
        g += `<circle class="dot" cx="${sx(sStar).toFixed(1)}" cy="${sy(eStar).toFixed(1)}" r="4.8"/>`;
        g += `<text class="lbl strong" x="${clampX(sx(sStar)).toFixed(1)}" y="${Math.max(P.t + 12, sy(eStar) - 8).toFixed(1)}" text-anchor="middle">C* (w=${Num.pct(wStar, 1)})</text>`;
      }
      g += `<text class="lbl" x="${P.l - 6}" y="${(sy(rf) + 4).toFixed(1)}" text-anchor="end">Rf=${Num.pct(rf, 1)}</text>`;
      g += `<text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">σ = ${Num.pct(sMax, 1)}</text>`;
      return svgWrap(T("Đường phân bổ vốn CAL / CML (Rủi ro σ – Lợi suất E(R))"), g);
    }
    const sa = v.sa, sb = v.sb;
    if (!(sa > 0 && sb > 0)) return null;
    const cov = specId === "risk-two-asset-weights" ? v.cov : v.rho * sa * sb;
    const hasE = Number.isFinite(v.ea) && Number.isFinite(v.eb) && v.ea !== v.eb;
    const ea = hasE ? v.ea : 0.12, eb = hasE ? v.eb : 0.08;
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const w = i / 40;
      const vr = Math.max(0, w * w * sa * sa + (1 - w) * (1 - w) * sb * sb + 2 * w * (1 - w) * cov);
      pts.push([Math.sqrt(vr), w * ea + (1 - w) * eb, w]);
    }
    const minPt = pts.reduce((a, b) => (b[0] < a[0] ? b : a));
    const curW = specId === "risk-two-asset-weights" ? res.results[0].v : v.w;
    const curS = Math.sqrt(Math.max(0, curW * curW * sa * sa + (1 - curW) * (1 - curW) * sb * sb + 2 * curW * (1 - curW) * cov));
    const curE = curW * ea + (1 - curW) * eb;
    const sMin = Math.max(0, Math.min(...pts.map(p => p[0]), curS) * 0.85), sMax = Math.max(...pts.map(p => p[0]), curS) * 1.12;
    const eMin = Math.min(...pts.map(p => p[1]), curE), eMax = Math.max(...pts.map(p => p[1]), curE), pad = (eMax - eMin) * 0.18 || 0.01;
    const sx = x => scale(x, sMin, sMax, P.l, W - P.r), sy = y => scale(y, eMax + pad, eMin - pad, P.t, H - P.b);
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="ax" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
    g += `<polyline class="line-main" points="${pts.map(p => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ")}"/>`;
    g += `<circle class="dot-alt" cx="${sx(minPt[0]).toFixed(1)}" cy="${sy(minPt[1]).toFixed(1)}" r="4"/>`;
    g += `<text class="lbl" x="${clampX(sx(minPt[0])).toFixed(1)}" y="${(sy(minPt[1]) + 14).toFixed(1)}" text-anchor="middle">MVP σ=${Num.pct(minPt[0], 1)}</text>`;
    if (Number.isFinite(curS)) {
      g += `<circle class="dot" cx="${sx(curS).toFixed(1)}" cy="${sy(curE).toFixed(1)}" r="4.8"/>`;
      g += `<text class="lbl strong" x="${clampX(sx(curS)).toFixed(1)}" y="${Math.max(P.t + 12, sy(curE) - 8).toFixed(1)}" text-anchor="middle">wA=${Num.pct(curW, 1)} (σ=${Num.pct(curS, 1)})</text>`;
    }
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">σ=${Num.pct(sMin, 1)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">σ=${Num.pct(sMax, 1)}</text>`;
    if (hasE) {
      g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${Num.pct(eMax, 1)}</text><text class="lbl" x="${P.l - 6}" y="${H - P.b}" text-anchor="end">${Num.pct(eMin, 1)}</text>`;
    }
    return svgWrap(T("Đường cong danh mục 2 tài sản & điểm phương sai nhỏ nhất (MVP)"), g);
  }

  // 2) CAPM Security Market Line (SML).
  function smlChart(specId, v, res) {
    const rf = v.rf;
    let beta, rm, actualEr = NaN;
    if (specId === "capm-beta") { beta = res.results[0].v; rm = v.rm; }
    else {
      beta = v.beta;
      rm = v.mk === "mrp" ? rf + v.mv : v.mv;
      if (specId === "capm" && Number.isFinite(v.er)) actualEr = v.er;
    }
    if (!Number.isFinite(beta) || !Number.isFinite(rm)) return null;
    const req = rf + beta * (rm - rf);
    const bMin = Math.min(0, beta - 0.3), bMax = Math.max(1.5, beta + 0.5);
    const rAt = b => rf + b * (rm - rf);
    const ys = [rAt(bMin), rAt(bMax), req, ...(Number.isFinite(actualEr) ? [actualEr] : [])];
    const yMin = Math.min(...ys), yMax = Math.max(...ys), pad = (yMax - yMin) * 0.16 || 0.02;
    const sx = x => scale(x, bMin, bMax, P.l, W - P.r), sy = y => scale(y, yMax + pad, yMin - pad, P.t, H - P.b);
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="ax" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
    g += `<line class="line-main" x1="${sx(bMin).toFixed(1)}" y1="${sy(rAt(bMin)).toFixed(1)}" x2="${sx(bMax).toFixed(1)}" y2="${sy(rAt(bMax)).toFixed(1)}"/>`;
    g += `<circle class="dot-alt" cx="${sx(1).toFixed(1)}" cy="${sy(rm).toFixed(1)}" r="3.8"/>`;
    g += `<text class="lbl" x="${sx(1).toFixed(1)}" y="${(sy(rm) + 14).toFixed(1)}" text-anchor="middle">M (β=1, ${Num.pct(rm, 1)})</text>`;
    g += `<circle class="dot" cx="${sx(beta).toFixed(1)}" cy="${sy(req).toFixed(1)}" r="4.8"/>`;
    g += `<text class="lbl strong" x="${clampX(sx(beta)).toFixed(1)}" y="${Math.max(P.t + 12, sy(req) - 8).toFixed(1)}" text-anchor="middle">β=${Num.fmt(beta, 2)} → r=${Num.pct(req, 2)}</text>`;
    if (Number.isFinite(actualEr)) {
      g += `<line class="tick" x1="${sx(beta).toFixed(1)}" y1="${sy(req).toFixed(1)}" x2="${sx(beta).toFixed(1)}" y2="${sy(actualEr).toFixed(1)}"/>`;
      g += `<circle class="${actualEr >= req ? "dot-good" : "dot-bad"}" cx="${sx(beta).toFixed(1)}" cy="${sy(actualEr).toFixed(1)}" r="4.5"/>`;
      g += `<text class="lbl" x="${clampX(sx(beta) + 10).toFixed(1)}" y="${(sy(actualEr) - 6).toFixed(1)}">E(R)=${Num.pct(actualEr, 1)} (α=${Num.pct(actualEr - req, 2)})</text>`;
    }
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">β=${Num.fmt(bMin, 1)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">β=${Num.fmt(bMax, 1)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${Num.pct(yMax, 1)}</text><text class="lbl" x="${P.l - 6}" y="${H - P.b}" text-anchor="end">${Num.pct(yMin, 1)}</text>`;
    return svgWrap(T("Đường thị trường chứng khoán SML (CAPM)"), g);
  }

  // 3) EBIT-EPS Indifference chart.
  function ebitEpsChart(v, res) {
    const star = res.results[0] && res.results[0].v;
    if (!Number.isFinite(star)) return null;
    const xLo = Math.min(0, star * 0.3, v.ebit * 0.4), xHi = Math.max(star * 1.8, v.ebit * 1.35, 10);
    const eps1 = e => (e - v.i1) * (1 - v.t) / v.n1, eps2 = e => (e - v.i2) * (1 - v.t) / v.n2;
    const ys = [eps1(xLo), eps1(xHi), eps2(xLo), eps2(xHi), 0];
    const yMin = Math.min(...ys), yMax = Math.max(...ys), pad = (yMax - yMin) * 0.12 || 1;
    const sx = x => scale(x, xLo, xHi, P.l, W - P.r), sy = y => scale(y, yMax + pad, yMin - pad, P.t, H - P.b);
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="zero" x1="${P.l}" y1="${sy(0).toFixed(1)}" x2="${W - P.r}" y2="${sy(0).toFixed(1)}"/>`;
    g += `<line class="line-buy" x1="${sx(xLo).toFixed(1)}" y1="${sy(eps1(xLo)).toFixed(1)}" x2="${sx(xHi).toFixed(1)}" y2="${sy(eps1(xHi)).toFixed(1)}"/>`;
    g += `<line class="line-sell" x1="${sx(xLo).toFixed(1)}" y1="${sy(eps2(xLo)).toFixed(1)}" x2="${sx(xHi).toFixed(1)}" y2="${sy(eps2(xHi)).toFixed(1)}"/>`;
    g += `<line class="tick" x1="${sx(star).toFixed(1)}" y1="${P.t}" x2="${sx(star).toFixed(1)}" y2="${H - P.b}"/>`;
    g += `<circle class="dot" cx="${sx(star).toFixed(1)}" cy="${sy(eps1(star)).toFixed(1)}" r="4.8"/>`;
    g += `<text class="lbl strong" x="${clampX(sx(star)).toFixed(1)}" y="${Math.max(P.t + 12, sy(eps1(star)) - 9).toFixed(1)}" text-anchor="middle">EBIT*=${shortNum(star)}</text>`;
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">${shortNum(xLo)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">EBIT=${shortNum(xHi)}</text>`;
    g += `<text class="lbl" x="${W - P.r}" y="${P.t + 10}" text-anchor="end">${esc(T("Xanh: Phương án 1 · Đỏ: Phương án 2"))}</text>`;
    return svgWrap(T("Đồ thị điểm bàng quan EPS – EBIT"), g);
  }

  // 4) Normal Distribution bell curve for VaR / Confidence interval.
  function normalChart(specId, v, res) {
    const z = Number(specId === "risk-var" ? v.conf : v.z);
    if (!(z > 0)) return null;
    const lo = -3.6, hi = 3.6, pdf = x => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
    const sx = x => scale(x, lo, hi, P.l, W - P.r), sy = y => scale(y, 0.44, 0, P.t, H - P.b);
    const curve = [];
    for (let i = 0; i <= 72; i++) { const x = lo + (hi - lo) * i / 72; curve.push([x, pdf(x)]); }
    const shade = (a, b, cls) => {
      const sub = curve.filter(p => p[0] >= a && p[0] <= b);
      if (sub.length < 2) return "";
      const poly = `${sx(a).toFixed(1)},${sy(0).toFixed(1)} ` + sub.map(p => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ") + ` ${sx(b).toFixed(1)},${sy(0).toFixed(1)}`;
      return `<polygon class="${cls}" points="${poly}"/>`;
    };
    let g = `<line class="ax" x1="${P.l}" y1="${sy(0).toFixed(1)}" x2="${W - P.r}" y2="${sy(0).toFixed(1)}"/>`;
    if (specId === "risk-var") {
      g += shade(lo, -z, "area-neg");
      g += `<line class="tick" x1="${sx(-z).toFixed(1)}" y1="${P.t}" x2="${sx(-z).toFixed(1)}" y2="${sy(0).toFixed(1)}"/>`;
      const varV = res.results[1] ? res.results[1].v : res.results[0].v;
      g += `<text class="lbl strong" x="${clampX(sx(-z)).toFixed(1)}" y="${P.t + 12}" text-anchor="middle">−z=${Num.fmt(-z, 3)} (VaR=${shortNum(varV)})</text>`;
    } else {
      g += shade(-z, z, "area-pos");
      g += `<line class="tick" x1="${sx(-z).toFixed(1)}" y1="${P.t}" x2="${sx(-z).toFixed(1)}" y2="${sy(0).toFixed(1)}"/>`;
      g += `<line class="tick" x1="${sx(z).toFixed(1)}" y1="${P.t}" x2="${sx(z).toFixed(1)}" y2="${sy(0).toFixed(1)}"/>`;
      g += `<text class="lbl strong" x="${sx(-z).toFixed(1)}" y="${H - 10}" text-anchor="middle">${Num.pct(res.results[0].v, 1)}</text>`;
      g += `<text class="lbl strong" x="${sx(z).toFixed(1)}" y="${H - 10}" text-anchor="middle">${Num.pct(res.results[1].v, 1)}</text>`;
    }
    g += `<polyline class="line-main" points="${curve.map(p => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ")}"/>`;
    g += `<text class="lbl" x="${sx(0).toFixed(1)}" y="${H - 10}" text-anchor="middle">${specId === "risk-var" ? "0" : "μ=" + Num.pct(v.mu, 1)}</text>`;
    return svgWrap(specId === "risk-var" ? T("Phân phối chuẩn & đuôi tổn thất VaR") : T("Phân phối chuẩn & khoảng tin cậy μ ± z·σ"), g);
  }

  // 5) NPV Profile comparison & Fisher crossover r*.
  function npvCrossoverChart(v, res) {
    const a = v.a, b = v.b;
    if (!Array.isArray(a) || !Array.isArray(b)) return null;
    const rStar = res.results[4] && res.results[4].text == null ? res.results[4].v : NaN;
    const rHi = Math.max(0.25, v.k * 1.8, Number.isFinite(rStar) && rStar > 0 ? rStar * 1.7 : 0.25);
    const ptsA = [], ptsB = [];
    for (let i = 0; i <= 30; i++) {
      const r = rHi * i / 30;
      ptsA.push([r, Fin.npv(r, a)]);
      ptsB.push([r, Fin.npv(r, b)]);
    }
    const ys = [...ptsA.map(p => p[1]), ...ptsB.map(p => p[1]), 0];
    const yMin = Math.min(...ys), yMax = Math.max(...ys), pad = (yMax - yMin) * 0.12 || 1;
    const sx = x => scale(x, 0, rHi, P.l, W - P.r), sy = y => scale(y, yMax + pad, yMin - pad, P.t, H - P.b);
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="zero" x1="${P.l}" y1="${sy(0).toFixed(1)}" x2="${W - P.r}" y2="${sy(0).toFixed(1)}"/>`;
    g += `<polyline class="line-buy" points="${ptsA.map(p => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ")}"/>`;
    g += `<polyline class="line-sell" points="${ptsB.map(p => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ")}"/>`;
    g += `<line class="line-tan" x1="${sx(v.k).toFixed(1)}" y1="${P.t}" x2="${sx(v.k).toFixed(1)}" y2="${H - P.b}"/>`;
    if (Number.isFinite(rStar) && rStar >= 0 && rStar <= rHi) {
      const ny = Fin.npv(rStar, a);
      g += `<circle class="dot" cx="${sx(rStar).toFixed(1)}" cy="${sy(ny).toFixed(1)}" r="4.8"/>`;
      g += `<text class="lbl strong" x="${clampX(sx(rStar)).toFixed(1)}" y="${Math.max(P.t + 12, sy(ny) - 8).toFixed(1)}" text-anchor="middle">r*=${Num.pct(rStar, 2)}</text>`;
    }
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">0%</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">${Num.pct(rHi, 1)}</text>`;
    g += `<text class="lbl" x="${W - P.r}" y="${P.t + 10}" text-anchor="end">${esc(T("Xanh: Dự án A · Đỏ: Dự án B · Đứt: MARR"))}</text>`;
    return svgWrap(T("Đồ thị NPV theo lãi suất chiết khấu & điểm giao r*"), g);
  }

  // 6) Margin Ratio vs Stock Price & Margin Call threshold.
  function marginCallChart(specId, v) {
    let q, debt, curP, mm;
    if (specId === "mg-ratio") { q = v.q; debt = v.q * v.p0 * (1 - v.im); curP = v.p1; mm = v.mm > 0 ? v.mm : 0; }
    else if (specId === "mg-sell-restore") { q = v.q; debt = Math.max(0, v.debt - (v.c || 0)); curP = v.p; mm = v.mm; }
    else { q = 1; debt = v.debt; curP = v.mv; mm = v.mm; }
    const hasMm = mm > 0 && mm < 1;
    if (!(q > 0 && debt > 0 && curP > 0) || (specId !== "mg-ratio" && !hasMm)) return null;
    const pCall = hasMm ? debt / (q * (1 - mm)) : NaN;
    const pLo = Math.max(debt / q * 1.02, (hasMm ? Math.min(curP, pCall) : curP) * 0.72), pHi = (hasMm ? Math.max(curP, pCall) : curP) * 1.35;
    if (!(pHi > pLo)) return null;
    const ratio = p => (q * p - debt) / (q * p);
    const pts = [];
    for (let i = 0; i <= 30; i++) { const p = pLo + (pHi - pLo) * i / 30; pts.push([p, ratio(p)]); }
    const ys = [...pts.map(x => x[1]), ...(hasMm ? [mm] : []), 0];
    const yMin = Math.min(...ys), yMax = Math.max(...ys), pad = (yMax - yMin) * 0.14 || 0.05;
    const sx = x => scale(x, pLo, pHi, P.l, W - P.r), sy = y => scale(y, yMax + pad, yMin - pad, P.t, H - P.b);
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${H - P.b}"/><line class="ax" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
    if (hasMm) g += `<line class="line-sell" x1="${P.l}" y1="${sy(mm).toFixed(1)}" x2="${W - P.r}" y2="${sy(mm).toFixed(1)}" stroke-dasharray="5 3"/>`;
    g += `<polyline class="line-main" points="${pts.map(p => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(" ")}"/>`;
    if (hasMm) {
      g += `<circle class="dot-bad" cx="${sx(pCall).toFixed(1)}" cy="${sy(mm).toFixed(1)}" r="4.5"/>`;
      g += `<text class="lbl" x="${clampX(sx(pCall)).toFixed(1)}" y="${(sy(mm) + 15).toFixed(1)}" text-anchor="middle">Call=${shortNum(pCall)}</text>`;
    }
    const rCur = ratio(curP);
    if (curP >= pLo && curP <= pHi) {
      g += `<circle class="dot" cx="${sx(curP).toFixed(1)}" cy="${sy(rCur).toFixed(1)}" r="4.8"/>`;
      g += `<text class="lbl strong" x="${clampX(sx(curP)).toFixed(1)}" y="${Math.max(P.t + 12, sy(rCur) - 8).toFixed(1)}" text-anchor="middle">P=${shortNum(curP)} (${Num.pct(rCur, 1)})</text>`;
    }
    if (hasMm) g += `<text class="lbl" x="${P.l - 6}" y="${(sy(mm) + 4).toFixed(1)}" text-anchor="end">${Num.pct(mm, 0)}</text>`;
    else g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${Num.pct(yMax, 0)}</text><text class="lbl" x="${P.l - 6}" y="${H - P.b}" text-anchor="end">${Num.pct(yMin, 0)}</text>`;
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">${shortNum(pLo)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">${shortNum(pHi)}</text>`;
    return svgWrap(hasMm ? T("Tỷ lệ ký quỹ theo giá cổ phiếu & ngưỡng gọi ký quỹ (Margin Call)") : T("Tỷ lệ ký quỹ theo giá cổ phiếu"), g);
  }

  function sensitivityCurve(data, resLabel) {
    const pts = (data && data.rows || []).filter(r => Number.isFinite(r.y));
    if (pts.length < 2) return null;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const xMin = Math.min(...xs), xMax = Math.max(...xs), yMin = Math.min(...ys), yMax = Math.max(...ys), pad = (yMax - yMin) * 0.14 || 1;
    const h = 155, sx = x => scale(x, xMin, xMax, P.l, W - P.r), sy = y => scale(y, yMax + pad, yMin - pad, P.t, h - P.b);
    const fmtX = x => data.field.type === "pct" ? Num.pct(x, 1) : shortNum(x);
    const fmtY = y => pts[0].pct ? Num.pct(y, 1) : shortNum(y);
    let g = `<line class="ax" x1="${P.l}" y1="${P.t}" x2="${P.l}" y2="${h - P.b}"/><line class="ax" x1="${P.l}" y1="${h - P.b}" x2="${W - P.r}" y2="${h - P.b}"/>`;
    g += `<polyline class="line-main" points="${pts.map(p => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ")}"/>`;
    const base = pts.find(p => p.isBase);
    if (base) g += `<circle class="dot" cx="${sx(base.x).toFixed(1)}" cy="${sy(base.y).toFixed(1)}" r="4.5"/>`;
    g += `<text class="lbl" x="${P.l}" y="${h - 10}">${fmtX(xMin)}</text><text class="lbl" x="${W - P.r}" y="${h - 10}" text-anchor="end">${fmtX(xMax)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${fmtY(yMax)}</text><text class="lbl" x="${P.l - 6}" y="${h - P.b}" text-anchor="end">${fmtY(yMin)}</text>`;
    return svgWrap(T("Đường độ nhạy: {y} theo {x}", { y: T(resLabel), x: T(data.field.label) }), g, h);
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
        g += `<text class="lbl strong" x="${clampX(mx).toFixed(1)}" y="${Math.max(P.t + 12, my - 8).toFixed(1)}" text-anchor="middle">${Num.fmt(matchPrice / unit, 4)} (${shortNum(row.match)})</text>`;
      }
    }
    g += `<text class="lbl" x="${P.l}" y="${H - 10}">${Num.fmt(pMin / unit, 4)}</text><text class="lbl" x="${W - P.r}" y="${H - 10}" text-anchor="end">${Num.fmt(pMax / unit, 4)}</text>`;
    g += `<text class="lbl" x="${P.l - 6}" y="${P.t + 8}" text-anchor="end">${shortNum(maxV)}</text>`;
    g += `<text class="lbl" x="${W - P.r}" y="${P.t + 10}" text-anchor="end">${esc(T("Xanh: Mua cộng dồn · Đỏ: Bán cộng dồn"))}</text>`;
    return svgWrap(T("Biểu đồ cung – cầu cộng dồn (ATO / ATC)"), g);
  }

  function render(spec, vals, res) {
    if (!spec || !res || res.errors.length) return null;
    if (spec.id === "ps-option-strategy" || spec.id === "dv-option" || spec.id === "dv-cw") return optionPayoff(spec.id, vals);
    if (spec.id === "ps-binomial") return binomialTree(vals, res);
    if (spec.id === "bond-price" || spec.id === "bond-duration") return bondCurve(vals, res, false);
    if (spec.id === "bond-ytm") return bondCurve(vals, res, true);
    if (spec.id === "tvm-npv-irr" || spec.id === "adv-payback-bc") return cashflowTimeline(vals.cfs);
    if (spec.id === "risk-two-asset" || spec.id === "risk-two-asset-weights" || spec.id === "risk-cml-cal" || spec.id === "risk-utility-cal") return frontierChart(spec.id, vals, res);
    if (spec.id === "capm" || spec.id === "capm-beta" || spec.id === "eq-gordon-capm") return smlChart(spec.id, vals, res);
    if (spec.id === "adv-eps-ebit") return ebitEpsChart(vals, res);
    if (spec.id === "risk-var" || spec.id === "risk-normal-interval") return normalChart(spec.id, vals, res);
    if (spec.id === "adv-npv-crossover") return npvCrossoverChart(vals, res);
    if (spec.id === "mg-ratio" || spec.id === "mg-call" || spec.id === "mg-sell-restore") return marginCallChart(spec.id, vals);
    return null;
  }

  return { render, callAuctionChart, sensitivityCurve };
})();
