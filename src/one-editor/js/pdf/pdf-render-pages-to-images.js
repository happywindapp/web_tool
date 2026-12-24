// 📕 PDF pages as the tab shows them (page edits, crop, signatures, form values) → pictures, drawn by pdf.js: raster compression, pages → PNG / JPEG.
const PdfRender = (() => {
  // Pages of t → { pdf, at: [page index], done() }: the open file when nothing changed, else a fresh build (no password). Starts t.notes afresh.
  async function source(t, pages) {
    const notes = PdfEdit.noted(t);
    if (PdfEdit.pristine(t)) return { pdf: t.srcs[0].pdf, at: pages.map(p => p.i), done: () => {} };
    await PdfDocState.ready(t);
    const bytes = await PdfBuild.build(PdfEdit.srcList(t), pages, null, PdfDocState.extra(t, pages, {}), notes);
    const o = await PdfEngine.open(new Blob([bytes], { type: "application/pdf" }));
    return { pdf: o.doc, at: pages.map((_, k) => k), done: () => PdfEngine.close(o.doc) };
  }

  const stopped = () => Object.assign(new Error(T("Đã dừng.")), { stopped: true });
  const gray = c => {
    const g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let k = 0; k < px.length; k += 4) px[k] = px[k + 1] = px[k + 2] = (px[k] * 77 + px[k + 1] * 150 + px[k + 2] * 29) >> 8;
    g.putImageData(d, 0, 0);
  };
  // o: { dpi, type: "image/png" | "image/jpeg", q (0–1), gray, paint(canvas, k) }; onPage(k, blob, { w, h } pt) per page; ui.stopped ⇒ stops with "Đã dừng.".
  async function each(src, o, onPage, ui = {}) {
    const c = document.createElement("canvas");
    try {
      for (const [k, i] of src.at.entries()) {
        if (ui.stopped) throw stopped();
        const v = (await src.pdf.getPage(i + 1)).getViewport({ scale: 1 }), size = await PdfEngine.raster(src.pdf, i, PdfImgPure.rasterScale(v.width, v.height, o.dpi), c);
        if (o.gray) gray(c);
        o.paint?.(c, k);
        const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error(T("Không vẽ được trang {n}.", { n: k + 1 })))), o.type, o.q));
        await onPage(k, blob, size);
      }
    } finally { c.width = c.height = 0; }
  }

  // Raster compression: every page a JPEG at dpi (☐ gray) → PDF bytes.
  async function rasterPdf(t, o, ui) {
    const src = await source(t, t.pages), items = [];
    try {
      await each(src, { dpi: o.dpi, type: "image/jpeg", q: o.q / 100, gray: o.gray }, async (k, blob, s) => {
        items.push({ bytes: await blob.arrayBuffer(), png: false, W: s.w, H: s.h, x: 0, y: 0, w: s.w, h: s.h });
        ui.progress(k + 1, src.at.length, T("Đang vẽ trang {k} / {n}…", { k: k + 1, n: src.at.length }));
      }, ui);
    } finally { await src.done(); }
    return PdfBuild.images(items);
  }

  return { source, each, rasterPdf };
})();
