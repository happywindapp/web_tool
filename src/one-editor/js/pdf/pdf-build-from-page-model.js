// Page list → PDF bytes with @cantoo/pdf-lib in a Blob Worker: each source loaded once, copyPages once per source (shared fonts / images copied once), extra rotation + crop applied, blank pages w×h pt;
// parts = several files from one load (split); layout = pages drawn onto new sheets (N-up, one size for all); extra = form values, bookmarks, stamps / placed images (PdfWriteParts).
const PdfBuild = (() => {
  // Worker side (stringified, with norm / turn / grid / fit of PdfGeom).
  function handlers() {
    const LEFT = "Có nội dung trang không đọc được để tỉa tài nguyên — ảnh / font của trang bị bỏ hoặc bị che có thể vẫn nằm trong file.";
    const RENAMED = "Field form trùng tên giữa các file — đã đổi tên field của file sau: {list}";
    const GLYPH = "Font tiếng Việt không có ký tự: {list} — chỗ đó in ra ô trống.";
    const FLAT ="Không in phẳng được form của một file nguồn — giá trị form của file đó không có trong bản này.";
    const ALL = { printing: "highResolution", modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true };
    async function open(srcs, pages) {
      const docs = new Map();
      for (const s of new Set(pages.filter(p => p.s >= 0).map(p => p.s))) {
        const x = srcs[s];
        if (!x) throw new Error("source " + s);
        docs.set(s, await self.pdfLib.PDFDocument.load(x.bytes, x.password == null ? {} : { password: x.password }));
      }
      return docs;
    }
    // Visible box (pt, page space) of a page shown with crop c (c is in the page's own-rotation view).
    function box(pg, c) {
      const b = pg.getCropBox();
      if (!c) return b;
      const k = turn(c, 360 - norm(pg.getRotation().angle));
      return { x: b.x + k[0] * b.width, y: b.y + k[1] * b.height, width: (k[2] - k[0]) * b.width, height: (k[3] - k[1]) * b.height };
    }
    // encrypt: { password (user), owner, alg, perms } — no owner ⇒ owner = user; no perms ⇒ every permission; meta: Info written as given (PdfSecParts.applyMeta) instead of source 0's.
    async function finish(out, docs, encrypt, meta) {
      const main = docs.get(0), lock = !!(encrypt?.password || encrypt?.owner);
      if (meta) applyMeta(out, meta);
      else if (main) {
        for (const [get, set] of [["getTitle", "setTitle"], ["getAuthor", "setAuthor"], ["getSubject", "setSubject"], ["getCreator", "setCreator"]]) { const v = main[get](); if (v) out[set](v); }
        const kw = main.getKeywords(), made = main.getCreationDate();
        if (kw) out.setKeywords([kw]);
        if (made) out.setCreationDate(made);
      }
      await out.flush();
      pruneObjects(out);
      if (lock) {
        hoistStrings(out);
        out.encrypt({ userPassword: encrypt.password || "", ownerPassword: encrypt.owner || encrypt.password, algorithm: encrypt.alg || "AES-256", permissions: encrypt.perms || ALL });
      }
      return out.save({ useObjectStreams: true, updateFieldAppearances: false });
    }
    // extra: { form: { values, flatten }, outline: [tree], marks: [per page], imgs, squeeze: { dpi, q }, clean: { kind: true }, meta }; say(text) reports what could not be kept, tell(object) progress.
    async function make(docs, pages, encrypt, extra = {}, say = () => {}, tell = () => {}) {
      const out = await assemble(docs, pages, encrypt, extra, say);
      if (pruneResources(out)) say(LEFT);
      if (extra.clean) { pruneObjects(out); tell({ clean: cleanObjects(out, extra.clean, false) }); }
      if (extra.squeeze) tell({ squeeze: await squeeze(out, extra.squeeze, tell) });
      return finish(out, docs, encrypt, extra.meta);
    }
    // A page { s: -1, img } is the picture extra.imgs[img] over the whole page (redacted pages).
    async function assemble(docs, pages, encrypt, extra = {}, say = () => {}) {
      const P = self.pdfLib, out = await P.PDFDocument.create({ updateMetadata: !extra.meta }), copies = new Map(), next = new Map();
      for (const [s, d] of docs) { const list = pages.filter(p => p.s === s).map(p => p.i); if (list.length) copies.set(s, await out.copyPages(d, list)); }
      for (const p of pages) {
        let pg;
        if (p.s < 0) {
          pg = out.addPage([p.w, p.h]);
          const x = p.img && extra.imgs?.find(i => i.id === p.img);
          if (p.img && !x) throw new Error("image " + p.img + " missing");
          if (x) pg.drawImage(await (x.png ? out.embedPng(x.bytes) : out.embedJpg(x.bytes)), { x: 0, y: 0, width: p.w, height: p.h });
        }
        else {
          const k = (next.get(p.s) ?? -1) + 1;
          next.set(p.s, k);
          pg = out.addPage(copies.get(p.s)[k]);
          // copyPages hands a page used twice the same /Contents and /Annots arrays ⇒ a mark drawn on one copy would show on both.
          for (const key of ["Contents", "Annots"]) { const v = pg.node.lookup(P.PDFName.of(key)); if (v instanceof P.PDFArray) pg.node.set(P.PDFName.of(key), out.context.obj(v.asArray())); }
        }
        if (p.c && p.s >= 0) { const b = box(pg, p.c); pg.setMediaBox(b.x, b.y, b.width, b.height); pg.setCropBox(b.x, b.y, b.width, b.height); }
        if (p.r) pg.setRotation(P.degrees((pg.getRotation().angle + p.r) % 360));
      }
      let fp = null;
      const font = () => (fp ??= viFont(out));
      let formOk = true;
      try { const r = keepForm(out, docs, pages); if (r.length) say(RENAMED, { list: r.join(", ") }); } catch (e) { formOk = false; say("form: " + e.message); }
      if (extra.form && formOk) (await fillForm(out, extra.form, font, pages)).forEach(say);
      if (extra.marks) await drawMarks(out, extra.marks, extra.imgs || [], font);
      const texts = [...Object.values((formOk && extra.form?.values) || {}).filter(v => typeof v === "string"), ...(extra.marks || []).flat().filter(m => m?.t === "txt").map(m => m.s)];
      if (texts.length) { await font(); const miss = lacks(texts); if (miss.length) say(GLYPH, { list: miss.slice(0, 20).join(" ") }); }
      if (extra.outline?.length) writeOutline(out, extra.outline);
      return out;
    }
    return {
      async build({ srcs, pages, encrypt, extra }, progress) {
        const bytes = await make(await open(srcs, pages), pages, encrypt, extra, (note, vars) => progress({ note, vars }), progress);
        return { $value: bytes, $transfer: [bytes.buffer] };
      },
      // Pictures of the pages (as they are in the sources) → { files, skip }.
      async extract({ srcs, pages }, progress) {
        const out = await assemble(await open(srcs, pages), pages, null);
        pruneResources(out);
        const r = await extractImages(out, progress);
        return { $value: r, $transfer: r.files.map(f => f.bytes.buffer) };
      },
      async images({ items, encrypt }, progress) {
        const bytes = await imagesDoc(items, progress, encrypt ? out => finish(out, new Map(), encrypt) : null);
        return { $value: bytes, $transfer: [bytes.buffer] };
      },
      // OCR words → invisible text on the pages of bytes (a fresh build, no password).
      async layer({ bytes, layers }, progress) {
        const doc = await self.pdfLib.PDFDocument.load(bytes), n = textLayer(doc, layers, await viFont(doc), progress), out = await doc.save({ useObjectStreams: true, updateFieldAppearances: false });
        return { $value: { bytes: out, words: n }, $transfer: [out.buffer] };
      },
      inspect: async ({ srcs }) => inspectObjects((await open(srcs, [{ s: 0 }])).get(0)),
      // What sanitize would find in the file the pages make (+ document-level things a write never copies).
      async scan({ srcs, pages }) {
        const docs = await open(srcs, pages), out = await assemble(docs, pages, null);
        pruneResources(out);
        pruneObjects(out);
        return { found: cleanObjects(out, {}, true), doc: docLevel(docs.get(0)) };
      },
      // Every page cantoo can still read copied into a new file → { bytes, n, empty (pages without content) }.
      async repair({ bytes, password, encrypt }) {
        const src = await self.pdfLib.PDFDocument.load(bytes, password == null ? {} : { password }), n = src.getPageCount();
        if (!n) throw new Error("no pages");
        const out = await self.pdfLib.PDFDocument.create();
        let empty = 0;
        for (const pg of await out.copyPages(src, src.getPageIndices())) { out.addPage(pg); if (!pg.node.Contents()) empty++; }
        const b = await finish(out, new Map([[0, src]]), encrypt);
        return { $value: { bytes: b, n, empty }, $transfer: [b.buffer] };
      },
      async parts({ srcs, parts, encrypt, extra }, progress) {
        const docs = await open(srcs, parts.flat()), outs = [];
        for (const [k, part] of parts.entries()) { outs.push(await make(docs, part, encrypt, { ...extra, marks: extra?.marks?.[k] }, (note, vars) => progress({ note, vars }))); progress(outs.length); }
        return { $value: outs, $transfer: outs.map(b => b.buffer) };
      },
      // mode "nup": n pages per sheet (grid order z / n); mode "fit": every page fitted and centred on sheet (null = the first page's size), keep = turn the sheet with the page.
      async layout({ srcs, pages, encrypt, mode, n, order, sheet, keep }, progress) {
        const P = self.pdfLib, docs = await open(srcs, pages), out = await P.PDFDocument.create(), items = [];
        // embedPage takes page content only: saved field values must be drawn into it first (their own appearance, no font needed).
        for (const d of docs.values()) {
          try { const f = d.getForm(); if (f.getFields().length) f.flatten({ updateFieldAppearances: false }); }
          catch (e) { console.warn("One Editor PDF layout flatten:", e); progress({ note: FLAT }); }
        }
        for (const p of pages) {
          if (p.s < 0) { items.push({ w: p.r % 180 ? p.h : p.w, h: p.r % 180 ? p.w : p.h }); continue; }
          const pg = docs.get(p.s).getPage(p.i), b = box(pg, p.c), rot = norm(pg.getRotation().angle + p.r), w = rot % 180 ? b.height : b.width, h = rot % 180 ? b.width : b.height;
          // A page without /Contents cannot be embedded: it is blank anyway.
          if (!pg.node.Contents()) { items.push({ w, h }); progress(items.length); continue; }
          const emb = await out.embedPage(pg, { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height });
          items.push({ emb, rot, cw: b.width, ch: b.height, w, h });
          progress(items.length);
        }
        // drawPage turns counter-clockwise around (x, y): shift so the turned page lands in its box.
        const draw = (page, e, cell) => {
          if (!e.emb) return;
          const f = fit(e.w, e.h, cell), s = f.s, off = { 0: [0, 0], 90: [0, e.cw * s], 180: [e.cw * s, e.ch * s], 270: [e.ch * s, 0] }[e.rot];
          page.drawPage(e.emb, { x: f.x + off[0], y: f.y + off[1], xScale: s, yScale: s, rotate: P.degrees(-e.rot) });
        };
        if (mode === "nup") {
          const g = grid(n, order, sheet);
          for (let k = 0; k < items.length; k += g.cells.length) { const page = out.addPage([g.W, g.H]); g.cells.forEach((cell, j) => { if (items[k + j]) draw(page, items[k + j], cell); }); }
        } else {
          for (const e of items) {
            let [W, H] = sheet || [items[0].w, items[0].h];
            if (keep && (e.w > e.h) !== (W > H)) [W, H] = [H, W];
            draw(out.addPage([W, H]), e, { x: 0, y: 0, w: W, h: H });
          }
        }
        if (pruneResources(out)) progress({ note: LEFT });
        const bytes = await finish(out, docs, encrypt);
        return { $value: bytes, $transfer: [bytes.buffer] };
      },
    };
  }
  const code = () => [...["norm", "turn", "grid", "fit"].map(k => [k, PdfGeom[k]]), ...Object.entries(PdfStampPure).filter(e => typeof e[1] === "function"), ...Object.entries(PdfWriteParts), ...Object.entries(PdfImgPure), ...Object.entries(PdfImageParts), ...Object.entries(PdfTextParts), ...Object.entries(PdfSecParts)]
    .map(([k, f]) => "const " + k + " = " + f + ";").join("\n") + "\nconst HANDLERS = (" + handlers + ")();";
  // Text (stamps, form values) needs fontkit + the Vietnamese font: a second worker so plain saves skip ~560 KB of script.
  const worker = BlobWorker.create({ libs: ["pdfLib"], code }), rich = BlobWorker.create({ libs: ["pdfLib", "fontkit", "pdfFontVi"], code });
  const pick = extra => (extra?.form || extra?.marks?.flat(2).some(m => m?.t === "txt") ? rich : worker);
  // Dialogs with ■ Dừng are modal ⇒ every call made while one runs is its own; stopping must not kill a save still running for another tab.
  let scope = null;
  const own = o => (scope ? { ...o, signal: scope.signal } : o);
  function begin() {
    const c = new AbortController();
    scope = c;
    return { stop: () => c.abort(), end: () => { if (scope === c) scope = null; } };
  }

  // Write cap (PdfTab.WRITE_MAX) on the sources the pages use: pdf-lib holds them all in the worker's memory.
  function check(srcs, pages) {
    const total = [...new Set(pages.filter(p => p.s >= 0).map(p => p.s))].reduce((a, s) => a + (srcs[s]?.blob.size || 0), 0);
    if (total > PdfTab.WRITE_MAX) throw new Error(T("Các file nguồn cộng lại lớn hơn {mb} MB — chưa ghi được cỡ này.", { mb: PdfTab.WRITE_MAX >> 20 }));
  }
  // srcs: [{ blob, password } | null] by source index; only the sources the pages use are read.
  async function payload(srcs, pages) {
    check(srcs, pages);
    const used = new Set(pages.filter(p => p.s >= 0).map(p => p.s)), list = [], transfer = [];
    for (let s = 0; s < srcs.length; s++) {
      if (!used.has(s) || !srcs[s]) { list.push(null); continue; }
      const bytes = await srcs[s].blob.arrayBuffer();
      transfer.push(bytes);
      list.push({ bytes, password: srcs[s].password ?? null });
    }
    return { list, transfer };
  }
  const bare = pages => pages.map(({ s, i, r, w, h, c, img }) => ({ s, i, r, w, h, c, img }));

  // extra.imgs: [{ id, blob }] → bytes for the worker.
  async function extraOf(extra, transfer) {
    if (!extra) return undefined;
    const imgs = [];
    for (const x of extra.imgs || []) { const bytes = await x.blob.arrayBuffer(); transfer.push(bytes); imgs.push({ id: x.id, bytes, png: x.blob.type !== "image/jpeg" }); }
    return { ...extra, imgs };
  }
  // → Uint8Array; notes(text) hears what could not be kept (form fields), tell(object) the rest ({ done, total } / { squeeze } while compressing).
  async function build(srcs, pages, encrypt = null, extra = null, notes = () => {}, tell = () => {}) {
    const { list, transfer } = await payload(srcs, pages), ex = await extraOf(extra, transfer);
    for (const n of extra?.notes || []) notes(n);
    return pick(extra).call("build", { srcs: list, pages: bare(pages), encrypt, extra: ex }, own({ transfer, progress: p => (p?.note ? notes(T(p.note, p.vars)) : tell(p)) }));
  }
  // → { files: [{ page, ext, bytes, w, h }], skip: { reason: n } }; progress({ done, total }).
  async function extract(srcs, pages, progress) {
    const p = await payload(srcs, pages);
    return worker.call("extract", { srcs: p.list, pages: bare(pages) }, own({ transfer: p.transfer, progress }));
  }
  // items: [{ bytes (ArrayBuffer), png, W, H, x, y, w, h }] → Uint8Array (one picture per page).
  const images = (items, progress, encrypt = null) => worker.call("images", { items, encrypt }, own({ transfer: items.map(x => x.bytes), progress }));
  // parts: [[pages]] → [Uint8Array]; progress(files done); extra.marks = one list per part.
  async function parts(srcs, list, encrypt = null, progress, extra = null, notes = () => {}) {
    const p = await payload(srcs, list.flat()), ex = await extraOf(extra, p.transfer);
    for (const n of extra?.notes || []) notes(n);
    return pick(extra).call("parts", { srcs: p.list, parts: list.map(bare), encrypt, extra: ex }, own({ transfer: p.transfer, progress: x => (x?.note ? notes(T(x.note, x.vars)) : progress?.(x)) }));
  }
  // opts: { mode: "nup" | "fit", n, order, sheet: [w, h] | null, keep } → Uint8Array; progress(pages read).
  async function layout(srcs, pages, encrypt = null, opts = {}, progress, notes = () => {}) {
    const p = await payload(srcs, pages);
    return worker.call("layout", { srcs: p.list, pages: bare(pages), encrypt, ...opts }, own({ transfer: p.transfer, progress: x => (x?.note ? notes(T(x.note, x.vars)) : progress?.(x)) }));
  }
  // layers: [{ page, words }] (PdfTextParts.textLayer) → { bytes, words }; needs the Vietnamese font worker.
  const layer = (bytes, layers, progress) => rich.call("layer", { bytes, layers }, own({ transfer: [bytes.buffer], progress }));
  // Fonts, pictures, actions… of source 0 (PdfTextParts.inspectObjects).
  async function inspect(src) {
    const p = await payload([src], [{ s: 0 }]);
    return worker.call("inspect", { srcs: p.list }, own({ transfer: p.transfer }));
  }
  // Sanitize scan of the pages as written → { found: { kind: n }, doc: [kind] }.
  async function scan(srcs, pages) {
    const p = await payload(srcs, pages);
    return worker.call("scan", { srcs: p.list, pages: bare(pages) }, own({ transfer: p.transfer }));
  }
  // Broken file → { bytes, n, empty } (throws when cantoo cannot read it either).
  const repair = async (blob, password, encrypt = null) => { const bytes = await blob.arrayBuffer(); return worker.call("repair", { bytes, password, encrypt }, own({ transfer: [bytes] })); };
  return { build, parts, layout, extract, images, layer, inspect, scan, repair, check, handlers, code, begin };
})();
