// Table operations, pure (node test): transpose · pivot (sum / count / avg / min / max) · unpivot (id columns → key / value) · drop duplicate rows by columns (keep first / last); tables are { cols, rows } of SqlTabsPure.readTable.
const TableOps = (() => {
  const OPS = ["transpose", "pivot", "unpivot", "dedupe"], AGG = ["sum", "count", "avg", "min", "max"];
  const str = (v, max = 200) => typeof v === "string" ? v.slice(0, max) : "";
  const list = a => Array.isArray(a) ? [...new Set(a.filter(x => typeof x === "string" && x).map(s => s.slice(0, 200)))].slice(0, 50) : [];
  const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;

  function clean(o) {
    return { op: OPS.includes(o?.op) ? o.op : "transpose", row: str(o?.row), col: str(o?.col), val: str(o?.val), agg: AGG.includes(o?.agg) ? o.agg : "sum",
      ids: list(o?.ids), keyName: str(o?.keyName, 100) || "key", valName: str(o?.valName, 100) || "value", by: list(o?.by), keep: o?.keep === "last" ? "last" : "first", trim: o?.trim !== false, ci: o?.ci === true };
  }
  const at = (t, name) => TableCmp.idx(t.cols, name);
  const need = (t, name, what) => { const i = name ? at(t, name) : -1; if (i < 0) throw Object.assign(new Error(what + ": " + (name || "?")), { code: "col", what, name }); return i; };
  const text = v => v == null ? "" : String(v);

  // Matrix transpose of header + rows: the first column becomes the new header.
  function transpose(t) {
    const m = [t.cols, ...t.rows], w = m.reduce((n, r) => Math.max(n, r.length), 0), out = [];
    for (let c = 0; c < w; c++) out.push(m.map(r => r[c] ?? null));
    const [head = [], ...rows] = out;
    return { cols: head.map((h, i) => text(h) || "col" + (i + 1)), rows };
  }

  // One row per distinct `row` value, one column per distinct `col` value (order first seen; no `col` ⇒ one column); cells = agg of `val` (count: rows with a value).
  function pivot(t, o) {
    const r = need(t, o.row, "row"), c = o.col || !o.one ? need(t, o.col, "column") : -1, v = o.agg === "count" && !o.val ? -1 : need(t, o.val, "value");
    const rowKeys = new Map(), colKeys = new Map(), cells = new Map();
    let skipped = 0, blank = 0;
    for (const row of t.rows) {
      const rk = text(row[r]), ck = c < 0 ? "" : text(row[c]);
      if (!rowKeys.has(rk)) rowKeys.set(rk, rowKeys.size);
      if (!colKeys.has(ck)) colKeys.set(ck, colKeys.size);
      const x = v < 0 ? 1 : row[v];
      if (x == null || (typeof x === "string" && !x.trim())) { blank++; continue; }
      const n = typeof x === "number" ? x : NUMBER.test(String(x).trim()) ? +String(x).trim() : NaN;
      if (o.agg !== "count" && Number.isNaN(n)) { skipped++; continue; }
      const k = rowKeys.get(rk) + "," + colKeys.get(ck), a = cells.get(k) || { sum: 0, count: 0, min: Infinity, max: -Infinity };
      if (o.agg !== "count") { a.sum += n; a.min = Math.min(a.min, n); a.max = Math.max(a.max, n); }
      a.count++;
      cells.set(k, a);
    }
    const round = x => Math.round(x * 1e10) / 1e10;
    const value = a => !a ? null : o.agg === "count" ? a.count : o.agg === "avg" ? round(a.sum / a.count) : o.agg === "sum" ? round(a.sum) : a[o.agg];
    const cols = [t.cols[r], ...[...colKeys.keys()].map(k => k || "(empty)")];
    const rows = [...rowKeys.keys()].map((rk, i) => [rk, ...[...colKeys.keys()].map((ck, j) => value(cells.get(i + "," + j)))]);
    return { cols, rows, skipped, blank, keys: [...colKeys.keys()] };
  }

  // Id columns stay, every other column becomes a (key, value) row.
  function unpivot(t, o) {
    const ids = o.ids.map(n => need(t, n, "id")), rest = t.cols.map((n, i) => i).filter(i => !ids.includes(i));
    const cols = [...ids.map(i => t.cols[i]), o.keyName, o.valName], rows = [];
    for (const row of t.rows) for (const i of rest) rows.push([...ids.map(j => row[j] ?? null), t.cols[i], row[i] ?? null]);
    return { cols, rows };
  }

  // Rows with the same values in `by` (all columns when empty) → one row: the first or the last one, original order kept.
  function dedupe(t, o) {
    const by = o.by.length ? o.by.map(n => need(t, n, "column")) : t.cols.map((n, i) => i), seen = new Map(), sep = String.fromCharCode(1);
    const key = row => by.map(i => { let s = text(row[i]); if (o.trim) s = s.trim(); return o.ci ? s.toLowerCase() : s; }).join(sep);
    t.rows.forEach((row, i) => { const k = key(row); if (o.keep === "last" || !seen.has(k)) seen.set(k, i); });
    const keep = new Set(seen.values());
    return { cols: t.cols, rows: t.rows.filter((r, i) => keep.has(i)), dropped: t.rows.length - keep.size };
  }

  const run = (t, o) => o.op === "pivot" ? pivot(t, o) : o.op === "unpivot" ? unpivot(t, o) : o.op === "dedupe" ? dedupe(t, o) : transpose(t);

  // CSV (sep ",") or TSV (sep tab) text of a table; a cell is quoted only when it must be.
  function toText(cols, rows, sep = ",") {
    const cell = v => { const s = v == null ? "" : String(v); return s.includes(sep) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [cols, ...rows].map(r => r.map(cell).join(sep)).join("\n") + "\n";
  }

  return { OPS, AGG, clean, transpose, pivot, unpivot, dedupe, run, toText };
})();
