// Shared VN/EN number-style guesser & exact BigInt decimal parser (reused by CsvExtras, CSV Grid sort/filter, TableDiff, and phase 07 pivot).
const NumStyle = (() => {
  const PLAIN = /^-?\d+$/;
  const VN = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
  const EN = /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
  const PLAIN_DEC = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
  const LEAD0 = /^[-+]?0\d/;

  const isPlain = s => PLAIN.test(s);
  const isVn = s => VN.test(s);
  const isEn = s => EN.test(s);

  // One number style per column. "27.500" / "1,234" fit both, so they follow cells that fit only one; none ⇒ "en", ambiguous.
  function guess(values) {
    let vn = 0, en = 0, both = 0;
    for (const raw of values) {
      const v = String(raw ?? "").trim();
      if (!v || PLAIN.test(v)) continue;
      const a = VN.test(v), b = EN.test(v);
      if (a && b) both++; else if (a) vn++; else if (b) en++;
    }
    return { style: vn > en ? "vn" : "en", ambiguous: both > 0 && (vn > 0) === (en > 0) };
  }

  const pow10 = k => 10n ** BigInt(k);
  const scaleUp = (d, s) => d.s === s ? d.n : d.n * pow10(s - d.s);

  function parsePlainDecimal(s) {
    if (!PLAIN_DEC.test(s)) return null;
    let t = s.trim(), neg = false;
    if (t[0] === "-") { neg = true; t = t.slice(1); }
    else if (t[0] === "+") t = t.slice(1);
    let exp = 0;
    const eAt = t.search(/e/i);
    if (eAt >= 0) { exp = Number(t.slice(eAt + 1)); t = t.slice(0, eAt); }
    if (!Number.isFinite(exp) || Math.abs(exp) > 80) return null;
    const [ip = "", fp = ""] = t.split(".");
    if (ip.length + fp.length > 80) return null;
    let n = BigInt((ip + fp) || "0"), sc = fp.length;
    if (exp > 0) {
      if (exp >= sc) { n *= pow10(exp - sc); sc = 0; }
      else sc -= exp;
    } else if (exp < 0) sc -= exp;
    if (neg && n !== 0n) n = -n;
    return { n, s: sc };
  }

  function parseDecimal(raw, style = "en", { allowLeadingZero = true } = {}) {
    const t = String(raw ?? "").trim();
    if (!t) return null;
    if (!allowLeadingZero && LEAD0.test(t)) return null;
    if (style === "vn") {
      if (!VN.test(t)) return null;
      return parsePlainDecimal(t.replace(/\./g, "").replace(",", "."));
    }
    if (style === "en") {
      if (EN.test(t)) return parsePlainDecimal(t.replace(/,/g, ""));
      return parsePlainDecimal(t);
    }
    return parsePlainDecimal(t);
  }

  function toNum(raw, style = "en") {
    const t = String(raw ?? "").trim();
    if (!t) return NaN;
    if (style === "vn") return VN.test(t) ? +t.replace(/\./g, "").replace(",", ".") : NaN;
    return EN.test(t) ? +t.replace(/,/g, "") : NaN;
  }

  function compareDec(a, b) {
    const s = Math.max(a.s, b.s), x = scaleUp(a, s), y = scaleUp(b, s);
    return x < y ? -1 : x > y ? 1 : 0;
  }

  function withinDec(a, b, tol) {
    const s = Math.max(a.s, b.s, tol.s);
    const diff = scaleUp(a, s) - scaleUp(b, s);
    const abs = diff < 0n ? -diff : diff;
    return abs <= scaleUp(tol, s);
  }

  function formatDec(d) {
    const neg = d.n < 0n;
    const digits = (neg ? -d.n : d.n).toString().padStart(d.s + 1, "0");
    if (!d.s) return (neg ? "-" : "") + digits;
    const frac = digits.slice(-d.s).replace(/0+$/, "");
    return (neg ? "-" : "") + digits.slice(0, -d.s) + (frac ? "." + frac : "");
  }

  function compareCell(a, b, style = "en") {
    const da = parseDecimal(a, style), db = parseDecimal(b, style);
    if (!da || !db) return null;
    return compareDec(da, db);
  }

  return { isPlain, isVn, isEn, guess, parseDecimal, toNum, compareDec, withinDec, formatDec, compareCell };
})();
