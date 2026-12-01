// Pictures by magic bytes (extension only when no head is given) for the image tab — SVG stays a text file; zoom steps / fit scale; OCR language sets.
const ImageKit = (() => {
  const EXT = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", ico: "image/x-icon", avif: "image/avif" };
  const STEPS = [0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16];
  const ascii = (h, a, b) => String.fromCharCode(...h.subarray(a, b));

  function magic(h) {
    if (!h || h.length < 12) return "";
    if (h[0] === 0x89 && ascii(h, 1, 4) === "PNG") return "image/png";
    if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "image/jpeg";
    if (ascii(h, 0, 4) === "GIF8") return "image/gif";
    if (ascii(h, 0, 4) === "RIFF" && ascii(h, 8, 12) === "WEBP") return "image/webp";
    // "BM" + reserved bytes 6–9 zero: a text file starting with "BM" has no NUL there.
    if (h[0] === 0x42 && h[1] === 0x4d && !h[6] && !h[7] && !h[8] && !h[9]) return "image/bmp";
    if (!h[0] && !h[1] && h[2] === 1 && !h[3] && h[4]) return "image/x-icon";
    if (ascii(h, 4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(h, 8, 12))) return "image/avif";
    return "";
  }
  const extOf = name => /\.([^./\\]+)$/.exec(name || "")?.[1].toLowerCase() || "";
  // → MIME type or "": the head (first bytes) decides when given.
  const mimeOf = (name, head) => head ? magic(head) : EXT[extOf(name)] || "";
  const isName = name => Object.hasOwn(EXT, extOf(name));
  const label = mime => ({ "image/jpeg": "JPEG", "image/x-icon": "ICO" })[mime] || String(mime || "").replace(/^image\//, "").toUpperCase();

  // Scale that fits w×h into the box without enlarging.
  const fit = (w, h, bw, bh) => (w > 0 && h > 0 && bw > 0 && bh > 0 ? Math.min(1, bw / w, bh / h) : 1);
  // Next zoom step up (dir 1) / down (dir -1) from z.
  function step(z, dir) {
    const next = dir > 0 ? STEPS.find(s => s > z * 1.001) : [...STEPS].reverse().find(s => s < z * 0.999);
    return next ?? (dir > 0 ? STEPS.at(-1) : STEPS[0]);
  }
  const clamp = z => Math.min(STEPS.at(-1), Math.max(STEPS[0], z));

  // OCR language sets (models vendored in tools/vendor/tesseract-ocr-*).
  const LANGS = { "eng+vie": "Anh + Việt", eng: "Anh", vie: "Việt" };
  const lang = v => (Object.hasOwn(LANGS, v) ? v : "eng+vie");
  // Box drag: text share (%) from which it selects text instead of cutting the picture — 10…90, default 40.
  const textMin = v => (Number.isFinite(+v) && v !== "" && v !== null ? Math.min(90, Math.max(10, Math.round(+v))) : 40);

  return { mimeOf, isName, label, fit, step, clamp, STEPS, LANGS, lang, textMin };
})();
