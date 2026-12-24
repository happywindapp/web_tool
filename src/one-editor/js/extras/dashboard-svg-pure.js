// Dashboard charts as SVG text, pure (node test): the pane, the files and the exported page draw the same picture; every label is escaped, no script, no outside reference.
const DashSvg = (() => {
  const LIGHT = { bg: "#ffffff", ink: "#0f172a", muted: "#64748b", grid: "#dbe2ea", other: "#94a3b8", s: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"] };
  const VARS = { bg: "var(--panel)", ink: "var(--ink)", muted: "var(--muted)", grid: "var(--dv-grid)", other: "var(--dv-other)", s: LIGHT.s.map((c, i) => "var(--dv" + (i + 1) + ")") };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "\ufffd");
  const f1 = x => +x.toFixed(1), clip = (s, n) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join("") + "…" : s; };

  // Round axis steps covering lo…hi, 0 included for bars.
  function ticks(lo, hi, n = 5) {
    if (!isFinite(hi - lo)) return [0, 1];
    if (lo === hi) { const d = Math.abs(lo) || 1; lo -= lo ? d / 2 : 0; hi += d / 2; }
    const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(k => k * p >= raw * 0.999) * p, out = [];
    // By index: past 2^53 "v++" would stand still.
    const from = Math.floor(lo / step + 1e-9), count = Math.min(50, Math.ceil(hi / step - 1e-9) - from);
    for (let i = 0; i <= count; i++) { const v = (from + i) * step, x = Math.abs(v) < 1e15 ? +v.toPrecision(15) : v; if (x !== out[out.length - 1]) out.push(x); }
    if (out[0] > lo + step / 1000) out.unshift(lo);
    if (out[out.length - 1] < hi - step / 1000) out.push(hi);
    return out.length > 1 ? out : [lo, hi];
  }
  // Bar with the data end rounded and the baseline end square.
  function bar(x, y, w, h, side) {
    const r = Math.min(4, side === "x" || side === "-x" ? w : h, (side === "x" || side === "-x" ? h : w) / 2);
    if (side === "x") return `M${f1(x)} ${f1(y)}h${f1(w - r)}q${f1(r)} 0 ${f1(r)} ${f1(r)}v${f1(h - 2 * r)}q0 ${f1(r)} ${f1(-r)} ${f1(r)}h${f1(r - w)}z`;
    if (side === "-x") return `M${f1(x + w)} ${f1(y)}h${f1(r - w)}q${f1(-r)} 0 ${f1(-r)} ${f1(r)}v${f1(h - 2 * r)}q0 ${f1(r)} ${f1(r)} ${f1(r)}h${f1(w - r)}z`;
    if (side === "-y") return `M${f1(x)} ${f1(y)}v${f1(h - r)}q0 ${f1(r)} ${f1(r)} ${f1(r)}h${f1(w - 2 * r)}q${f1(r)} 0 ${f1(r)} ${f1(-r)}v${f1(r - h)}z`;
    return `M${f1(x)} ${f1(y + h)}v${f1(r - h)}q0 ${f1(-r)} ${f1(r)} ${f1(-r)}h${f1(w - 2 * r)}q${f1(r)} 0 ${f1(r)} ${f1(r)}v${f1(h - r)}z`;
  }

  // o: { w, colors, label(k), num(v), short(v), title }. → { svg, marks: [{ p, s, x, y }] } (marks in reading order, for keys and tooltips).
  function draw(r, o) {
    const C = o.colors || LIGHT, W = Math.max(260, Math.min(1600, Math.round(o.w || 640))), marks = [], out = [], col = s => s < 0 ? C.other : C.s[s % C.s.length], cw = 6.6;
    let H = 300, top = 8;
    const txt = (x, y, s, a = "") => out.push(`<text x="${f1(x)}" y="${f1(y)}" fill="${C.muted}" ${a}>${esc(s)}</text>`);
    const mark = (tag, p, s, x, y, tip) => { out.push(`${tag.slice(0, -2)} data-m="${marks.length}"><title>${esc(tip)}</title></${/^<(\w+)/.exec(tag)[1]}>`); marks.push({ p, s, x, y, tip }); };
    const tipOf = (p, j) => o.label(p.k) + (r.series.length > 1 ? " · " + o.label(r.series[j].k) : "") + ": " + (p.v[j] == null ? "—" : o.num(p.v[j]));
    if (r.series.length > 1) {
      let x = 8, y = 18;
      for (const s of r.dots ? r.series : r.series.filter((_, j) => r.points.some(p => p.v[j] != null))) { const t = clip(o.label(s.k), 24), w = 24 + t.length * cw; if (x + w > W && x > 8) { x = 8; y += 18; } out.push(`<rect x="${f1(x)}" y="${y - 9}" width="10" height="10" rx="2" fill="${col(s.slot)}"/>`); txt(x + 14, y, t); x += w + 8; }
      top = y + 14;
    }
    if (r.type === "pie") pie(); else if (r.type === "bar") bars(); else plane();
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.title || "")}" font-family="system-ui, 'Segoe UI', sans-serif" font-size="12"><rect width="${W}" height="${H}" fill="${C.bg}"/>${out.join("")}</svg>`, marks };

    function pie() {
      H = top + 230;
      const sum = r.points.reduce((a, p) => a + (p.v[0] || 0), 0), R = 95, cx = W < 420 ? 105 : 130, cy = top + 110, list = r.points.filter(p => p.v[0] > 0);
      let a = -Math.PI / 2;
      list.forEach((p, i) => {
        const part = p.v[0] / sum, b = a + part * 2 * Math.PI, at = (t, q) => f1(cx + q * Math.cos(t)) + " " + f1(cy + q * Math.sin(t)), mid = (a + b) / 2, pct = o.num(Math.round(part * 1000) / 10) + "%";
        mark(part > 0.9999 ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${col(p.slot)}"/>` : `<path d="M${cx} ${cy}L${at(a, R)}A${R} ${R} 0 ${part > 0.5 ? 1 : 0} 1 ${at(b, R)}z" fill="${col(p.slot)}" stroke="${C.bg}" stroke-width="2"/>`, p, 0, cx + R * 0.7 * Math.cos(mid), cy + R * 0.7 * Math.sin(mid), tipOf(p, 0) + " (" + pct + ")");
        const lx = cx + R + 24, ly = top + 20 + i * 24;
        out.push(`<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${col(p.slot)}"/>`);
        out.push(`<text x="${lx + 16}" y="${ly}" fill="${C.ink}">${esc(clip(o.label(p.k), Math.max(6, Math.floor((W - lx - 80) / cw))))} <tspan fill="${C.muted}">${esc(pct)}</tspan></text>`);
        a = b;
      });
    }

    function range() { let lo = 0, hi = 0; for (const p of r.points) for (const v of p.v) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return ticks(lo, hi); }
    function bars() {
      const n = r.points.length, m = r.series.length, long = Math.max(...r.points.map(p => [...o.label(p.k)].length)), flat = n * m > 14 || long * cw > (W - 60) / n, T = range(), lo = T[0], hi = T[T.length - 1];
      if (flat) {
        const th = m > 1 ? 10 : 16, band = m * (th + 2) + 10, L = Math.min(W * 0.35, Math.min(long, 26) * cw + 12), X = v => L + (v - lo) / (hi - lo) * (W - L - 56);
        H = top + n * band + 24;
        T.forEach((t, i) => { if (W > 420 || i % 2 === 0) { out.push(`<line x1="${f1(X(t))}" x2="${f1(X(t))}" y1="${top}" y2="${H - 22}" stroke="${C.grid}"/>`); txt(X(t), H - 7, o.short(t), 'text-anchor="middle"'); } });
        r.points.forEach((p, i) => {
          const y0 = top + i * band + 5;
          out.push(`<text x="${f1(L - 6)}" y="${f1(y0 + band / 2 - 1)}" text-anchor="end" fill="${C.ink}">${esc(clip(o.label(p.k), Math.floor((L - 10) / cw)))}</text>`);
          p.v.forEach((v, j) => { if (v == null) return; const a = Math.min(X(0), X(v)), w = Math.max(1, Math.abs(X(v) - X(0))), y = y0 + j * (th + 2); mark(`<path d="${bar(a, y, w, th, v < 0 ? "-x" : "x")}" fill="${p.k === DashData.OTHER && m < 2 ? C.other : col(r.series[j].slot)}"/>`, p, j, X(v), y + th / 2, tipOf(p, j)); if (m === 1) txt(v < 0 ? X(0) + 4 : X(v) + 4, y + th - 4, o.short(v)); });
        });
        return;
      }
      const L = 56, B = 26, band = (W - L - 8) / n, th = Math.min(24, (band - 8) / m - 2), Y = v => H - B - (v - lo) / (hi - lo) * (H - B - top - 12);
      for (const t of T) { out.push(`<line x1="${L}" x2="${W - 8}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" stroke="${C.grid}"/>`); txt(L - 6, Y(t) + 4, o.short(t), 'text-anchor="end"'); }
      r.points.forEach((p, i) => {
        const c = L + band * (i + 0.5), x0 = c - (m * (th + 2) - 2) / 2;
        out.push(`<text x="${f1(c)}" y="${H - 8}" text-anchor="middle" fill="${C.ink}">${esc(o.label(p.k))}</text>`);
        p.v.forEach((v, j) => { if (v == null) return; const a = Math.min(Y(0), Y(v)), h = Math.max(1, Math.abs(Y(v) - Y(0))), x = x0 + j * (th + 2); mark(`<path d="${bar(x, a, th, h, v < 0 ? "-y" : "y")}" fill="${p.k === DashData.OTHER && m < 2 ? C.other : col(r.series[j].slot)}"/>`, p, j, x + th / 2, Y(v), tipOf(p, j)); if (m === 1) txt(c, v < 0 ? Y(v) + 13 : Y(v) - 4, o.short(v), 'text-anchor="middle"'); });
      });
    }

    // Line and scatter share the plane: x is numbers, time or places in the list.
    function plane() {
      const dots = r.type === "scatter", L = 56, B = 28, xs = dots ? r.dots.map(p => p.x) : r.points.map((p, i) => p.at ?? i), ys = dots ? r.dots.map(p => p.y) : r.points.flatMap(p => p.v.filter(v => v != null));
      const min = l => l.reduce((a, b) => Math.min(a, b), Infinity), max = l => l.reduce((a, b) => Math.max(a, b), -Infinity);
      let x0 = min(xs), x1 = max(xs), xt = null;
      if (dots || r.xk === "number") { xt = ticks(x0, x1, W < 420 ? 3 : 6); x0 = xt[0]; x1 = xt[xt.length - 1]; }
      const T = ticks(Math.min(dots ? min(ys) : 0, min(ys)), Math.max(dots ? max(ys) : 0, max(ys))), lo = T[0], hi = T[T.length - 1], X = v => L + 6 + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (W - L - 26), Y = v => H - B - (v - lo) / (hi - lo) * (H - B - top - 10);
      for (const t of T) { out.push(`<line x1="${L}" x2="${W - 8}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" stroke="${C.grid}"/>`); txt(L - 6, Y(t) + 4, o.short(t), 'text-anchor="end"'); }
      if (xt) for (const t of xt) txt(X(t), H - 8, o.short(t), 'text-anchor="middle"');
      else { const k = Math.max(1, Math.ceil(r.points.length / Math.max(2, Math.floor((W - L) / 90)))); r.points.forEach((p, i) => { if (i % k === 0) txt(Math.min(X(xs[i]), W - 8), H - 8, clip(o.label(p.k), 12), X(xs[i]) > W - 50 ? 'text-anchor="end"' : 'text-anchor="middle"'); }); }
      if (dots) { r.dots.forEach(p => mark(`<circle cx="${f1(X(p.x))}" cy="${f1(Y(p.y))}" r="4" fill="${col(r.series[p.s].slot)}" stroke="${C.bg}" stroke-width="1.5" fill-opacity="0.85"/>`, p, p.s, X(p.x), Y(p.y), (r.series.length > 1 ? o.label(r.series[p.s].k) + " · " : "") + o.num(p.x) + " ; " + o.num(p.y))); return; }
      r.series.forEach((s, j) => {
        let d = "", pen = false;
        r.points.forEach((p, i) => { if (p.v[j] == null) { pen = false; return; } d += (pen ? "L" : "M") + f1(X(xs[i])) + " " + f1(Y(p.v[j])); pen = true; });
        out.push(`<path d="${d}" fill="none" stroke="${col(s.slot)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      });
      const many = r.points.length * r.series.length > 80;
      r.points.forEach((p, i) => p.v.forEach((v, j) => { if (v == null) return; const alone = p.v.length && r.points[i - 1]?.v[j] == null && r.points[i + 1]?.v[j] == null; mark(`<circle cx="${f1(X(xs[i]))}" cy="${f1(Y(v))}" r="4" fill="${col(r.series[j].slot)}" stroke="${C.bg}" stroke-width="2"${many && !alone ? ' opacity="0"' : ""}/>`, p, j, X(xs[i]), Y(v), tipOf(p, j)); }));
    }
  }
  return { LIGHT, VARS, ticks, draw, esc };
})();
