// 📕 PDF 🔎 searchable copy: pages without text are read by OCR and get the words back as invisible text (same place and width) ⇒ a new PDF tab where viewers can search / select / copy.
const PdfOcrPdf = (() => {
  const { mk } = PowerUi;
  const lab = (text, ...x) => { const l = mk("label", "sj-opt"); l.append(T(text), " ", ...x); return l; };

  function dialog(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const p0 = Prefs.get("pdfOcrPdf", {}), r0 = PdfImgOut.range(t), lang = PdfText.langBox(), only = mk("input", "", null, { type: "checkbox", checked: p0.only !== false });
    const locked = t.srcs.some(s => s?.password != null);
    const ui = SplitJoin.dialog(T("🔎 Tạo PDF tìm kiếm được — “{name}”", { name: t.doc.name }), [lab("OCR các trang:", r0.box), lab("Ngôn ngữ OCR:", lang), lab("", only, T("Bỏ qua trang đã có chữ")),
      mk("div", "sj-plan", T("Trang scan giữ nguyên hình; chữ nhận dạng được đặt ẩn đúng chỗ để tìm / chọn / chép được. Kết quả là tab PDF mới.") + (locked ? " " + T("Bản mới không đặt mật khẩu.") : ""))], T("Tạo"), async ui => {
      const r = r0.read();
      if (r.err) return PdfText.bad(ui, r.err);
      Prefs.set("pdfOcrPdf", { only: only.checked });
      PdfBuild.check(PdfEdit.srcList(t), t.pages);
      const notes = PdfEdit.noted(t), layers = [], stat = { has: 0, words: 0, conf: 0, read: 0 }, off = PdfText.watch(ui);
      let src = null, res;
      try {
        ui.progress(0, 1, T("Đang dựng PDF…"));
        await PdfDocState.ready(t);
        const bytes = await PdfBuild.build(PdfEdit.srcList(t), t.pages, null, PdfDocState.extra(t, t.pages, { outline: true }), notes);
        src = (await PdfEngine.open(new Blob([bytes], { type: "application/pdf" }))).doc;
        const idx = r.idx.filter(k => t.pages[k].s >= 0);
        for (const [n, k] of idx.entries()) {
          if (ui.stopped) throw PdfText.stopped();
          ui.progress(n, idx.length, T("OCR trang {k} / {n}…", { k: n + 1, n: idx.length }));
          if (only.checked && PdfTextPure.visible(PdfTextPure.pageText(await PdfText.items(src, k))) >= PdfText.MIN) { stat.has++; continue; }
          const x = await PdfText.ocrPage(src, k, lang.value, t.doc.name + " · " + T("trang {n}", { n: k + 1 })).catch(e => { throw ui.stopped || e.busy ? e : new Error(T("Trang {n}: {msg}", { n: k + 1, msg: e.message })); }), toPdf = (a, b) => x.vp.convertToPdfPoint(a, b);
          const words = x.words.filter(w => w.text.trim() && w.w > 0 && w.h > 0).map(w => ({ s: w.text, ...PdfTextPure.place(w, toPdf) }));
          stat.read++;
          stat.conf += x.conf;
          if (words.length) { layers.push({ page: k, words }); stat.words += words.length; }
        }
        if (!layers.length) return PdfText.bad(ui, stat.read ? T("OCR không nhận ra chữ nào trên {n} trang đã đọc.", { n: stat.read }) : T("Mọi trang đã chọn đều đã có chữ — không cần OCR (bỏ tick “Bỏ qua trang đã có chữ” để làm lại)."));
        ui.progress(0, 1, T("Đang ghi lớp chữ…"));
        PdfEngine.close(src);
        src = null;
        res = await PdfBuild.layer(bytes, layers);
      } finally { off(); if (src) PdfEngine.close(src); }
      const name = PdfSplitPlan.base(t.doc.name) + "-ocr.pdf";
      await PdfEdit.toTab(t, res.bytes, name);
      const parts = [T("✔ Đã thêm chữ ẩn cho {n} trang ({w} từ, độ tin cậy {c}%) → “{name}” (chưa lưu).", { n: layers.length, w: I18n.num(res.words), c: Math.round(stat.conf / Math.max(1, stat.read)), name })];
      if (stat.has) parts.push(T("{n} trang đã có chữ giữ nguyên.", { n: stat.has }));
      if (stat.read > layers.length) notes(T("{n} trang OCR không nhận ra chữ", { n: stat.read - layers.length }));
      if (res.words < stat.words) notes(T("{n} từ bỏ qua vì font không có ký tự", { n: stat.words - res.words }));
      if (stat.conf / stat.read < PdfText.LOW) notes(T("độ tin cậy OCR thấp — kiểm lại ngôn ngữ OCR hoặc chất lượng bản scan"));
      if (locked) notes(T("bản mới không đặt mật khẩu"));
      PdfEdit.report(t, parts.join(" "));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  return { dialog };
})();
