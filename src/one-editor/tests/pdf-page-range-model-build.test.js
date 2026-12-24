// Run: node --test src/one-editor/tests/pdf-page-range-model-build.test.js — PDF tab: PdfRange, PdfModel ops + undo, PdfGeom crop / halves / N-up, PdfSplitPlan, PdfBuild worker handlers (build, parts, layout) with the vendored @cantoo/pdf-lib.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ TextDecoder, TextEncoder, crypto: globalThis.crypto, structuredClone, atob, btoa, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }, BlobWorker: { create: () => ({}) } });
ctx.globalThis = ctx;
ctx.self = ctx;
for (const [f, name] of [["js/pdf/pdf-page-range-parse-pure.js", "PdfRange"], ["js/pdf/pdf-page-model-pure.js", "PdfModel"], ["js/pdf/pdf-page-geometry-pure.js", "PdfGeom"], ["js/pdf/pdf-split-plan-pure.js", "PdfSplitPlan"], ["js/pdf/pdf-stamp-layout-pure.js", "PdfStampPure"], ["js/pdf/pdf-write-form-outline-marks-worker.js", "PdfWriteParts"], ["js/pdf/pdf-image-pure.js", "PdfImgPure"], ["js/pdf/pdf-image-worker-ops.js", "PdfImageParts"], ["js/pdf/pdf-text-worker-ops.js", "PdfTextParts"], ["js/pdf/pdf-security-worker-parts.js", "PdfSecParts"], ["js/pdf/pdf-build-from-page-model.js", "PdfBuild"]]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8") + `\n;globalThis.${name} = ${name};`, ctx);
const { PdfRange, PdfModel, PdfGeom, PdfSplitPlan, PdfBuild } = ctx;
const plain = x => JSON.parse(JSON.stringify(x));

test("PdfRange.parse: ranges, open ends, words, typed order, errors", () => {
  const p = s => plain(PdfRange.parse(s, 10).pages);
  assert.deepEqual(p("1-3, 5, 8-"), [0, 1, 2, 4, 7, 8, 9]);
  assert.deepEqual(p("-3"), [0, 1, 2]);
  assert.deepEqual(p("odd"), [0, 2, 4, 6, 8]);
  assert.deepEqual(p("chẵn"), [1, 3, 5, 7, 9]);
  assert.deepEqual(p("last"), [9]);
  assert.deepEqual(p("cuối-8"), [9, 8, 7]);
  assert.deepEqual(p("Tất cả"), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(p("5;2 5 2"), [4, 1]);
  assert.deepEqual(plain(PdfRange.parse("", 10)), { pages: [], err: "" });
  assert.equal(PdfRange.parse("1-3, x", 10).err, "x");
  assert.equal(PdfRange.parse("11", 10).err, "11");
  assert.equal(PdfRange.parse("0", 10).err, "0");
  assert.equal(PdfRange.parse("-", 10).err, "-");
  assert.equal(PdfRange.parse("1--3", 10).err, "1--3");
});

test("PdfRange.format: sorted, merged runs, 1-based", () => {
  assert.equal(PdfRange.format([7, 0, 1, 2, 4, 2]), "1-3, 5, 8");
  assert.equal(PdfRange.format([]), "");
  assert.equal(PdfRange.format([3]), "4");
});

test("PdfModel: rotate / remove / duplicate / blank / reverse / move / shift / insert + undo", () => {
  const a = PdfModel.init(5), k = i => a[i].k, si = ps => ps.map(p => p.s + ":" + p.i).join(" ");
  assert.equal(si(a), "0:0 0:1 0:2 0:3 0:4");
  assert.equal(new Set(a.map(p => p.k)).size, 5);
  assert.deepEqual(plain(PdfModel.rotate(a, [k(1)], -90).map(p => p.r)), [0, 270, 0, 0, 0]);
  assert.deepEqual(plain(PdfModel.rotate(PdfModel.rotate(a, [k(1)], 90), new Set([k(1)]), 270).map(p => p.r)), [0, 0, 0, 0, 0]);
  assert.equal(si(PdfModel.remove(a, [k(0), k(4)])), "0:1 0:2 0:3");
  const d = PdfModel.duplicate(a, [k(1), k(3)]);
  assert.equal(si(d.pages), "0:0 0:1 0:1 0:2 0:3 0:3 0:4");
  assert.equal(d.added.length, 2);
  assert.ok(d.added.every(x => !a.some(p => p.k === x)));
  const b = PdfModel.blank(a, [k(2)], { w: 100, h: 200 });
  assert.equal(si(b.pages), "0:0 0:1 0:2 -1:-1 0:3 0:4");
  assert.deepEqual([b.pages[3].w, b.pages[3].h], [100, 200]);
  assert.equal(si(PdfModel.blank(a, [], { w: 1, h: 1 }).pages).split(" ").pop(), "-1:-1");
  assert.equal(si(PdfModel.reverse(a, [])), "0:4 0:3 0:2 0:1 0:0");
  assert.equal(si(PdfModel.reverse(a, [k(1), k(3)])), "0:0 0:3 0:2 0:1 0:4");
  assert.equal(si(PdfModel.move(a, [k(3), k(4)], 1)), "0:0 0:3 0:4 0:1 0:2");
  assert.equal(si(PdfModel.move(a, [k(0)], 5)), "0:1 0:2 0:3 0:4 0:0");
  assert.equal(si(PdfModel.move(a, [k(0), k(2)], 4)), "0:1 0:3 0:0 0:2 0:4");
  assert.equal(si(PdfModel.shift(a, [k(2)], -1)), "0:0 0:2 0:1 0:3 0:4");
  assert.equal(si(PdfModel.shift(a, [k(2)], 1)), "0:0 0:1 0:3 0:2 0:4");
  assert.equal(PdfModel.shift(a, [k(0)], -1), a);
  assert.equal(PdfModel.shift(a, [k(4)], 1), a);
  const ins = PdfModel.insertSource(a, [k(0)], 1, 2);
  assert.equal(si(ins.pages), "0:0 1:0 1:1 0:1 0:2 0:3 0:4");
  assert.deepEqual(plain(PdfModel.used(ins.pages)), [0, 1]);
  assert.deepEqual(plain(PdfModel.used(b.pages)), [0]);
  assert.ok(PdfModel.same(a, a.slice()));
  assert.ok(!PdfModel.same(a, PdfModel.rotate(a, [k(0)], 90)));
  const back = PdfModel.revive(plain(PdfModel.plain(b.pages)));
  assert.equal(si(back), si(b.pages));
  assert.equal(new Set(back.map(p => p.k)).size, back.length);
  assert.deepEqual(plain(PdfModel.revive([{ s: 0, i: 1, r: 45 }, null, { s: "x", i: 0, r: 0 }, { s: 0, i: 2, r: 90 }])).map(p => p.i), [2]);
  assert.deepEqual(plain(PdfModel.revive("junk")), []);

  const h = PdfModel.history(2), s1 = PdfModel.rotate(a, [k(0)], 90), s2 = PdfModel.remove(s1, [k(1)]), s3 = PdfModel.remove(s2, [k(2)]);
  h.push(a); h.push(s1); h.push(s2);
  assert.equal(h.undo(s3), s2);
  assert.equal(h.undo(s2), s1);
  assert.equal(h.undo(s1), null, "limit 2 drops the oldest state");
  assert.equal(h.redo(s1), s2);
  assert.ok(h.canRedo);
  h.push(s2);
  assert.ok(!h.canRedo, "a new edit clears redo");
});

test("PdfModel 18c: insert before, expand (halves), interleave, crop kept by plain / revive / same", () => {
  const a = PdfModel.init(4), si = ps => ps.map(p => p.s + ":" + p.i).join(" ");
  assert.equal(si(PdfModel.insertSource(a, [a[2].k], 1, 2, true).pages), "0:0 0:1 1:0 1:1 0:2 0:3");
  assert.equal(si(PdfModel.insertSource(a, [], 1, 1, true).pages), "1:0 0:0 0:1 0:2 0:3");
  const e = PdfModel.expand(a, [a[1].k], () => [{ c: [0, 0, 0.5, 1] }, { c: [0.5, 0, 1, 1] }]);
  assert.equal(si(e.pages), "0:0 0:1 0:1 0:2 0:3");
  assert.equal(e.pages[1].k, a[1].k);
  assert.equal(e.added.length, 1);
  assert.deepEqual(plain(e.pages[2].c), [0.5, 0, 1, 1]);
  assert.ok(!PdfModel.same(a, PdfModel.expand(a, [a[0].k], () => [{ c: [0, 0, 1, 0.5] }]).pages), "a crop change is a change");
  const off = PdfModel.expand(e.pages, [e.pages[1].k], () => [{ c: null }]);
  assert.ok(!("c" in off.pages[1]));
  const six = PdfModel.init(6);
  assert.equal(si(PdfModel.interleave(six, [])), "0:0 0:5 0:1 0:4 0:2 0:3");
  assert.equal(si(PdfModel.interleave(PdfModel.init(5), [])), "0:0 0:4 0:1 0:3 0:2");
  assert.deepEqual(plain(PdfModel.alternate([1, 2, 3], ["a"])), [1, "a", 2, 3]);
  const back = PdfModel.revive(plain(PdfModel.plain(e.pages)));
  assert.deepEqual(plain(back[2].c), [0.5, 0, 1, 1]);
  assert.ok(!("c" in PdfModel.revive([{ s: 0, i: 0, r: 0, c: [0.6, 0, 0.5, 1] }])[0]), "a bad crop is dropped");
});

test("PdfGeom: turn / unturn, halves under rotation, mm margins, ink box, N-up grid, fit", () => {
  const c = [0.1, 0.2, 0.4, 0.9];
  for (const r of [0, 90, 180, 270]) assert.deepEqual(plain(PdfGeom.unturn(PdfGeom.turn(c, r), r)).map(v => +v.toFixed(6)), c);
  assert.deepEqual(plain(PdfGeom.turn([0, 0, 0.5, 1], 90)), [0, 0.5, 1, 1], "left half turned clockwise = top half");
  assert.deepEqual(plain(PdfGeom.halves(null, 0, "v")), [[0, 0, 0.5, 1], [0.5, 0, 1, 1]]);
  assert.deepEqual(plain(PdfGeom.halves(null, 0, "h")), [[0, 0.5, 1, 1], [0, 0, 1, 0.5]]);
  assert.deepEqual(plain(PdfGeom.halves(null, 90, "v")), [[0, 0, 1, 0.5], [0, 0.5, 1, 1]], "turned 90° clockwise: seen left = the bottom of the unturned page");
  assert.deepEqual(plain(PdfGeom.halves([0, 0, 0.5, 1], 0, "h")), [[0, 0.5, 0.5, 1], [0, 0, 0.5, 0.5]], "halves inside an existing crop");
  const m = PdfGeom.margins(null, 0, { w: 595.28, h: 841.89 }, { t: 10, r: 0, b: 0, l: 10 });
  assert.ok(Math.abs(m[0] - 28.3465 / 595.28) < 1e-3 && Math.abs(m[3] - (1 - 28.3465 / 841.89)) < 1e-3 && m[1] === 0 && m[2] === 1);
  assert.equal(PdfGeom.margins(null, 0, { w: 100, h: 100 }, { l: 20, r: 20 }), null, "nothing left");
  assert.deepEqual(plain(PdfGeom.seen(600, 800, [0, 0, 0.5, 1], 90)), { w: 800, h: 300 });
  const px = new Uint8ClampedArray(10 * 10 * 4).fill(255);
  for (const [x, y] of [[2, 3], [6, 7]]) px.fill(0, (y * 10 + x) * 4, (y * 10 + x) * 4 + 3);
  assert.deepEqual(plain(PdfGeom.inkBox(px, 10, 10, 0)), [0.2, 0.2, 0.7, 0.7]);
  assert.equal(PdfGeom.inkBox(new Uint8ClampedArray(16).fill(255), 2, 2), null);
  assert.equal(PdfGeom.inset([0.1, 0.2, 0.9, 0.7]), "inset(30.00% 10.00% 20.00% 10.00%)");
  const g2 = PdfGeom.grid(2, "z", [595, 842]);
  assert.deepEqual([g2.W, g2.H, g2.cells.length], [842, 595, 2]);
  assert.ok(g2.cells[0].x < g2.cells[1].x && g2.cells[0].y === g2.cells[1].y);
  const z = PdfGeom.grid(4, "z", [595, 842]), n = PdfGeom.grid(4, "n", [595, 842]);
  assert.ok(z.cells[1].x > z.cells[0].x && z.cells[1].y === z.cells[0].y, "Z: second cell to the right");
  assert.ok(n.cells[1].x === n.cells[0].x && n.cells[1].y < n.cells[0].y, "N: second cell below");
  assert.equal(PdfGeom.grid(9, "z", [612, 792]).cells.length, 9);
  assert.deepEqual(plain(PdfGeom.fit(100, 50, { x: 0, y: 0, w: 50, h: 50 })), { s: 0.5, x: 0, y: 12.5 });
});

test("PdfSplitPlan: ranges per file, every N, bookmarks, clean unique names", () => {
  assert.deepEqual(plain(PdfSplitPlan.ranges("1-3, 4-9, 10-", 12).parts), [[0, 1, 2], [3, 4, 5, 6, 7, 8], [9, 10, 11]]);
  assert.equal(PdfSplitPlan.ranges("1-3, x", 12).err, "x");
  assert.deepEqual(plain(PdfSplitPlan.every(5, 2)), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(plain(PdfSplitPlan.every(3, 1)), [[0], [1], [2]]);
  const b = PdfSplitPlan.byMarks([{ title: "B", at: 4 }, { title: "A", at: 1 }, { title: "A2", at: 1 }, { title: "out", at: 9 }], 6);
  assert.deepEqual(plain(b), [{ title: "", pages: [0] }, { title: "A", pages: [1, 2, 3] }, { title: "B", pages: [4, 5] }]);
  assert.deepEqual(plain(PdfSplitPlan.byMarks([], 3)), []);
  assert.deepEqual(plain(PdfSplitPlan.names("Report.PDF", [{ pages: [0, 1, 2] }, { pages: [4, 6] }])), ["Report-p1-3.pdf", "Report-p5_7.pdf"]);
  assert.deepEqual(plain(PdfSplitPlan.names("r.pdf", [{ title: "", pages: [0] }, { title: 'Ch 1: "Intro"/a?', pages: [1] }, { title: "Ch 1: \"Intro\"/a?", pages: [2] }])), ["r-p1.pdf", "02-Ch 1_ _Intro_a_.pdf", "03-Ch 1_ _Intro_a_.pdf"]);
  assert.deepEqual(plain(PdfSplitPlan.names("x.pdf", [{ title: "Same", pages: [0] }, { title: "same", pages: [1] }])), ["01-Same.pdf", "02-same.pdf"]);
  assert.equal(PdfSplitPlan.clean("a\u0001b. "), "a_b");
  assert.equal(PdfSplitPlan.clean("invoice\u202Efdp.exe"), "invoicefdp.exe", "bidi override gone");
  assert.equal(PdfSplitPlan.clean("x".repeat(79) + ". tail"), "x".repeat(79), "cut before the trailing dot is trimmed");
  assert.equal(PdfSplitPlan.clean("NUL.txt"), "_NUL.txt");
  const odd = PdfSplitPlan.names("big.pdf", [{ pages: Array.from({ length: 150 }, (_, k) => 2 * k) }])[0];
  assert.equal(odd, "big-p1-299-150pages.pdf", "odd pages of 300: short name");
});

// Real pdf-lib (the vendored worker build) — the same code the Blob Worker runs.
const libFile = path.join(root, "../../tools/vendor/pdf-lib-cantoo-2.11.1/pdf-lib.min.js");
test("PdfBuild handler: pages from 2 sources, rotation, blank, duplicate, metadata, password kept", { skip: !fs.existsSync(libFile) && "vendor pdf-lib missing" }, async () => {
  vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  const P = ctx.pdfLib, H = vm.runInContext("(() => {" + PdfBuild.code() + "\nreturn HANDLERS; })()", ctx);
  // Built inside the vm realm: pdf-lib type-checks arrays / objects by realm.
  const make = vm.runInContext(`async (widths, title, password) => {
    const d = await pdfLib.PDFDocument.create();
    widths.split(",").forEach(w => d.addPage([+w, 500]));
    if (title) d.setTitle(title);
    if (password) d.encrypt({ userPassword: password, ownerPassword: password, permissions: { printing: "highResolution", modifying: true, copying: true } });
    return (await d.save()).buffer;
  }`, ctx);
  const args = vm.runInContext("(srcs, pages, enc) => ({ srcs: srcs.map(x => x && { bytes: x[0], password: x[1] }), pages: JSON.parse(pages), encrypt: JSON.parse(enc) })", ctx);
  const A = await make("100,200,300", "Report A", "pw"), B = await make("400,500", "Report B");
  const pages = [{ s: 0, i: 1, r: 90 }, { s: -1, i: -1, r: 0, w: 50, h: 60 }, { s: 1, i: 0, r: 180 }, { s: 0, i: 0, r: 0 }, { s: 0, i: 0, r: 270 }];
  const r = await H.build(args([[A, "pw"], [B, null]], JSON.stringify(pages), '{"password":"pw"}'));
  assert.ok(ArrayBuffer.isView(r.$value));
  assert.equal(r.$transfer[0], r.$value.buffer);
  await assert.rejects(P.PDFDocument.load(r.$value), "saved file stays locked");
  const out = await P.PDFDocument.load(r.$value, { password: "pw" });
  assert.deepEqual(plain(out.getPages().map(p => Math.round(p.getWidth()))), [200, 50, 400, 100, 100]);
  assert.deepEqual(plain(out.getPages().map(p => p.getRotation().angle)), [90, 0, 180, 0, 270]);
  assert.equal(Math.round(out.getPages()[1].getHeight()), 60);

  const open = await H.build(args([[B, null]], '[{"s":0,"i":1,"r":0}]', "null"));
  const o2 = await P.PDFDocument.load(open.$value);
  assert.equal(o2.getPageCount(), 1);
  assert.equal(Math.round(o2.getPages()[0].getWidth()), 500);
  assert.equal(o2.getTitle(), "Report B");
  await assert.rejects(H.build(args([null], '[{"s":0,"i":0,"r":0}]', "null")), /source 0/);
});

test("PdfBuild handlers 18c: crop on save, parts from one load, N-up and fit-to-sheet with rotation", { skip: !fs.existsSync(libFile) && "vendor pdf-lib missing" }, async () => {
  if (!ctx.pdfLib) vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  const P = ctx.pdfLib, H = vm.runInContext("(() => {" + PdfBuild.code() + "\nreturn HANDLERS; })()", ctx);
  const make = vm.runInContext(`async () => {
    const d = await pdfLib.PDFDocument.create();
    const ink = p => { p.drawRectangle({ x: 10, y: 10, width: 50, height: 50 }); return p; };
    ink(d.addPage([400, 600])); ink(d.addPage([400, 600])).setRotation(pdfLib.degrees(90)); d.addPage([300, 300]);
    return (await d.save()).buffer;
  }`, ctx);
  const args = vm.runInContext("(bytes, pages, extra) => ({ srcs: [{ bytes, password: null }], pages: JSON.parse(pages), encrypt: null, ...JSON.parse(extra || '{}') })", ctx);
  const A = await make(), boxes = async bytes => { const d = await P.PDFDocument.load(bytes); return plain(d.getPages().map(p => { const b = p.getCropBox(); return [b.x, b.y, b.width, b.height, p.getRotation().angle].map(Math.round); })); };
  // Left half of page 1; seen left half of page 2 (own /Rotate 90 clockwise ⇒ the page-space bottom half).
  const r = await H.build(args(A, JSON.stringify([{ s: 0, i: 0, r: 0, c: [0, 0, 0.5, 1] }, { s: 0, i: 1, r: 0, c: [0, 0, 0.5, 1] }])));
  assert.deepEqual(await boxes(r.$value), [[0, 0, 200, 600, 0], [0, 0, 400, 300, 90]]);
  const parts = await H.parts(vm.runInContext(`(b, p) => ({ srcs: [{ bytes: b, password: null }], parts: JSON.parse(p), encrypt: null })`, ctx)(A, JSON.stringify([[{ s: 0, i: 0, r: 0 }], [{ s: 0, i: 1, r: 0 }, { s: 0, i: 2, r: 90 }]])), () => {});
  assert.equal(parts.$value.length, 2);
  assert.equal(parts.$transfer.length, 2);
  assert.deepEqual(await boxes(parts.$value[1]), [[0, 0, 400, 600, 90], [0, 0, 300, 300, 90]]);
  const seen = [];
  const nup = await H.layout(args(A, JSON.stringify([{ s: 0, i: 0, r: 0 }, { s: 0, i: 1, r: 0 }, { s: 0, i: 2, r: 0 }]), '{"mode":"nup","n":2,"order":"z","sheet":[595,842]}'), k => seen.push(k));
  assert.deepEqual(await boxes(nup.$value), [[0, 0, 842, 595, 0], [0, 0, 842, 595, 0]], "3 pages 2-up ⇒ 2 landscape sheets");
  assert.deepEqual(seen, [1, 2, 3]);
  const fit = await H.layout(args(A, JSON.stringify([{ s: 0, i: 0, r: 0 }, { s: 0, i: 1, r: 0 }, { s: -1, i: -1, r: 0, w: 50, h: 80 }]), '{"mode":"fit","sheet":[595,842],"keep":true}'), () => {});
  assert.deepEqual(await boxes(fit.$value), [[0, 0, 595, 842, 0], [0, 0, 842, 595, 0], [0, 0, 595, 842, 0]], "landscape-as-seen page gets a landscape sheet");
  const blankLast = await H.layout(args(A, JSON.stringify([{ s: 0, i: 2, r: 0 }]), '{"mode":"nup","n":4,"order":"n","sheet":[595,842]}'), () => {});
  assert.equal((await boxes(blankLast.$value)).length, 1, "a page without /Contents is left empty, not an error");
  const same = await H.layout(args(A, JSON.stringify([{ s: 0, i: 2, r: 0 }, { s: 0, i: 0, r: 0 }]), '{"mode":"fit","sheet":null,"keep":false}'), () => {});
  assert.deepEqual(await boxes(same.$value), [[0, 0, 300, 300, 0], [0, 0, 300, 300, 0]], "sheet null ⇒ the first page's size");
  const text = Buffer.from(nup.$value).toString("latin1");
  assert.ok(/\/XObject/.test(text) || /ObjStm/.test(text), "pages embedded as form XObjects");
  // N-up embeds page content only ⇒ saved field values are flattened into it first.
  const filled = await vm.runInContext(`async () => { const d = await pdfLib.PDFDocument.create(), p = d.addPage([300, 300]), f = d.getForm().createTextField("fv"); f.addToPage(p, { x: 20, y: 20, width: 120, height: 24 }); f.setText("FLATV"); return (await d.save()).buffer; }`, ctx)();
  const flat = await H.layout(args(filled, '[{"s":0,"i":0,"r":0}]', '{"mode":"nup","n":2,"order":"z","sheet":[595,842]}'), () => {});
  const seenText = await vm.runInContext(`async b => { const d = await pdfLib.PDFDocument.load(b); let all = ""; for (const [, o] of d.context.enumerateIndirectObjects()) if (o instanceof pdfLib.PDFRawStream) { try { all += new TextDecoder("latin1").decode(pdfLib.decodePDFRawStream(o).decode()); } catch {} } return /FLATV|464C415456/i.test(all); }`, ctx)(flat.$value);
  assert.ok(seenText, "field value drawn into the N-up sheet");
  // 🛠 on a protected file: cantoo names both cases ⇒ the tab can ask for the password and try again.
  const locked = await vm.runInContext(`async () => { const d = await pdfLib.PDFDocument.create(); d.addPage([200, 200]).drawText("HELLO"); d.encrypt({ userPassword: "pw", ownerPassword: "pw", permissions: {} }); return (await d.save()).buffer; }`, ctx)();
  const rep = vm.runInContext("(b, password) => ({ bytes: b.slice(0), password })", ctx);
  await assert.rejects(H.repair(rep(locked)), /is encrypted/);
  await assert.rejects(H.repair(rep(locked, "zz")), /Password incorrect/);
  assert.equal((await H.repair(rep(locked, "pw"))).$value.n, 1);
  const ownerOnly = await vm.runInContext(`async () => { const d = await pdfLib.PDFDocument.create(); d.addPage([200, 200]); d.encrypt({ userPassword: "", ownerPassword: "own", permissions: {} }); return (await d.save()).buffer; }`, ctx)();
  await assert.rejects(H.repair(rep(ownerOnly)), /is encrypted/, "no password at all ⇒ cantoo refuses even an owner-only file");
  assert.equal((await H.repair(rep(ownerOnly, ""))).$value.n, 1, "empty user password opens it ⇒ 🛠 tries \"\" before asking");
});
