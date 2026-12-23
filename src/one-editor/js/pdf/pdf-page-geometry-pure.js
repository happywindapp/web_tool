// Page geometry for crop / halves / N-up: rects are [x0, y0, x1, y1] fractions (y up) of a frame; turn(rect, r) = the same area once the frame is rotated r° clockwise.
const PdfGeom = (() => {
  const FULL = [0, 0, 1, 1];
  const norm = r => (((r % 360) + 360) % 360);
  function turn(c, r) {
    const [x0, y0, x1, y1] = c;
    switch (norm(r)) {
      case 90: return [y0, 1 - x1, y1, 1 - x0];
      case 180: return [1 - x1, 1 - y1, 1 - x0, 1 - y0];
      case 270: return [1 - y1, x0, 1 - y0, x1];
      default: return [x0, y0, x1, y1];
    }
  }
  const unturn = (c, r) => turn(c, 360 - norm(r));
  // inner given inside outer → absolute rect.
  const compose = (outer, inner) => { const [a, b, c, d] = outer || FULL, w = c - a, h = d - b; return [a + inner[0] * w, b + inner[1] * h, a + inner[2] * w, b + inner[3] * h]; };
  // abs given inside outer → rect relative to outer (inverse of compose).
  const relative = (outer, abs) => { const [a, b, c, d] = outer || FULL, w = c - a, h = d - b; return [(abs[0] - a) / w, (abs[1] - b) / h, (abs[2] - a) / w, (abs[3] - b) / h]; };
  const intersect = (a, b) => { const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; return r[0] < r[2] && r[1] < r[3] ? r : null; };
  const round = c => c.map(v => Math.round(v * 1e4) / 1e4);
  const isFull = c => !c || c.every((v, i) => Math.abs(v - FULL[i]) < 1e-4);

  // Halves of the page as seen (crop c, extra rotation r): "v" = left | right, "h" = top / bottom → crops in reading order.
  function halves(c, r, dir) {
    const parts = dir === "v" ? [[0, 0, 0.5, 1], [0.5, 0, 1, 1]] : [[0, 0.5, 1, 1], [0, 0, 1, 0.5]];
    return parts.map(v => round(compose(c, unturn(v, r))));
  }
  // Margins in mm on the page as seen ({ t, r, b, l }), its size in pt as seen (w × h) → new crop, or null when nothing is left.
  function margins(c, r, size, mm) {
    const pt = v => (Math.max(0, +v || 0) * 72) / 25.4, v = [pt(mm.l) / size.w, pt(mm.b) / size.h, 1 - pt(mm.r) / size.w, 1 - pt(mm.t) / size.h];
    return v[0] < v[2] - 0.01 && v[1] < v[3] - 0.01 ? round(compose(c, unturn(v, r))) : null;
  }
  // Seen size (pt) of a page whose unrotated-by-r size is w × h, with crop c and extra rotation r.
  function seen(w, h, c, r) {
    const [x0, y0, x1, y1] = c || FULL, cw = w * (x1 - x0), ch = h * (y1 - y0);
    return norm(r) % 180 ? { w: ch, h: cw } : { w: cw, h: ch };
  }
  // RGBA pixels (canvas, y down) → content box as a crop (y up) with pad fraction, or null on a blank page.
  function inkBox(data, w, h, pad = 0.01, limit = 240) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (data[k + 3] > 16 && (data[k] < limit || data[k + 1] < limit || data[k + 2] < limit)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const c = [x0 / w - pad, 1 - (y1 + 1) / h - pad, (x1 + 1) / w + pad, 1 - y0 / h + pad].map(v => Math.min(1, Math.max(0, v)));
    return round(c);
  }
  // CSS inset() of a crop (y up → top / right / bottom / left %).
  const inset = c => { const [x0, y0, x1, y1] = c; return `inset(${((1 - y1) * 100).toFixed(2)}% ${((1 - x1) * 100).toFixed(2)}% ${(y0 * 100).toFixed(2)}% ${(x0 * 100).toFixed(2)}%)`; };

  // N-up sheet: 2 → 2×1 landscape, 4 → 2×2, 6 → 2×3, 9 → 3×3; order "z" (rows) or "n" (columns) → cells { x, y, w, h } in pt, y up, first cell top-left.
  function grid(n, order, sheet, margin = 18, gap = 6) {
    const [cols, rows] = { 2: [2, 1], 4: [2, 2], 6: [2, 3], 9: [3, 3] }[n] || [2, 2];
    const [W, H] = n === 2 ? [Math.max(...sheet), Math.min(...sheet)] : [Math.min(...sheet), Math.max(...sheet)];
    const cw = (W - 2 * margin - gap * (cols - 1)) / cols, ch = (H - 2 * margin - gap * (rows - 1)) / rows, cells = [];
    for (let k = 0; k < cols * rows; k++) {
      const col = order === "n" ? Math.floor(k / rows) : k % cols, row = order === "n" ? k % rows : Math.floor(k / cols);
      cells.push({ x: margin + col * (cw + gap), y: H - margin - (row + 1) * ch - row * gap, w: cw, h: ch });
    }
    return { W, H, cells };
  }
  // Box w × h fitted (up or down) and centred in cell → { x, y, s }.
  const fit = (w, h, cell) => { const s = Math.min(cell.w / w, cell.h / h); return { s, x: cell.x + (cell.w - w * s) / 2, y: cell.y + (cell.h - h * s) / 2 }; };

  return { FULL, norm, turn, unturn, compose, relative, intersect, isFull, halves, margins, seen, inkBox, inset, grid, fit };
})();
