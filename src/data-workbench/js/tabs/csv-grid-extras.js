// Pure helpers for CSV Grid tab: column stats, extended filters (range/empty/notempty/regex), dedupe, trim, find/replace, transpose, and bounded undo/redo stack.
const CsvExtras = (() => {
  const NUM = /^-?\d+(?:\.\d+)?$/;
  const OPS = { has: "∋", eq: "=", neq: "≠", range: "∈", empty: "∅", notempty: "≠∅", regex: "~/" };

  function matchOne(f, raw) {
    const v = String(raw ?? "");
    if (f.op === "empty") return v.trim() === "";
    if (f.op === "notempty") return v.trim() !== "";
    if (f.op === "eq") return v === f.v;
    if (f.op === "neq") return v !== f.v;
    if (f.op === "regex") { try { return new RegExp(f.v, "i").test(v); } catch { return false; } }
    if (f.op === "range") {
      const a = (f.v || "").trim(), b = (f.v2 || "").trim(), t = v.trim();
      if (!t) return false;
      if ((!a || NUM.test(a)) && (!b || NUM.test(b)) && NUM.test(t)) return (!a || +t >= +a) && (!b || +t <= +b);
      return (!a || t >= a) && (!b || t <= b + "\uffff");
    }
    return v.toLowerCase().includes((f.v || "").toLowerCase());
  }

  const matchAll = (filters, valueOf) => filters.every(f => matchOne(f, valueOf(f.col)));

  // One number style per column. "27.500" and "1,234" fit both, so they follow the cells that fit only one; none ⇒ "en", ambiguous.
  const PLAIN = /^-?\d+$/, VN = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/, EN = /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
  function numStyle(values) {
    let vn = 0, en = 0, both = 0;
    for (const v of values) {
      if (PLAIN.test(v)) continue;
      const a = VN.test(v), b = EN.test(v);
      if (a && b) both++; else if (a) vn++; else if (b) en++;
    }
    return { style: vn > en ? "vn" : "en", ambiguous: both > 0 && (vn > 0) === (en > 0) };
  }
  const toNum = (v, style) => style === "vn" ? (VN.test(v) ? +v.replace(/\./g, "").replace(",", ".") : NaN) : EN.test(v) ? +v.replace(/,/g, "") : NaN;

  function colStats(rows, c, want = "") {
    const guess = numStyle(rows.map(r => String(r[c] ?? "").trim())), style = want || guess.style;
    let nonEmpty = 0, numCount = 0, sum = 0, min = Infinity, max = -Infinity;
    const uniq = new Set();
    for (const r of rows) {
      const v = String(r[c] ?? "").trim();
      if (!v) continue;
      nonEmpty++; uniq.add(v);
      const n = toNum(v, style);
      if (!Number.isNaN(n)) { numCount++; sum += n; if (n < min) min = n; if (n > max) max = n; }
    }
    const round = n => Math.round(n * 1e6) / 1e6;
    return { total: rows.length, nonEmpty, empty: rows.length - nonEmpty, unique: uniq.size, style, ambiguous: !want && guess.ambiguous,
      numCount, sum: numCount ? round(sum) : null, avg: numCount ? round(sum / numCount) : null, min: numCount ? min : null, max: numCount ? max : null };
  }

  function dedupe(rows, colIdx = -1, ci = false) {
    const seen = new Set(), kept = [];
    for (const r of rows) {
      const key = (colIdx >= 0 ? String(r[colIdx] ?? "") : r.join("\u0001")).trim();
      const k = ci ? key.toLowerCase() : key;
      if (seen.has(k)) continue;
      seen.add(k); kept.push(r);
    }
    return { rows: kept, dropped: rows.length - kept.length };
  }

  function trimAll(head, rows) {
    let changed = 0;
    const h = head.map(s => { const t = String(s ?? "").trim().replace(/[ \t]{2,}/g, " "); if (t !== s) changed++; return t; });
    const rs = rows.map(r => r.map(s => { const t = String(s ?? "").trim(); if (t !== s) changed++; return t; }));
    return { head: h, rows: rs, changed };
  }

  function findReplace(rows, colIdx, find, rep, useRegex = false) {
    if (!find) return { rows, count: 0 };
    const re = useRegex ? new RegExp(find, "g") : new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    let count = 0;
    const out = rows.map(r => r.map((v, c) => {
      if (colIdx >= 0 && c !== colIdx) return v;
      const s = String(v ?? "");
      const next = s.replace(re, () => { count++; return rep; });
      return next;
    }));
    return { rows: out, count };
  }

  function transpose(head, rows) {
    const m = [head, ...rows], w = m.reduce((n, r) => Math.max(n, r.length), 0), out = [];
    for (let c = 0; c < w; c++) out.push(m.map(r => String(r[c] ?? "")));
    const [h = [], ...rs] = out;
    return { head: h.map((x, i) => x || `col${i + 1}`), rows: rs };
  }

  function History(limit = 30) {
    const past = [], future = [];
    const clone = s => ({ head: s.head.slice(), rows: s.rows.map(r => r.slice()) });
    return {
      clear() { past.length = 0; future.length = 0; },
      push(state) { past.push(clone(state)); if (past.length > limit) past.shift(); future.length = 0; },
      undo(cur) { if (!past.length) return null; future.push(clone(cur)); return past.pop(); },
      redo(cur) { if (!future.length) return null; past.push(clone(cur)); return future.pop(); },
      get canUndo() { return past.length > 0; },
      get canRedo() { return future.length > 0; },
    };
  }

  return { OPS, matchOne, matchAll, colStats, dedupe, trimAll, findReplace, transpose, History };
})();
