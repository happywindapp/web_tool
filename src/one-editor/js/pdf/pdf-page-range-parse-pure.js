// Page range text ⇄ 0-based page indexes: "1-3, 5, 8-" · "-4" · "odd" / "even" / "last" / "all" (VI: lẻ / chẵn / cuối / tất cả); separators , ; or spaces.
const PdfRange = (() => {
  const WORDS = { odd: "odd", "lẻ": "odd", even: "even", "chẵn": "even", last: "last", "cuối": "last", all: "all", "tất cả": "all", "tatca": "all" };

  // → { pages: [indexes in typed order, no repeats], err: "" | message key with {part} }
  function parse(text, n) {
    const src = String(text || "").trim().toLowerCase().replace(/tất cả/g, "all");
    if (!src) return { pages: [], err: "" };
    const out = [], seen = new Set();
    const add = i => { if (!seen.has(i)) { seen.add(i); out.push(i); } };
    for (const part of src.split(/[,;\s]+/).filter(Boolean)) {
      const w = WORDS[part];
      if (w === "all") { for (let i = 0; i < n; i++) add(i); continue; }
      if (w === "odd" || w === "even") { for (let i = w === "odd" ? 0 : 1; i < n; i += 2) add(i); continue; }
      const m = /^(last|cuối|\d+)?(?:(-)(last|cuối|\d+)?)?$/.exec(part);
      if (!m || (!m[1] && !m[3] && m[2]) || (!m[1] && !m[2])) return { pages: [], err: part };
      const num = s => (s === "last" || s === "cuối" ? n : +s);
      const a = m[1] ? num(m[1]) : 1, b = m[2] ? (m[3] ? num(m[3]) : n) : a;
      if (a < 1 || b < 1 || a > n || b > n) return { pages: [], err: part, out: true };
      const step = a <= b ? 1 : -1;
      for (let p = a; p !== b + step; p += step) add(p - 1);
    }
    return { pages: out, err: "" };
  }

  // [0, 1, 2, 4, 7] → "1-3, 5, 8"
  function format(indexes) {
    const s = [...new Set(indexes)].sort((x, y) => x - y), parts = [];
    for (let k = 0; k < s.length; k++) {
      let e = k;
      while (e + 1 < s.length && s[e + 1] === s[e] + 1) e++;
      parts.push(e > k ? s[k] + 1 + "-" + (s[e] + 1) : String(s[k] + 1));
      k = e;
    }
    return parts.join(", ");
  }

  return { parse, format };
})();
