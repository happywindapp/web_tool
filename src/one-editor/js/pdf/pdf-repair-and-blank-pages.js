// 📕 PDF 18g: 🛠 repair a broken file (cantoo copies every page it can read; if it cannot, pdf.js draws each page as a picture) → a new PDF tab;
// ▢ blank pages: every page drawn small, share of ink under a threshold ⇒ listed with a preview, ticked ones removed from the tab (one undo step).
const PdfRepair = (() => {
  const { mk } = PowerUi, S = PdfSecPure;
  // Default threshold 0.1 %: one line of 13 pt text on A4 is ~0.35 % at this size, a lone page number ~0.01 %.
  const SMALL = 40 / 72, MAX = 5;

  // pdf.js fallback: each page that still draws → JPEG 150 dpi → picture pages. → { bytes, n, lost }.
  async function rasterCopy(blob, password, encrypt) {
    const o = await PdfEngine.open(blob, password);
    if (o.need) throw new Error(T("cần mật khẩu"));
    const c = document.createElement("canvas"), items = [];
    let lost = 0;
    try {
      for (let i = 0; i < o.doc.numPages; i++) {
        try {
          const v = (await o.doc.getPage(i + 1)).getViewport({ scale: 1 }), s = await PdfEngine.raster(o.doc, i, PdfImgPure.rasterScale(v.width, v.height, 150), c);
          const b = await new Promise((ok, no) => c.toBlob(x => (x ? ok(x) : no(new Error("toBlob"))), "image/jpeg", 0.85));
          items.push({ bytes: await b.arrayBuffer(), png: false, W: s.w, H: s.h, x: 0, y: 0, w: s.w, h: s.h });
        } catch (e) { lost++; console.warn("One Editor PDF repair page " + (i + 1) + ":", e); }
      }
    } finally { c.width = c.height = 0; await PdfEngine.close(o.doc); }
    if (!items.length) throw new Error(T("không vẽ được trang nào"));
    return { bytes: await PdfBuild.images(items, undefined, encrypt), n: items.length, lost };
  }

  async function repair(t) {
    if (!t || t.busy || !t.rec.blob || t.need) return;
    const blob = t.rec.blob, name = PdfSplitPlan.base(t.doc.name) + "-repaired.pdf";
    if (blob.size > PdfTab.WRITE_MAX) { StatusBar.msg(T("Các file nguồn cộng lại lớn hơn {mb} MB — chưa ghi được cỡ này.", { mb: PdfTab.WRITE_MAX >> 20 }), "bad"); return; }
    t.busy = T("Đang sửa file…");
    PdfView.paint(t);
    try {
      // "" first: an owner-only file opens with it. pdf.js could not open the file, so no password was asked yet; cantoo says which case it is.
      let r, why = "", pw = t.srcs[0]?.password ?? "", asked = false;
      const enc = PdfEdit.encryptOf(t);
      for (;;) {
        try { r = await PdfBuild.repair(blob, pw, enc); break; }
        catch (e) {
          if (!/is encrypted|Password incorrect/.test(e.message)) { console.warn("One Editor PDF repair (cantoo):", e); why = e.message; break; }
          pw = await PdfEdit.askPassword(t.doc.name, asked);
          asked = true;
          if (pw == null) return;
        }
      }
      if (!r) {
        try { r = { ...(await rasterCopy(blob, pw, enc)), raster: true }; }
        catch (e2) { throw new Error(why + " · " + e2.message); }
      }
      await PdfEdit.toTab(t, r.bytes, name);
      const extra = r.raster ? T("pdf-lib không đọc được ({msg}) — trang được vẽ thành ảnh: mất chữ chọn / tìm được, link, form.", { msg: why }) + (r.lost ? " " + T("{n} trang không vẽ được.", { n: r.lost }) : "")
        : r.empty ? T("{n} trang không còn nội dung (trống).", { n: r.empty }) : "";
      StatusBar.msg(T("🛠 “{name}” (chưa lưu): cứu được {n} trang.", { name, n: r.n }) + (extra ? " " + extra : ""), extra ? "warn" : "good");
    } catch (e) { console.warn("One Editor PDF repair:", e); StatusBar.msg(T("Không sửa được “{name}”: {msg}", { name: t.doc.name, msg: e.message }), "bad"); }
    finally { t.busy = ""; PdfView.paint(t); }
  }

  // Ink share of every page as the tab shows it → [{ k, at, ink, url (preview, only when ink ≤ MAX %) }].
  async function measure(t, ui, closed) {
    const src = await PdfRender.source(t, t.pages), c = document.createElement("canvas"), out = [];
    try {
      for (const [at, i] of src.at.entries()) {
        if (closed()) throw PdfText.stopped();
        await PdfEngine.raster(src.pdf, i, SMALL, c);
        const ink = S.inkRatio(c.getContext("2d").getImageData(0, 0, c.width, c.height).data) * 100;
        const url = ink <= MAX ? URL.createObjectURL(await new Promise(ok => c.toBlob(ok, "image/png"))) : null;
        out.push({ k: t.pages[at].k, at, ink, url });
        ui.progress(at + 1, src.at.length, T("Đang xem trang {k} / {n}…", { k: at + 1, n: src.at.length }));
      }
    } catch (e) { for (const x of out) if (x.url) URL.revokeObjectURL(x.url); throw e; }
    finally { c.width = c.height = 0; await src.done(); }
    return out;
  }

  function blanks(t) {
    if (!PdfSecure.ready(t)) return;
    const lim = mk("input", "pdt-sec-num", null, { type: "number", min: 0, max: MAX, step: 0.1, value: Prefs.get("pdfBlankPct", 0.1) }), grid = mk("div", "pdt-blanks"), picks = new Map();
    let pages = null, closed = false;
    const show = () => {
      const v = Math.min(MAX, Math.max(0, +lim.value || 0)), hit = (pages || []).filter(x => x.ink <= v);
      picks.clear();
      grid.replaceChildren(...(pages && !hit.length ? [mk("p", "", T("Không có trang nào dưới ngưỡng."))] : []), ...hit.map(x => {
        const c = mk("input", "", null, { type: "checkbox", checked: true }), l = mk("label", "pdt-blank-it"), img = mk("img");
        img.src = x.url;
        img.alt = "";
        picks.set(x.k, c);
        l.append(img, mk("span", "", T("Trang {n}", { n: x.at + 1 }) + " · " + I18n.num(Math.round(x.ink * 100) / 100) + "%"), c);
        return l;
      }));
    };
    lim.oninput = () => { Prefs.set("pdfBlankPct", +lim.value || 0); show(); };
    const row = mk("label", "sj-opt", T("Trang trắng khi phần mực dưới (%):") + " ");
    row.append(lim);
    const ui = SplitJoin.dialog(T("▢ Trang trắng trong “{name}”", { name: t.doc.name }), [row, grid], T("Xoá trang đã chọn"), async ui => {
      if (!pages) return PdfText.bad(ui, T("Chưa xem xong các trang."));
      const keys = [...picks].filter(([, c]) => c.checked).map(([k]) => k);
      if (!keys.length) return PdfText.bad(ui, T("Chưa chọn trang nào."));
      if (keys.length >= t.pages.length) return PdfText.bad(ui, T("Không xoá hết mọi trang được."));
      PdfEdit.apply(t, PdfModel.remove(t.pages, new Set(keys)), []);
      StatusBar.msg(T("Đã xoá {n} trang trắng (↶ để hoàn tác).", { n: keys.length }), "good");
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    ui.dlg.addEventListener("close", () => { closed = true; for (const x of pages || []) if (x.url) URL.revokeObjectURL(x.url); });
    measure(t, ui, () => closed).then(r => {
      if (closed) { for (const x of r) if (x.url) URL.revokeObjectURL(x.url); return; }
      pages = r;
      ui.note.textContent = "";
      ui.bar.hidden = true;
      show();
    }).catch(e => { if (!closed) PdfText.bad(ui, e.message); });
  }

  return { repair, blanks };
})();
