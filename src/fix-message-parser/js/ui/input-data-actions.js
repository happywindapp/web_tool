function InputActions({ S, refresh, parse, select, opts, revealIndex, dictLabel, ctx }) {
  const snapshot = () => ({ text: $("src").value, opts: opts(), sel: S.sel, chain: ChainPick.save(), notes: Notes.all(), ...ColView.get() });
  const suggestName = () => { const m = S.msgs.find(x => x.get("55")) || S.msgs[0]; return [m && m.get("55"), m && (m.get("52") || "").slice(0, 8), dictLabel()].filter(Boolean).join(" · "); };
  function open(p) {
    Dom.writeOpts(p.opts); Notes.load(p.notes); ColView.set(p);
    $("src").value = p.text; ChainPick.load(p.chain); parse(true);
    if (Number.isInteger(p.sel) && S.vis.includes(p.sel)) revealIndex(p.sel);
  }

  function transform(fn, emptyMsg, okMsg) {
    const r = fn($("src").value);
    if (!r.count && !r.moved) return LinkIO.note(emptyMsg);
    LinkIO.keep();
    open({ ...snapshot(), text: r.text });
    LinkIO.note(typeof okMsg === "function" ? okMsg(r) : okMsg, "good");
  }
  const unwrapJson = () => transform(t => FixLog.unwrapJsonLogs(t), "", r => T("✔ Đã rút gọn {n} dòng log JSON.", { n: I18n.num(r.count) }));
  const mergeByTime = () => LogMergeDialog($("src").value, text => {
    LinkIO.keep(true);
    open({ ...snapshot(), text });
  });
  const fixAll910 = () => transform(t => FixCodec.rebuildAll(t, FixLog.extract(t).items), T("Không có message nào sai BodyLength (9) hoặc CheckSum (10)."), r => T("✔ Đã tính lại 9/10 cho {n} message.", { n: I18n.num(r.count) }));

  async function readFiles(files) {
    if (!files || !files.length) return;
    files = [...files]; // resetting the input empties its live FileList while we await
    try {
      const r = await FixArchive.readFiles(files);
      if (!r.fileCount && r.truncated) return LinkIO.note(T("Vượt giới hạn mở file 50 MB."), "bad");
      if (!r.fileCount) return LinkIO.note(T("✖ Không tìm thấy file log FIX hợp lệ nào."), "bad");
      LinkIO.keep(); open({ text: r.text, opts: {}, chain: null });
      const extra = r.truncated ? " " + T("(đã dừng ở giới hạn dung lượng)") : "";
      LinkIO.note(r.fileCount === 1 ? T("Đã mở {name}", { name: files[0].name }) + extra
        : T("✔ Đã mở {n} file — bấm “⇅ Gộp giờ” để xem giờ từng nguồn.", { n: I18n.num(r.fileCount) }) + extra, "good");
    } catch (e) { LinkIO.note(T("✖ Không đọc được file: {msg}", { msg: e.message }), "bad"); }
  }

  function mask(cats, extra) {
    const r = FixMask.apply($("src").value, FixLog.extract($("src").value).items, S.dialect, cats, extra);
    if (!r.count) return LinkIO.note(T("Không có giá trị nhạy cảm nào để che."));
    LinkIO.keep(); const notes = Notes.byIndex(); open({ ...snapshot(), text: r.text }); Notes.setByIndex(notes); refresh();
    LinkIO.note(T("✔ Đã che {n} giá trị (tính lại 9/10 cho message hợp lệ).", { n: r.count }), "good");
  }

  function fromCaret() {
    const line = InputView.caretLine();
    let i = -1;
    S.msgs.forEach((m, k) => { if (m.line <= line) i = k; });
    if (i >= 0 && i !== S.sel) select(i, true, true);
  }

  function bind(saved) {
    $("clear").onclick = () => { LinkIO.keep(); saved.forget(); open({ text: "", opts: { q: "" }, chain: null }); };
    $("csv").onclick = () => Dom.download(Timeline.csv(S.msgs, S.vis, ctx()), "fix-messages.csv", "text/csv;charset=utf-8");
    $("json").onclick = () => Dom.download(JSON.stringify(S.vis.map(i => Detail.json(S.msgs[i], S.dict, opts().tz, Notes.get(i))), null, 2), "fix-messages.json", "application/json");
    InputView.init((mi, fi) => { const m = S.msgs[mi], f = m && m.fields[fi]; return f && f.tag !== null ? TagInfo.tooltip(S.dict, m, f, opts().tz) : ""; });
    $("src").addEventListener("input", Dom.debounce(() => parse(), 250));
    $("src").addEventListener("click", fromCaret); $("src").addEventListener("keyup", fromCaret);
    $("mergeTime").onclick = mergeByTime; $("fixAll910").onclick = fixAll910;
    $("file").onchange = e => { if (e.target.files?.length) readFiles(e.target.files); e.target.value = ""; };
    const body = document.body;
    body.addEventListener("dragover", e => { e.preventDefault(); body.classList.add("drop"); });
    body.addEventListener("dragleave", e => { if (!e.relatedTarget) body.classList.remove("drop"); });
    body.addEventListener("drop", e => { e.preventDefault(); body.classList.remove("drop"); if (e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
  }
  return { bind, mask, unwrapJson, snapshot, open, suggestName };
}
