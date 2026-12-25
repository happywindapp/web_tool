// Commands of phase 19: SQL from a log, template + table, log patterns, Git history, symbols of the folder.
function registerDebugFlowCommands(C, doc, hasDoc) {
  const op = id => () => { const d = doc(); if (d) { RunOp.pick(d, id); Toolbar.sync(); OutputLink.run(d, id); } };
  C("sqlInlineParams", "Log SQL → SQL chạy được (thay tham số vào câu lệnh)", null, op("sql-inline-params"), hasDoc);
  C("sqlCheck", "Kiểm SQL trước khi chạy: thiếu WHERE, xoá bảng, transaction… + câu SELECT xem trước", null, op("sql-check"), hasDoc);
  C("sqlPlan", "Xem execution plan: .sqlplan của SQL Server, EXPLAIN của PostgreSQL", null, op("sql-plan"), hasDoc);
  C("schemaDiff", "So 2 schema (CREATE TABLE hoặc INFORMATION_SCHEMA) + sinh script ALTER nháp", null, op("schema-diff"), hasDoc);
  C("templateFill", "Mẫu + bảng dữ liệu → nhiều đoạn text (1 tab hoặc ZIP mỗi dòng 1 file)", null, op("template-fill"), hasDoc);
  C("gitFileHistory", "Lịch sử Git của file này", null, () => GitHistoryTab.openFile(doc()), () => !!doc()?.handle && GitStatus.list().length > 0);
  C("logPatterns", "Gom mẫu log (log pattern) + so với log gốc: Mới / Mất / Tăng / Giảm", null, op("log-patterns"), hasDoc);
  const go = fn => () => PowerTools.use(() => GoToDef[fn]());
  C("goToDef", "Đi tới định nghĩa (Go to definition)", "Alt+F12", () => { const l = NoteLinks.atCursor(), s = l ? null : SourceMarks.atCursor(); if (l) NoteLinks.follow(l.id, l.raw); else if (s) SourceMarks.open(s); else go("run")(); }, hasDoc);
  C("openSource", "Mở dòng code ghi trong log / stack trace (file:dòng dưới con trỏ)", null, () => SourceMarks.run(), hasDoc);
  C("goBack", "Quay lại vị trí trước khi nhảy", "Alt+Shift+F12", go("back"), () => typeof GoToDef !== "undefined" && GoToDef.canBack());
  C("findUsages", "Tìm nơi dùng từ dưới con trỏ (nguyên từ, trong các file)", null, go("usages"), hasDoc);
  C("folderSymbols", "Tìm symbol trong cả folder (%)", null, () => QuickPick.open("%"));
}
