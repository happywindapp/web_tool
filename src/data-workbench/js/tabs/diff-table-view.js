// Table-by-key diff helper for the Diff tab using TableCmp: reads CSV/TSV or JSON arrays, auto-guesses key columns, renders diff table and exports CSV.
const DiffTableView = (() => {
  const esc = Dom.esc;
  const BADGE = { same: ["=", "eq"], diff: ["≠", "mod"], left: ["−", "del"], right: ["+", "ins"] };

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

  function run(textA, textB, keySpec, showMode) {
    const L = readTable(textA), R = readTable(textB);
    if (!L.cols.length || !R.cols.length) throw new Error(T("Cần dữ liệu dạng bảng (CSV/TSV hoặc JSON mảng object) ở cả 2 bên."));
    const wanted = String(keySpec || "").split(",").map(s => s.trim()).filter(Boolean);
    const keys = wanted.length ? wanted : TableCmp.guessKeys(L, R);
    if (!keys.length) throw new Error(T("Hai bảng không có cột chung nào để làm khóa."));
    const o = TableCmp.clean({ keys, show: showMode || "all" });
    const res = TableCmp.compare(L, R, o);
    const ids = TableCmp.order(res, o.show), MAX = 1000;
    const head = `<tr><th>${esc(T("Trạng thái"))}</th>${keys.map(k => `<th>${esc(k)}</th>`).join("")}${res.cmp.map(c => `<th>${esc(c)}</th>`).join("")}</tr>`;
    const body = ids.slice(0, MAX).map(i => {
      const row = TableCmp.rowAt(L, R, res, i), [sym, cls] = BADGE[row.kind];
      const cells = row.vals.map(([lv, rv], idx) => {
        if (!row.diff.includes(idx)) return `<td>${esc(lv ?? rv ?? "")}</td>`;
        return `<td class="td-chg"><del>${esc(lv ?? "")}</del> → <ins>${esc(rv ?? "")}</ins></td>`;
      }).join("");
      return `<tr class="${cls}"><td><b>${sym}</b>${row.dup ? " !" : ""}</td>${row.key.map(k => `<td><b>${esc(k ?? "")}</b></td>`).join("")}${cells}</tr>`;
    }).join("");
    const more = ids.length > MAX ? `<tr class="skip"><td colspan="${1 + keys.length + res.cmp.length}">${esc(T("… hiển thị {n}/{total} hàng đầu tiên", { n: MAX, total: ids.length }))}</td></tr>` : "";
    const html = `<table class="dt tbl-diff"><thead>${head}</thead><tbody>${body}${more}</tbody></table>`;
    const csv = () => {
      const tbl = TableCmp.csvTable(L, R, res, o, ids);
      return CsvTool.stringify([tbl.cols, ...tbl.rows.map(r => r.map(v => v ?? ""))], ",");
    };
    return { html, stats: res.stats, keys, dups: res.dups, csv };
  }

  return { run };
})();
