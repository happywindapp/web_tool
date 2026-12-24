// 📕 PDF 🧹 sanitize (18g): scan the file the pages make (scripts, auto actions, launch, attachments, web links, comments, XMP) → tick what goes → a new PDF tab + what was removed.
const PdfSanitize = (() => {
  const { mk } = PowerUi;
  const LABELS = { js: "JavaScript (trong link, nút, form)", aa: "Hành động tự chạy (/AA: mở trang, rê chuột, đổi ô form…)", launch: "Lệnh mở chương trình / file ngoài (Launch)",
    files: "File đính kèm trên trang", media: "Media / 3D / RichMedia nhúng (có thể chứa script)", links: "Link ra ngoài (web, file khác, gửi form)", annots: "Ghi chú / highlight / chú thích (annotation)", xmp: "Metadata XMP trong trang / ảnh / font" };
  const DOC = { open: "lệnh chạy khi mở file (OpenAction)", aa: "hành động tự chạy cấp tài liệu", js: "JavaScript cấp tài liệu", files: "file đính kèm cấp tài liệu", xmp: "XMP của tài liệu" };
  const ON = new Set(["js", "aa", "launch", "files", "media", "xmp"]);
  // { kind: n } → "2 JavaScript, 1 file đính kèm…" (only kinds with n > 0).
  const SHORT = { js: "JavaScript", aa: "hành động tự chạy", launch: "lệnh Launch", files: "file đính kèm", media: "media nhúng", links: "link ra ngoài", annots: "annotation", xmp: "XMP" };
  const line = n => Object.entries(n).filter(x => x[1]).map(([k, v]) => v + " " + T(SHORT[k])).join(", ");

  function dialog(t) {
    if (!PdfSecure.ready(t)) return;
    try { PdfBuild.check(PdfEdit.srcList(t), t.pages); } catch (e) { StatusBar.msg(e.message, "bad"); return; }
    const list = mk("div", "pdt-clean"), boxes = {};
    let scanned = null, failed = "";
    list.append(mk("p", "", T("Đang quét…")));
    const ui = SplitJoin.dialog(T("🧹 Làm sạch “{name}”", { name: t.doc.name }), [list, mk("div", "sj-plan", T("Ghi ra file mới ở view bên cạnh; file đang mở giữ nguyên."))], T("Gỡ & tạo file mới"), async ui => {
      if (!scanned) return PdfText.bad(ui, failed ? T("Không quét được: {msg}", { msg: failed }) : T("Chưa quét xong."));
      const pick = Object.fromEntries(PdfSecPure.CATS.filter(k => boxes[k]?.checked).map(k => [k, true]));
      if (!Object.keys(pick).length && !scanned.doc.length) return PdfText.bad(ui, T("Chưa chọn mục nào để gỡ."));
      let gone = null;
      const name = await PdfSecure.write(t, PdfEdit.encryptOf(t), { clean: pick }, "clean", ui, p => { if (p?.clean) gone = p.clean; });
      const done = line(Object.fromEntries(Object.entries(gone || {}).filter(([k]) => pick[k]))), doc = scanned.doc.map(k => T(DOC[k])).join(", ");
      PdfEdit.report(t, T("🧹 “{name}” (chưa lưu): đã gỡ {list}.", { name, list: [done, doc].filter(Boolean).join("; ") || T("không có gì") }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    PdfBuild.scan(PdfEdit.srcList(t), t.pages).then(r => {
      scanned = r;
      const rows = PdfSecPure.CATS.map(k => {
        const n = r.found[k] || 0, c = mk("input", "", null, { type: "checkbox", checked: n > 0 && ON.has(k), disabled: !n }), l = mk("label", "sj-opt" + (n ? "" : " off"));
        boxes[k] = c;
        l.append(c, " " + T(LABELS[k]) + " — " + n);
        return l;
      });
      const any = Object.values(r.found).some(Boolean);
      list.replaceChildren(...(any ? rows : [mk("p", "", T("Không thấy script, link, file đính kèm hay annotation nào trên các trang."))]),
        ...(r.doc.length ? [mk("div", "sj-plan warn", T("Cấp tài liệu — luôn bỏ khi ghi lại: {list}.", { list: r.doc.map(k => T(DOC[k])).join(", ") }))] : []));
    }).catch(e => { console.warn("One Editor PDF sanitize scan:", e); failed = e.message; list.replaceChildren(mk("p", "bad", T("Không quét được: {msg}", { msg: e.message }))); });
  }

  return { dialog, line };
})();
