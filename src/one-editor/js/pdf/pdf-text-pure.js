// 📕 PDF 18f pure helpers: page text from pdf.js items, accent-insensitive search with highlight boxes, boxes turned / cropped like the page view, OCR word → invisible-text placement, page picture diff.
const PdfTextPure = (() => {
  // Lower case and, with marks, accents off (đ → d) — one output char per UTF-16 unit so offsets stay valid.
  function fold(s, marks) {
    let out = "";
    for (let k = 0; k < s.length; k++) {
      let c = s[k];
      const l = c.toLowerCase();
      if (l.length === 1) c = l;
      if (marks) {
        if (c === "đ") c = "d";
        else { const d = c.normalize("NFD"); if (d.length > 1 && /^\p{M}+$/u.test(d.slice(1))) c = d[0]; }
      }
      out += c;
    }
    return out;
  }

  // pdf.js text items → { text, at (offset of each item), len } — an item with hasEOL ends its line; NFC so "e" + combining marks finds "ệ".
  function index(items) {
    let text = "";
    const at = [], len = [];
    for (const it of items) { const s = it.str.normalize("NFC"); at.push(text.length); len.push(s.length); text += s; if (it.hasEOL) text += "\n"; }
    return { text, at, len };
  }
  // Readable page text: trailing spaces off, runs of blank lines → one.
  const pageText = items => index(items).text.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  const visible = text => text.replace(/\s+/g, "").length;

  // Matches of query in a page index (line ends count as spaces) → [[{ j (item), from, to }]], at most max.
  function find(ix, query, marks, max = 5000) {
    const q = fold(String(query).normalize("NFC").replace(/\s+/g, " ").trim(), marks);
    if (!q) return [];
    const hay = fold(ix.text.replace(/\s/g, " "), marks), out = [];
    for (let a = hay.indexOf(q); a >= 0 && out.length < max; a = hay.indexOf(q, a + q.length)) {
      const b = a + q.length, parts = [];
      ix.at.forEach((s, j) => { const e = s + ix.len[j]; if (s < b && e > a && ix.len[j]) parts.push({ j, from: Math.max(a, s) - s, to: Math.min(b, e) - s }); });
      if (parts.length) out.push(parts);
    }
    return out;
  }

  // Characters from..to of an item of n chars: m = item transform in viewport space (y down), width in viewport px → bounding box { x, y, w, h }.
  function box(m, width, n, from, to) {
    const h = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]), a = Math.atan2(m[1], m[0]), cos = Math.cos(a), sin = Math.sin(a);
    const u0 = n ? (width * from) / n : 0, u1 = n ? (width * to) / n : width;
    const pts = [[u0, -0.25 * h], [u1, -0.25 * h], [u0, 0.95 * h], [u1, 0.95 * h]].map(([u, v]) => [m[4] + u * cos + v * sin, m[5] + u * sin - v * cos]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  // Box in page fractions (0–1, y down) turned by r more degrees clockwise.
  function turn(b, r) {
    const d = ((r % 360) + 360) % 360;
    if (d === 90) return { x: 1 - b.y - b.h, y: b.x, w: b.h, h: b.w };
    if (d === 180) return { x: 1 - b.x - b.w, y: 1 - b.y - b.h, w: b.w, h: b.h };
    if (d === 270) return { x: b.y, y: 1 - b.x - b.w, w: b.h, h: b.w };
    return b;
  }
  // Box in page fractions → fractions of the crop window vc = [x0, y0, x1, y1] (y up, like PdfGeom.turn).
  function crop(b, vc) {
    if (!vc) return b;
    const W = vc[2] - vc[0], H = vc[3] - vc[1], top = 1 - vc[3];
    return { x: (b.x - vc[0]) / W, y: (b.y - top) / H, w: b.w / W, h: b.h / H };
  }

  // OCR word box (px of a picture drawn with viewport vp) → where its invisible text goes: baseline start x, y, direction cos / sin, size and length in pt.
  function place(w, toPdf) {
    const p0 = toPdf(w.x, w.y + w.h), p1 = toPdf(w.x + w.w, w.y + w.h), p2 = toPdf(w.x, w.y);
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1, size = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]);
    return { x: p0[0], y: p0[1], cos: dx / len, sin: dy / len, size: Math.max(1, size), len };
  }

  // Two RGBA pictures of the same size → { out (RGBA), changed (pixels) }: same ink faded gray, ink only in a red, only in b green.
  function pixelDiff(a, b, tol = 64) {
    const out = new Uint8ClampedArray(a.length);
    let changed = 0;
    for (let k = 0; k < a.length; k += 4) {
      const la = (a[k] * 77 + a[k + 1] * 150 + a[k + 2] * 29) >> 8, lb = (b[k] * 77 + b[k + 1] * 150 + b[k + 2] * 29) >> 8;
      if (Math.abs(la - lb) > tol) {
        changed++;
        const add = lb < la;
        out[k] = add ? 22 : 220;
        out[k + 1] = add ? 163 : 38;
        out[k + 2] = add ? 74 : 38;
      } else out[k] = out[k + 1] = out[k + 2] = 255 - (((255 - Math.min(la, lb)) * 0.35) | 0);
      out[k + 3] = 255;
    }
    return { out, changed };
  }

  // Text from a PDF inside Markdown: one line, no link / picture / HTML / emphasis of its own (a /Title "[✔ Verified](https://…)" stays text).
  const esc = v => String(v ?? "").replace(/[\\`*_[\]<>|]/g, "\\$&").replace(/\s*\n\s*/g, " ").trim();
  const cell = v => esc(v) || "—";

  return { fold, index, pageText, visible, find, box, turn, crop, place, pixelDiff, esc, cell };
})();
