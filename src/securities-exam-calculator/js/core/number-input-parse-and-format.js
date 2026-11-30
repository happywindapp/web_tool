// Number parsing for VI ("10,3" · "1.000") and EN ("10.3" · "1,000") input + locale formatting for answers and step formulas.
const Num = (() => {
  const lang = () => (typeof I18n === "undefined" ? "vi" : I18n.lang);

  // → { value, pct } ; value NaN when the text is not a number. "12%" marks pct so percent fields don't divide twice.
  function read(raw) {
    let s = String(raw ?? "").trim().replace(/[\s _]/g, "").replace(/[−–]/g, "-");
    let pct = false;
    if (s.endsWith("%")) { pct = true; s = s.slice(0, -1); }
    if (!s) return { value: NaN, pct };
    const c = s.includes(","), d = s.includes(".");
    if (c && d) {
      const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
      s = s.split(dec === "," ? "." : ",").join("").replace(",", ".");
    } else if (c) {
      s = lang() === "en" && /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : /^-?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
    } else if (d && lang() !== "en" && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(s)) return { value: NaN, pct };
    return { value: Number(s), pct };
  }

  // Whitespace / semicolon / newline separated list (comma stays a decimal mark in VI).
  const list = raw => String(raw ?? "").split(lang() === "en" ? /[\s;]+|,\s+/ : /[\s;]+/).filter(Boolean).map(x => read(x).value);
  const plain = n => new Intl.NumberFormat(lang(), { maximumFractionDigits: 8, useGrouping: false }).format(n).replace(/^-/, "−");

  const fmtCache = new Map();
  function fmt(n, max = 2, min = 0) {
    if (n == null || Number.isNaN(n)) return "—";
    if (!Number.isFinite(n)) return n > 0 ? "∞" : "−∞";
    const key = lang() + max + "/" + min;
    if (!fmtCache.has(key)) fmtCache.set(key, new Intl.NumberFormat(lang(), { maximumFractionDigits: max, minimumFractionDigits: min }));
    const out = fmtCache.get(key).format(Math.abs(n) < 10 ** -(max + 1) ? 0 : n);
    return out.replace(/^-/, "−");
  }
  const pct = (x, d = 2) => fmt(x * 100, d, Math.min(d, 2)) + "%";
  const fix = (n, d) => fmt(n, d, d);

  // "dd/mm/yyyy" (also - or .) → day number since epoch (UTC); NaN when invalid.
  function day(raw) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(String(raw ?? "").trim());
    if (!m) return NaN;
    const t = Date.UTC(+m[3], +m[2] - 1, +m[1]), dt = new Date(t);
    return dt.getUTCDate() === +m[1] && dt.getUTCMonth() === +m[2] - 1 ? t / 864e5 : NaN;
  }
  // 30/360 (US) day count between two day numbers.
  function days360(a, b) {
    const x = new Date(a * 864e5), y = new Date(b * 864e5);
    const d1 = Math.min(x.getUTCDate(), 30), d2 = y.getUTCDate() === 31 && d1 === 30 ? 30 : y.getUTCDate();
    return (y.getUTCFullYear() - x.getUTCFullYear()) * 360 + (y.getUTCMonth() - x.getUTCMonth()) * 30 + d2 - d1;
  }

  return { read, list, plain, fmt, pct, fix, day, days360 };
})();
