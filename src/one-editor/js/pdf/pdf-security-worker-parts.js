// 📕 PDF 18g worker side (stringified into PdfBuild's worker): strings kept readable under cantoo encryption, objects left behind by copyPages dropped, sanitize scan / removal, metadata.
const PdfSecParts = (() => {
  // cantoo encrypts streams only: strings are safe inside object streams, but the catalog, page tree, pages, stream dicts, signature dicts are written outside them ⇒ their string values move into objects of their own. → entries moved.
  function hoistStrings(doc) {
    const P = self.pdfLib, c = doc.context, N = P.PDFName.of;
    const has = v => v instanceof P.PDFString || v instanceof P.PDFHexString || (v instanceof P.PDFArray && v.asArray().some(has)) || (v instanceof P.PDFDict && v.values().some(has));
    let n = 0;
    for (const [ref, o] of c.enumerateIndirectObjects()) {
      const d = o instanceof P.PDFStream ? o.dict : o;
      if (!(d instanceof P.PDFDict)) continue;
      if (!(ref.generationNumber || o instanceof P.PDFStream || o instanceof P.PDFCatalog || o instanceof P.PDFPageTree || o instanceof P.PDFPageLeaf || d.lookup(N("Type")) === N("Sig"))) continue;
      for (const [k, v] of d.entries()) if (has(v)) { d.set(k, c.register(v)); n++; }
    }
    return n;
  }

  // copyPages follows every reference: a link / widget pointing at a page not written brings that whole page along ⇒ references to pages outside the page tree are cut, then every object no longer reachable is dropped. → objects dropped.
  function pruneObjects(doc) {
    const P = self.pdfLib, c = doc.context, live = new Set(doc.getPages().map(p => p.ref.tag)), seen = new Set(), stack = [];
    const ghost = v => v instanceof P.PDFRef && !live.has(v.tag) && c.lookup(v) instanceof P.PDFPageLeaf;
    // A destination [page /Fit …] into a page not written goes whole (a [null …] destination is invalid).
    const dead = v => ghost(v) || (v instanceof P.PDFArray && ghost(v.get(0)));
    const push = v => {
      if (v instanceof P.PDFRef) { if (!seen.has(v.tag)) { seen.add(v.tag); const o = c.lookup(v); if (o) stack.push(o); } }
      else if (v instanceof P.PDFDict || v instanceof P.PDFArray || v instanceof P.PDFStream) stack.push(v);
    };
    push(c.trailerInfo.Root);
    push(c.trailerInfo.Info);
    while (stack.length) {
      const o = stack.pop(), d = o instanceof P.PDFStream ? o.dict : o;
      if (d instanceof P.PDFDict) { for (const [k, v] of d.entries()) if (dead(v)) d.delete(k); else push(v); }
      else if (d instanceof P.PDFArray) for (let i = 0; i < d.size(); i++) { const v = d.get(i); if (ghost(v)) d.set(i, P.PDFNull); else push(v); }
    }
    let n = 0;
    for (const [ref] of c.enumerateIndirectObjects()) if (!seen.has(ref.tag)) { c.delete(ref); n++; }
    return n;
  }

  // copyPages keeps a page's whole /Resources, often one dict for every page ⇒ a page written alone (or next to a redacted one) still carries the others' pictures. Each page / form / tiling pattern / Type3 font gets its own dict with only the names its content uses. → owners left whole (content unreadable).
  function pruneResources(doc) {
    const P = self.pdfLib, c = doc.context, N = P.PDFName.of, look = x => (x instanceof P.PDFRef ? c.lookup(x) : x), latin = new TextDecoder("latin1");
    const dec = s => s.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    const key = k => dec(String(k).slice(1)), name = x => { x = look(x); return x instanceof P.PDFName ? key(x) : ""; };
    const bytes = s => (s instanceof P.PDFRawStream ? P.decodePDFRawStream(s).decode() : s.getUnencodedContents());
    // Every name in the content (strings and inline images too): one too many is safe, one too few breaks the page.
    const names = (list, out) => { for (const s of list) for (const m of latin.decode(bytes(look(s))).matchAll(/\/([^\s/[\]()<>{}%]*)/g)) out.add(dec(m[1])); return out; };
    const used = (list, res) => {
      const u = names(list, new Set()), xo = look(res.get(N("XObject"))), done = new Set();
      for (let grew = true; grew;) {
        grew = false;
        // A form without /Resources of its own draws with its parent's.
        for (const [k, v] of xo instanceof P.PDFDict ? xo.entries() : []) { const f = look(v); if (u.has(key(k)) && f instanceof P.PDFStream && !done.has(f) && !f.dict.get(N("Resources")) && name(f.dict.get(N("Subtype"))) === "Form") { done.add(f); names([f], u); grew = true; } }
      }
      return u;
    };
    const KINDS = new Set(["XObject", "Font", "ExtGState", "Pattern", "Shading", "ColorSpace", "Properties"]);
    let bad = 0;
    const prune = (holder, list) => {
      const res = look(holder.get(N("Resources")));
      if (!(res instanceof P.PDFDict)) return;
      let u;
      try { u = used(list, res); } catch { bad++; return; }
      const out = c.obj({});
      for (const [k, v] of res.entries()) {
        const sub = look(v);
        if (!KINDS.has(key(k)) || !(sub instanceof P.PDFDict)) { out.set(k, v); continue; }
        const keep = c.obj({});
        for (const [n, x] of sub.entries()) if (u.has(key(n)) || (key(k) === "ColorSpace" && key(n).startsWith("Default"))) keep.set(n, x);
        if (keep.entries().length) out.set(k, keep);
      }
      holder.set(N("Resources"), out);
    };
    for (const pg of doc.getPages()) {
      const r = pg.node.Resources(), k = look(pg.node.get(N("Contents")));
      if (r) pg.node.set(N("Resources"), r);
      prune(pg.node, k instanceof P.PDFArray ? k.asArray() : k ? [k] : []);
    }
    for (const [, o] of c.enumerateIndirectObjects()) {
      if (o instanceof P.PDFStream) { const pt = look(o.dict.get(N("PatternType"))); if (name(o.dict.get(N("Subtype"))) === "Form" || (pt instanceof P.PDFNumber && pt.asNumber() === 1)) prune(o.dict, [o]); }
      else if (o instanceof P.PDFDict && name(o.get(N("Subtype"))) === "Type3") { const cp = look(o.get(N("CharProcs"))); prune(o, cp instanceof P.PDFDict ? cp.values() : []); }
    }
    return bad;
  }

  // Count (dry) or remove what pick ticks: js / launch / links (actions; a web link annotation goes whole), aa (additional actions), files (attachment annotations, /AF), annots (comments, markup), xmp (/Metadata streams). → { kind: n found }.
  function cleanObjects(doc, pick, dry) {
    const P = self.pdfLib, c = doc.context, N = P.PDFName.of, look = x => (x instanceof P.PDFRef ? c.lookup(x) : x), name = x => { x = look(x); return x instanceof P.PDFName ? String(x).slice(1) : ""; };
    const EXT = new Set(["URI", "GoToR", "GoToE", "SubmitForm", "ImportData"]), n = { js: 0, aa: 0, launch: 0, files: 0, media: 0, links: 0, annots: 0, xmp: 0 };
    // 3D (/3DD scripts), RichMedia (SWF / JS assets), Screen / Movie / Sound (embedded media) and the actions that play them.
    const MEDIA = new Set(["3D", "RichMedia", "Screen", "Movie", "Sound"]), PLAY = new Set(["Rendition", "Movie", "Sound", "RichMediaExecute", "GoTo3DView"]);
    const hit = k => { n[k]++; return !dry && !!pick[k]; };
    // Every kind ("js" | "launch" | "links") in an action and its whole /Next tree (a URI can chain a script).
    const kinds = root => {
      const out = new Set(), seen = new Set(), stack = [root];
      while (stack.length) {
        const a = look(stack.pop());
        if (!a || seen.has(a)) continue;
        seen.add(a);
        if (a instanceof P.PDFArray) { stack.push(...a.asArray()); continue; }
        if (!(a instanceof P.PDFDict)) continue;
        const s = name(a.get(N("S")));
        if (s === "JavaScript" || a.get(N("JS"))) out.add("js");
        if (s === "Launch") out.add("launch");
        if (EXT.has(s)) out.add("links");
        if (PLAY.has(s)) out.add("media");
        stack.push(a.get(N("Next")));
      }
      return out;
    };
    // Count each kind (a web link annotation's own "links" was counted with the annotation) → remove the action?
    const act = (ks, skipLinks) => { let del = false; for (const k of ks) if (!(skipLinks && k === "links") && hit(k)) del = true; return del; };
    const gone = new Set();
    for (const pg of doc.getPages()) {
      const arr = look(pg.node.get(N("Annots")));
      if (!(arr instanceof P.PDFArray)) continue;
      let keep = arr.asArray().filter(r => {
        const a = look(r), sub = a instanceof P.PDFDict ? name(a.get(N("Subtype"))) : "";
        const cat = sub === "FileAttachment" ? "files" : MEDIA.has(sub) ? "media" : sub === "Link" ? (kinds(a.get(N("A"))).has("links") ? "links" : "") : sub && sub !== "Widget" ? "annots" : "";
        if (!(cat && hit(cat))) return true;
        gone.add(a);
        return false;
      });
      // A popup's /Parent would keep the removed annotation (and its file) alive.
      if (gone.size) keep = keep.filter(r => { const a = look(r); return !(a instanceof P.PDFDict && gone.has(look(a.get(N("Parent"))))); });
      if (keep.length !== arr.size()) pg.node.set(N("Annots"), c.obj(keep));
    }
    function visit(d, depth) {
      const link = name(d.get(N("Subtype"))) === "Link";
      for (const [key, v] of d.entries()) {
        const k = String(key).slice(1);
        if (k === "A") { if (act(kinds(v), link)) d.delete(key); }
        else if (k === "AA") {
          const aa = look(v);
          if (!(aa instanceof P.PDFDict)) continue;
          const all = aa.entries();
          n.aa += all.length;
          if (!dry && pick.aa) { for (const [, tv] of all) for (const x of kinds(tv)) n[x]++; d.delete(key); continue; }
          for (const [tk, tv] of all) if (act(kinds(tv))) aa.delete(tk);
          if (!dry && !aa.entries().length) d.delete(key);
        } else if (k === "Metadata" && look(v) instanceof P.PDFStream) { if (hit("xmp")) d.delete(key); }
        else if (k === "AF") { if (hit("files")) d.delete(key); }
        else if (depth < 64) walk(v, depth + 1);
      }
    }
    // Direct objects nest without cycles (a cycle needs a reference, and references are walked from the top).
    const walk = (v, depth) => {
      if (v instanceof P.PDFDict) visit(v, depth);
      else if (v instanceof P.PDFArray && depth < 64) for (const x of v.asArray()) walk(x, depth + 1);
    };
    for (const [, o] of c.enumerateIndirectObjects()) walk(o instanceof P.PDFStream ? o.dict : o, 0);
    // Still referenced elsewhere (/IRT, a form…) ⇒ at least the payload goes.
    for (const a of gone) { a.delete(N("FS")); a.delete(N("A")); }
    return n;
  }

  // Document-level things a write never copies (One Editor builds a new file from the pages) → ["open", "aa", "js", "files", "xmp"].
  function docLevel(doc) {
    if (!doc) return [];
    const P = self.pdfLib, N = P.PDFName.of, cat = doc.catalog, names = cat.lookupMaybe(N("Names"), P.PDFDict);
    return [["open", cat.get(N("OpenAction"))], ["aa", cat.get(N("AA"))], ["js", names?.get(N("JavaScript"))], ["files", names?.get(N("EmbeddedFiles"))], ["xmp", cat.get(N("Metadata"))]].filter(x => x[1]).map(x => x[0]);
  }

  // m: { title, author, subject, keywords, creator, producer, created, modified (ms | null) } — empty ⇒ left out (the file was created without metadata).
  function applyMeta(out, m) {
    for (const [k, f] of [["title", "setTitle"], ["author", "setAuthor"], ["subject", "setSubject"], ["creator", "setCreator"], ["producer", "setProducer"]]) if (m[k]) out[f](String(m[k]));
    if (m.keywords) out.setKeywords([String(m.keywords)]);
    if (m.created != null) out.setCreationDate(new Date(m.created));
    if (m.modified != null) out.setModificationDate(new Date(m.modified));
  }

  return { hoistStrings, pruneObjects, pruneResources, cleanObjects, docLevel, applyMeta };
})();
