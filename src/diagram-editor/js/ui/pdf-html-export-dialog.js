// Dialog handlers for PDF (Save-as-PDF via print iframe) and standalone interactive HTML export.
const ExportDialogs = (() => {
  const pdfDlg = () => $("pdfDlg");
  const htmlDlg = () => $("htmlDlg");

  function currentPlainSvg(s) {
    return Exporter.svgText(s, lastBg, { plainText: true, transparent: false, meta: null });
  }

  function updatePdfNote() {
    const note = $("pdfNote");
    const s = currentSvg();
    if (!note || !s) return;
    const raw = currentPlainSvg(s);
    const sz = DiagramPrint.readSvgSize(raw);
    const lay = DiagramPrint.computePageLayout(sz.w, sz.h, $("pdfPaper").value, false);
    if (lay.clamped) {
      note.textContent = T("Sơ đồ lớn hơn giới hạn 200 inch của PDF — sẽ thu nhỏ còn {pct}% để vừa trang.", { pct: Math.round(lay.scale * 100) });
      note.hidden = false;
    } else {
      note.hidden = true;
    }
  }

  function openPdf() {
    const s = needSvg();
    if (!s) return;
    const multi = typeof engine.renderAllViews === "function";
    $("pdfTitle").value = baseName();
    $("pdfAllWrap").hidden = !multi;
    $("pdfAllViews").checked = multi;
    $("pdfErr").hidden = true;
    updatePdfNote();
    if (!pdfDlg().open) pdfDlg().showModal();
  }

  async function runPdf() {
    const err = $("pdfErr");
    err.hidden = true;
    const s = needSvg();
    if (!s) return;
    try {
      const title = $("pdfTitle").value.trim() || baseName();
      const paper = $("pdfPaper").value;
      const stripShadows = $("pdfNoShadow").checked;
      let pages;
      if (!$("pdfAllWrap").hidden && $("pdfAllViews").checked && typeof engine.renderAllViews === "function") {
        const all = await engine.renderAllViews($("src").value, readConfig());
        if (!all.length) throw new Error(T("Không có view nào để xuất."));
        pages = all.map(v => ({ title: v.label, svg: v.svg, bg: v.bg || "#ffffff" }));
      } else {
        pages = [{ title, svg: currentPlainSvg(s), bg: lastBg, showTitle: false }];
      }
      const res = await DiagramPrint.printPages(pages, { paper, title, stripShadows, bg: lastBg });
      pdfDlg().close();
      const scaleNote = res.clamped ? " " + T("(đã thu nhỏ còn {pct}%)", { pct: Math.round(res.minScale * 100) }) : "";
      flash(T("Đã mở hộp In ({n} trang) — chọn “Lưu dưới dạng PDF”.", { n: res.pageCount }) + scaleNote, "good");
    } catch (e) {
      err.textContent = String(e?.message || e);
      err.hidden = false;
    }
  }

  function openHtml() {
    const s = needSvg();
    if (!s) return;
    const multi = typeof engine.renderAllViews === "function";
    $("htmlTitle").value = baseName();
    // Default OFF (D7): exported interactive HTML is meant to be shared externally.
    $("htmlIncludeSrc").checked = false;
    $("htmlAllWrap").hidden = !multi;
    $("htmlAllViews").checked = multi;
    $("htmlErr").hidden = true;
    if (!htmlDlg().open) htmlDlg().showModal();
  }

  async function runHtml() {
    const err = $("htmlErr");
    err.hidden = true;
    const s = needSvg();
    if (!s) return;
    try {
      const title = $("htmlTitle").value.trim() || baseName();
      const includeSource = $("htmlIncludeSrc").checked;
      let views;
      if (!$("htmlAllWrap").hidden && $("htmlAllViews").checked && typeof engine.renderAllViews === "function") {
        const all = await engine.renderAllViews($("src").value, readConfig());
        if (!all.length) throw new Error(T("Không có view nào để xuất."));
        views = all.map(v => ({ id: v.id, label: v.label, svg: v.svg, bg: v.bg || "#ffffff", drillMap: v.drillMap || {} }));
      } else {
        views = [{ id: "main", label: title, svg: currentPlainSvg(s), bg: lastBg, drillMap: {} }];
      }
      const built = InteractiveHtmlExport.buildHtml({
        title,
        views,
        source: includeSource ? $("src").value : null,
        includeSource,
        lang: I18n.lang,
      });
      download(baseName() + ".html", new Blob([built.html], { type: "text/html;charset=utf-8" }));
      htmlDlg().close();
      const note = includeSource ? " " + T("File có kèm mã nguồn.") : "";
      flash(T("Đã tải file HTML tương tác ({n} view).", { n: built.viewCount }) + note, includeSource ? "warn" : "good");
    } catch (e) {
      err.textContent = String(e?.message || e);
      err.hidden = false;
    }
  }

  function bind() {
    if ($("btnPdf")) $("btnPdf").onclick = openPdf;
    if ($("pdfClose")) $("pdfClose").onclick = () => pdfDlg().close();
    if ($("pdfPaper")) $("pdfPaper").onchange = updatePdfNote;
    if ($("pdfRun")) $("pdfRun").onclick = runPdf;
    if ($("btnHtml")) $("btnHtml").onclick = openHtml;
    if ($("htmlClose")) $("htmlClose").onclick = () => htmlDlg().close();
    if ($("htmlRun")) $("htmlRun").onclick = runHtml;
  }

  return { bind, openPdf, openHtml };
})();
