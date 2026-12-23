// Run: node --test src/one-editor/tests/pdf-page-range-model-build.test.js — PDF tab: PdfRange parse / format, PdfModel page-list ops + undo, PdfBuild worker handler with the vendored @cantoo/pdf-lib.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ TextDecoder, TextEncoder, crypto: globalThis.crypto, atob, btoa, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }, BlobWorker: { create: () => ({}) } });
ctx.globalThis = ctx;
ctx.self = ctx;
for (const [f, name] of [["js/pdf/pdf-page-range-parse-pure.js", "PdfRange"], ["js/pdf/pdf-page-model-pure.js", "PdfModel"], ["js/pdf/pdf-build-from-page-model.js", "PdfBuild"]]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8") + `\n;globalThis.${name} = ${name};`, ctx);
const { PdfRange, PdfModel, PdfBuild } = ctx;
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

// Real pdf-lib (the vendored worker build) — the same code the Blob Worker runs.
const libFile = path.join(root, "../../tools/vendor/pdf-lib-cantoo-2.11.1/pdf-lib.min.js");
test("PdfBuild handler: pages from 2 sources, rotation, blank, duplicate, metadata, password kept", { skip: !fs.existsSync(libFile) && "vendor pdf-lib missing" }, async () => {
  vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  const P = ctx.pdfLib, H = vm.runInContext("(" + PdfBuild.handlers + ")()", ctx);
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
  assert.equal(out.getTitle(), undefined, "a protected file gets no /Info (cantoo writes its strings wrong)");

  const open = await H.build(args([[B, null]], '[{"s":0,"i":1,"r":0}]', "null"));
  const o2 = await P.PDFDocument.load(open.$value);
  assert.equal(o2.getPageCount(), 1);
  assert.equal(Math.round(o2.getPages()[0].getWidth()), 500);
  assert.equal(o2.getTitle(), "Report B");
  await assert.rejects(H.build(args([null], '[{"s":0,"i":0,"r":0}]', "null")), /source 0/);
});
