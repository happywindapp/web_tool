// Commands of phases 20–25: workspace templates, data generator.
function registerPhase20Commands(C, doc, hasDoc) {
  C("workspaceOpen", "Mẫu không gian làm việc: mở (Log, CSV, API… hoặc mẫu của tôi)…", null, () => PowerTools.use(() => Workspaces.pick()));
  C("myOpNew", "Phép của tôi: viết phép mới… (hàm JavaScript, chạy trong sandbox)", null, () => PowerTools.use(() => MyOpsUse.sample("blank")));
  C("myOpStop", "Phép của tôi: dừng phép đang chạy", null, () => MyOpsRunner.stop(), () => typeof MyOpsRunner !== "undefined" && MyOpsRunner.busy);
  C("workspaceManage", "Mẫu không gian làm việc: lưu / đổi tên / nhân bản / xoá…", null, () => PowerTools.use(() => Workspaces.manage()));
  const op = id => () => { const d = doc(); if (d) { RunOp.pick(d, id); Toolbar.sync(); OutputLink.run(d, id); } };
  C("dataGen", "Sinh dữ liệu theo quy tắc từng cột (CREATE TABLE / JSON / danh sách cột), có khoá ngoại và ca lỗi", null, op("data-gen"), hasDoc);
  C("reconcile", "Đối soát 2 bảng: khớp / lệch / chỉ 1 bên / cần kiểm tra, có sai số và gom nhóm", null, op("reconcile"), hasDoc);
  C("dashboard", "Dashboard: biểu đồ đường, cột, tròn, phân tán và bảng tổng hợp từ CSV / JSON / xlsx / kết quả SQL", null, op("dashboard"), hasDoc);
  const notes = fn => () => PowerTools.use(fn);
  C("noteDaily", "Ghi chú hôm nay (Daily Notes)", null, notes(() => DailyNote.open()));
  C("notePanel", "Kho ghi chú: tìm toàn văn, Backlinks, tag, checklist chưa xong", null, () => SidePanels.show("notes"));
  C("noteLinkInsert", "Chèn liên kết tới ghi chú [[…]]", null, () => NoteLinks.insert(), hasDoc);
  C("noteRestore", "Khôi phục ghi chú vừa xoá (tới khi tải lại trang)…", null, () => NoteLinks.restore());
  C("noteGraph", "Đồ thị liên kết ghi chú", null, notes(() => NoteGraph.start()));
  C("noteSite", "Xuất ghi chú thành website HTML offline (ZIP)…", null, notes(() => NoteSite.dialog()));
  C("apiStudio", "API Test Studio: nhập cURL / .http / HAR / OpenAPI / Postman, đặt kỳ vọng, so response giữa 2 môi trường, gửi thử khi bấm Gửi", null, op("api-studio"), hasDoc);
  C("traceLatency", "Trace: gộp ≤ 8 log theo traceId / requestId, xem lỗi, độ trễ P50/P95/P99 và waterfall", null, op("trace-latency"), hasDoc);
}
