// Worker side of PDF writes beyond copying pages (injected one by one into the PdfBuild Blob Worker): keep form fields after copyPages, fill / flatten them,
// write bookmarks, draw stamps and placed images. Uses self.pdfLib (+ self.fontkit / self.pdfFontVi for text), norm (PdfGeom) and PdfStampPure's functions.
const PdfWriteParts = (() => {
  async function viFont(out) {
    if (!self.fontkit || !self.pdfFontVi) throw new Error("Vietnamese font not loaded");
    self.viFontBytes ??= Uint8Array.from(atob(self.pdfFontVi), c => c.charCodeAt(0));
    out.registerFontkit(self.fontkit);
    return out.embedFont(self.viFontBytes, { subset: true });
  }

  // copyPages brings the widgets (and their field dicts) but not the document's /AcroForm ⇒ rebuild it from the widgets on the pages. → fields kept.
  // pages: the page list written (source of each output page); same top name in a later source ⇒ renamed "name_2"… (the tab fills source 0's fields by name). → renamed ["old → new"].
  function keepForm(out, docs, pages = []) {
    const P = self.pdfLib, N = P.PDFName.of, ctx = out.context, found = [], seen = new Set(), onPage = new Set();
    out.getPages().forEach((pg, j) => {
      const annots = pg.node.Annots();
      for (let k = 0; annots && k < annots.size(); k++) {
        let ref = annots.get(k), o = ctx.lookup(ref);
        if (!(o instanceof P.PDFDict) || o.get(N("Subtype")) !== N("Widget")) continue;
        if (ref instanceof P.PDFRef) onPage.add(ref.tag);
        for (let up = 0; o.get(N("Parent")) && up < 32; up++) { ref = o.get(N("Parent")); o = ctx.lookup(ref); }
        if (ref instanceof P.PDFRef && !seen.has(ref.tag)) { seen.add(ref.tag); found.push({ ref, s: pages[j]?.s ?? 0 }); }
      }
    });
    if (!found.length) return [];
    // A field kept for one page still lists its widgets on pages not written (left out, redacted, with their appearance) ⇒ cut from /Kids.
    const trim = (ref, depth) => {
      const fd = ctx.lookup(ref), kids = fd instanceof P.PDFDict ? fd.lookup(N("Kids")) : null;
      if (!(kids instanceof P.PDFArray) || depth > 32) return true;
      const keep = kids.asArray().filter(k => {
        const x = ctx.lookup(k);
        if (!(x instanceof P.PDFDict)) return false;
        if (x.get(N("Subtype")) === N("Widget") && !x.get(N("Kids"))) return !(k instanceof P.PDFRef) || onPage.has(k.tag);
        return trim(k, depth + 1);
      });
      if (keep.length !== kids.size()) fd.set(N("Kids"), ctx.obj(keep));
      return keep.length > 0;
    };
    for (const x of found) trim(x.ref, 0);
    const roots = found.sort((a, b) => a.s - b.s).map(x => x.ref), names = new Map(), renamed = [];
    for (const x of found) {
      const d = ctx.lookup(x.ref), t = d instanceof P.PDFDict ? d.lookup(N("T")) : null, name = t?.decodeText?.();
      if (!name) continue;
      const owner = names.get(name);
      if (owner == null) { names.set(name, x.s); continue; }
      if (owner === x.s) continue;
      let k = 2;
      while (names.has(name + "_" + k)) k++;
      names.set(name + "_" + k, x.s);
      d.set(N("T"), P.PDFHexString.fromText(name + "_" + k));
      renamed.push(name + " → " + name + "_" + k);
    }
    const af = ctx.obj({ Fields: roots }), src = [...docs.values()].find(d => d.catalog.lookupMaybe(N("AcroForm"), P.PDFDict));
    if (src) {
      const from = src.catalog.lookup(N("AcroForm"), P.PDFDict), cp = P.PDFObjectCopier.for(src.context, ctx);
      for (const k of ["DA", "Q", "DR", "NeedAppearances"]) { const v = from.get(N(k)); if (v) af.set(N(k), cp.copy(v)); }
    }
    out.catalog.set(N("AcroForm"), ctx.register(af));
    return renamed;
  }

  // values: { field name: string | boolean }; flatten ⇒ every field redrawn with the Vietnamese font, then turned into page content. → problems [text].
  async function fillForm(out, f, font, pages) {
    const P = self.pdfLib, form = out.getForm(), bad = [];
    for (const [name, v] of Object.entries(f.values || {})) {
      const x = form.getFieldMaybe(name);
      // Missing because its page was not written ⇒ fine; missing on a written page ⇒ say so.
      if (!x) { if (pages.some(p => p.s === 0 && p.i === f.at?.[name])) bad.push(name + ": field not found"); continue; }
      try {
        if (x instanceof P.PDFTextField) x.setText(String(v ?? ""));
        else if (x instanceof P.PDFCheckBox) { if (v) x.check(); else x.uncheck(); }
        else if (x instanceof P.PDFRadioGroup || x instanceof P.PDFDropdown || x instanceof P.PDFOptionList) { if (v) x.select(String(v)); else x.clear(); }
      } catch (e) { bad.push(name + ": " + e.message); }
    }
    if (f.flatten) for (const x of form.getFields()) form.markFieldAsDirty(x.ref);
    form.updateFieldAppearances(await font());
    if (f.flatten) form.flatten({ updateFieldAppearances: false });
    return bad;
  }

  // tree: [{ title, at (output page index), kids }] → /Outlines (items closed).
  function writeOutline(out, tree) {
    const P = self.pdfLib, ctx = out.context, pages = out.getPages(), top = ctx.nextRef();
    function level(items, parent) {
      const refs = items.map(() => ctx.nextRef());
      items.forEach((it, k) => {
        const d = { Title: P.PDFHexString.fromText(String(it.title)), Parent: parent, Dest: [pages[it.at].ref, "XYZ", null, null, null] };
        if (k) d.Prev = refs[k - 1];
        if (k < refs.length - 1) d.Next = refs[k + 1];
        const kids = it.kids || [];
        if (kids.length) { const sub = level(kids, refs[k]); d.First = sub[0]; d.Last = sub[sub.length - 1]; d.Count = -kids.length; }
        ctx.assign(refs[k], ctx.obj(d));
      });
      return refs;
    }
    const refs = level(tree, top);
    ctx.assign(top, ctx.obj({ Type: "Outlines", First: refs[0], Last: refs[refs.length - 1], Count: tree.length }));
    out.catalog.set(P.PDFName.of("Outlines"), top);
  }

  // marks[k]: list for output page k — { t: "txt", s, size, rgb, op, pos, m, a } | { t: "img", id, pos, m, scale, a, op } | { t: "sig", id, b, rot }; imgs: [{ id, bytes, png }].
  async function drawMarks(out, marks, imgs, font) {
    const P = self.pdfLib, ctx = out.context, pages = out.getPages(), pics = new Map();
    async function pic(id) {
      if (!pics.has(id)) {
        const x = imgs.find(i => i.id === id);
        if (!x) throw new Error("image " + id + " missing");
        pics.set(id, await (x.png ? out.embedPng(x.bytes) : out.embedJpg(x.bytes)));
      }
      return pics.get(id);
    }
    for (let k = 0; k < marks.length; k++) {
      const list = marks[k], pg = pages[k];
      if (!list?.length || !pg) continue;
      const b = pg.getCropBox(), R = norm(pg.getRotation().angle), W = R % 180 ? b.height : b.width, H = R % 180 ? b.width : b.height;
      // Page content that leaves the graphics state changed (no q … Q) would move what is drawn after it.
      pg.node.wrapContentStreams(ctx.register(ctx.stream("q")), ctx.register(ctx.stream("Q")));
      for (const m of list) {
        if (m.t === "txt") {
          const f = await font(), s = String(m.s).replace(/[\r\n]+/g, " "), o = textAt(m.pos, W, H, f.widthOfTextAtSize(s, m.size), m.size, m.m, m.a), c = toContent(b, R, o.x, o.y);
          pg.drawText(s, { x: c[0], y: c[1], size: m.size, font: f, color: P.rgb(m.rgb[0], m.rgb[1], m.rgb[2]), opacity: m.op, rotate: P.degrees(o.angle + R) });
        } else {
          const img = await pic(m.id), o = m.t === "sig" ? sigAt(m.b, m.rot, W, H) : imageAt(m.pos, W, H, img.width, img.height, m.scale, m.m, m.a), c = toContent(b, R, o.x, o.y);
          pg.drawImage(img, { x: c[0], y: c[1], width: o.w, height: o.h, rotate: P.degrees(o.angle + R), opacity: m.op ?? 1 });
        }
      }
    }
  }

  // Characters the Vietnamese font has no glyph for (fontkit draws them as empty boxes) → unique list; after viFont.
  function lacks(texts) {
    self.viFontKit ??= self.fontkit.create(self.viFontBytes);
    const miss = new Set();
    for (const s of texts) for (const ch of String(s)) if (/\S/u.test(ch) && !self.viFontKit.hasGlyphForCodePoint(ch.codePointAt(0))) miss.add(ch);
    return [...miss];
  }

  return { viFont, keepForm, fillForm, writeOutline, drawMarks, lacks };
})();
