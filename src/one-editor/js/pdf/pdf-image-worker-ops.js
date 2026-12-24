// 📕 PDF 18e worker side (stringified into PdfBuild's worker, next to PdfImgPure): embedded pictures re-encoded as smaller JPEG ("keep text" compression),
// pictures pulled out (DCT bytes as they are, the rest as PNG), pictures placed one per page (raster compression, images → PDF). Needs OffscreenCanvas for anything but DCT bytes.
const PdfImageParts = (() => {
  // ColorSpace → { n (components; 0 = not handled), icc, lut: { n, bytes } for Indexed }.
  function imgSpace(ctx, cs) {
    const P = self.pdfLib, look = x => (x instanceof P.PDFRef ? ctx.lookup(x) : x);
    cs = look(cs);
    if (cs instanceof P.PDFName) return { n: { "/DeviceRGB": 3, "/DeviceGray": 1, "/DeviceCMYK": 4, "/CalRGB": 3, "/CalGray": 1 }[String(cs)] || 0 };
    if (!(cs instanceof P.PDFArray)) return { n: 0 };
    const head = String(look(cs.get(0)));
    if (head === "/ICCBased") return { n: look(cs.get(1))?.dict?.get(P.PDFName.of("N"))?.asNumber?.() || 0, icc: true };
    if (head === "/CalRGB" || head === "/CalGray") return { n: head === "/CalRGB" ? 3 : 1 };
    if (head !== "/Indexed") return { n: 0 };
    const base = imgSpace(ctx, cs.get(1)), lk = look(cs.get(3));
    if (base.n !== 1 && base.n !== 3) return { n: base.n === 4 ? 4 : 0 };
    const bytes = lk instanceof P.PDFRawStream ? P.decodePDFRawStream(lk).decode() : lk?.asBytes?.();
    return bytes ? { n: 1, lut: { n: base.n, bytes } } : { n: 0 };
  }
  // Image stream dict → facts for imgKind + what decoding needs.
  function imgInfo(ctx, dict) {
    const P = self.pdfLib, N = P.PDFName.of, look = x => (x instanceof P.PDFRef ? ctx.lookup(x) : x), get = k => look(dict.get(N(k)));
    const num = (d, k) => { const v = look(d?.get?.(N(k))); return v instanceof P.PDFNumber ? v.asNumber() : undefined; };
    const fl = get("Filter"), dp = get("DecodeParms"), im = get("ImageMask"), bpc = num(dict, "BitsPerComponent"), cs = imgSpace(ctx, get("ColorSpace")), dec = get("Decode");
    // Producers often write the identity Decode ([0 1 …], palette [0 2^bpc−1]): nothing to undo.
    const hi = cs.lut ? 2 ** (bpc ?? 8) - 1 : 1, decode = !!dec && !(dec instanceof P.PDFArray && dec.asArray().every((v, k) => look(v)?.asNumber?.() === (k % 2 ? hi : 0)));
    return { filters: fl instanceof P.PDFArray ? fl.asArray().map(x => String(look(x)).slice(1)) : fl ? [String(fl).slice(1)] : [], bpc, cs,
      mask: im instanceof P.PDFBool && im.asBoolean(), decode, colorKey: get("Mask") instanceof P.PDFArray,
      predictor: num(dp instanceof P.PDFArray ? look(dp.get(0)) : dp, "Predictor"), w: num(dict, "Width"), h: num(dict, "Height") };
  }
  // Flate (k times) with a byte budget: a few KB can inflate to GBs. A stream zlib rejects early goes to pdf-lib's lenient decoder (its output stays under the budget too).
  async function imgInflate(obj, max, k) {
    let s = new Blob([obj.contents]).stream(), r = null;
    const parts = [];
    let n = 0;
    try {
      for (let j = 0; j < k; j++) s = s.pipeThrough(new DecompressionStream("deflate"));
      r = s.getReader();
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        if ((n += value.length) > max) throw Object.assign(new Error("image too large"), { huge: true });
        parts.push(value);
      }
    } catch (e) {
      r?.cancel().catch(() => {});
      if (e.huge) throw e;
      // Cut-short or trailing junk (common in PDFs): keep what came out, still under the budget; nothing came out ⇒ pdf-lib's own decoder.
      if (!n) return self.pdfLib.decodePDFRawStream(obj).decode();
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  // Width / Height come from the file: checked before inflating or allocating (a crafted 100000 × 100000 would take the tab down).
  const imgFits = (i, n) => i.w > 0 && i.h > 0 && i.w <= 30000 && i.h <= 30000 && i.w * i.h * n <= 100e6;
  // 8-bit samples of a Flate / unfiltered picture (PNG predictors undone).
  async function imgSamples(obj, i, n) {
    if (!imgFits(i, n)) throw Object.assign(new Error("image too large"), { huge: true });
    const raw = i.filters.length ? await imgInflate(obj, (i.w * n + 1) * i.h + 4096, i.filters.length) : obj.contents;
    const px = i.predictor >= 10 ? unpredict(raw, i.w, n, 8, i.h) : raw;
    if (px.length < i.w * i.h * n) throw new Error("short image data");
    return px;
  }
  // PDF viewers ignore a JPEG's own ICC profile: decode the stored values as they are.
  const imgBitmap = async (obj, i, k) => (k.use === "dct" ? createImageBitmap(new Blob([obj.contents], { type: "image/jpeg" }), { colorSpaceConversion: "none" }) :createImageBitmap(new ImageData(toRgba(await imgSamples(obj, i, k.n), i.w, i.h, k.n, i.cs.lut), i.w, i.h)));
  const imgCount = (o, k) => { o[k] = (o[k] || 0) + 1; };
  const imgObjects = (P, ctx) => ctx.enumerateIndirectObjects().filter(([, o]) => o instanceof P.PDFRawStream && String(o.dict.get(P.PDFName.of("Subtype"))) === "/Image");

  // o: { dpi, q } → { done, before, after, skip: { reason: n } }; tell({ done, total }) while working.
  async function squeeze(out, o, tell) {
    const P = self.pdfLib, ctx = out.context, N = P.PDFName.of, all = imgObjects(P, ctx), r = { done: 0, before: 0, after: 0, skip: {} };
    // Soft masks / stencil masks belong to their picture and must stay gray / 1-bit: never re-encoded on their own.
    const masks = new Set(all.flatMap(([, o]) => ["SMask", "Mask"].map(k => o.dict.get(N(k))).filter(v => v instanceof P.PDFRef)));
    const list = all.filter(([ref]) => !masks.has(ref));
    const sides = out.getPages().map(p => { const b = p.getCropBox(); return [Math.max(b.width, b.height), Math.min(b.width, b.height)]; });
    const long = Math.max(...sides.map(s => s[0]), 1), short = Math.max(...sides.map(s => s[1]), 1);
    for (const [k, [ref, obj]] of list.entries()) {
      tell({ done: k, total: list.length });
      const i = imgInfo(ctx, obj.dict), kd = imgKind(i);
      // The browser would turn an EXIF-rotated JPEG; the PDF draws its stored pixels.
      const why = kd.reason || (kd.indexed ? "indexed" : obj.contents.length < 8192 ? "small" : kd.use === "dct" && jpegOrientation(obj.contents) !== 1 ? "exif" : "");
      if (why) { imgCount(r.skip, why); continue; }
      let bmp = null;
      try {
        bmp = await imgBitmap(obj, i, kd);
        const s = imgCap(bmp.width, bmp.height, long, short, o.dpi), w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
        const c = new OffscreenCanvas(w, h), g = c.getContext("2d");
        g.imageSmoothingQuality = "high";
        g.drawImage(bmp, 0, 0, w, h);
        const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: o.q / 100 })).arrayBuffer());
        if (bytes.length >= obj.contents.length) { imgCount(r.skip, "bigger"); continue; }
        const d = { Type: "XObject", Subtype: "Image", Width: w, Height: h, BitsPerComponent: 8, Filter: "DCTDecode", ColorSpace: i.cs.icc && kd.n === 3 ? obj.dict.get(N("ColorSpace")) : "DeviceRGB" };
        for (const key of ["SMask", "Mask", "Intent", "Interpolate", "OC", "Metadata", "StructParent"]) { const v = obj.dict.get(N(key)); if (v) d[key] = v; }
        ctx.assign(ref, ctx.stream(bytes, d));
        Object.assign(r, { done: r.done + 1, before: r.before + obj.contents.length, after: r.after + bytes.length });
      } catch (e) { console.warn("One Editor PDF compress image:", e); imgCount(r.skip, e.huge ? "huge" : "error"); }
      finally { bmp?.close(); }
    }
    return r;
  }

  // Pictures the pages use (through Form XObjects too) → { files: [{ page, ext, bytes, w, h }], skip, warn (extracted, but not as the page shows it) }; same bytes twice ⇒ once.
  async function extractImages(out, tell) {
    const P = self.pdfLib, ctx = out.context, N = P.PDFName.of, look = x => (x instanceof P.PDFRef ? ctx.lookup(x) : x), seen = new Set(), found = [], hashes = new Set(), files = [], skip = {}, warn = {};
    function walk(res, page, depth) {
      const xo = look(look(res)?.get?.(N("XObject")));
      if (!(xo instanceof P.PDFDict) || depth > 8) return;
      for (const [, v] of xo.entries()) {
        const s = look(v);
        if (!(s instanceof P.PDFRawStream) || seen.has(v)) continue;
        seen.add(v);
        const sub = String(s.dict.get(N("Subtype")));
        if (sub === "/Image") found.push([s, page]);
        else if (sub === "/Form") walk(s.dict.get(N("Resources")), page, depth + 1);
      }
    }
    out.getPages().forEach((p, k) => walk(p.node.Resources(), k + 1, 0));
    for (const [k, [s, page]] of found.entries()) {
      tell({ done: k, total: found.length });
      const i = imgInfo(ctx, s.dict), kd = imgKind(i), sm = look(s.dict.get(N("SMask"))), masked = sm instanceof P.PDFRawStream || i.colorKey || look(s.dict.get(N("Mask"))) instanceof P.PDFRawStream, notes = [];
      let bytes, ext = "jpg";
      try {
        if (kd.use === "dct" && !i.mask) {
          bytes = s.contents.slice();
          if (kd.reason === "decode" || kd.reason === "colorspace") notes.push("rawcolor");
          if (masked) notes.push("nomask");
        } else if (kd.reason) { imgCount(skip, kd.reason); continue; }
        else if (!imgFits(i, kd.n)) { imgCount(skip, "huge"); continue; }
        else {
          const a = sm instanceof P.PDFRawStream ? imgInfo(ctx, sm.dict) : null;
          if (a) a.cs = { n: 1 };
          const alpha = a && a.w === i.w && a.h === i.h && !imgKind(a).reason && imgKind(a).use === "pixels" ? await imgSamples(sm, a, 1) : null;
          if (masked && !alpha) notes.push("nomask");
          const c = new OffscreenCanvas(i.w, i.h);
          c.getContext("2d").putImageData(new ImageData(toRgba(await imgSamples(s, i, kd.n), i.w, i.h, kd.n, i.cs.lut, alpha), i.w, i.h), 0, 0);
          bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
          ext = "png";
        }
      } catch (e) { console.warn("One Editor PDF extract image:", e); imgCount(skip, e.huge ? "huge" : "error"); continue; }
      const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(x => x.toString(16).padStart(2, "0")).join("");
      if (hashes.has(h)) { imgCount(skip, "same"); continue; }
      hashes.add(h);
      notes.forEach(n => imgCount(warn, n));
      files.push({ page, ext, bytes, w: i.w, h: i.h });
    }
    return { files, skip, warn };
  }

  // items: [{ bytes, png, W, H, x, y, w, h }] (pt) → a PDF with one picture per page.
  async function imagesDoc(items, tell, done) {
    const P = self.pdfLib, out = await P.PDFDocument.create();
    for (const [k, it] of items.entries()) {
      const img = it.png ? await out.embedPng(it.bytes) : await out.embedJpg(it.bytes);
      out.addPage([it.W, it.H]).drawImage(img, { x: it.x, y: it.y, width: it.w, height: it.h });
      tell({ done: k + 1, total: items.length });
    }
    return done ? done(out) : out.save({ useObjectStreams: true });
  }

  return { imgSpace, imgInfo, imgInflate, imgFits, imgSamples, imgBitmap, imgCount, imgObjects, squeeze, extractImages, imagesDoc };
})();
