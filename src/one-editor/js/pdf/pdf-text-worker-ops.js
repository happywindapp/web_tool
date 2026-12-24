// 📕 PDF 18f worker side (stringified into PdfBuild's worker): OCR words written as invisible text (render mode 3) so viewers can search / select a scan; object scan for the Inspector.
const PdfTextParts = (() => {
  // layers: [{ page (0-based), words: [{ s, x, y, cos, sin, size, len }] }] → words written; tell({ done, total }) per page.
  function textLayer(doc, layers, font, tell = () => {}) {
    const P = self.pdfLib, ctx = doc.context, pages = doc.getPages(), have = new Set(font.getCharacterSet());
    let n = 0;
    for (const [k, l] of layers.entries()) {
      tell({ done: k, total: layers.length });
      const pg = pages[l.page];
      if (!pg || !l.words.length) continue;
      // Page content that leaves the graphics state changed would move the words.
      pg.node.wrapContentStreams(ctx.register(ctx.stream("q")), ctx.register(ctx.stream("Q")));
      const key = pg.node.newFontDictionary(font.name, font.ref), ops = [P.pushGraphicsState(), P.beginText(), P.setTextRenderingMode(3)];
      for (const w of l.words) {
        const s = [...w.s].filter(c => have.has(c.codePointAt(0))).join("");
        if (!s.trim()) continue;
        const full = font.widthOfTextAtSize(s, w.size) || 1;
        ops.push(P.setFontAndSize(key, w.size), P.setCharacterSqueeze(Math.min(1000, Math.max(5, (100 * w.len) / full))), P.setTextMatrix(w.cos, w.sin, -w.sin, w.cos, w.x, w.y), P.showText(font.encodeText(s + " ")));
        n++;
      }
      ops.push(P.endText(), P.popGraphicsState());
      pg.pushOperators(...ops);
    }
    return n;
  }

  // Every object of the file (nested dicts too: link actions are rarely objects of their own) → fonts, pictures, actions, signature fields, attachments, annotations, layers, tagging.
  function inspectObjects(doc) {
    // Inside: only this module's functions are copied into the worker.
    const ACTIONS = new Set(["JavaScript", "Launch", "URI", "SubmitForm", "ImportData", "GoTo", "GoToR", "GoToE", "Named", "ResetForm", "Hide", "Movie", "Sound", "Rendition", "SetOCGState", "Thread", "Trans", "GoTo3DView", "RichMediaExecute"]);
    const P = self.pdfLib, ctx = doc.context, N = P.PDFName.of, look = x => (x instanceof P.PDFRef ? ctx.lookup(x) : x), name = x => { x = look(x); return x instanceof P.PDFName ? String(x).slice(1) : ""; };
    const r = { fonts: [], images: [], actions: {}, sig: { fields: 0, signed: 0 }, files: 0, attach: [], annots: {}, layers: 0, tagged: false, open: "" };
    const seenFont = new Set(), imgPages = new Map(), masks = new Set(), add = (o, k) => { o[k] = (o[k] || 0) + 1; };
    doc.getPages().forEach((pg, k) => {
      const xo = look(look(pg.node.Resources())?.get?.(N("XObject")));
      if (xo instanceof P.PDFDict) for (const [, v] of xo.entries()) if (v instanceof P.PDFRef) { if (!imgPages.has(v.tag)) imgPages.set(v.tag, []); imgPages.get(v.tag).push(k + 1); }
    });
    function visit(d, depth) {
      const type = name(d.get(N("Type"))), sub = name(d.get(N("Subtype"))), s = name(d.get(N("S")));
      if ((!type || type === "Action") && ACTIONS.has(s)) add(r.actions, s);
      if (name(d.get(N("FT"))) === "Sig") { r.sig.fields++; if (d.get(N("V"))) r.sig.signed++; }
      if (type === "Filespec" && d.get(N("EF"))) {
        r.files++;
        // Declared size (/Params /Size): the Inspector lists sizes without inflating anything.
        const ef = look(look(d.get(N("EF")))?.get?.(N("F"))), sz = ef instanceof P.PDFRawStream ? look(look(ef.dict.get(N("Params")))?.get?.(N("Size"))) : null, nm = look(d.get(N("UF")) || d.get(N("F")));
        r.attach.push([nm?.decodeText?.() || "", sz instanceof P.PDFNumber ? sz.asNumber() : null]);
      }
      if (sub && d.get(N("Rect")) && type !== "XObject") add(r.annots, sub);
      if (depth < 6) for (const [, v] of d.entries()) {
        if (v instanceof P.PDFDict) visit(v, depth + 1);
        else if (v instanceof P.PDFArray) for (const x of v.asArray()) if (x instanceof P.PDFDict) visit(x, depth + 1);
      }
    }
    for (const [ref, o] of ctx.enumerateIndirectObjects()) {
      const d = o instanceof P.PDFDict ? o : o instanceof P.PDFRawStream ? o.dict : null;
      if (!d) continue;
      const type = name(d.get(N("Type"))), sub = name(d.get(N("Subtype")));
      if (type === "Font" && sub !== "Type0") {
        const base = name(d.get(N("BaseFont"))) || "?", fd = look(d.get(N("FontDescriptor"))), emb = sub === "Type3" || ["FontFile", "FontFile2", "FontFile3"].some(k => fd?.get?.(N(k)));
        const key = base + "|" + sub;
        if (!seenFont.has(key)) { seenFont.add(key); r.fonts.push({ name: base.replace(/^[A-Z]{6}\+/, ""), type: sub, embedded: !!emb, subset: /^[A-Z]{6}\+/.test(base) }); }
      } else if (sub === "Image" && o instanceof P.PDFRawStream) {
        const i = imgInfo(ctx, d);
        for (const k of ["SMask", "Mask"]) { const m = d.get(N(k)); if (m instanceof P.PDFRef) masks.add(m.tag); }
        r.images.push({ tag: ref.tag, w: i.w, h: i.h, filters: i.filters, n: i.cs.n, lut: !!i.cs.lut, bpc: i.bpc, mask: i.mask, bytes: o.contents.length, pages: imgPages.get(ref.tag) || [] });
      }
      if (!(o instanceof P.PDFRawStream)) visit(d, 0);
    }
    for (const im of r.images) { im.smask = masks.has(im.tag); delete im.tag; }
    const cat = doc.catalog, oa = look(cat.get(N("OpenAction")));
    r.open = oa instanceof P.PDFArray ? "GoTo" : oa instanceof P.PDFDict ? name(oa.get(N("S"))) || "?" : "";
    r.aa = !!cat.get(N("AA"));
    r.layers = look(look(cat.get(N("OCProperties")))?.get?.(N("OCGs")))?.size?.() || 0;
    r.tagged = !!look(look(cat.get(N("MarkInfo")))?.get?.(N("Marked")))?.asBoolean?.();
    r.jsNames = !!look(look(cat.get(N("Names")))?.get?.(N("JavaScript")));
    return r;
  }

  return { textLayer, inspectObjects };
})();
