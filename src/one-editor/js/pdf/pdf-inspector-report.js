// 📕 PDF ℹ Inspector: facts about the tab's file → a Markdown tab (pdf.js: version, Info, encryption, permissions, page sizes, bookmarks, attachments, effective dpi on the first pages;
// worker: fonts, pictures, actions / JavaScript, signature fields, annotations, layers). 📎 attachments → ZIP / folder.
const PdfInfo = (() => {
  const { mk } = PowerUi, C = PdfTextPure.cell;
  const RUNS = /\.(html?|xhtml|svg|xml|js|mjs|hta|exe|com|scr|msi|bat|cmd|ps1|vbs|wsf|jar|lnk|url|reg)$/i;
  const SIZES = [["A3", 842, 1191], ["A4", 595, 842], ["A5", 420, 595], ["Letter", 612, 792], ["Legal", 612, 1008]];
  const mm = v => Math.round((v / 72) * 25.4);
  const paper = (w, h) => { const s = Math.min(w, h), l = Math.max(w, h), hit = SIZES.find(([, a, b]) => Math.abs(a - s) < 3 && Math.abs(b - l) < 3); return (hit ? hit[0] + " · " : "") + Math.round(w) + " × " + Math.round(h) + " pt (" + mm(w) + " × " + mm(h) + " mm)"; };
  const date = s => { try { const d = s && pdfjsLib.PDFDateString.toDateObject(s); return d ? d.toLocaleString(I18n.lang === "en" ? "en" : "vi") : s || ""; } catch { return s || ""; } };
  const PERMS = [["PRINT", "in ấn"], ["COPY", "sao chép"], ["MODIFY_CONTENTS", "sửa nội dung"], ["MODIFY_ANNOTATIONS", "thêm ghi chú"], ["FILL_INTERACTIVE_FORMS", "điền form"], ["ASSEMBLE", "sắp xếp trang"]];
  const SPACES = { 1: "Gray", 3: "RGB", 4: "CMYK" };
  const yes = v => (v ? T("có") : T("không"));

  // Effective dpi of pictures painted on the first pages (CTM at each paint) → Map("w×h" → lowest dpi).
  async function dpiOf(pdf, max = 10) {
    const O = pdfjsLib.OPS, M = pdfjsLib.Util.transform, out = new Map();
    for (let i = 0; i < Math.min(max, pdf.numPages); i++) {
      const page = await pdf.getPage(i + 1), ol = await page.getOperatorList(), stack = [];
      let m = [1, 0, 0, 1, 0, 0];
      ol.fnArray.forEach((fn, k) => {
        const a = ol.argsArray[k];
        if (fn === O.save || fn === O.paintFormXObjectBegin) { stack.push(m); if (fn !== O.save && Array.isArray(a?.[0])) m = M(m, a[0]); }
        else if (fn === O.restore || fn === O.paintFormXObjectEnd) m = stack.pop() || m;
        else if (fn === O.transform) m = M(m, a);
        else if (fn === O.paintImageXObject && a?.[1] > 0) {
          const shown = Math.hypot(m[0], m[1]), key = a[1] + "×" + a[2], d = shown > 0 ? Math.round((a[1] * 72) / shown) : 0;
          if (d && (!out.has(key) || d < out.get(key))) out.set(key, d);
        }
      });
      page.cleanup();
    }
    return out;
  }
  // Embedded files (document list + file-attachment annotations) → { files: [{ name, bytes, desc, page }], failed: what could not be read }; pdf.js 6 lists ids, the bytes come by id.
  // read = false ⇒ names only (the Inspector: a crafted attachment can inflate to GBs).
  async function attachList(pdf, read = true) {
    const files = [], failed = [], seen = new Set(), oops = (what, e) => { console.warn("One Editor PDF attachment:", what, e); failed.push(what); return null; };
    const all = (await pdf.getAttachments().catch(e => oops(T("danh sách file đính kèm"), e))) || new Map();
    const add = async (id, f, more) => {
      if (id != null && seen.has(id)) return;
      seen.add(id);
      const name = f?.filename || "file";
      if (!read) { files.push({ name, desc: f?.description || "", ...more }); return; }
      const bytes = f?.content || (id != null ? await pdf.getAttachmentContent(id).catch(e => oops(name, e)) : null);
      if (bytes) files.push({ name, bytes, desc: f?.description || "", ...more });
      else if (id == null) failed.push(name);
    };
    for (const [id, f] of all) await add(id, f);
    for (let i = 0; i < pdf.numPages; i++) {
      const list = await (await pdf.getPage(i + 1)).getAnnotations().catch(e => oops(T("chú thích trang {n}", { n: i + 1 }), e) || []);
      for (const a of list) if (a.annotationType === pdfjsLib.AnnotationType.FILEATTACHMENT) await add(a.fileId, a.file, { page: i + 1, desc: a.file?.description || a.contentsObj?.str || "" });
    }
    return { files, failed };
  }
  const count = tree => (tree || []).reduce((n, x) => n + 1 + count(x.items), 0);
  const marks = (tree, depth = 0, out = []) => { for (const x of tree || []) { if (out.length >= 300) break; out.push("  ".repeat(depth) + "- " + PdfTextPure.esc((x.title || "").replace(/\s+/g, " "))); marks(x.items, depth + 1, out); } return out; };

  function md(t, d) {
    const { info, perms, sizes, outline, files, failed, o, dpi, dpiErr, miss } = d, s = t.srcs[0], L = [], row = (k, v) => L.push("| " + T(k) + " | " + C(v) + " |");
    L.push("# ℹ " + t.doc.name, "");
    if (t.doc.dirty) L.push("> " + T("Thông tin của file gốc — chưa tính thay đổi chưa lưu trong tab."), "");
    if (miss.length) L.push("> ⚠ " + T("Không đọc được: {list} — các dòng liên quan có thể thiếu.", { list: miss.join(", ") }), "");
    L.push("| " + T("Mục") + " | " + T("Giá trị") + " |", "|---|---|");
    row("Phiên bản PDF", info.PDFFormatVersion);
    row("Tổng số trang", s.n);
    row("Cỡ file", FolderFmt.size(s.blob.size));
    for (const [k, label] of [["Title", "Tiêu đề (Title)"], ["Author", "Tác giả"], ["Subject", "Chủ đề"], ["Keywords", "Từ khoá"], ["Creator", "Ứng dụng tạo"], ["Producer", "Producer"]]) if (info[k]) row(label, info[k]);
    if (info.CreationDate) row("Ngày tạo", date(info.CreationDate));
    if (info.ModDate) row("Ngày sửa", date(info.ModDate));
    row("Mã hoá (mật khẩu)", info.EncryptFilterName || s.password != null ? (info.EncryptFilterName || "?") + (s.password ? " · " + T("có mật khẩu mở") : " · " + T("chỉ mật khẩu chủ (owner)")) : T("không"));
    if (perms) row("Quyền", PERMS.map(([k, label]) => (perms.includes(pdfjsLib.PermissionFlag[k]) ? "✔ " : "✘ ") + T(label)).join(" · "));
    row("Tối ưu xem web (linearized)", yes(info.IsLinearized));
    row("Form", info.IsXFAPresent ? "XFA " + T("(không hỗ trợ điền)") : yes(info.IsAcroFormPresent));
    if (!o.err) { row("Chữ ký số", o.sig.fields ? T("{n} ô, {k} đã ký (chỉ đếm, không kiểm chữ ký)", { n: o.sig.fields, k: o.sig.signed }) : T("không")); row("Tagged (cho trình đọc màn hình)", yes(o.tagged)); row("Lớp (OCG)", o.layers || T("không")); }
    if (info.Language) row("Ngôn ngữ", info.Language);
    L.push("", "## " + T("Khổ trang"), "");
    for (const [k, idx] of sizes) L.push("- " + k + ": " + T("trang {list}", { list: PdfRange.format(idx) }));
    if (o.err) L.push("", "> " + T("Không đọc được object của file: {msg}", { msg: o.err }));
    else {
      L.push("", "## " + T("Font ({n})", { n: o.fonts.length }), "");
      if (o.fonts.length) { L.push("| Font | " + T("Loại font") + " | " + T("Nhúng") + " | Subset |", "|---|---|---|---|"); for (const f of o.fonts) L.push("| " + [f.name, f.type, f.embedded ? "✔" : "✘ " + T("không nhúng"), f.subset ? "✔" : ""].map(C).join(" | ") + " |"); }
      else L.push(T("Không có font (trang chỉ có hình — scan?)."));
      L.push("", "## " + T("Ảnh ({n})", { n: o.images.length }), "");
      if (o.images.length) {
        L.push("| # | " + [T("Cỡ (px)"), T("Bộ lọc"), T("Màu"), "Bit", T("Trang"), "DPI", T("Dung lượng")].join(" | ") + " |", "|---|---|---|---|---|---|---|---|");
        o.images.forEach((im, k) => L.push("| " + [k + 1, im.w + " × " + im.h, im.filters.join(" + ") || T("không nén"), im.mask ? T("mặt nạ 1 bit") : im.smask ? T("lớp trong suốt") : im.lut ? T("bảng màu") : SPACES[im.n] || T("hệ màu khác"), im.bpc, PdfRange.format((im.pages || []).map(p => p - 1)), dpi.get(im.w + "×" + im.h) || "", FolderFmt.size(im.bytes)].map(C).join(" | ") + " |"));
        L.push("", "_" + (dpiErr ? T("Không đo được DPI: {msg}", { msg: dpiErr }) : T("DPI đo ở 10 trang đầu (ảnh vẽ nhỏ nhất); trống = ảnh không vẽ ở đó / nằm trong form.")) + "_");
      }
      const act = o.actions, js = (act.JavaScript || 0) + (o.jsNames ? 1 : 0);
      L.push("", "## " + T("Hành động & script"), "", "| " + T("Mục") + " | " + T("Số lượng") + " |", "|---|---|");
      L.push("| JavaScript | " + js + " |", "| " + T("Mở chương trình (Launch)") + " | " + (act.Launch || 0) + " |", "| " + T("Link web (URI)") + " | " + (act.URI || 0) + " |", "| " + T("Gửi form (Submit)") + " | " + (act.SubmitForm || 0) + " |");
      L.push("| " + T("Khi mở file (OpenAction)") + " | " + C(o.open || T("không")) + " |", "", "_" + T("One Editor không chạy JavaScript / hành động trong PDF.") + "_");
      const an = Object.entries(o.annots).sort((x, y) => y[1] - x[1]);
      if (an.length) { L.push("", "## " + T("Chú thích (annotation)"), "", "| " + T("Loại chú thích") + " | " + T("Số lượng") + " |", "|---|---|"); for (const [k, n] of an) L.push("| " + C(k) + " | " + n + " |"); }
    }
    L.push("", "## " + T("File đính kèm ({n})", { n: files.length }), "");
    if (files.length) { L.push("| " + [T("Tên"), T("Cỡ"), T("Mô tả"), T("Trang")].join(" | ") + " |", "|---|---|---|---|"); for (const f of files) L.push("| " + [f.name, f.size != null ? FolderFmt.size(f.size) : "?", f.desc, f.page || ""].map(C).join(" | ") + " |"); L.push("", "_" + T("Lưu ra ZIP / folder: 🔤 ▾ → 📎 Trích file đính kèm.") + "_"); }
    else L.push(T("Không có."));
    if (failed.length) L.push("", "> ⚠ " + T("Không đọc được: {list} — có thể còn file đính kèm chưa liệt kê.", { list: C(failed.join(", ")) }));
    L.push("", "## " + T("Bookmark ({n})", { n: count(outline) }), "", ...(outline?.length ? marks(outline) : [T("Không có.")]));
    return L.join("\n") + "\n";
  }

  async function show(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const pdf = t.srcs[0].pdf;
    t.busy = T("Đang đọc thông tin PDF…");
    PdfView.paint(t);
    try {
      const miss = [], soft = (p, what) => p.catch(e => { console.warn("One Editor PDF info (" + what + "):", e); miss.push(T(what)); return null; });
      // pdf.js 6 hands permissions over as a Set.
      const info = (await soft(pdf.getMetadata(), "metadata"))?.info || {}, set = await soft(pdf.getPermissions(), "quyền"), perms = set ? [...set] : null, outline = await soft(pdf.getOutline(), "bookmark");
      const by = new Map();
      for (let i = 0; i < pdf.numPages; i++) { const v = (await pdf.getPage(i + 1)).view, k = paper(v[2] - v[0], v[3] - v[1]); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
      let dpiErr = "";
      const o = await PdfBuild.inspect(PdfEdit.srcList(t)[0]).catch(e => ({ err: e.message })), { files, failed } = await attachList(pdf, false), dpi = await dpiOf(pdf).catch(e => { console.warn("One Editor PDF dpi:", e); dpiErr = e.message; return new Map(); });
      const name = PdfSplitPlan.base(t.doc.name) + " (info).md", gi = Views.count > 1 ? Views.other(Math.max(0, Views.where(t.doc.id))) : Views.focused;
      const declared = new Map(o.attach || []);
      for (const f of files) f.size = declared.get(f.name) ?? null;
      Views.open(PdfEdit.temp(t, { name, text: md(t, { info, perms, sizes: [...by], outline, files, failed, o, dpi, dpiErr, miss }) }), gi);
      PhoneLayout.show(gi + 1);
      StatusBar.msg(T("ℹ Đã mở thông tin PDF “{name}”.", { name }), o.err || failed.length || dpiErr || miss.length ? "warn" : "good");
    } catch (e) { console.warn("One Editor PDF info:", e); StatusBar.msg(T("Không đọc được thông tin PDF: {msg}", { msg: e.message }), "bad"); }
    finally { t.busy = ""; PdfView.paint(t); }
  }

  async function attachments(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    t.busy = T("Đang đọc file đính kèm…");
    PdfView.paint(t);
    let r;
    try { r = await attachList(t.srcs[0].pdf); } catch (e) { StatusBar.msg(T("Không đọc được file đính kèm: {msg}", { msg: e.message }), "bad"); return; } finally { t.busy = ""; PdfView.paint(t); }
    const { files, failed } = r, lost = failed.length ? " " + T("Không đọc được: {list}.", { list: failed.join(", ") }) : "";
    if (!files.length) { StatusBar.msg((failed.length ? T("“{name}”: không trích được file đính kèm nào.", { name: t.doc.name }) : T("“{name}” không có file đính kèm.", { name: t.doc.name })) + lost, failed.length ? "bad" : "warn"); return; }
    const seen = new Map(), names = files.map(f => { const b = PdfSplitPlan.clean(f.name) || "file", n = (seen.get(b.toLowerCase()) || 0) + 1; seen.set(b.toLowerCase(), n); return n > 1 ? b.replace(/(\.[^.]*)?$/, " (" + n + ")$1") : b; });
    const outs = PdfOut.choices("pdf-att", null, Prefs.get("pdfAttOut", "zip"));
    // Opened from disk, a page / script / program runs (an .html on file:// may read this tool's storage) ⇒ ".txt" added unless unticked.
    const run = names.filter(n => RUNS.test(n)), safe = mk("input", "", null, { type: "checkbox", checked: true }), safeRow = mk("label", "sj-opt");
    safeRow.append(safe, " " + T("Thêm đuôi .txt cho file chạy được: {list}", { list: run.slice(0, 5).join(", ") + (run.length > 5 ? "…" : "") }));
    const ui = SplitJoin.dialog(T("📎 Trích {n} file đính kèm từ “{name}”", { n: files.length, name: t.doc.name }), [mk("div", "sj-plan", names.slice(0, 8).join(", ") + (names.length > 8 ? "…" : "")), mk("div", "sj-plan bad", T("File đính kèm có thể chứa mã độc — chỉ mở file bạn tin.")), ...(run.length ? [safeRow] : []), mk("hr", "menu-sep"), ...outs.rows], T("Trích"), async () => {
      const out = outs.value();
      Prefs.set("pdfAttOut", out);
      const to = await PdfOut.target(out, null, PdfSplitPlan.base(t.doc.name) + "-attachments.zip");
      if (!to) return false;
      const w = await PdfOut.write(to, names.map(n => (safe.checked && RUNS.test(n) ? n + ".txt" : n)), files.map(f => f.bytes), T("Trích file đính kèm"));
      StatusBar.msg(T("✔ Đã trích {n} file đính kèm vào {where}.", { n: names.length, where: w.where }) + (w.warn ? " " + w.warn : "") + lost, w.warn || lost ? "warn" : "good");
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  return { show, attachments, md, paper };
})();
