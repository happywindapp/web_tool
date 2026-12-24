// Reconciliation, part 1, pure (also runs in the Worker): one cell → its normalised value. Money and numbers are exact decimals (BigInt × 10^-scale); empty stays empty, a value that cannot be read is "bad", every change of the written value has a reason code.
function reconNormFactory() {
  const KINDS = ["text", "status", "number", "money", "date", "datetime"], DAY = 86400000;
  const SYMBOL = { "₫": "VND", "đ": "VND", "VN\u0110": "VND", "$": "USD", "€": "EUR", "£": "GBP", "¥": "JPY" }, EMPTY = { k: "empty", s: "" };
  const CUR = "(VN\u0110|[A-Z]{3}|[₫\u0111$€£¥])", PRE = new RegExp("^" + CUR + "\\s*(?=[\\d.,(+-])", "i"), POST = new RegExp("\\s*" + CUR + "$", "i");
  const GROUP = { ".": /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/, ",": /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/ }, PLAIN = { ".": /^(?:\d+\.?\d*|\.\d+)$/, ",": /^(?:\d+,?\d*|,\d+)$/ };

  // Decimals: { n: BigInt, s: digits after the point }.
  const pow = k => 10n ** BigInt(k);
  const up = (a, s) => a.s === s ? a.n : a.n * pow(s - a.s);
  function add(a, b) { const s = Math.max(a.s, b.s); return { n: up(a, s) + up(b, s), s }; }
  const sub = (a, b) => add(a, { n: -b.n, s: b.s });
  function str(d) {
    const neg = d.n < 0n;
    let t = (neg ? -d.n : d.n).toString().padStart(d.s + 1, "0"), f = d.s ? t.slice(-d.s).replace(/0+$/, "") : "";
    return (neg ? "-" : "") + (d.s ? t.slice(0, -d.s) : t) + (f ? "." + f : "");
  }
  // |a| ≤ tol
  function within(a, tol) { const s = Math.max(a.s, tol.s), x = up(a, s); return (x < 0n ? -x : x) <= up(tol, s); }

  // fmt = the decimal mark of the side; unit = power of ten the written number is multiplied by. → { d, cur, group } | null
  function decimal(raw, fmt, unit = 0, money = false) {
    let t = raw.trim(), neg = false, cur = "";
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
    const sign = () => { const m = /^[+\-\u2212]\s*/.exec(t); if (m) { if (neg) return false; neg = m[0][0] !== "+"; t = t.slice(m[0].length); } return true; };
    if (!sign()) return null;
    if (money) {
      const m = PRE.exec(t) || POST.exec(t);
      if (m) { cur = SYMBOL[m[1]] || SYMBOL[m[1].toLowerCase()] || SYMBOL[m[1].toUpperCase()] || m[1].toUpperCase(); t = t.replace(m[0], "").trim(); if (/^[+\-\u2212]/.test(t) && !sign()) return null; }
    }
    const spaced = /^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(t);
    if (spaced) t = t.replace(/[ \u00a0\u202f]/g, "");
    let exp = 0;
    const e = /^([\d.,]+)e([+-]?\d{1,3})$/i.exec(t);
    if (e) { exp = +e[2]; t = e[1]; }
    const group = !e && !spaced && GROUP[fmt].test(t);
    if (!group && !PLAIN[fmt].test(t)) return null;
    const [i, f = ""] = t.replace(fmt === "." ? /,/g : /\./g, "").split(fmt === "." ? "." : ",");
    if (i.length + f.length > 60 || Math.abs(exp) > 60) return null;
    let d = { n: BigInt((i + f) || "0"), s: f.length };
    const p = exp + unit;
    if (p > 0) d = p >= d.s ? { n: d.n * pow(p - d.s), s: 0 } : { n: d.n, s: d.s - p };
    else if (p < 0) d = { n: d.n, s: d.s - p };
    if (neg) d.n = -d.n;
    return { d, cur, group: group || spaced };
  }

  // fmt: "dmy" | "mdy" for 05/12/2026; yyyy-mm-dd and yyyymmdd are read either way. → ms (UTC) | null
  function date(raw, fmt) {
    const m = /^(\d{1,4})([-/.])(\d{1,2})\2(\d{1,4})(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(raw) || /^(\d{4})()(\d{2})(\d{2})$/.exec(raw);
    if (!m) return null;
    let y, mo, d;
    if (m[1].length === 4) [y, mo, d] = [m[1], m[3], m[4]];
    else if (m[4].length === 4 && m[1].length < 3) [y, mo, d] = fmt === "mdy" ? [m[4], m[1], m[3]] : [m[4], m[3], m[1]];
    else return null;
    const h = +(m[5] || 0), mi = +(m[6] || 0), s = +(m[7] || 0), t = Date.UTC(+y, mo - 1, +d, h, mi, s), x = new Date(t);
    if (d.length > 2 || h > 23 || mi > 59 || s > 59 || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== +d || x.getUTCFullYear() !== +y) return null;
    const z = m[8] && !/^z$/i.test(m[8]) ? (m[8][0] === "-" ? -1 : 1) * (+m[8].slice(1, 3) * 60 + +m[8].slice(-2)) : 0;
    return { t: t - z * 60000, day: Date.UTC(+y, mo - 1, +d), time: m[5] !== undefined, zone: !!z };
  }
  const iso = (t, time) => { const s = new Date(t).toISOString(); return time ? s.slice(0, 19).replace("T", " ") : s.slice(0, 10); };

  // side: { num: "." | ",", date: "dmy" | "mdy" }; c: { kind, ci, unit, map }. → { k: "ok" | "empty" | "bad", s, d?, cur?, t?, fix: code | "" }
  function cell(v, c, side) {
    if (v == null) return EMPTY;
    const raw = String(v), t = raw.trim();
    if (t === "") return EMPTY;
    const spaces = t === raw ? "" : "space";
    if (c.kind === "number" || c.kind === "money") {
      const r = decimal(t, side.num, c.unit || 0, c.kind === "money");
      if (!r) return { k: "bad", s: t };
      const s = str(r.d);
      return { k: "ok", s: s + (r.cur ? " " + r.cur : ""), d: r.d, cur: r.cur, fix: c.unit ? "unit" : r.cur ? "currency" : r.group ? "group" : s !== t ? "number" : spaces };
    }
    if (c.kind === "date" || c.kind === "datetime") {
      const r = date(t, side.date), full = c.kind === "datetime";
      if (!r) return { k: "bad", s: t };
      const day = full ? r.t : r.day, s = iso(day, full);
      return { k: "ok", s, t: day, fix: !full && r.time ? "time" : r.zone ? "zone" : s !== t ? "date" : spaces };
    }
    const n = t.normalize("NFC");
    if (c.kind === "status") {
      const low = n.toLowerCase(), to = c.map?.get(low), s = (to ?? n).toUpperCase();
      return { k: "ok", s, fix: to !== undefined ? "map" : s !== n ? "case" : spaces };
    }
    const s = c.ci ? n.toLowerCase() : n;
    return { k: "ok", s, fix: s !== n ? "case" : n !== t ? "unicode" : spaces };
  }

  // "MATCHED = Done; FILLED = Done" → Map(lower case → canonical).
  function statusMap(text) {
    const m = new Map();
    for (const p of String(text || "").split(/[;\n]/)) { const i = p.indexOf("="); if (i > 0 && p.slice(i + 1).trim()) m.set(p.slice(0, i).trim().normalize("NFC").toLowerCase(), p.slice(i + 1).trim().normalize("NFC")); }
    return m;
  }

  // JSON numbers keep every digit: literals are quoted before parsing, only for plain cells.
  function readJson(text) {
    const list = JSON.parse(text);
    if (!Array.isArray(list) || list.some(o => !o || typeof o !== "object" || Array.isArray(o))) throw new Error("JSON must be an array of objects");
    const exact = JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, m => m[0] === '"' ? m : '"' + m + '"'));
    const cols = [], seen = new Set();
    for (const o of list) for (const k of Object.keys(o)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
    return { cols, rows: list.map((o, i) => cols.map(c => { const v = Object.hasOwn(o, c) ? o[c] : null; return v == null ? null : typeof v === "object" ? JSON.stringify(v) : typeof v === "number" ? exact[i][c] : String(v); })) };
  }

  return { KINDS, DAY, decimal, date, iso, cell, add, sub, str, within, statusMap, readJson };
}
const ReconNorm = reconNormFactory();
