// 📕 PDF 🛡 menu (18g): set / remove the password (AES-256 / AES-128 + permissions), edit / clear metadata — each writes a new PDF tab beside this one; sanitize, redact, blank pages, repair live in their own modules.
const PdfSecure = (() => {
  const { mk } = PowerUi, S = PdfSecPure;
  const lab = (...x) => { const l = mk("label", "sj-opt"); l.append(...x); return l; };
  const field = (type, value = "") => mk("input", "pdt-sec-in", null, { type, value, autocomplete: "off", spellcheck: false });
  const E = (label, run, off) => { const b = TabMenu.entry(label, "", run); b.disabled = !!off; return b; };

  function menu(t, at) {
    const r = at.getBoundingClientRect(), locked = t.srcs[0]?.password != null;
    TabMenu.show([mk("div", "menu-head", T("Bảo mật & làm sạch")), E(T("🔒 Đặt mật khẩu & quyền → file mới…"), () => password(t)), E(T("🔓 Bỏ mật khẩu → file mới"), () => unlock(t), !locked),
      E(T("🏷 Metadata (Title, Author…) → file mới…"), () => metadata(t)), E(T("🧹 Làm sạch: script, link, file đính kèm… → file mới…"), () => PdfSanitize.dialog(t)),
      E(T("⬛ Che thông tin (redact)…"), () => PdfRedact.start(t)), E(T("▢ Tìm & xoá trang trắng…"), () => PdfRepair.blanks(t)), E(T("🛠 Sửa file hỏng → file mới"), () => PdfRepair.repair(t))], r.left, r.bottom);
  }

  // Build the tab's pages with encrypt / extra (bookmarks, form, signatures kept) → new tab "<base>-<suffix>.pdf"; → its name.
  async function write(t, encrypt, more, suffix, ui, tell) {
    await PdfDocState.ready(t);
    PdfBuild.check(PdfEdit.srcList(t), t.pages);
    const ex = { ...(PdfDocState.extra(t, t.pages, { outline: true }) || {}), ...more }, off = PdfLayout.watch(ui);
    const bytes = await PdfBuild.build(PdfEdit.srcList(t), t.pages, encrypt, ex, PdfEdit.noted(t), tell).finally(off), name = PdfSplitPlan.base(t.doc.name) + "-" + suffix + ".pdf";
    await PdfEdit.toTab(t, bytes, name);
    return name;
  }
  const ready = t => t?.srcs.length && !t.busy && !t.need;

  function password(t) {
    if (!ready(t)) return;
    const user = field("password"), again = field("password"), owner = field("password"), alg = mk("select"), print = mk("select");
    alg.append(new Option("AES-256", "AES-256"), new Option(T("AES-128 (trình đọc cũ)"), "AES-128"));
    print.append(new Option(T("được in"), "high"), new Option(T("chỉ in chất lượng thấp"), "low"), new Option(T("không được in"), "none"));
    const box = (text, on) => { const c = mk("input", "", null, { type: "checkbox", checked: on }); return [c, lab(c, " " + text)]; };
    const [copy, copyRow] = box(T("Sao chép chữ / ảnh"), true), [modify, modRow] = box(T("Sửa nội dung"), false), [annotate, annRow] = box(T("Thêm ghi chú / chú thích"), true);
    const [forms, formRow] = box(T("Điền form"), true), [assemble, asmRow] = box(T("Thêm / xoá / xoay trang"), false);
    const rows = [lab(T("Mật khẩu mở file:"), " ", user), lab(T("Nhập lại:"), " ", again), lab(T("Mật khẩu chủ (đổi quyền):"), " ", owner),
      mk("div", "sj-plan", T("Để trống mật khẩu chủ ⇒ tạo ngẫu nhiên (quyền giữ nguyên như đặt). Để trống mật khẩu mở ⇒ ai cũng mở được, chỉ bị giới hạn quyền.")),
      lab(T("Mã hoá:"), " ", alg), lab(T("In:"), " ", print), copyRow, modRow, annRow, formRow, asmRow,
      mk("div", "sj-plan warn", T("⚠ Quyền chỉ là cờ trong file: trình đọc PDF có thể bỏ qua. Chỉ mật khẩu mở file mới thật sự khoá nội dung. Mật khẩu chỉ nằm trong RAM, không được lưu."))];
    const ui = SplitJoin.dialog(T("🔒 Đặt mật khẩu cho “{name}”", { name: t.doc.name }), rows, T("Tạo file có mật khẩu"), async ui => {
      if (user.value !== again.value) return PdfText.bad(ui, T("Hai lần nhập mật khẩu mở file không khớp."));
      if (!user.value && !owner.value && print.value === "high" && copy.checked && modify.checked && annotate.checked && forms.checked && assemble.checked) return PdfText.bad(ui, T("Nhập mật khẩu mở file, hoặc bỏ bớt quyền."));
      const perms = S.perms({ print: print.value, copy: copy.checked, modify: modify.checked, annotate: annotate.checked, forms: forms.checked, assemble: assemble.checked });
      const name = await write(t, { password: user.value, owner: owner.value || S.randomKey(), alg: alg.value, perms }, null, "protected", ui);
      PdfEdit.report(t, T("🔒 “{name}”: {alg}{open} (chưa lưu).", { name, alg: alg.value, open: user.value ? T(", cần mật khẩu để mở") : T(", mở không cần mật khẩu, giới hạn quyền") }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    user.focus();
  }

  async function unlock(t) {
    if (!ready(t) || t.srcs[0].password == null) return;
    const ui = { stopped: false };
    const name = await PdfEdit.busy(t, T("Đang ghi PDF…"), () => write(t, null, null, "unlocked", ui));
    if (name) PdfEdit.report(t, T("🔓 “{name}”: bản không mật khẩu, không giới hạn quyền (chưa lưu).", { name }));
  }

  const KEYS = [["title", "Title", "Tiêu đề (Title)"], ["author", "Author", "Tác giả (Author)"], ["subject", "Subject", "Chủ đề (Subject)"], ["keywords", "Keywords", "Từ khoá (Keywords)"],
    ["creator", "Creator", "Phần mềm tạo (Creator)"], ["producer", "Producer", "Phần mềm ghi PDF (Producer)"]];
  async function metadata(t) {
    if (!ready(t)) return;
    const md = await t.srcs[0].pdf.getMetadata().catch(e => { console.warn("One Editor PDF metadata:", e); return null; }), info = md?.info || {};
    const ins = Object.fromEntries(KEYS.map(([k, key]) => [k, field("text", typeof info[key] === "string" ? info[key] : "")]));
    const created = field("text", S.fmtDate(S.pdfDate(info.CreationDate))), modified = field("text", S.fmtDate(S.pdfDate(info.ModDate)));
    created.placeholder = modified.placeholder = "dd/mm/yyyy hh:mm";
    const xmp = mk("input", "", null, { type: "checkbox" }), wipe = mk("button", "", T("🧹 Xoá hết"), { type: "button" });
    wipe.onclick = () => { for (const x of [...Object.values(ins), created, modified]) x.value = ""; xmp.checked = true; };
    const rows = [...KEYS.map(([k, , label]) => lab(T(label) + ":", " ", ins[k])), lab(T("Ngày tạo:"), " ", created), lab(T("Ngày sửa:"), " ", modified),
      lab(xmp, " " + T("Xoá cả XMP trong trang / ảnh / font")), mk("div", "sj-plan", (md?.metadata ? T("File có XMP cấp tài liệu — bản ghi mới không chép nó.") + " " : "") + T("Ô để trống ⇒ không ghi mục đó.")), wipe];
    if (!md) rows.unshift(mk("div", "sj-plan bad", T("Không đọc được metadata của file — các ô để trống.")));
    const ui = SplitJoin.dialog(T("🏷 Metadata của “{name}”", { name: t.doc.name }), rows, T("Tạo file mới"), async ui => {
      const c = S.parseDate(created.value), m = S.parseDate(modified.value);
      if (Number.isNaN(c) || Number.isNaN(m)) return PdfText.bad(ui, T("Ngày không hiểu được — gõ dd/mm/yyyy hh:mm, vd 31/12/2026 17:30."));
      const meta = { ...Object.fromEntries(KEYS.map(([k]) => [k, ins[k].value.trim()])), created: c, modified: m };
      const name = await write(t, PdfEdit.encryptOf(t), { meta, ...(xmp.checked ? { clean: { xmp: true } } : {}) }, "metadata", ui);
      PdfEdit.report(t, T("🏷 “{name}”: metadata mới (chưa lưu).", { name }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  return { menu, password, unlock, metadata, write, ready };
})();
