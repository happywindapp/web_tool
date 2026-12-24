// 📕 PDF 🗜 compress: "keep text" (embedded pictures re-encoded as JPEG at a target dpi, in the worker) or "raster" (every page a JPEG: text no longer selectable).
// From the tab ⇒ a new PDF tab; from the Explorer (one or more files of a folder) ⇒ <name>-compressed.pdf next to each, one Ctrl+Z. Not smaller than the original ⇒ not kept.
const PdfSqueeze = (() => {
  const { mk } = PowerUi;
  const DPI = { keep: [150, 110, 72], raster: [200, 150, 100, 72] };
  const REASONS = { mask: "mặt nạ 1 bit", jpx: "JPEG 2000", jbig2: "JBIG2", ccitt: "CCITT (fax)", filter: "bộ lọc khác", cmyk: "CMYK", colorspace: "hệ màu khác", bits: "không phải 8 bit",
    decode: "có /Decode", colorkey: "màu trong suốt", predictor: "predictor TIFF", indexed: "bảng màu", small: "đã nhỏ", bigger: "nén không nhỏ hơn", error: "không đọc được", same: "trùng", huge: "quá lớn (> 100 MP)",
    exif: "JPEG xoay theo EXIF", nomask: "mất lớp trong suốt", rawcolor: "màu có thể khác (giữ byte JPEG gốc)" };
  // { reason: n } → "2 JBIG2, 1 CMYK".
  const reasons = skip => Object.entries(skip || {}).map(([k, n]) => n + " " + T(REASONS[k] || k)).join(", ");
  const sizes = (a, b) => FolderFmt.size(a) + " → " + FolderFmt.size(b) + " (" + (b < a ? "−" : "+") + Math.round(Math.abs(1 - b / a) * 100) + "%)";
  const statLine = s => T("{n} ảnh nén lại", { n: s.done }) + (Object.keys(s.skip).length ? ", " + T("bỏ qua {list}", { list: reasons(s.skip) }) : "");
  const lab = (...x) => { const l = mk("label", "sj-opt"); l.append(...x); return l; };

  // Options (saved in Prefs "pdfSqueeze") → { rows, read() }.
  function form(saved, locked) {
    const mode = ["keep", "raster"].map(v => mk("input", "", null, { type: "radio", name: "pdf-zm", value: v, checked: v === (saved.mode || "keep") }));
    const dpi = mk("select"), q = mk("input", "", null, { type: "range", min: 40, max: 90, step: 5, value: saved.q || 70 }), qv = mk("b"), gray = mk("input", "", null, { type: "checkbox", checked: !!saved.gray });
    const grayRow = lab(gray, " " + T("Xám (bỏ màu)")), warn = mk("div", "sj-plan bad", T("Raster: mỗi trang thành 1 ảnh — mất chữ chọn / tìm được, link, form, bookmark.") + (locked ? " " + T("Bản raster không đặt mật khẩu.") : ""));
    const now = () => mode.find(r => r.checked).value;
    function sync() {
      const m = now(), keep = +dpi.value || saved.dpi;
      dpi.replaceChildren(...DPI[m].map(v => new Option(v + " dpi", v)));
      dpi.value = DPI[m].includes(keep) ? keep : DPI[m][m === "keep" ? 0 : 1];
      grayRow.hidden = warn.hidden = m !== "raster";
      qv.textContent = q.value;
    }
    for (const x of mode) x.addEventListener("change", sync);
    q.addEventListener("input", () => { qv.textContent = q.value; });
    sync();
    const rows = [lab(mode[0], " " + T("Giữ chữ — nén lại ảnh nhúng (chữ, link, form, bookmark giữ nguyên)")), lab(mode[1], " " + T("Raster — vẽ mỗi trang thành ảnh JPEG (nhỏ nhất với file scan)")),
      lab(T("Độ phân giải tối đa:"), " ", dpi), lab(T("Chất lượng JPEG:"), " ", q, " ", qv), grayRow, warn];
    return { rows, read: () => ({ mode: now(), dpi: +dpi.value, q: +q.value, gray: gray.checked }) };
  }

  // → { bytes, stat } (stat: keep-text summary); t: a PDF tab, or a stand-in with the same fields.
  async function run(t, o, ui) {
    if (o.mode === "raster") return { bytes: await PdfRender.rasterPdf(t, o, ui), stat: null };
    await PdfDocState.ready(t);
    let stat = null;
    const ex = { ...(PdfDocState.extra(t, t.pages, { outline: true }) || {}), squeeze: { dpi: o.dpi, q: o.q } };
    const bytes = await PdfBuild.build(PdfEdit.srcList(t), t.pages, PdfEdit.encryptOf(t), ex, PdfEdit.noted(t), p => {
      if (p?.squeeze) stat = p.squeeze;
      else if (p?.total) ui.progress(p.done, p.total, T("Đang nén ảnh {k} / {n}…", { k: p.done + 1, n: p.total }));
    });
    return { bytes, stat };
  }
  const before = t => PdfModel.used(t.pages).reduce((a, s) => a + t.srcs[s].blob.size, 0);

  function dialog(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const f = form(Prefs.get("pdfSqueeze", {}), t.srcs[0].password != null), size0 = before(t);
    const ui = SplitJoin.dialog(T("🗜 Nén “{name}” ({size})", { name: t.doc.name, size: FolderFmt.size(size0) }), f.rows, T("Nén PDF"), async ui => {
      const o = f.read();
      Prefs.set("pdfSqueeze", o);
      PdfBuild.check(PdfEdit.srcList(t), t.pages);
      const off = PdfLayout.watch(ui), r = await run(t, o, ui).finally(off), line = sizes(size0, r.bytes.length) + (r.stat ? " · " + statLine(r.stat) : "");
      if (r.bytes.length >= size0) { ui.note.className = "sj-note warn"; ui.note.textContent = T("Bản nén không nhỏ hơn ({line}) — giữ nguyên file gốc.", { line }); return false; }
      const name = PdfSplitPlan.base(t.doc.name) + "-compressed.pdf";
      await PdfEdit.toTab(t, r.bytes, name);
      PdfEdit.report(t, T("🗜 “{name}”: {line} (chưa lưu).", { name, line }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  // Explorer: PDF files of one writable folder, one after another; the result table stays in the dialog.
  function fromNodes(nodes) {
    const f = form(Prefs.get("pdfSqueeze", {}), false), table = mk("table", "pdt-ztable"), dir = nodes[0].parent;
    const ui = SplitJoin.dialog(T("🗜 Nén {n} file PDF", { n: nodes.length }), [...f.rows, table], T("Nén PDF"), async ui => {
      const o = f.read(), made = [];
      Prefs.set("pdfSqueeze", o);
      const head = mk("tr");
      head.append(mk("th", "", T("File")), mk("th", "", T("Kết quả")));
      table.replaceChildren(head);
      const off = PdfLayout.watch(ui);
      let halted = false;
      try {
        for (const node of nodes) {
          if ((halted = ui.stopped)) break;
          const cell = mk("td", "", "…"), tr = mk("tr"), name = PdfSplitPlan.base(node.name) + "-compressed.pdf";
          tr.append(mk("td", "", node.name), cell);
          table.append(tr);
          let x = null;
          try {
            if (await LocalFs.exists(dir.handle, name)) { cell.textContent = T("bỏ qua (đã có “{name}”)", { name }); continue; }
            const { file } = await node.read();
            if (!(x = await PdfEdit.openFile(file))) { cell.textContent = T("bỏ qua (cần mật khẩu)"); continue; }
            if (o.mode === "raster" && x.password != null) { cell.textContent = T("bỏ qua (bản raster không giữ được mật khẩu)"); continue; }
            const t = { doc: { name: node.name }, srcs: [{ name: node.name, blob: file, pdf: x.pdf, n: x.n, password: x.password, flags: x.flags }], pages: PdfModel.init(x.n), form: {}, imgs: new Map(), flatten: false };
            PdfBuild.check(PdfEdit.srcList(t), t.pages);
            const r = await run(t, o, ui), line = sizes(file.size, r.bytes.length) + (r.stat ? " · " + statLine(r.stat) : "") + (t.notes?.length ? " · " + T("Lưu ý: {msg}", { msg: t.notes.join(" · ") }) : "");
            if (r.bytes.length >= file.size) { cell.textContent = T("không nhỏ hơn — giữ file gốc ({line})", { line }); continue; }
            made.push(...await PdfOut.writeAll(dir, [name], [r.bytes]));
            cell.textContent = line;
          } catch (e) { cell.textContent = e.message; cell.className = "bad"; if ((halted = !!e.stopped)) break; }
          finally { if (x) PdfEngine.close(x.pdf); }
        }
      } finally { off(); }
      const warn = made.length ? PdfOut.undoStep(dir, made, T("Nén {n} file PDF", { n: made.length })) : "";
      ui.note.className = "sj-note" + (halted || warn ? " warn" : "");
      ui.note.textContent = (halted ? T("Đã dừng.") + " " : "") + T("Xong: ghi {n} file nhỏ hơn cạnh file gốc (Ctrl+Z trong Explorer để bỏ).", { n: made.length }) + (warn ? " " + warn : "");
      return false;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  return { dialog, fromNodes, reasons };
})();
