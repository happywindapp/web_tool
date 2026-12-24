// 📕 PDF 18g pure helpers: permissions for cantoo, dd/mm/yyyy hh:mm dates, PDF date strings, ink share of a small render (blank pages), redact boxes.
const PdfSecPure = (() => {
  const CATS = ["js", "aa", "launch", "files", "media", "links", "annots", "xmp"];
  // UI choices { print: "high" | "low" | "none", copy, modify, annotate, forms, assemble } → cantoo permissions (accessibility always on: screen readers).
  const perms = o => ({ printing: o.print === "high" ? "highResolution" : o.print === "low" ? "lowResolution" : false, copying: !!o.copy, modifying: !!o.modify, annotating: !!o.annotate,
    fillingForms: !!o.forms, contentAccessibility: true, documentAssembly: !!o.assemble });
  // pdf.js getPermissions() flags → the same choices, null when nothing is restricted; "?" (unreadable) ⇒ everything off.
  function fromFlags(f) {
    if (f === "?") return { print: "none", copy: false, modify: false, annotate: false, forms: false, assemble: false };
    if (!Array.isArray(f)) return null;
    const has = b => f.includes(b), o = { print: has(4) ? (has(0x800) ? "high" : "low") : "none", copy: has(0x10), modify: has(8), annotate: has(0x20), forms: has(0x100), assemble: has(0x400) };
    return o.print === "high" && o.copy && o.modify && o.annotate && o.forms && o.assemble ? null : o;
  }
  // Owner password nobody needs to know (permissions stay as set).
  const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

  const pad = n => String(n).padStart(2, "0");
  const fmtDate = ms => { if (ms == null || !Number.isFinite(ms)) return ""; const d = new Date(ms); return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  // "dd/mm/yyyy[ hh:mm[:ss]]" (local time) → ms; "" → null; anything else → NaN.
  function parseDate(s) {
    s = String(s ?? "").trim();
    if (!s) return null;
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (!m) return NaN;
    const [d, mo, y, h, mi, se] = m.slice(1).map(x => +(x ?? 0)), dt = new Date(y, mo - 1, d, h, mi, se);
    return dt.getDate() === d && dt.getMonth() === mo - 1 && h < 24 && mi < 60 && se < 60 ? dt.getTime() : NaN;
  }
  // PDF date "D:YYYYMMDDHHmmSS+HH'mm'" → ms (no zone ⇒ local time), null when missing / unreadable.
  function pdfDate(s) {
    const m = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?\s*([Zz+-])?(\d{2})?'?(\d{2})?/.exec(String(s ?? "").trim());
    if (!m) return null;
    const v = (k, d = 0) => (m[k] ? +m[k] : d), parts = [v(1), v(2, 1) - 1, v(3, 1), v(4), v(5), v(6)];
    if (!m[7]) { const t = new Date(...parts).getTime(); return Number.isFinite(t) ? t : null; }
    const t = Date.UTC(...parts) - (m[7] === "-" ? -1 : m[7] === "+" ? 1 : 0) * (v(8) * 60 + v(9)) * 60000;
    return Number.isFinite(t) ? t : null;
  }

  // RGBA pixels → share (0–1) whose darkest channel is below level; transparent counts as paper.
  function inkRatio(px, level = 220) {
    let n = 0;
    for (let k = 0; k < px.length; k += 4) if (px[k + 3] > 0 && Math.min(px[k], px[k + 1], px[k + 2]) < level) n++;
    return px.length ? n / (px.length / 4) : 0;
  }

  // Two points (fractions of the shown page, y down) → box [x0, y0, x1, y1] (fractions, y up) clipped to the page; null when too small to mean anything.
  function dragBox(ax, ay, bx, by, min = 0.005) {
    const cl = v => Math.min(1, Math.max(0, v)), x0 = cl(Math.min(ax, bx)), x1 = cl(Math.max(ax, bx)), y0 = cl(1 - Math.max(ay, by)), y1 = cl(1 - Math.min(ay, by));
    return x1 - x0 < min || y1 - y0 < min ? null : [x0, y0, x1, y1];
  }
  // Box (fractions, y up) → pixel rect on a W × H canvas, grown to whole pixels (never covers less).
  const pxRect = (b, W, H) => { const x = Math.floor(b[0] * W), y = Math.floor((1 - b[3]) * H); return { x, y, w: Math.ceil(b[2] * W) - x, h: Math.ceil((1 - b[1]) * H) - y }; };

  return { CATS, perms, fromFlags, randomKey, fmtDate, parseDate, pdfDate, inkRatio, dragBox, pxRect };
})();
