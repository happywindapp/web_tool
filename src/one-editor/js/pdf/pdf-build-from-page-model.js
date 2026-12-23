// Page list → PDF bytes with @cantoo/pdf-lib in a Blob Worker: each source loaded once, copyPages once per source (shared fonts / images copied once), extra rotation added, blank pages w×h pt.
const PdfBuild = (() => {
  // Worker side (stringified).
  function handlers() {
    const ALL = { printing: "highResolution", modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true };
    return {
      async build({ srcs, pages, encrypt }) {
        // cantoo AES-256 writes /Info strings that decrypt to garbage ⇒ a protected file gets no Info at all.
        const lock = !!encrypt?.password, P = self.pdfLib, out = await P.PDFDocument.create({ updateMetadata: !lock }), docs = new Map(), copies = new Map(), next = new Map();
        for (const s of new Set(pages.filter(p => p.s >= 0).map(p => p.s))) {
          const x = srcs[s];
          if (!x) throw new Error("source " + s);
          docs.set(s, await P.PDFDocument.load(x.bytes, x.password == null ? {} : { password: x.password }));
        }
        for (const [s, d] of docs) copies.set(s, await out.copyPages(d, pages.filter(p => p.s === s).map(p => p.i)));
        for (const p of pages) {
          let pg;
          if (p.s < 0) pg = out.addPage([p.w, p.h]);
          else { const k = (next.get(p.s) ?? -1) + 1; next.set(p.s, k); pg = out.addPage(copies.get(p.s)[k]); }
          if (p.r) pg.setRotation(P.degrees((pg.getRotation().angle + p.r) % 360));
        }
        const main = docs.get(0);
        if (main && !lock) {
          for (const [get, set] of [["getTitle", "setTitle"], ["getAuthor", "setAuthor"], ["getSubject", "setSubject"], ["getCreator", "setCreator"]]) { const v = main[get](); if (v) out[set](v); }
          const kw = main.getKeywords(), made = main.getCreationDate();
          if (kw) out.setKeywords([kw]);
          if (made) out.setCreationDate(made);
        }
        // A user password means the file was protected: keep it protected with the same password (AES-256, every permission).
        if (lock) out.encrypt({ userPassword: encrypt.password, ownerPassword: encrypt.password, permissions: ALL });
        const bytes = await out.save({ useObjectStreams: true });
        return { $value: bytes, $transfer: [bytes.buffer] };
      },
    };
  }
  const worker = BlobWorker.create({ libs: ["pdfLib"], code: () => "const HANDLERS = (" + handlers + ")();" });

  // srcs: [{ blob, password } | null] by source index; → Uint8Array.
  async function build(srcs, pages, encrypt = null) {
    const used = new Set(pages.filter(p => p.s >= 0).map(p => p.s)), list = [], transfer = [];
    for (let s = 0; s < srcs.length; s++) {
      if (!used.has(s) || !srcs[s]) { list.push(null); continue; }
      const bytes = await srcs[s].blob.arrayBuffer();
      transfer.push(bytes);
      list.push({ bytes, password: srcs[s].password ?? null });
    }
    return worker.call("build", { srcs: list, pages: pages.map(({ s, i, r, w, h }) => ({ s, i, r, w, h })), encrypt }, { transfer });
  }
  return { build, handlers, stop: () => worker.stop() };
})();
