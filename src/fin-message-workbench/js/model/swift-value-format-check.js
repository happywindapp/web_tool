// SWIFT format notation ("4!c/15d", "[N]3!a15d", "4*35x", "[ISIN1!e12!c][/2!a/32x]") ⇒ anchored regex; the raw (telex) value is checked, so lengths count after encoding.
const FinFormatCheck = (() => {
  const CLASS = { n: "[0-9]", a: "[A-Z]", c: "[A-Z0-9]", x: "[A-Za-z0-9/\\-?:().,'+ ]", e: " ", h: "[0-9A-F]" };
  const X_CHAR = /[A-Za-z0-9/\-?:().,'+ \n]/;
  const MAX_VALUE = 4000;
  const cache = new Map();

  // Decimal "15d": digits with at most one comma (comma optional — VSD dialects drop it), comma counted in the length.
  const decimal = (n, loose) => `(?=[0-9,]${loose ? "+" : `{1,${n}}`}(?![0-9,]))[0-9]+(?:,[0-9]*)?`;

  function compile(fmt, loose) {
    let re = "", i = 0;
    while (i < fmt.length) {
      const c = fmt[i];
      if (c === "[") { re += "(?:"; i++; continue; }
      if (c === "]") { re += ")?"; i++; continue; }
      if (fmt.startsWith("*x", i)) { re += "[\\s\\S]*"; i += 2; continue; }
      // "16x" up to 16 · "3!n" exactly 3 · "4*35x" up to 4 lines of 35; letters not led by a count are literals ("ISIN", "N").
      const m = /^(\d+)(?:\*(\d+))?(!)?([nacxdeh])/.exec(fmt.slice(i));
      if (!m) { re += c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"); i++; continue; }
      const n = +m[1], cls = m[4], max = k => (loose ? "9999" : String(k));
      if (m[2]) {
        // Empty lines allowed: VSD narratives start with a blank line (70E::REGI).
        const unit = `${CLASS[cls]}{0,${max(+m[2])}}`;
        re += `${unit}(?:\\n${unit}){0,${max(n - 1)}}`;
      } else if (cls === "d") re += decimal(n, loose);
      else if (m[3]) re += `${CLASS[cls]}{${n}}`;
      else re += `${CLASS[cls]}{1,${max(n)}}`;
      i += m[0].length;
    }
    return new RegExp(`^(?:${re})$`);
  }

  function compiled(fmt) {
    if (!cache.has(fmt)) cache.set(fmt, { strict: compile(fmt, false), loose: compile(fmt, true) });
    return cache.get(fmt);
  }

  // Part of the format that describes the value after ":QUAL//".
  const valueFormat = fmt => fmt.replace(/^:4!c\/\/?/, "").replace(/^\[(\d+c)\]\//, "[$1/]");
  const lineSpec = f => { const m = /(\d+)\*(\d+)/.exec(f); return m ? { lines: +m[1], width: +m[2] } : null; };

  // → null when valid, else {rule:"format"|"length"|"line", fmt}; line = a line over its width but the field within lines × width.
  function check(fmt, value) {
    const f = valueFormat(fmt || "");
    if (!f || value === "") return null;
    if (value.length > MAX_VALUE) return { rule: "length", fmt: f };
    const r = compiled(f);
    if (r.strict.test(value)) return null;
    if (!r.loose.test(value)) return { rule: "format", fmt: f };
    const ls = lineSpec(f), lines = value.split("\n");
    const within = ls && lines.length <= ls.lines && value.length - lines.length + 1 <= ls.lines * ls.width;
    return { rule: within ? "line" : "length", fmt: f };
  }

  // First ASCII character outside the SWIFT X set (non-ASCII is reported by the parser as raw Unicode).
  function badChar(value) {
    for (const ch of value) if (ch.charCodeAt(0) < 128 && ch !== "\t" && ch !== "\r" && !X_CHAR.test(ch)) return ch;
    return "";
  }

  // YYYYMMDD or YYMMDD calendar date.
  function validDate(s) {
    const long = s.length === 8, y = long ? +s.slice(0, 4) : 2000 + +s.slice(0, 2), mo = +s.slice(long ? 4 : 2, long ? 6 : 4), d = +s.slice(long ? 6 : 4);
    if (!/^\d+$/.test(s) || (s.length !== 8 && s.length !== 6)) return false;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }

  const validTime = s => /^\d{6}$/.test(s) && +s.slice(0, 2) < 24 && +s.slice(2, 4) < 60 && +s.slice(4, 6) < 60;

  // ISO 6166: 2-letter country + 9 alnum + 1 check digit; Luhn over letters mapped A=10..Z=35.
  function isinOk(code) {
    if (typeof code !== "string" || !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(code)) return false;
    let digits = "";
    for (let i = 0; i < code.length; i++) {
      const c = code.charCodeAt(i);
      digits += c >= 65 ? String(c - 55) : code[i];
    }
    let sum = 0;
    for (let i = digits.length - 1, dbl = false; i >= 0; i--, dbl = !dbl) {
      let d = digits.charCodeAt(i) - 48;
      if (dbl) { d *= 2; if (d > 9) d -= 9; }
      sum += d;
    }
    return sum % 10 === 0;
  }

  // ISO 17442: 18 alnum + 2 check digits (02..98); ISO 7064 Mod 97-10 over letters mapped A=10..Z=35.
  function leiOk(code) {
    if (typeof code !== "string" || !/^[A-Z0-9]{18}[0-9]{2}$/.test(code)) return false;
    const cd = +code.slice(18);
    if (cd < 2 || cd > 98) return false;
    let rem = 0;
    for (let i = 0; i < code.length; i++) {
      const c = code.charCodeAt(i);
      rem = c >= 65 ? (rem * 100 + (c - 55)) % 97 : (rem * 10 + (c - 48)) % 97;
    }
    return rem === 1;
  }

  return { check, badChar, validDate, validTime, valueFormat, isinOk, leiOk };
})();
