function InputActions({ S, snapshot, open, refresh }) {
  function transform(fn, emptyMsg, okMsg) {
    const r = fn($("src").value);
    if (!r.count && !r.moved) return LinkIO.note(emptyMsg);
    LinkIO.keep();
    open({ ...snapshot(), text: r.text });
    LinkIO.note(typeof okMsg === "function" ? okMsg(r) : okMsg, "good");
  }
  const unwrapJson = () => transform(t => FixLog.unwrapJsonLogs(t), "", r => T("✔ Đã rút gọn {n} dòng log JSON.", { n: I18n.num(r.count) }));
  const mergeByTime = () => transform(t => FixArchive.sortBySendingTime(t), T("Các message đã đúng thứ tự thời gian SendingTime (52)."), T("✔ Đã gộp & sắp xếp message theo SendingTime (52)."));
  const fixAll910 = () => transform(t => FixCodec.rebuildAll(t, FixLog.extract(t).items), T("Không có message nào sai BodyLength (9) hoặc CheckSum (10)."), r => T("✔ Đã tính lại 9/10 cho {n} message.", { n: I18n.num(r.count) }));

  async function readFiles(files) {
    if (!files || !files.length) return;
    try {
      const r = await FixArchive.readFiles(files);
      if (!r.fileCount) return LinkIO.note(T("✖ Không tìm thấy file log FIX hợp lệ nào."), "bad");
      LinkIO.keep(); open({ text: r.text, opts: {}, chain: null });
      const extra = r.truncated ? " " + T("(đã dừng ở giới hạn dung lượng)") : "";
      LinkIO.note(r.fileCount === 1 ? T("Đã mở {name}", { name: files[0].name }) + extra
        : T("✔ Đã mở {n} file — bấm “⇅ Gộp giờ” nếu cần sắp xếp theo SendingTime (52).", { n: I18n.num(r.fileCount) }) + extra, "good");
    } catch (e) { LinkIO.note(T("✖ Không đọc được file: {msg}", { msg: e.message }), "bad"); }
  }

  function mask(cats, extra) {
    const r = FixMask.apply($("src").value, FixLog.extract($("src").value).items, S.dialect, cats, extra);
    if (!r.count) return LinkIO.note(T("Không có giá trị nhạy cảm nào để che."));
    LinkIO.keep(); const notes = Notes.byIndex(); open({ ...snapshot(), text: r.text }); Notes.setByIndex(notes); refresh();
    LinkIO.note(T("✔ Đã che {n} giá trị (tính lại 9/10 cho message hợp lệ).", { n: r.count }), "good");
  }

  function bind() {
    $("mergeTime").onclick = mergeByTime; $("fixAll910").onclick = fixAll910;
    $("file").onchange = e => { if (e.target.files?.length) readFiles(e.target.files); e.target.value = ""; };
    const body = document.body;
    body.addEventListener("dragover", e => { e.preventDefault(); body.classList.add("drop"); });
    body.addEventListener("dragleave", e => { if (!e.relatedTarget) body.classList.remove("drop"); });
    body.addEventListener("drop", e => { e.preventDefault(); body.classList.remove("drop"); if (e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
  }
  return { bind, mask, unwrapJson };
}
