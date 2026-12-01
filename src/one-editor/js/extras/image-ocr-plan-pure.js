// OCR plan (no page globals): scale before recognition, word boxes from Tesseract TSV, word selection (reading order / rectangle) → text, quick redact matches, and the Blob Worker handlers driving Tesseract (OEWorkerLibs tesseract / tessEng / tessVie).
const OcrPlan = (() => {
  // Small pictures (screenshots at 96 dpi) are read better at 2×; huge ones are scaled down under max pixels. Self-contained: stringified into the worker.
  function scale(w, h, max = 24e6) {
    let k = Math.max(w, h) <= 1600 ? 2 : 1;
    if (w * h * k * k > max) k = Math.sqrt(max / (w * h));
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k };
  }

  // Horizontal bands where the row background (median gray of the row) changes — a title bar, a dark panel: Tesseract's page layout drops such a block,
  // read band by band it is found. Runs shorter than minH rows (rules, glyph rows) join the band above; > max bands ⇒ one band. Self-contained: stringified into the worker.
  function bands(px, w, h, tol = 24, minH = 12, max = 12) {
    const step = Math.max(1, Math.floor(w / 400)), row = [], bg = new Uint8Array(h);
    for (let y = 0; y < h; y++) {
      row.length = 0;
      for (let x = 0; x < w; x += step) { const i = (y * w + x) * 4; row.push((px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000 | 0); }
      row.sort((p, q) => p - q);
      bg[y] = row[row.length >> 1];
    }
    const runs = [];
    for (let y = 0; y < h; y++) {
      const r = runs.at(-1);
      if (r && Math.abs(bg[y] - r.bg) <= tol) r.y1 = y + 1; else runs.push({ y0: y, y1: y + 1, bg: bg[y] });
    }
    const out = [];
    for (const r of runs) {
      const p = out.at(-1);
      if (p && (r.y1 - r.y0 < minH || Math.abs(r.bg - p.bg) <= tol)) p.y1 = r.y1; else out.push({ ...r });
    }
    return out.length > max ? [{ y0: 0, y1: h }] : out.map(r => ({ y0: r.y0, y1: r.y1 }));
  }

  // Trailing spaces off, runs of blank lines → one, no blank lines at the ends.
  const tidy = text => String(text || "").replace(/\r\n?/g, "\n").replace(/[ \t\f\v]+$/gm, "").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");

  // Tesseract TSV → words in reading order [{ x, y, w, h, text, conf, line: "block.par.line" }] (level 5), in image px (÷ k). Self-contained: stringified into the worker.
  function words(tsv, k = 1) {
    const out = [];
    for (const row of String(tsv || "").split("\n")) {
      const c = row.split("\t");
      if (c[0] !== "5" || c.length < 12 || !c[11].trim()) continue;
      const [x, y, w, h] = c.slice(6, 10).map(Number);
      out.push({ x: x / k, y: y / k, w: w / k, h: h / k, text: c[11], conf: Number(c[10]), line: c[2] + "." + c[3] + "." + c[4] });
    }
    return out;
  }

  // Word under point p, else the closest one (distance to its box) → index, -1 when there is none.
  function nearest(ws, p) {
    let best = -1, d0 = Infinity;
    ws.forEach((w, i) => {
      const dx = Math.max(w.x - p.x, 0, p.x - w.x - w.w), dy = Math.max(w.y - p.y, 0, p.y - w.y - w.h), d = dx * dx + dy * dy * 4;
      if (d < d0) { d0 = d; best = i; }
    });
    return best;
  }
  // Drag from a to b → word indexes: reading order between the two nearest words (like selecting text), or with rect the words whose centre is inside.
  function pick(ws, a, b, rect = false) {
    if (rect) {
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      return ws.flatMap((w, i) => { const cx = w.x + w.w / 2, cy = w.y + w.h / 2; return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1 ? [i] : []; });
    }
    const i = nearest(ws, a), j = nearest(ws, b);
    if (i < 0) return [];
    return Array.from({ length: Math.abs(j - i) + 1 }, (_, k) => Math.min(i, j) + k);
  }
  // Share of rect r covered by text, 0…1: the words of each line inside r merged into one box (spaces count), grown by 35% of its height for the line spacing, clipped to r, added up, capped at 1.
  function textShare(ws, r) {
    const area = r.w * r.h, lines = new Map();
    if (!(area > 0)) return 0;
    for (const w of ws) {
      if (w.x + w.w <= r.x || w.x >= r.x + r.w || w.y + w.h <= r.y || w.y >= r.y + r.h) continue;
      const b = lines.get(w.line);
      if (!b) lines.set(w.line, { x0: w.x, y0: w.y, x1: w.x + w.w, y1: w.y + w.h });
      else Object.assign(b, { x0: Math.min(b.x0, w.x), y0: Math.min(b.y0, w.y), x1: Math.max(b.x1, w.x + w.w), y1: Math.max(b.y1, w.y + w.h) });
    }
    let s = 0;
    for (const b of lines.values()) {
      const p = (b.y1 - b.y0) * 0.35, x0 = Math.max(r.x, b.x0 - p), x1 = Math.min(r.x + r.w, b.x1 + p), y0 = Math.max(r.y, b.y0 - p), y1 = Math.min(r.y + r.h, b.y1 + p);
      if (x1 > x0 && y1 > y0) s += (x1 - x0) * (y1 - y0);
    }
    return Math.min(1, s / area);
  }
  // Selected words → text: a space inside a line, a new line between lines; show(word) may replace a word (█ for a redacted one).
  const join = (ws, idx, show = w => w.text) => [...idx].sort((p, q) => p - q).map((i, k, a) => (k && ws[a[k - 1]].line !== ws[i].line ? "\n" : k ? " " : "") + show(ws[i])).join("");

  // Quick redact: emails / phone numbers found on each OCR line (a phone often spans words) → [{ kind, text, boxes }], boxes cut to the matched characters of each word.
  const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
  const PHONE = /(?<![\p{L}\p{N}-])\+?\(?\d[\d ().-]{7,}\d(?![\p{L}\p{N}])/gu;
  // 9–15 digits, starting with + / ( / 0 (VN, international), or the 3-3-4 North American grouping — dates (2026-12-01 10…), ids and amounts stay.
  const phoneLike = s => { const n = s.replace(/\D/g, "").length; return n >= 9 && n <= 15 && (/^[+(0]/.test(s) || /^\d{3}[-. ]\d{3}[-. ]\d{4}$/.test(s)); };
  function sensitive(ws, kinds = { email: true, phone: true }) {
    const out = [], lines = new Map();
    ws.forEach((w, i) => { if (!lines.has(w.line)) lines.set(w.line, []); lines.get(w.line).push(i); });
    for (const idx of lines.values()) {
      let text = "";
      const at = idx.map((i, k) => { if (k) text += " "; const s = text.length; text += ws[i].text; return s; });
      const hit = (kind, re, ok) => {
        for (const m of text.matchAll(re)) {
          if (ok && !ok(m[0])) continue;
          const a = m.index, b = a + m[0].length, boxes = [];
          idx.forEach((i, k) => {
            const w = ws[i], n = w.text.length, f0 = Math.max(0, a - at[k]) / n, f1 = Math.min(n, b - at[k]) / n;
            if (f1 > f0) boxes.push({ x: w.x + w.w * f0, y: w.y, w: w.w * (f1 - f0), h: w.h });
          });
          out.push({ kind, text: m[0], boxes });
        }
      };
      if (kinds.email) hit("email", EMAIL);
      if (kinds.phone) hit("phone", PHONE, phoneLike);
    }
    return out;
  }
  // Share of word w covered by the boxes (overlaps added up, capped at 1).
  const covered = (w, boxes) => Math.min(1, boxes.reduce((s, r) => s + Math.max(0, Math.min(w.x + w.w, r.x + r.w) - Math.max(w.x, r.x)) * Math.max(0, Math.min(w.y + w.h, r.y + r.h) - Math.max(w.y, r.y)), 0) / (w.w * w.h || 1));

  const nameOf = name => String(name || "image").replace(/\.[^./\\]+$/, "") + " (OCR).txt";

  // Worker side (stringified; `scale`, `bands` and `words` are put next to it). The module + models load on the first call and stay for the worker's life.
  function handlers() {
    let M = null, api = null, now = "", job = null;
    const loaded = new Set();
    const gunzip = async u => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    async function engine(langs) {
      M = M || await self.tesseract.create({ TesseractProgress: p => { if (job) job(Math.max(0, Math.min(100, Math.round((p - 30) / 0.7)))); } });
      for (const l of langs.split("+")) {
        if (loaded.has(l)) continue;
        const lib = self["tess" + l[0].toUpperCase() + l.slice(1)];
        if (!lib) throw new Error("no model: " + l);
        M.FS.writeFile("/" + l + ".traineddata", await gunzip(lib.gz()));
        loaded.add(l);
      }
      if (now !== langs) {
        if (api) { api.End(); api = null; now = ""; }
        const a = new M.TessBaseAPI();
        if (a.Init(null, langs, 1) !== 0) { a.End(); throw new Error("init " + langs); }
        api = a;
        now = langs;
      }
      return api;
    }
    // png: bytes Leptonica can read → { text, conf, tsv }.
    async function read(png, langs, progress) {
      const a = await engine(langs);
      job = progress || null;
      try {
        M.FS.writeFile("/input", png);
        if (a.SetImageFile(1, 0) === 1) throw new Error("image");
        a.Recognize(null);
        return { text: a.GetUTF8Text(), conf: a.MeanTextConf(), tsv: a.GetTSVText(0) };
      } finally {
        job = null;
        a.Clear();
        try { M.FS.unlink("/input"); } catch (e) { /* not written */ }
      }
    }
    return {
      // image: Blob of any format the browser decodes; drawn on white (transparent text stays readable), scaled, sent as PNG → text + word boxes in image px.
      async ocr({ image, langs }, progress) {
        if (typeof OffscreenCanvas === "undefined") throw new Error("OffscreenCanvas");
        const bmp = await createImageBitmap(image, { imageOrientation: "from-image" }), s = scale(bmp.width, bmp.height), w = bmp.width, h = bmp.height;
        const c = new OffscreenCanvas(s.w, s.h), g = c.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, s.w, s.h);
        g.imageSmoothingQuality = "high";
        g.drawImage(bmp, 0, 0, s.w, s.h);
        bmp.close();
        // Band by band (each its own PNG); word boxes and line keys shifted back to the whole picture.
        const parts = bands(g.getImageData(0, 0, s.w, s.h).data, s.w, s.h), texts = [], ws = [];
        let conf = 0;
        for (const [k, b] of parts.entries()) {
          const bc = new OffscreenCanvas(s.w, b.y1 - b.y0);
          bc.getContext("2d").drawImage(c, 0, b.y0, s.w, b.y1 - b.y0, 0, 0, s.w, b.y1 - b.y0);
          const r = await read(new Uint8Array(await (await bc.convertToBlob({ type: "image/png" })).arrayBuffer()), langs, progress && (p => progress(Math.round((k * 100 + p) / parts.length))));
          const bw = words(r.tsv, s.k).map(x => Object.assign(x, { y: x.y + b.y0 / s.k, line: k + "." + x.line }));
          if (bw.length) { texts.push(r.text); ws.push(...bw); conf += r.conf * bw.length; }
        }
        return { text: texts.join("\n"), conf: ws.length ? conf / ws.length : 0, words: ws, w, h };
      },
      read: ({ png, langs }, progress) => read(png, langs, progress),
    };
  }

  return { scale, bands, words, pick, textShare, join, sensitive, covered, tidy, nameOf, handlers };
})();
