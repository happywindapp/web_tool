// Explorer image compress / convert / resize plan (phase 15e), no DOM: target size (longest edge, never upscales), output name, GIF frame count, size saving, notes.
const ImgPlan = (() => {
  const FORMATS = { webp: { type: "image/webp", ext: "webp" }, jpeg: { type: "image/jpeg", ext: "jpg" }, png: { type: "image/png", ext: "png" } };
  const INPUT = /\.(png|jpe?g|webp|bmp|gif)$/i;
  const LOSSY = new Set(["webp", "jpeg"]);

  // max: longest edge in px (0 / empty / bad = keep).
  function fit(w, h, max) {
    const m = Math.floor(+max) || 0, long = Math.max(w, h);
    if (m <= 0 || long <= m) return { w, h, resized: false };
    const k = m / long;
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), resized: true };
  }

  // photo.png → photo.webp; resized → photo-800w.jpg (800 = new width).
  function outName(name, fmt, size) {
    const base = name.replace(/\.[^.]*$/, "") || name;
    return base + (size.resized ? "-" + size.w + "w" : "") + "." + FORMATS[fmt].ext;
  }

  // Image descriptors (0x2C) of a GIF, stopping at 2; 0 when the bytes are not a GIF.
  function gifFrames(b) {
    if (b.length < 13 || b[0] !== 0x47 || b[1] !== 0x49 || b[2] !== 0x46) return 0;
    const table = f => (f & 0x80 ? 3 << ((f & 7) + 1) : 0);
    let i = 13 + table(b[10]), n = 0;
    const skipBlocks = () => { while (i < b.length && b[i]) i += b[i] + 1; i++; };
    while (i < b.length) {
      const t = b[i++];
      if (t === 0x21) { i++; skipBlocks(); }
      else if (t === 0x2c) { if (++n > 1) return n; i += 9 + table(b[i + 8]) + 1; skipBlocks(); }
      else break;
    }
    return n;
  }

  // % smaller (negative = bigger).
  const saving = (before, after) => (before ? Math.round((1 - after / before) * 1000) / 10 : 0);

  // rows: [{ name, before, after, type (blob.type), animated }] of the files done; → [{ code, n }] for the dialog to word.
  function notes(rows, fmt) {
    const out = [{ code: "exif" }], add = (code, list) => list.length && out.push({ code, n: list.length, names: list.map(r => r.name) });
    add("gif", rows.filter(r => r.animated));
    add("type", rows.filter(r => r.type && r.type !== FORMATS[fmt].type));
    const ok = rows.filter(r => !r.type || r.type === FORMATS[fmt].type), before = ok.reduce((s, r) => s + r.before, 0), after = ok.reduce((s, r) => s + r.after, 0);
    if (fmt === "png" && ok.length && saving(before, after) < 10) out.push({ code: "png" });
    add("bigger", ok.filter(r => r.after > r.before));
    if (fmt === "jpeg" && rows.some(r => !/\.jpe?g$/i.test(r.name))) out.push({ code: "alpha" });
    return out;
  }

  // Options from the dialog / prefs: unknown values fall back to the default.
  function clean(o = {}) {
    const fmt = Object.hasOwn(FORMATS, o.fmt) ? o.fmt : "webp", q = Math.round(+o.quality);
    const max = Math.floor(+o.max);
    return { fmt, quality: q >= 1 && q <= 100 ? q : 80, max: max > 0 && max <= 32768 ? max : 0, overwrite: o.overwrite === true };
  }

  return { FORMATS, INPUT, LOSSY, fit, outName, gifFrames, saving, notes, clean };
})();
