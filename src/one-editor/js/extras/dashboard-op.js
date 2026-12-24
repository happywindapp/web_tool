// "dashboard" op: a CSV / TSV / JSON-array tab, an xlsx sheet or a SQL result (as a CSV tab) → charts and tables sharing one set of filters. The table stays in RAM with the pane; options hold column names and rules, never rows.
const DashOp = (() => {
  const OP = "dashboard", MAX_ROWS = 200000, MAX_CHARS = 60000000, saved = SavedConfigs.create("dashboard", 1), origin = new Map();
  const opts = srcId => PowerUi.opts(srcId, OP, DashData.clean, () => DashData.clean({}));
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const stamp = d => d.hex ? d.file || d.handle || d.hex : d.state ? d.state.doc : d.text;
  const none = () => warn(T("Cần tab CSV / TSV / JSON-mảng hoặc xlsx để dựng dashboard."));

  async function run(t, c) {
    const src = Docs.get(c.id), base = { kind: "dash", srcId: c.id, name: src.name, tabs: TableCmpOp.candidates(src).map(d => ({ id: d.id, name: d.name })) };
    await PowerUi.fresh(src);
    const at = stamp(src), fail = e => ({ text: "", view: { ...base, o: opts(c.id), table: null, at }, error: e });
    if (!SqlOp.dataTabs(src).includes(src) && FileOpen.binKind(src.name) !== "xlsx") return fail(none());
    const side = await TableCmpOp.sideOf(src);
    if (side.text.length > MAX_CHARS) return fail(warn(T("Dữ liệu lớn hơn {mb} MB — lọc bớt bằng SQL trên tab rồi dựng lại.", { mb: MAX_CHARS / 1e6 })));
    let table;
    try { table = SqlTabsPure.readTable(side.text, side.lang, true); } catch (e) { return fail(warn(/array of objects/.test(e.message) ? T("JSON phải là mảng các object (mỗi object 1 dòng).") : e.message)); }
    if (!table.cols.length || !table.rows.length) return fail(warn(T("Bảng không có dòng dữ liệu nào.")));
    if (table.rows.length > MAX_ROWS) return fail(warn(T("Bảng có {n} dòng, dashboard nhận tối đa {max} — gom bớt bằng SQL trên tab.", { n: I18n.num(table.rows.length), max: I18n.num(MAX_ROWS) })));
    let o = opts(c.id);
    if (!o.set) { o = { ...DashData.guess(table), set: true }; PowerUi.saveOpts(c.id, OP, o); }
    const f = DashData.filter(table, o.filters), first = o.charts.map(x => [x, DashData.chart(table, f.idx, x)]).find(([, r]) => !r.error), notes = [T("{n} dòng, {k} biểu đồ.", { n: I18n.num(table.rows.length), k: o.charts.length })];
    if (table.extra) notes.push(T("{n} dòng có nhiều ô hơn tiêu đề — ô thừa bị bỏ.", { n: I18n.num(table.extra) }));
    if (table.open) notes.push(T("Dấu nháy kép mở ở dòng {line} không có dấu đóng — phần còn lại bị đọc thành 1 ô.", { line: I18n.num(table.open) }));
    return { text: first ? DashData.rowsTable(first[1], first[0], DashExport.label).map(r => CsvSafe.row(r)).join("") : "", notes, tone: table.extra || table.open ? "warn" : undefined, view: { ...base, label: side.label, o, table, at, time: Date.now(), hash: SqlTabsPure.hash(side.text) } };
  }

  // Pane edits keep the table: only the options are saved.
  const keep = (srcId, o) => PowerUi.saveOpts(srcId, OP, DashData.clean({ ...o, set: true }));
  const refresh = srcId => { const src = Docs.get(srcId); if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng.")); return OutputLink.run(src, OP); };
  // Same charts on another tab; columns it lacks are named in the pane.
  function retarget(o, id) { const src = Docs.get(id); if (!src) return; PowerUi.saveOpts(id, OP, DashData.clean({ ...o, set: true })); RunOp.pick(src, OP); return OutputLink.run(src, OP); }

  // "" fresh · "gone" · "changed" · "sql" (a tab the query read has changed since).
  function state(d) {
    const src = Docs.get(d.srcId), from = origin.get(d.srcId);
    if (!src) return "gone";
    if (d.at && stamp(src) !== d.at) return "changed";
    return from && (from.tabs.some(([id, x]) => { const q = Docs.get(id); return !q || stamp(q) !== x; }) || SqlOp.opts(from.srcId).query !== from.query) ? "sql" : "";
  }
  async function fromSql(srcId, gi) {
    const sql = Docs.get(srcId);
    if (!sql) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    const from = { srcId, query: SqlOp.opts(srcId).query, tabs: SqlOp.dataTabs(sql).map(d => [d.id, stamp(d)]) }, text = await SqlOp.exportText("csv", srcId);
    const doc = Docs.create({ kind: "temp", name: "query-result.csv", lang: "CSV", text });
    origin.set(doc.id, from);
    Views.open(doc, gi, true);
    RunOp.pick(doc, OP);
    return OutputLink.run(doc, OP);
  }

  async function share(srcId) {
    const src = Docs.get(srcId);
    if (!src) throw warn(T("Tab nguồn của kết quả này đã đóng."));
    if (src.hex) throw warn(T("Sheet xlsx là nhị phân — mở sheet thành CSV rồi chia sẻ."));
    await PowerUi.shareLink({ v: 1, views: [[{ n: src.name, l: src.lang || "", t: Docs.text(src) }], []], run: OP, opts: opts(srcId) }, n => T("🔗 Đã chép link dashboard ({n} ký tự) — link chứa cả bảng dữ liệu nguồn.", { n }));
  }
  const config = o => { const { set, ...c } = DashData.clean(o); return c; };
  return { run, opts, keep, refresh, retarget, state, fromSql, share, saved, config };
})();
