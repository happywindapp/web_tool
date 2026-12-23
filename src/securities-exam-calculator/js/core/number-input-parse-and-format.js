// Number parsing for VI ("10,3" · "1.000") and EN ("10.3" · "1,000") input + locale formatting for answers and step formulas.
const Num = (() => {
  const lang = () => (typeof I18n === "undefined" ? "vi" : I18n.lang);

  const UNIT_RE = /(bps|bp|triệu|trieu|tr|tỷ|ty|bn|k)$/i;
  function splitUnit(s) {
    const m = UNIT_RE.exec(s);
    if (!m) return { body: s, mult: 1, pct: false };
    const u = m[1].toLowerCase(), body = s.slice(0, -u.length);
    if (u === "bp" || u === "bps") return { body, mult: 0.01, pct: true };
    if (u === "k") return { body, mult: 1e3, pct: false };
    if (u === "tr" || u === "trieu" || u === "triệu") return { body, mult: 1e6, pct: false };
    return { body, mult: 1e9, pct: false };
  }

  function parsePlain(raw) {
    let s = String(raw ?? "").trim().replace(/[\s\u00a0_]/g, "").replace(/[−–]/g, "-");
    let pct = false, mult = 1;
    if (s.endsWith("%")) { pct = true; s = s.slice(0, -1); }
    else {
      const u = splitUnit(s);
      s = u.body; mult = u.mult; pct = u.pct;
    }
    if (!s) return { value: NaN, pct };
    const c = s.includes(","), d = s.includes(".");
    if (c && d) {
      const dec = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
      s = s.split(dec === "," ? "." : ",").join("").replace(",", ".");
    } else if (c) {
      s = lang() === "en" && /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : /^-?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
    } else if (d && lang() !== "en" && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return { value: NaN, pct };
    return { value: Number(s) * mult, pct };
  }

  // Safe recursive-descent arithmetic parser for simple expressions (+ - * / () and unit suffixes k/tr/ty/bp/%), no eval.
  function evalExpr(raw) {
    const s = String(raw ?? "").trim().replace(/[−–]/g, "-").replace(/[×]/g, "*").replace(/[÷:]/g, "/");
    if (!s || !/^[0-9.,%\s+\-*/()eEkKtTrRyYbBpPsSnNiIuUệỆỷỶ]+$/.test(s)) return NaN;
    const tokens = [];
    for (let i = 0; i < s.length;) {
      if (/\s/.test(s[i])) { i++; continue; }
      if ("+-*/()".includes(s[i])) { tokens.push(s[i++]); continue; }
      let j = i;
      while (j < s.length && !/[\s+\-*/()]/.test(s[j])) {
        if ((s[j] === "e" || s[j] === "E") && (s[j + 1] === "+" || s[j + 1] === "-")) j += 2;
        else j++;
      }
      const p = parsePlain(s.slice(i, j));
      if (Number.isNaN(p.value)) return NaN;
      tokens.push(p.pct ? p.value / 100 : p.value);
      i = j;
    }
    if (!tokens.length) return NaN;
    let pos = 0;
    const peek = () => tokens[pos];
    const parseAdd = () => {
      let v = parseMul();
      while (peek() === "+" || peek() === "-") v = tokens[pos++] === "+" ? v + parseMul() : v - parseMul();
      return v;
    };
    const parseMul = () => {
      let v = parseUnary();
      while (peek() === "*" || peek() === "/") {
        const op = tokens[pos++], r = parseUnary();
        v = op === "*" ? v * r : r === 0 ? NaN : v / r;
      }
      return v;
    };
    const parseUnary = () => {
      if (peek() === "+") { pos++; return parseUnary(); }
      if (peek() === "-") { pos++; return -parseUnary(); }
      if (peek() === "(") {
        pos++;
        const v = parseAdd();
        if (tokens[pos++] !== ")") return NaN;
        return v;
      }
      const t = tokens[pos++];
      return typeof t === "number" ? t : NaN;
    };
    const res = parseAdd();
    return pos === tokens.length && Number.isFinite(res) ? res : NaN;
  }

  // → { value, pct, expr? } ; value NaN when the text is not a number or valid arithmetic expression.
  function read(raw) {
    const plain = parsePlain(raw);
    if (!Number.isNaN(plain.value)) return plain;
    const str = String(raw ?? "").trim();
    if (/[+\-*/×÷:()]/.test(str)) {
      const val = evalExpr(str);
      if (!Number.isNaN(val)) return { value: val, pct: false, expr: true };
    }
    return plain;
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
