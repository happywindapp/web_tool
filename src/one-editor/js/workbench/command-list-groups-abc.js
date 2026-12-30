// Commands for Groups A, B, C features: Multi-Rename, Archive Browser, Smart Anonymizer, Git Log/Blame, Image Annotate, Math Scratchpad, SQL DDL → ERD, Markdown Slides, 3-way Merge.
function registerGroupsAbcCommands(C, doc, hasDoc) {
  C("multiRename", "Explorer: đổi tên hàng loạt (Ctrl+M trong tab folder)…", null, () => {
    const tab = FolderItems.tabIn(Views.focused);
    const nodes = tab ? FolderRows.selection(tab.ui.list.querySelector(".fi-row.sel") || tab.ui.list.querySelector(".fi-row")) : [];
    PowerTools.use(() => MultiRename.open(nodes));
  });
  C("archiveBrowse", "Mở xem file nén (.zip / .tar.gz)…", null, async () => {
    const d = doc();
    if (d?.handle && ArchiveTab.isArchive(d.name)) ArchiveTab.open(await d.handle.getFile(), { name: d.name, handle: d.handle });
    else StatusBar.msg(T("Chuột phải file .zip / .tar.gz trong Explorer → “Mở xem file nén”."), "warn");
  });
  C("anonymize", "🛡 Ẩn danh dữ liệu nhất quán (trước khi hỏi AI)…", null, () => {
    const d = doc();
    if (d) OutputLink.run(d, "anonymize");
  }, () => DataMasking.on() && hasDoc());
  C("gitLog", "Git: lịch sử commit + so 2 nhánh / tag…", null, () => GitHistoryTab.open(GitStatus.list()[0]?.node));
  C("gitBlame", "Git: xem Blame từng dòng của tab đang mở…", null, () => PowerTools.use(() => GitLogBlame.blameActive()), hasDoc);
  C("imageAnnotate", "Ảnh: chú thích ảnh chụp (mũi tên, khung, đánh số, làm mờ)…", null, () => PowerTools.use(() => {
    const t = ImageTab.active();
    if (t) ImageAnnotate.toggle(t, true);
    else StatusBar.msg(T("Mở 1 tab ảnh trước khi chú thích."), "warn");
  }));
  C("scratchpadToggle", "Scratchpad: bật / tắt tính toán live trên tab này", null, () => Scratchpad.toggle(), hasDoc);
  C("scratchpadNew", "Scratchpad: mở ghi chú tính toán live mới (kiểu Soulver)", null, () => Scratchpad.newNote());
  C("sqlDdlErd", "SQL DDL (CREATE TABLE) → ERD / Struct…", null, () => {
    const d = doc();
    if (d) OutputLink.run(d, "sql-erd");
  }, hasDoc);
  C("mdSlides", "🎞 Trình chiếu Markdown (Slide Deck)…", null, () => {
    const d = doc();
    if (d) OutputLink.run(d, "slides");
  }, hasDoc);
  C("compare3Way", "So sánh / Merge 3 chiều (Base · Ours · Theirs)…", null, () => PowerTools.use(() => ThreeWayMerge.open()));
}
