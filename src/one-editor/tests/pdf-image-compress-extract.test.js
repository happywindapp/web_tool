// Run: node --test src/one-editor/tests/pdf-image-compress-extract.test.js — PDF 18e: PdfImgPure (kinds, PNG predictors, RGBA, caps, placement, EXIF) + worker squeeze / extract / images with the vendored @cantoo/pdf-lib and a fake canvas.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");

const root = path.join(__dirname, "..");
// Fake canvas: PNG output = the RGBA put into it; JPEG output = w × h / 100 bytes.
class ImageData { constructor(data, width, height) { Object.assign(this, { data, width, height }); } }
class OffscreenCanvas {
  constructor(width, height) { Object.assign(this, { width, height }); }
  getContext() { const c = this; return { drawImage() {}, putImageData(img) { c.img = img; } }; }
  async convertToBlob({ type }) { const b = type === "image/png" ? Uint8Array.from(this.img.data) : new Uint8Array(Math.round((this.width * this.height) / 100)); return { arrayBuffer: async () => b.buffer }; }
}
const createImageBitmap = async src => (src instanceof ImageData ? { width: src.width, height: src.height, close() {} } : { width: 3000, height: 2000, close() {} });
const ctx = vm.createContext({ TextDecoder, TextEncoder, crypto: globalThis.crypto, structuredClone, atob, btoa, setTimeout, clearTimeout, Blob, DecompressionStream, ImageData, OffscreenCanvas, createImageBitmap, console: { log() {}, warn() {}, error() {} }, BlobWorker: { create: () => ({}) } });
ctx.globalThis = ctx;
ctx.self = ctx;
for (const [f, name] of [["js/pdf/pdf-page-geometry-pure.js", "PdfGeom"], ["js/pdf/pdf-stamp-layout-pure.js", "PdfStampPure"], ["js/pdf/pdf-write-form-outline-marks-worker.js", "PdfWriteParts"], ["js/pdf/pdf-image-pure.js", "PdfImgPure"], ["js/pdf/pdf-image-worker-ops.js", "PdfImageParts"], ["js/pdf/pdf-text-worker-ops.js", "PdfTextParts"], ["js/pdf/pdf-security-worker-parts.js", "PdfSecParts"], ["js/pdf/pdf-build-from-page-model.js", "PdfBuild"]]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8") + `\n;globalThis.${name} = ${name};`, ctx);
const { PdfImgPure: I, PdfBuild } = ctx;
const plain = x => JSON.parse(JSON.stringify(x));
// A JPEG start with an EXIF Orientation = 6 tag, Intel or Motorola byte order.
const exif = le => { const u16 = v => (le ? [v & 255, v >> 8] : [v >> 8, v & 255]), u32 = v => (le ? [v, 0, 0, 0] : [0, 0, 0, v]); const tiff = [...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(6), 0, 0, 0, 0, 0, 0]; const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]; return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body, 0xff, 0xda, 0, 2]); };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.01, msg + ": " + a + " ≠ " + b);

test("PdfImgPure.imgKind: what can be re-encoded / extracted, and why not", () => {
  const k = (filters, cs = { n: 3 }, more = {}) => plain(I.imgKind({ filters, bpc: 8, cs, ...more }));
  assert.deepEqual(k(["DCTDecode"]), { use: "dct", n: 3, indexed: false, reason: "" });
  assert.deepEqual(k(["FlateDecode"], { n: 1, lut: { n: 3, bytes: [] } }), { use: "pixels", n: 1, indexed: true, reason: "" });
  assert.equal(k([]).use, "pixels");
  assert.deepEqual(["JPXDecode", "JBIG2Decode", "CCITTFaxDecode", "LZWDecode"].map(f => k([f]).reason), ["jpx", "jbig2", "ccitt", "filter"]);
  assert.equal(k(["FlateDecode", "DCTDecode"]).reason, "filter", "a filter chain is not handled");
  assert.equal(k(["DCTDecode"], { n: 3 }, { mask: true }).reason, "mask");
  assert.equal(k(["DCTDecode"], { n: 4 }).reason, "cmyk");
  assert.equal(k(["FlateDecode"], { n: 0 }).reason, "colorspace");
  assert.equal(k(["FlateDecode"], { n: 3 }, { bpc: 16 }).reason, "bits");
  assert.equal(k(["FlateDecode"], { n: 3 }, { bpc: undefined }).reason, "", "no BitsPerComponent = 8");
  assert.equal(k(["DCTDecode"], { n: 3 }, { decode: true }).reason, "decode");
  assert.equal(k(["FlateDecode"], { n: 3 }, { colorKey: true }).reason, "colorkey");
  assert.equal(k(["FlateDecode"], { n: 3 }, { predictor: 2 }).reason, "predictor", "TIFF predictor not undone");
  assert.equal(k(["FlateDecode"], { n: 3 }, { predictor: 12 }).reason, "", "PNG predictors are undone");
  assert.equal(k(["DCTDecode"], { n: 3 }, { predictor: 2 }).reason, "", "Predictor means nothing to DCT");
});

test("PdfImgPure.unpredict undoes PNG filters 0–4 row by row", () => {
  const cols = 3, colors = 3, row = cols * colors, rows = 5, orig = Uint8Array.from({ length: row * rows }, (_, k) => (k * 37 + (k % 5) * 91) & 255);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  const enc = [];
  for (let y = 0; y < rows; y++) {
    enc.push(y);
    for (let x = 0; x < row; x++) {
      const v = orig[y * row + x], a = x >= colors ? orig[y * row + x - colors] : 0, b = y ? orig[(y - 1) * row + x] : 0, c = y && x >= colors ? orig[(y - 1) * row + x - colors] : 0;
      enc.push((v - [0, a, b, (a + b) >> 1, paeth(a, b, c)][y]) & 255);
    }
  }
  assert.deepEqual([...I.unpredict(Uint8Array.from(enc), cols, colors, 8, rows)], [...orig]);
});

test("PdfImgPure.toRgba: RGB, gray, palette (RGB / gray), alpha", () => {
  assert.deepEqual([...I.toRgba([1, 2, 3, 4, 5, 6], 2, 1, 3)], [1, 2, 3, 255, 4, 5, 6, 255]);
  assert.deepEqual([...I.toRgba([9, 8], 2, 1, 1, null, [10, 20])], [9, 9, 9, 10, 8, 8, 8, 20]);
  assert.deepEqual([...I.toRgba([1, 0], 2, 1, 1, { n: 3, bytes: [255, 0, 0, 0, 255, 0] })], [0, 255, 0, 255, 255, 0, 0, 255]);
  assert.deepEqual([...I.toRgba([1], 1, 1, 1, { n: 1, bytes: [7, 77] })], [77, 77, 77, 255]);
});

test("PdfImgPure caps, placement on a sheet, EXIF orientation", () => {
  near(I.imgCap(3000, 2000, 842, 595, 72), 842 / 3000, "the long side decides");
  assert.equal(I.imgCap(400, 300, 842, 595, 150), 1, "never scaled up");
  near(I.rasterScale(595, 842, 150), 150 / 72, "plain dpi");
  near(I.rasterScale(14400, 14400, 300), Math.sqrt(40e6) / 14400, "40 MP cap");
  assert.deepEqual(plain(I.imgPlace(800, 600, null, 0)), { W: 600, H: 450, x: 0, y: 0, w: 600, h: 450 });
  const a4 = [595.28, 841.89], p = I.imgPlace(800, 600, a4, 36, true);
  assert.deepEqual([p.W, p.H], [841.89, 595.28], "a landscape picture turns the sheet");
  near(p.h, 595.28 - 72, "fills the short side inside the margin");
  near(p.x, (841.89 - p.w) / 2, "centred");
  assert.equal(I.imgPlace(800, 600, a4, 0, false).W, 595.28, "auto off keeps the sheet");
  assert.equal(I.imgPlace(500, 500, a4, 0, true).W, 595.28, "a square picture keeps the sheet");
  assert.equal(I.jpegOrientation(exif(true)), 6, "Intel byte order");
  assert.equal(I.jpegOrientation(exif(false)), 6, "Motorola byte order");
  assert.equal(I.jpegOrientation(Uint8Array.from([0xff, 0xd8, 0xff, 0xdb, 0, 4, 0, 0, 0xff, 0xda, 0, 2])), 1, "no EXIF");
  assert.equal(I.jpegOrientation(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), 1, "not a JPEG");
});

// A JPEG header pdf-lib accepts (SOF0 200 × 100, 3 or 4 channels), padded to size; pdf-lib never decodes it.
const jpeg = (size, channels = 3) => { const b = new Uint8Array(size); b.set([0xff, 0xd8, 0xff, 0xc0, 0, 8 + 3 * channels, 8, 0, 100, 0, 200, channels, ...Array(3 * channels).fill(1), 0xff, 0xd9]); return b; };
const png = (w, h, rgba) => {
  const chunk = (type, data) => { const t = Buffer.from(type, "latin1"), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  const raw = []; for (let y = 0; y < h; y++) raw.push(0, ...rgba.slice(y * w * 4, (y + 1) * w * 4));
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.from(raw))), chunk("IEND", Buffer.alloc(0))]));
};
const libFile = path.join(root, "../../tools/vendor/pdf-lib-cantoo-2.11.1/pdf-lib.min.js");
const skip = !fs.existsSync(libFile) && "vendor pdf-lib missing";
let W;
const twoPages = buf => vm.runInContext("b => ({ srcs: [{ bytes: b }], pages: [{ s: 0, i: 0, r: 0 }, { s: 0, i: 1, r: 0 }] })", ctx)(buf);
function worker() {
  if (W) return W;
  vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  W = vm.runInContext("(() => {" + PdfBuild.code() + "\nreturn { H: HANDLERS, squeeze }; })()", ctx);
  // 2 pages: every kind of picture once, the photo twice (same ref) + a byte copy, a picture inside a Form XObject.
  W.album = vm.runInContext(`async d => {
    const P = pdfLib, doc = await P.PDFDocument.create(), c = doc.context, N = P.PDFName.of, u = a => new Uint8Array(a);
    const img = (bytes, dict) => c.register(c.stream(u(bytes), { Type: "XObject", Subtype: "Image", Width: 2, Height: 2, BitsPerComponent: 8, ColorSpace: "DeviceRGB", ...dict }));
    const a = doc.addPage([842, 595]), b = doc.addPage([595, 842]);
    const smask = img(d.mask, { Width: 200, Height: 100, ColorSpace: "DeviceGray", Filter: "FlateDecode" });
    const photo = (await doc.embedJpg(u(d.jpg))).ref;
    await doc.flush();
    c.lookup(photo).dict.set(N("SMask"), smask);
    const list = {
      Im1: photo,
      Jpx: img([1, 2, 3], { Filter: "JPXDecode" }),
      Msk: img([0], { ImageMask: true, ColorSpace: undefined, BitsPerComponent: 1, Filter: "CCITTFaxDecode" }),
      Cmyk: img(d.cmyk, { ColorSpace: "DeviceCMYK", Filter: "DCTDecode" }),
      Idx: img(d.idx, { Width: 2, Height: 1, ColorSpace: ["Indexed", "DeviceRGB", 1, P.PDFHexString.of("ff000000ff00")], Filter: "FlateDecode" }),
      Pred: img(d.pred, { Filter: "FlateDecode", DecodeParms: { Predictor: 12, Colors: 3, Columns: 2 } }),
      B16: img(d.gray, { BitsPerComponent: 16, Filter: "FlateDecode" }),
      Inv: img(d.gray, { ColorSpace: "DeviceGray", Filter: "FlateDecode", Decode: [1, 0] }),
      Exif: img(d.exif, { Filter: "DCTDecode", Width: 200, Height: 100 }),
    };
    for (const [k, r] of Object.entries(list)) a.node.setXObject(N(k), r);
    a.node.set(N("Contents"), c.register(c.stream(Object.keys(list).map(k => "/" + k + " Do").join(" "))));
    const inner = img(d.gray, { ColorSpace: "DeviceGray", Filter: "FlateDecode" });
    const form = c.register(c.stream("/G Do", { Type: "XObject", Subtype: "Form", BBox: [0, 0, 1, 1], Resources: { XObject: { G: inner } } }));
    b.node.setXObject(N("Im1"), photo);
    b.node.setXObject(N("Dup"), img(d.jpg, { Filter: "DCTDecode", Width: 200, Height: 100 }));
    b.node.setXObject(N("Fm"), form);
    b.node.set(N("Contents"), c.register(c.stream("/Im1 Do /Dup Do /Fm Do")));
    return doc;
  }`, ctx);
  return W;
}
let seed = 1;
const noise = n => Buffer.from(Array.from({ length: n }, () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 24));
const DATA = { exif: [...exif(true), ...new Uint8Array(20000)], mask: [...zlib.deflateSync(noise(20000))], jpg: [...jpeg(20000)], cmyk: [...jpeg(9000, 4)], gray: [...zlib.deflateSync(Buffer.from([10, 20, 30, 40]))], idx: [...zlib.deflateSync(Buffer.from([1, 0]))], pred: [...zlib.deflateSync(Buffer.from([0, 1, 2, 3, 4, 5, 6, 2, 1, 1, 1, 1, 1, 1]))] };

test("PdfBuild 18e extract: DCT bytes as they are, PNG with palette / predictor / alpha, skips listed, duplicates once", { skip }, async () => {
  const { H } = worker(), bytes = await (await W.album(DATA)).save();
  const r = await H.extract(twoPages(bytes.buffer), () => {});
  const f = r.$value.files;
  assert.deepEqual(plain(f.map(x => [x.page, x.ext])), [[1, "jpg"], [1, "jpg"], [1, "png"], [1, "png"], [1, "jpg"], [2, "png"]]);
  assert.deepEqual([...f[0].bytes], DATA.jpg, "the photo keeps its bytes");
  assert.deepEqual([...f[2].bytes], [0, 255, 0, 255, 255, 0, 0, 255], "palette 1 0 → green, red");
  assert.deepEqual([...f[3].bytes], [1, 2, 3, 255, 4, 5, 6, 255, 2, 3, 4, 255, 5, 6, 7, 255], "PNG Up predictor undone");
  assert.deepEqual([...f[5].bytes], [10, 10, 10, 255, 20, 20, 20, 255, 30, 30, 30, 255, 40, 40, 40, 255], "picture inside a Form XObject");
  assert.deepEqual(plain(r.$value.skip), { jpx: 1, mask: 1, bits: 1, decode: 1, same: 1 });
  assert.deepEqual(plain(r.$value.warn), { nomask: 1 }, "the photo (JPEG bytes as stored) leaves its soft mask behind");
  assert.equal(r.$transfer.length, 6);
});

test("PdfBuild 18e squeeze: big pictures scaled to the dpi cap and re-encoded, SMask kept, the rest skipped with a reason", { skip }, async () => {
  const { squeeze } = worker(), P = ctx.pdfLib, N = P.PDFName.of, doc = await W.album(DATA), seen = [];
  const s = await squeeze(doc, { dpi: 72, q: 70 }, p => seen.push(p.total));
  assert.equal(s.done, 2, "the photo and its byte copy");
  assert.deepEqual(plain(s.skip), { small: 2, jpx: 1, mask: 1, cmyk: 1, indexed: 1, bits: 1, decode: 1, exif: 1 });
  assert.equal(s.before, 40000);
  assert.equal(s.after, 2 * Math.round((842 * 561) / 100));
  assert.ok(seen.length && seen.every(t => t === 11), "progress over the 11 pictures that are not a mask");
  const im = doc.getPages()[0].node.Resources().get(N("XObject")).get(N("Im1")), d = doc.context.lookup(im).dict, num = k => d.get(N(k)).asNumber();
  assert.deepEqual([num("Width"), num("Height")], [842, 561], "3000 × 2000 capped to the largest page at 72 dpi");
  assert.equal(String(d.get(N("Filter"))), "/DCTDecode");
  assert.equal(String(d.get(N("ColorSpace"))), "/DeviceRGB");
  const sm = d.get(N("SMask"));
  assert.ok(sm instanceof P.PDFRef, "soft mask kept");
  assert.deepEqual([String(doc.context.lookup(sm).dict.get(N("Filter"))), String(doc.context.lookup(sm).dict.get(N("ColorSpace")))], ["/FlateDecode", "/DeviceGray"], "a big soft mask is not re-encoded on its own");
  const big = await squeeze(await W.album(DATA), { dpi: 300, q: 70 }, () => {});
  assert.deepEqual([big.done, big.skip.bigger], [0, 2], "no smaller result ⇒ original bytes kept");
});

test("PdfBuild 18e images: one picture per page (JPEG + PNG with alpha), alpha comes back on extract", { skip }, async () => {
  const { H } = worker(), P = ctx.pdfLib;
  const items = vm.runInContext("x => x.map(i => ({ ...i, bytes: new Uint8Array(i.bytes) }))", ctx)([{ bytes: [...jpeg(5000)], png: false, W: 300, H: 200, x: 10, y: 20, w: 280, h: 140 }, { bytes: [...png(2, 1, [255, 0, 0, 128, 0, 0, 255, 255])], png: true, W: 100, H: 100, x: 0, y: 25, w: 100, h: 50 }]);
  const seen = [], r = await H.images({ items }, p => seen.push(p.done));
  assert.equal(r.$transfer[0], r.$value.buffer);
  assert.deepEqual(seen, [1, 2]);
  const out = await P.PDFDocument.load(r.$value);
  assert.deepEqual(plain(out.getPages().map(p => [p.getWidth(), p.getHeight()])), [[300, 200], [100, 100]]);
  const ex = await H.extract(twoPages(r.$value.buffer), () => {});
  assert.deepEqual(plain(ex.$value.files.map(f => f.ext)), ["jpg", "png"]);
  assert.deepEqual([...ex.$value.files[1].bytes], [255, 0, 0, 128, 0, 0, 255, 255], "SMask → alpha");
});

test("PdfImageParts.imgInflate: a decompression bomb stops at the pixel budget; trailing junk keeps what came out", async () => {
  const { imgInflate } = ctx.PdfImageParts, obj = b => ({ contents: new Uint8Array(b) });
  await assert.rejects(imgInflate(obj(zlib.deflateSync(Buffer.alloc(5e6))), 1e5, 1), e => e.huge === true, "5 MB of zeros, budget 100 KB");
  const ok = zlib.deflateSync(Buffer.from("abcdef"));
  assert.equal(Buffer.from(await imgInflate(obj(ok), 100, 1)).toString(), "abcdef");
  assert.equal(Buffer.from(await imgInflate(obj(Buffer.concat([ok, Buffer.from("JUNK")])), 100, 1)).toString(), "abcdef");
  assert.equal(Buffer.from(await imgInflate(obj(zlib.deflateSync(ok)), 100, 2)).toString(), "abcdef", "two Flate filters");
});