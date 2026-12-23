// Stamps and placed images on a page as seen (crop + every rotation applied, W × H pt, y up): text variables, Bates numbers, which pages get a stamp,
// where a box goes (positions "tl" … "br", "mc" = centre; margin; angle° counter-clockwise) and the seen → content mapping (crop box b, /Rotate R clockwise).
// Functions are also injected one by one into the PDF Blob Worker, so they only call each other by bare name.
const PdfStampPure = (() => {
  const POS = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
  const stampFill = (tpl, v) => String(tpl ?? "").replace(/\{(n|total|date|file)\}/g, (_, k) => String(v[k] ?? ""));
  const stampBates = (prefix, n, digits) => String(prefix ?? "") + String(n).padStart(Math.min(12, Math.max(1, digits | 0)), "0");
  // Page positions to stamp (sorted, 0-based) minus the document's first `skip` → [{ at, n, total }] counted from start.
  function stampNumbers(idx, skip, start) {
    const list = idx.filter(k => k >= skip), total = start + list.length - 1;
    return list.map((at, j) => ({ at, n: start + j, total }));
  }
  const rotPt = (x, y, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
  function boxCentre(pos, W, H, w, h, m) {
    const v = pos[0], u = pos[1];
    return [u === "l" ? m + w / 2 : u === "r" ? W - m - w / 2 : W / 2, v === "t" ? H - m - h / 2 : v === "b" ? m + h / 2 : H / 2];
  }
  // Lower-left origin of a w × h box centred on (cx, cy) and turned angle° (pdf-lib turns around that origin).
  const boxOrigin = (cx, cy, w, h, angle) => { const d = rotPt(-w / 2, -h / 2, angle); return [cx + d[0], cy + d[1]]; };
  // Text of width tw at size → baseline start (≈ 0.35 em under the middle of the line).
  function textAt(pos, W, H, tw, size, m, angle) {
    const c = boxCentre(pos, W, H, tw, size, m), d = rotPt(-tw / 2, -size * 0.35, angle);
    return { x: c[0] + d[0], y: c[1] + d[1], angle };
  }
  // Image watermark: width = scale × page width, aspect kept.
  function imageAt(pos, W, H, iw, ih, scale, m, angle) {
    const w = Math.max(1, W * scale), h = (w * ih) / iw, c = boxCentre(pos, W, H, w, h, m), o = boxOrigin(c[0], c[1], w, h, angle);
    return { x: o[0], y: o[1], w, h, angle };
  }
  // Placed image (signature): rect b as fractions of the seen page, the picture turned rot° clockwise inside it.
  function sigAt(b, rot, W, H) {
    const q = ((rot % 360) + 360) % 360, rw = (b[2] - b[0]) * W, rh = (b[3] - b[1]) * H, w = q % 180 ? rh : rw, h = q % 180 ? rw : rh;
    const o = boxOrigin(((b[0] + b[2]) / 2) * W, ((b[1] + b[3]) / 2) * H, w, h, -q);
    return { x: o[0], y: o[1], w, h, angle: -q };
  }
  // Seen point → PDF content point: the page shows crop box b turned R° clockwise.
  function toContent(b, R, x, y) {
    switch (((R % 360) + 360) % 360) {
      case 90: return [b.x + b.width - y, b.y + x];
      case 180: return [b.x + b.width - x, b.y + b.height - y];
      case 270: return [b.x + y, b.y + b.height - x];
      default: return [b.x + x, b.y + y];
    }
  }
  return { POS, stampFill, stampBates, stampNumbers, rotPt, boxCentre, boxOrigin, textAt, imageAt, sigAt, toContent };
})();
