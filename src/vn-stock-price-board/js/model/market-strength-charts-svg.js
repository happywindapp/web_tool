// Pure SVG strings for the "Sức mạnh" tab: sector scatter (3-month × 1-month) and breadth lines above a VNINDEX panel. Colours via CSS classes.
const StrengthSvg = (() => {
  const r1 = n => Math.round(n * 10) / 10, esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const step = span => [1, 2, 5, 10, 20, 50, 100].find(s => span / s <= 6) || 200;

  // pts: [{ name, x, y, tip }]; axes cross at 0; quads: labels for top-right, top-left, bottom-right, bottom-left.
  function scatter(pts, { xLabel, yLabel, quads, name }, w = 640) {
    if (!pts.length) return "";
    const h = Math.round(Math.min(420, Math.max(300, w * 0.6))), p = { l: 34, r: 10, t: 10, b: 32 };
    const reach = k => { const v = pts.map(q => q[k]), lo = Math.min(0, ...v), hi = Math.max(0, ...v), pad = (hi - lo || 1) * 0.12; return [lo - pad, hi + pad]; };
    const [x0, x1] = reach("x"), [y0, y1] = reach("y"), X = v => r1(p.l + (v - x0) / (x1 - x0) * (w - p.l - p.r)), Y = v => r1(p.t + (y1 - v) / (y1 - y0) * (h - p.t - p.b));
    const ticks = (a, b) => { const s = step(b - a), out = []; for (let v = Math.ceil(a / s) * s; v <= b; v += s) out.push(v); return out; };
    const sg = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
    let out = ticks(x0, x1).map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="${p.t}" y2="${h - p.b}" class="${v ? "ring" : "zero"}"/><text x="${X(v)}" y="${h - p.b + 12}" text-anchor="middle" class="ax">${sg(v)}</text>`).join("")
      + ticks(y0, y1).map(v => `<line x1="${p.l}" x2="${w - p.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v ? "ring" : "zero"}"/><text x="${p.l - 4}" y="${Y(v) + 3}" text-anchor="end" class="ax">${sg(v)}</text>`).join("")
      + `<text x="${w - p.r}" y="${h - 4}" text-anchor="end" class="ax">${esc(xLabel)} →</text><text x="${p.l + 4}" y="${h - 4}" class="ax">↑ ${esc(yLabel)}</text>`;
    const boxes = [], hit = b => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    // A corner that is too small for its name stays unnamed; the table still gives every sector's group.
    [[w - p.r - 4, p.t + 12, "end"], [p.l + 4, p.t + 12, "start"], [w - p.r - 4, h - p.b - 6, "end"], [p.l + 4, h - p.b - 6, "start"]].forEach(([x, y, a], i) => {
      const long = quads[i].length * 7, wide = i % 2 ? X(0) - p.l : w - p.r - X(0), tall = i < 2 ? Y(0) - p.t : h - p.b - Y(0);
      if (wide < long + 8 || tall < 20) return;
      boxes.push(a === "end" ? [x - long, y - 11, x, y + 3] : [x, y - 11, x + long, y + 3]);
      out += `<text x="${x}" y="${y}" text-anchor="${a}" class="quad">${esc(quads[i])}</text>`;
    });
    for (const q of pts) boxes.push([X(q.x) - 6, Y(q.y) - 6, X(q.x) + 6, Y(q.y) + 6]);
    // Names go right or left of the dot where there is room; the rest are in the tooltip and the table.
    for (const q of pts) {
      const label = q.name.length > 18 ? q.name.slice(0, 17) + "…" : q.name, long = label.length * 5.6, x = X(q.x), y = Y(q.y);
      const spot = [[x + 8, "start", [x + 8, y - 6, x + 8 + long, y + 5]], [x - 8, "end", [x - 8 - long, y - 6, x - 8, y + 5]]].find(([, , b]) => b[0] >= p.l && b[2] <= w && !hit(b));
      if (spot) { boxes.push(spot[2]); out += `<text x="${spot[0]}" y="${y + 3}" text-anchor="${spot[1]}" class="ax lbl">${esc(label)}</text>`; }
    }
    out += pts.map(q => `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="5" class="dot"/><circle cx="${X(q.x)}" cy="${Y(q.y)}" r="14" class="hit" data-rs-tip="${esc(q.tip)}"/>`).join("");
    return `<svg viewBox="0 0 ${w} ${h}" class="vchart rs-svg" role="img" aria-label="${esc(name)}">${out}</svg>`;
  }

  // rows: BreadthHistory.rows(); two panels share the dates, so the percentages and the index keep their own scale.
  function breadth(rows, { names, indexName, name, dateText }, w = 640) {
    if (rows.length < 2) return "";
    const p = { l: 30, r: 74, t: 8 }, h1 = 190, gap = 22, h2 = 90, h = p.t + h1 + gap + h2 + 18, top2 = p.t + h1 + gap;
    const X = i => r1(p.l + i / (rows.length - 1) * (w - p.l - p.r)), Y = v => r1(p.t + (100 - v) / 100 * h1), iv = rows.map(r => r[1]), lo = Math.min(...iv), hi = Math.max(...iv), YI = v => r1(top2 + (hi - v) / (hi - lo || 1) * h2);
    const path = (k, y) => { let pen = false; return rows.map((r, i) => { if (r[k] === null) { pen = false; return ""; } const c = pen ? "L" : "M"; pen = true; return `${c}${X(i)},${y(r[k])}`; }).join(""); };
    let out = [0, 20, 50, 80, 100].map(v => `<line x1="${p.l}" x2="${w - p.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 50 ? "zero" : "ring"}"/><text x="${p.l - 4}" y="${Y(v) + 3}" text-anchor="end" class="ax">${v}</text>`).join("");
    out += [lo, hi].map(v => `<line x1="${p.l}" x2="${w - p.r}" y1="${YI(v)}" y2="${YI(v)}" class="ring"/><text x="${w - p.r + 4}" y="${YI(v) + 3}" class="ax">${Math.round(v).toLocaleString("en-US")}</text>`).join("") + `<text x="${p.l}" y="${top2 - 7}" class="ax lbl">${esc(indexName)}</text>`;
    let lastX = -99;
    rows.forEach((r, i) => { if (i && r[0].slice(0, 7) !== rows[i - 1][0].slice(0, 7) && X(i) - lastX >= 44 && X(i) < w - p.r - 10) { lastX = X(i); out += `<text x="${X(i)}" y="${h - 4}" class="ax">${esc(dateText(r[0]))}</text>`; } });
    const last = rows[rows.length - 1], ends = names.map((n, k) => ({ n, k, v: last[k + 2] })).filter(x => x.v !== null).sort((a, b) => b.v - a.v);
    let y = -99;
    ends.forEach(x => { x.y = y = Math.max(Y(x.v) + 3, y + 13); });
    const over = y - (p.t + h1 + 4);
    if (over > 0) for (let i = ends.length - 1, max = p.t + h1 + 4; i >= 0; i--, max -= 13) ends[i].y = Math.min(ends[i].y, max);
    out += names.map((_, k) => `<path class="pl s${k + 1}" d="${path(k + 2, Y)}"/>`).join("") + `<path class="pl idx" d="${path(1, YI)}"/>`
      + ends.map(x => `<circle cx="${w - p.r + 6}" cy="${r1(x.y - 3)}" r="3.5" class="s${x.k + 1}"/><text x="${w - p.r + 12}" y="${r1(x.y)}" class="ax lbl">${esc(x.n)} ${Math.round(x.v)}%</text>`).join("");
    out += `<line class="cross" y1="${p.t}" y2="${top2 + h2}" x1="-9" x2="-9"/>`;
    return `<svg viewBox="0 0 ${w} ${h}" class="vchart rs-svg" data-rs-lines="${p.l},${p.r},${w}" role="img" aria-label="${esc(name)}">${out}</svg>`;
  }

  return { scatter, breadth };
})();
