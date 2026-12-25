// Asks the browser to keep this site's data (navigator.storage.persist): once after the first saved note, never at start; Firefox shows a question for it, so there only on a click in ⚙. The answer is often "no" for file://, hence the backup button beside it.
const KeepData = (() => {
  let asked = false;
  const api = () => typeof navigator.storage?.persist === "function";
  const asks = () => /firefox/i.test(navigator.userAgent);
  const persisted = async () => !!await navigator.storage?.persisted?.().catch(() => false);

  async function noteSaved() {
    if (asked || !api() || asks()) return;
    asked = true;
    try { if (!await persisted() && await navigator.storage.persist()) Settings.changed(); }
    catch (e) { console.warn("One Editor storage persist:", e); }
  }

  async function request() {
    const ok = await persisted() || await navigator.storage.persist().catch(() => false);
    StatusBar.msg(ok ? T("✔ Trình duyệt đã cam kết giữ dữ liệu của One Editor.") : T("Trình duyệt chưa đồng ý giữ dữ liệu — xuất profile để có bản sao lưu ngoài trình duyệt."), ok ? "good" : "warn");
    Settings.changed();
  }

  Settings.add({ id: "keepData", group: "data", type: "info", label: "Trình duyệt giữ dữ liệu", hint: "Chưa cam kết thì trình duyệt có thể tự xoá ghi chú khi ổ đĩa gần đầy — nên xuất profile định kỳ",
    get: async () => await persisted() ? T("Đã cam kết giữ") : api() ? T("Chưa cam kết giữ") : T("Trình duyệt không cho biết."),
    actions: () => [...(api() ? [[T("Yêu cầu giữ"), request]] : []), [T("⬇ Xuất profile…"), Backup.exportNow]] });
  return { noteSaved };
})();
