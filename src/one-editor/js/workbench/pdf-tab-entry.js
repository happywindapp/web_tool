// PDF tab (kind "pdf", 📕) entry in the main page: routing, hot exit, mount; the view, pdf.js and pdf-lib live in one-editor-extras.js (PdfView), loaded on the first PDF.
const PdfTab = (() => {
  const recs = new Map(), KEEP = 20 << 20, VIEW_MAX = 500 << 20;
  const isPdf = (name, head) => /\.pdf$/i.test(name || "") || (!!head && String.fromCharCode(...head.subarray(0, 1024)).includes("%PDF-"));
  const loaded = () => typeof PdfView !== "undefined";

  // blob: File / Blob; o: { name, handle, gi, show }. The same handle already open ⇒ that tab.
  async function open(blob, o = {}) {
    const gi = o.gi ?? Views.focused;
    if (blob.size > VIEW_MAX) throw new Error(T("“{name}” lớn hơn {mb} MB — tab PDF không mở file cỡ này.", { name: o.name || blob.name, mb: VIEW_MAX >> 20 }));
    if (o.handle) for (const r of recs.values()) if (r.doc.handle && await r.doc.handle.isSameEntry(o.handle).catch(() => false)) { if (o.show === false) Views.add(r.doc, gi); else Views.open(r.doc, Views.where(r.doc.id) >= 0 ? Views.where(r.doc.id) : gi); return r.doc; }
    const doc = Docs.create({ kind: "pdf", name: o.name || blob.name || "document.pdf", handle: o.handle || null, readOnly: true });
    recs.set(doc.id, { doc, blob, state: o.state || null, secret: !!o.secret });
    if (o.show === false) Views.add(doc, gi); else Views.open(doc, gi);
    return doc;
  }

  // Views.refresh: the active PDF tab replaces the editor; until the extras arrive a "loading" panel stands in.
  function mount(g) {
    if (loaded()) { PdfView.mount(g); return; }
    const r = recs.get(g.active);
    g.pdfPh ??= Object.assign(document.createElement("div"), { className: "fi pdt-ph" });
    if (!r) { g.pdfPh.hidden = true; return; }
    g.el.classList.add("is-folder");
    if (g.pdfPh.parentNode !== g.el) g.el.append(g.pdfPh);
    g.pdfPh.hidden = false;
    g.pdfPh.textContent = T("Đang nạp bộ công cụ PDF…");
    PowerTools.load().then(() => Views.groups.slice(0, Views.count).forEach(x => PdfView.mount(x)), e => {
      g.pdfPh.textContent = T("Không nạp được bộ công cụ PDF: {msg}", { msg: e.message });
      StatusBar.msg(e.message, "bad");
    });
  }

  const save = (doc, asNew) => PowerTools.use(() => PdfView.save(doc, asNew));
  // Hot exit: a file tab keeps its handle; bytes without a handle up to 20 MB; unsaved page edits (+ inserted files) while they fit; a secret tab (from a protected file / unremembered signature) nothing.
  const saved = doc => { const r = recs.get(doc.id); return r?.secret ? { secret: true } : r ? { blob: !doc.handle && r.blob && r.blob.size <= KEEP ? r.blob : undefined, state: r.state || undefined } : {}; };
  const adopt = (doc, s) => { if (!recs.has(doc.id)) recs.set(doc.id, { doc, blob: s?.blob instanceof Blob ? s.blob : null, state: s?.state && typeof s.state === "object" ? s.state : null, secret: !!s?.secret }); };
  Docs.on((type, doc) => { if (type === "remove") recs.delete(doc.id); });
  return { open, mount, save, saved, adopt, isPdf, rec: id => recs.get(id), recs: () => [...recs.values()], KEEP, VIEW_MAX, WRITE_MAX: 300 << 20 };
})();
