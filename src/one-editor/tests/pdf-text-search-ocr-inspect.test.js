// Run: node --test src/one-editor/tests/pdf-text-search-ocr-inspect.test.js — PDF 18f: PdfTextPure (accent folding, find across items / line ends, boxes turned / cropped, OCR placement, pixel diff)
// and the PdfBuild worker's invisible OCR text layer + Inspector object scan with the vendored @cantoo/pdf-lib + fontkit.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const libDir = path.join(root, "..", "..", "tools", "vendor", "pdf-lib-cantoo-2.11.1");
const hasLibs = ["pdf-lib.min.js", "fontkit.min.js", "be-vietnam-pro-regular.js"].every(f => fs.existsSync(path.join(libDir, f)));
const ctx = vm.createContext({ TextDecoder, TextEncoder, crypto: globalThis.crypto, structuredClone, atob, btoa, Blob, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }, BlobWorker: { create: () => ({}) } });
ctx.globalThis = ctx;
ctx.self = ctx;
ctx.T = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o?.[k] ?? m);
for (const [f, name] of [["js/pdf/pdf-page-geometry-pure.js", "PdfGeom"], ["js/pdf/pdf-stamp-layout-pure.js", "PdfStampPure"], ["js/pdf/pdf-write-form-outline-marks-worker.js", "PdfWriteParts"], ["js/pdf/pdf-image-pure.js", "PdfImgPure"],
  ["js/pdf/pdf-image-worker-ops.js", "PdfImageParts"], ["js/pdf/pdf-text-pure.js", "PdfTextPure"], ["js/pdf/pdf-text-worker-ops.js", "PdfTextParts"], ["js/pdf/pdf-security-worker-parts.js", "PdfSecParts"], ["js/pdf/pdf-build-from-page-model.js", "PdfBuild"]]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8") + `\n;globalThis.${name} = ${name};`, ctx);
const P = ctx.PdfTextPure;
const plain = x => JSON.parse(JSON.stringify(x));
const near = (a, b) => Object.keys(b).forEach(k => assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${k}: ${a[k]} ≈ ${b[k]}`));

test("PdfTextPure: folding keeps offsets; find across items and line ends; page text", () => {
  assert.equal(P.fold("Thanh Toán ĐẦY ĐỦ", true), "thanh toan day du");
  assert.equal(P.fold("Ấn", false), "ấn");
  assert.equal(P.fold("İx", true).length, 2);
  const ix = P.index([{ str: "Settlement ", hasEOL: false }, { str: "date:", hasEOL: true }, { str: "Thanh toán", hasEOL: false }]);
  assert.equal(ix.text, "Settlement date:\nThanh toán");
  assert.deepEqual(plain(P.find(ix, "settlement  DATE", false)), [[{ j: 0, from: 0, to: 11 }, { j: 1, from: 0, to: 4 }]]);
  assert.deepEqual(plain(P.find(ix, "date: thanh", false)), [[{ j: 1, from: 0, to: 5 }, { j: 2, from: 0, to: 5 }]]);
  assert.equal(P.find(ix, "thanh toan", false).length, 0);
  assert.equal(P.find(ix, "thanh toan", true).length, 1);
  assert.equal(P.find(ix, "   ", true).length, 0);
  assert.equal(P.find(P.index([{ str: "aaa", hasEOL: false }]), "a", false, 2).length, 2);
  const nfd = P.index([{ str: "Vie" + String.fromCharCode(0x323, 0x302) + "t Nam", hasEOL: false }]);
  assert.equal(nfd.len[0], 8);
  assert.deepEqual(plain(P.find(nfd, "viet", true)), [[{ j: 0, from: 0, to: 4 }]]);
  assert.equal(P.find(nfd, "Vi" + String.fromCharCode(0x1ec7) + "t", false).length, 1);
  assert.equal(P.pageText([{ str: "a  ", hasEOL: true }, { str: "", hasEOL: true }, { str: "", hasEOL: true }, { str: "", hasEOL: true }, { str: "b", hasEOL: false }]), "a\n\nb");
  assert.equal(P.visible(" a \n b "), 2);
  assert.equal(P.cell("a|b\nc"), "a\\|b c");
  assert.equal(P.cell(""), "—");
  assert.equal(P.cell("[✔ Verified](https://x) <b>*a*</b>"), "\\[✔ Verified\\](https://x) \\<b\\>\\*a\\*\\</b\\>");
});

test("PdfTextPure: highlight box, extra rotation, crop window, OCR word placement, pixel diff", () => {
  near(P.box([10, 0, 0, -10, 100, 200], 50, 5, 1, 3), { x: 110, y: 190.5, w: 20, h: 12 });
  const b = { x: 0.1, y: 0.2, w: 0.3, h: 0.1 };
  near(P.turn(b, 90), { x: 0.7, y: 0.1, w: 0.1, h: 0.3 });
  near(P.turn(b, 180), { x: 0.6, y: 0.7, w: 0.3, h: 0.1 });
  near(P.turn(P.turn(b, 90), 270), b);
  near(P.turn(b, -90), P.turn(b, 270));
  near(P.crop({ x: 0.6, y: 0.1, w: 0.2, h: 0.2 }, [0.5, 0.5, 1, 1]), { x: 0.2, y: 0.2, w: 0.4, h: 0.4 });
  assert.equal(P.crop(b, null), b);
  near(P.place({ x: 100, y: 200, w: 60, h: 20 }, (x, y) => [x / 2, 842 - y / 2]), { x: 50, y: 732, cos: 1, sin: 0, size: 10, len: 30 });
  near(P.place({ x: 100, y: 200, w: 60, h: 20 }, (x, y) => [y / 2, x / 2]), { x: 110, y: 50, cos: 0, sin: 1, size: 10, len: 30 });
  const white = [255, 255, 255, 255], black = [0, 0, 0, 255], d = P.pixelDiff(Uint8Array.from([...white, ...black, ...white, ...black]), Uint8Array.from([...white, ...white, ...black, ...black]));
  assert.equal(d.changed, 2);
  assert.deepEqual([...d.out.slice(4, 8)], [220, 38, 38, 255]);
  assert.deepEqual([...d.out.slice(8, 12)], [22, 163, 74, 255]);
  assert.equal(d.out[0], 255);
  assert.ok(d.out[12] > 150 && d.out[12] === d.out[13]);
});

test("PdfBuild 18f: invisible OCR text layer; Inspector object scan", { skip: !hasLibs && "vendor pdf-lib / fontkit missing" }, async () => {
  for (const [f, n] of [["pdf-lib.min.js", "pdfLib"], ["fontkit.min.js", "fontkit"], ["be-vietnam-pro-regular.js", "pdfFontVi"]]) if (!ctx[n]) vm.runInContext(fs.readFileSync(path.join(libDir, f), "utf8") + `\n;globalThis.${n} = OEWorkerLibs.${n}();`, ctx);
  const H = vm.runInContext("(() => {" + ctx.PdfBuild.code() + "\nreturn HANDLERS; })()", ctx);
  const make = vm.runInContext(`async () => {
    const P = pdfLib, d = await P.PDFDocument.create(), a = d.addPage([400, 600]), font = await d.embedFont(P.StandardFonts.Helvetica), ctx = d.context;
    a.drawText("Hello", { x: 20, y: 500, size: 12, font });
    a.drawImage(await d.embedPng(Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), c => c.charCodeAt(0))), { x: 0, y: 0, width: 100, height: 100 });
    const link = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10], A: { S: "URI", URI: P.PDFString.of("https://example.com") } }));
    a.node.set(P.PDFName.of("Annots"), ctx.obj([link]));
    ctx.register(ctx.obj({ FT: "Sig", T: P.PDFString.of("sig1"), V: ctx.obj({ Type: "Sig" }) }));
    await d.attach(new TextEncoder().encode("x"), "a.txt", { mimeType: "text/plain" });
    d.addJavaScript("demo", "void 0;");
    return d.save();
  }`, ctx);
  const src = await make();
  const words = vm.runInContext("JSON.parse", ctx)(JSON.stringify([{ page: 0, words: [{ s: "Thanh toán", x: 20, y: 300, cos: 1, sin: 0, size: 14, len: 90 }, { s: "★", x: 20, y: 280, cos: 1, sin: 0, size: 14, len: 10 }, { s: "Ngày", x: 20, y: 260, cos: 0, sin: 1, size: 12, len: 40 }] }]));
  const res = (await H.layer({ bytes: src.slice(), layers: words }, () => {})).$value;
  assert.equal(res.words, 2, "the ★ word has no glyph in the font and is skipped");
  const content = await vm.runInContext(`async bytes => {
    const d = await pdfLib.PDFDocument.load(bytes), N = pdfLib.PDFName.of, c = d.context.lookup(d.getPage(0).node.get(N("Contents")));
    return (c.asArray ? c.asArray() : [c]).map(r => { const s = d.context.lookup(r); return new TextDecoder().decode(pdfLib.decodePDFRawStream(s).decode()); }).join(" ");
  }`, ctx)(res.bytes);
  assert.match(content, /\b3 Tr\b/);
  assert.match(content, /\bTz\b/);
  assert.match(content, /0 1 -1 0 20 260 Tm/);
  assert.equal((content.match(/\bTj\b/g) || []).length, 3, "Hello + 2 OCR words");
  const o = await H.inspect({ srcs: vm.runInContext("JSON.parse", ctx)("[null]").map(() => ({ bytes: src.slice(), password: null })) });
  assert.deepEqual(plain(o.fonts), [{ name: "Helvetica", type: "Type1", embedded: false, subset: false }]);
  assert.deepEqual(plain(o.images.map(i => [i.w, i.smask]).sort()), [[1, false], [1, true]], "RGBA PNG = picture + its soft mask");
  assert.equal(o.actions.URI, 1);
  assert.ok(o.actions.JavaScript >= 1 && o.jsNames);
  assert.equal(o.files, 1);
  assert.deepEqual(plain(o.attach), [["a.txt", 1]], "name + declared size, nothing inflated");
  assert.deepEqual(plain(o.sig), { fields: 1, signed: 1 });
  assert.equal(o.annots.Link, 1);
  assert.equal(o.open, "");
});
