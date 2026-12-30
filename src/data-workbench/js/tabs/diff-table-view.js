// Table-by-key diff helper for the Diff tab using TableCmp: reads CSV/TSV or JSON arrays, supports tolerance, VN/EN numbers, dates, colMap, approx status & CSV export.
const DiffTableView = (() => {
  const esc = Dom.esc;
  const BADGE = { same: ["=", "eq"], approx: ["≈", "approx"], diff: ["≠", "mod"], left: ["−", "del"], right: ["+", "ins"] };

  function readTable(text) {
    const t = TextUtil.stripBom(text).trim();
    if (!t) return { cols: [], rows: [] };
    if (/^[\[{]/.test(t)) {
      const r = JsonTool.parse(t), shape = TableShape.toTable(Val.fromAst(r.ast), { flatten: true });
      const cols = shape.header || Array.from({ length: shape.rows[0]?.length || 0 }, (_, i) => `col${i + 1}`);
      return { cols, rows: shape.rows.map(row => cols.map((_, c) => Val.text(row[c]))) };
    }
    const p = CsvTool.parse(t);
    if (!p.rows.length) return { cols: [], rows: [] };
    const cols = p.rows[0].map((h, i) => h.trim() || `col${i + 1}`);
    return { cols, rows: p.rows.slice(1).map(r => cols.map((_, c) => r[c] ?? "")) };
  }

  function parseTolSpec(raw) {
    const s = String(raw || "").trim();
    if (!s) return { tolRaw: "0", colTol: {} };
    const num = v => {
      const t = v.trim();
      if (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(t)) throw new Error(T("Dung sai không hợp lệ: “{v}” — ví dụ: 0.01 hoặc price:0.01; qty:0", { v: t }));
      return t.replace(",", ".");
    };
    if (!s.includes(":")) return { tolRaw: num(s), colTol: {} };
    const colTol = {};
    let tolRaw = "0";
    // "price:0,01, qty:0": a comma separates entries only when a "column:" follows it.
    for (const part of s.split(/;|,(?=[^,;:]+:)/)) {
      const p = part.trim();
      if (!p) continue;
      if (p.includes(":")) { const [k, v] = p.split(":"); if (k.trim()) colTol[k.trim()] = num(v); }
      else tolRaw = num(p);
    }
    return { tolRaw, colTol };
  }

  function parseColMap(raw) {
    return String(raw || "").split(/[,;\n]+/).map(s => s.trim()).filter(s => s.includes("="))
      .map(s => { const i = s.indexOf("="); return [s.slice(0, i).trim(), s.slice(i + 1).trim()]; })
      .filter(([a, b]) => a && b);
  }

  // Default key over shared + mapped columns: id-like name on either side, else a shared column before a mapped one.
  function guessKey(L, R, colMap) {
    const right = c => (colMap.find(([l]) => l.toLowerCase() === c.toLowerCase()) || [c, c])[1];
    const both = L.cols.filter(c => TableCmp.idx(R.cols, right(c)) >= 0), idLike = c => /(^|_)(id|key|code|no)$|id$/i.test(c);
    return [both.find(c => idLike(c) || idLike(right(c))) || both.find(c => right(c) === c) || both[0]].filter(Boolean);
  }

  function run(textA, textB, keySpec, showMode, extra = {}) {
    const L = readTable(textA), R = readTable(textB);
    if (!L.cols.length || !R.cols.length) throw new Error(T("Cần dữ liệu dạng bảng (CSV/TSV hoặc JSON mảng object) ở cả 2 bên."));
    const colMap = parseColMap(extra.colMap);
    const wanted = String(keySpec || "").split(",").map(s => s.trim()).filter(Boolean);
    const keys = wanted.length ? wanted : (colMap.length ? guessKey(L, R, colMap) : TableCmp.guessKeys(L, R));
    if (!keys.length) throw new Error(T("Hai bảng không có cột chung nào để làm khóa."));
    const { tolRaw, colTol: asTyped } = parseTolSpec(extra.tol), colTol = {};
    const hasL = c => TableCmp.idx(L.cols, c) >= 0, hasR = c => TableCmp.idx(R.cols, c) >= 0;
    const leftOf = c => hasL(c) ? c : (colMap.find(([, r]) => r.toLowerCase() === c.toLowerCase()) || [c])[0];
    for (const [c, v] of Object.entries(asTyped)) colTol[leftOf(c)] = v;
    const unknownCols = [...new Set([...Object.keys(colTol).filter(c => !hasL(c)), ...colMap.flatMap(([l, r]) => [hasL(l) ? "" : l, hasR(r) ? "" : r])])].filter(Boolean);
    const norm = extra.norm && Object.values(extra.norm).some(v => v && v !== "auto") ? extra.norm : null;
    const o = TableCmp.clean({
      keys, show: showMode || "all", tol: tolRaw, tolRaw, colTol, colMap,
      markApprox: tolRaw !== "0" || Object.keys(colTol).length > 0 || colMap.length > 0 || !!norm,
      norm: norm || (tolRaw !== "0" || Object.keys(colTol).length ? { numL: "auto", numR: "auto", dateL: "auto", dateR: "auto" } : null),
    });
    const res = TableCmp.compare(L, R, o);
    const ids = TableCmp.order(res, o.show), MAX = 1000;
    const head = `<tr><th>${esc(T("Trạng thái"))}</th>${keys.map(k => `<th>${esc(k)}</th>`).join("")}${res.cmp.map(c => `<th>${esc(c)}</th>`).join("")}</tr>`;
    const body = ids.slice(0, MAX).map(i => {
      const row = TableCmp.rowAt(L, R, res, i), [sym, cls] = BADGE[row.kind];
      const cells = row.vals.map(([lv, rv], idx) => {
        if (row.diff.includes(idx)) return `<td class="td-chg"><del>${esc(lv ?? "")}</del> → <ins>${esc(rv ?? "")}</ins></td>`;
        if (row.approx && row.approx.includes(idx)) return `<td class="td-approx">${esc(lv ?? "")} ≈ ${esc(rv ?? "")}</td>`;
        return `<td>${esc(lv ?? rv ?? "")}</td>`;
      }).join("");
      return `<tr class="${cls}"><td><b>${sym}</b>${row.dup ? " !" : ""}</td>${row.key.map(k => `<td><b>${esc(k ?? "")}</b></td>`).join("")}${cells}</tr>`;
    }).join("");
    const more = ids.length > MAX ? `<tr class="skip"><td colspan="${1 + keys.length + res.cmp.length}">${esc(T("… hiển thị {n}/{total} hàng đầu tiên", { n: MAX, total: ids.length }))}</td></tr>` : "";
    const html = `<table class="dt tbl-diff"><thead>${head}</thead><tbody>${body}${more}</tbody></table>`;
    const csv = () => {
      const tbl = TableCmp.csvTable(L, R, res, o, ids);
      return CsvTool.stringify([tbl.cols, ...tbl.rows.map(r => r.map(v => v ?? ""))], ",");
    };
    return { html, stats: res.stats, keys, dups: res.dups, warnings: res.warnings || [], skipped: res.skipped, unknownCols, csv };
  }

  return { run, parseTolSpec, parseColMap };
})();
