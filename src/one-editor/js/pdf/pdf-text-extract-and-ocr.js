// 📕 PDF 🔤 menu + 📝 text of the pages → a text tab in the other view (— Page n — marks, ☐ unwrap broken lines); pages without text read by OCR (Tesseract, eng / vie) on a 300 dpi picture.
const PdfText = (() => {
  const { mk } = PowerUi, E = (label, run) => TabMenu.entry(label, "", run);
  const lab = (text, ...x) => { const l = mk("label", "sj-opt"); l.append(T(text), " ", ...x); return l; };
  const MIN = 20, MP = 24e6, LOW = 60;
  const stopped = () => Object.assign(new Error(T("Đã dừng.")), { stopped: true });
  let mine = false;
  // Dialog ■ Dừng ⇒ stop this dialog's PDF worker calls, and OCR only while this job holds it (an image tab may be reading); → unwatch.
  const watch = ui => { const s = PdfBuild.begin(), id = setInterval(() => { if (ui.stopped) { if (mine) ImageOcr.stop(); s.stop(); } }, 200); return () => { clearInterval(id); s.end(); }; };
  const bad = (ui, text) => { ui.note.className = "sj-note bad"; ui.note.textContent = text; return false; };
  // A warning in the tab's report (PdfEdit.report turns it "warn").
  const warn = (t, text) => (t.notes ||= []).push(text);

  const items = async (pdf, i) => (await (await pdf.getPage(i + 1)).getTextContent()).items;
  // Page i of pdf drawn at ≤ 300 dpi (≤ 24 MP) and read by OCR → { text, conf, words (px), vp (pdf.js viewport of that picture) }.
  async function ocrPage(pdf, i, langs, label) {
    const page = await pdf.getPage(i + 1), v = page.getViewport({ scale: 1 }), s = Math.min(300 / 72, Math.sqrt(MP / (v.width * v.height))), c = document.createElement("canvas");
    try {
      await PdfEngine.raster(pdf, i, s, c);
      const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error(T("Không vẽ được trang {n}.", { n: i + 1 })))), "image/png"));
      let r;
      mine = true;
      try { r = await ImageOcr.scan(blob, label, langs); } finally { mine = false; }
      if (!r) throw Object.assign(new Error(T("Đang nhận dạng chữ ở nơi khác — đợi xong rồi chạy lại.")), { busy: true });
      return { ...r, vp: page.getViewport({ scale: s }) };
    } finally { c.width = c.height = 0; }
  }
  // Language picker for OCR (remembered with the image tab's).
  function langBox() {
    const s = mk("select");
    for (const [v, label] of Object.entries(ImageKit.LANGS)) s.append(new Option(T(label), v));
    s.value = ImageKit.lang(Prefs.get("ocrLang", ""));
    s.onchange = () => Prefs.set("ocrLang", ImageKit.lang(s.value));
    return s;
  }

  function dialog(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const p0 = Prefs.get("pdfText", {}), r0 = PdfImgOut.range(t), mode = mk("select"), lang = langBox(), un = mk("input", "", null, { type: "checkbox", checked: !!p0.unwrap });
    mode.append(new Option(T("Text có sẵn; trang không có chữ thì OCR"), "auto"), new Option(T("Chỉ text có sẵn (nhanh)"), "text"), new Option(T("OCR mọi trang (bỏ text có sẵn)"), "ocr"));
    mode.value = p0.mode || "auto";
    const langRow = lab("Ngôn ngữ OCR:", lang), sync = () => { langRow.hidden = mode.value === "text"; };
    mode.onchange = sync;
    sync();
    const ui = SplitJoin.dialog(T("📝 Lấy text từ “{name}”", { name: t.doc.name }), [lab("Trang:", r0.box), lab("Cách lấy:", mode), langRow, lab("", un, T("Nối các dòng bị ngắt giữa câu")),
      mk("div", "sj-plan", T("Kết quả mở thành tab text ở view bên cạnh, mỗi trang có dòng “--- Trang n ---”. OCR chạy trên máy, ~10 MB nạp lần đầu."))], T("Lấy text"), async ui => {
      const r = r0.read();
      if (r.err) return bad(ui, r.err);
      const o = { mode: mode.value, unwrap: un.checked };
      Prefs.set("pdfText", o);
      const pages = r.idx.map(k => t.pages[k]), out = [], stat = { ocr: 0, conf: 0, empty: 0, fail: [] }, off = watch(ui);
      try {
        const src = await PdfRender.source(t, pages);
        try {
          for (const [k, i] of src.at.entries()) {
            if (ui.stopped) throw stopped();
            const no = r.idx[k] + 1;
            ui.progress(k, pages.length, T("Đang đọc trang {k} / {n}…", { k: k + 1, n: pages.length }));
            let text = o.mode === "ocr" ? "" : PdfTextPure.pageText(await items(src.pdf, i)), how = "";
            if (o.mode !== "text" && (o.mode === "ocr" || PdfTextPure.visible(text) < MIN)) {
              try {
                const x = await ocrPage(src.pdf, i, lang.value, t.doc.name + " · " + T("trang {n}", { n: no }));
                text = OcrPlan.tidy(x.text);
                how = " (OCR)";
                stat.ocr++;
                stat.conf += x.conf;
              } catch (e) {
                if (ui.stopped || e.busy) throw e;
                console.warn("One Editor PDF OCR:", e);
                stat.fail.push(no);
                out.push("--- " + T("Trang {n}", { n: no }) + " ---\n⚠ " + T("OCR lỗi: {msg}", { msg: e.message }));
                continue;
              }
            }
            if (!PdfTextPure.visible(text)) stat.empty++;
            out.push("--- " + T("Trang {n}", { n: no }) + how + " ---\n" + (!text ? T("(không có chữ)") : o.unwrap ? TextAdv.unwrapLines(text) : text));
          }
        } finally { await src.done(); }
      } finally { off(); }
      const name = PdfSplitPlan.base(t.doc.name) + " (text).txt", gi = Views.count > 1 ? Views.other(Math.max(0, Views.where(t.doc.id))) : Views.focused;
      Views.open(PdfEdit.temp(t, { name, text: out.join("\n\n") + "\n" }), gi);
      PhoneLayout.show(gi + 1);
      const parts = [T("✔ Đã lấy text {n} trang vào “{name}”.", { n: pages.length, name })];
      if (stat.ocr) parts.push(T("{n} trang đọc bằng OCR, độ tin cậy {c}%.", { n: stat.ocr, c: Math.round(stat.conf / stat.ocr) }));
      if (stat.empty) warn(t, o.mode === "text" ? T("{n} trang không có chữ — chọn cách lấy có OCR nếu là trang scan.", { n: stat.empty }) : T("{n} trang không có chữ.", { n: stat.empty }));
      if (stat.fail.length) warn(t, T("OCR lỗi ở trang {list} (xem dòng ⚠ trong tab).", { list: stat.fail.join(", ") }));
      if (stat.ocr && stat.conf / stat.ocr < LOW) warn(t, T("độ tin cậy OCR thấp — kiểm lại ngôn ngữ OCR hoặc chất lượng bản scan"));
      PdfEdit.report(t, parts.join(" "));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  function menu(t, at) {
    const r = at.getBoundingClientRect();
    TabMenu.show([mk("div", "menu-head", T("Text & phân tích")), E(T("🔍 Tìm trong PDF (Ctrl+F)"), () => PdfFind.open(t)), E(T("📝 Lấy text (OCR trang scan) → tab…"), () => dialog(t)),
      E(T("🔎 Tạo PDF tìm kiếm được (OCR)…"), () => PdfOcrPdf.dialog(t)), E(T("⚖ So sánh với file PDF khác…"), () => PdfCompare.pick(t)),
      E(T("ℹ Thông tin PDF (Inspector)"), () => PdfInfo.show(t)), E(T("📎 Trích file đính kèm…"), () => PdfInfo.attachments(t))], r.left, r.bottom);
  }

  return { menu, dialog, ocrPage, items, langBox, watch, stopped, bad, warn, MIN, LOW };
})();
