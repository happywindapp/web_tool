// Run: node --test src/one-editor/tests/pdf-security-sanitize-redact.test.js — PDF 18g: PdfSecPure (permissions, dates, ink share, redact boxes) and the PdfBuild worker's
// sanitize scan / removal, pages left behind by copyPages, strings under AES-256 / AES-128 (cantoo decrypts strings on load: a string written in clear comes back as garbage), metadata, picture pages, repair.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const libFile = path.join(root, "..", "..", "tools", "vendor", "pdf-lib-cantoo-2.11.1", "pdf-lib.min.js");
const ctx = vm.createContext({ TextDecoder, TextEncoder, crypto: globalThis.crypto, structuredClone, atob, btoa, Blob, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }, BlobWorker: { create: () => ({}) } });
ctx.globalThis = ctx;
ctx.self = ctx;
ctx.T = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o?.[k] ?? m);
for (const [f, name] of [["js/pdf/pdf-page-geometry-pure.js", "PdfGeom"], ["js/pdf/pdf-stamp-layout-pure.js", "PdfStampPure"], ["js/pdf/pdf-write-form-outline-marks-worker.js", "PdfWriteParts"], ["js/pdf/pdf-image-pure.js", "PdfImgPure"],
  ["js/pdf/pdf-image-worker-ops.js", "PdfImageParts"], ["js/pdf/pdf-text-worker-ops.js", "PdfTextParts"], ["js/pdf/pdf-security-pure.js", "PdfSecPure"], ["js/pdf/pdf-security-worker-parts.js", "PdfSecParts"],
  ["js/pdf/pdf-build-from-page-model.js", "PdfBuild"]]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8") + `\n;globalThis.${name} = ${name};`, ctx);
const S = ctx.PdfSecPure;
const plain = x => JSON.parse(JSON.stringify(x));

test("PdfSecPure: permissions both ways, dd/mm/yyyy dates, PDF dates, ink share, redact boxes", () => {
  assert.deepEqual(plain(S.perms({ print: "low", copy: false, modify: true, annotate: false, forms: true, assemble: false })),
    { printing: "lowResolution", copying: false, modifying: true, annotating: false, fillingForms: true, contentAccessibility: true, documentAssembly: false });
  assert.equal(S.perms({ print: "none" }).printing, false);
  assert.equal(S.fromFlags(null), null);
  assert.equal(S.fromFlags([4, 8, 0x10, 0x20, 0x100, 0x200, 0x400, 0x800]), null, "everything allowed ⇒ nothing to keep");
  assert.deepEqual(plain(S.fromFlags([4, 0x200])), { print: "low", copy: false, modify: false, annotate: false, forms: false, assemble: false });
  assert.equal(S.fromFlags([0x800, 0x10]).print, "none", "high-quality bit alone does not allow printing");
  assert.deepEqual(plain(S.fromFlags("?")), { print: "none", copy: false, modify: false, annotate: false, forms: false, assemble: false }, "unreadable ⇒ everything off");
  assert.match(S.randomKey(), /^[0-9a-f]{32}$/);
  const ms = S.parseDate("31/12/2026 17:30");
  assert.equal(ms, new Date(2026, 11, 31, 17, 30).getTime());
  assert.equal(S.fmtDate(ms), "31/12/2026 17:30");
  assert.equal(S.parseDate(" "), null);
  assert.ok(Number.isNaN(S.parseDate("31/02/2026")));
  assert.ok(Number.isNaN(S.parseDate("2026-12-31")));
  assert.ok(Number.isNaN(S.parseDate("01/01/2026 24:00")));
  assert.equal(S.parseDate("1.2.2027"), new Date(2027, 1, 1).getTime());
  assert.equal(S.pdfDate("D:20261231173000+07'00'"), Date.UTC(2026, 11, 31, 10, 30));
  assert.equal(S.pdfDate("D:20261231173000Z"), Date.UTC(2026, 11, 31, 17, 30));
  assert.equal(S.pdfDate("D:2026"), new Date(2026, 0, 1).getTime());
  assert.equal(S.pdfDate(""), null);
  assert.equal(S.fmtDate(null), "");
  const px = new Uint8ClampedArray(4 * 4).fill(255);
  px.set([0, 0, 0, 255], 0);
  px.set([10, 10, 10, 0], 4);
  assert.equal(S.inkRatio(px), 0.25, "transparent counts as paper");
  assert.equal(S.inkRatio(new Uint8ClampedArray(0)), 0);
  assert.deepEqual(plain(S.dragBox(0.8, 0.9, -0.2, 0.5)), [0, 0.09999999999999998, 0.8, 0.5]);
  assert.equal(S.dragBox(0.5, 0.5, 0.501, 0.9), null);
  assert.deepEqual(plain(S.pxRect([0.1, 0.2, 0.35, 0.5], 100, 200)), { x: 10, y: 100, w: 25, h: 60 });
  // ⬛ box drawn on a turned + cropped page: kept in the uncropped, unturned frame (PdfRedact back) and shown again in place (PdfRedact shown).
  const G = ctx.PdfGeom, drawn = [0.2, 0.3, 0.5, 0.45], crop = [0.1, 0.2, 0.8, 0.9];
  for (const r of [0, 90, 180, 270]) for (const c of [undefined, crop]) {
    const kept = G.compose(c, G.unturn(drawn, r)), again = G.turn(G.relative(c, kept), r);
    again.forEach((v, j) => assert.ok(Math.abs(v - drawn[j]) < 1e-9, `r=${r} crop=${!!c}: ${again} ≠ ${drawn}`));
    if (c) assert.ok(kept[0] >= c[0] && kept[1] >= c[1] && kept[2] <= c[2] && kept[3] <= c[3], "stored box inside the crop");
  }
});

test("PdfBuild 18g: scan, sanitize, ghost pages, strings under AES-256 / AES-128, metadata, picture pages, repair", { skip: !fs.existsSync(libFile) && "vendor pdf-lib missing" }, async () => {
  vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  const P = ctx.pdfLib, H = vm.runInContext("(() => {" + ctx.PdfBuild.code() + "\nreturn HANDLERS; })()", ctx);
  // Page 1: web link, script link, link to page 3, comment, page-open script, a private string; page 2: attachment annotation; page 3: empty. Document script + OpenAction.
  const make = vm.runInContext(`async objstm => {
    const P = pdfLib, d = await P.PDFDocument.create(), c = d.context, N = P.PDFName.of, font = await d.embedFont(P.StandardFonts.Helvetica);
    d.setTitle("Hợp đồng mẫu");
    const [a, b, z] = [0, 1, 2].map(() => d.addPage([300, 400]));
    a.drawText("Account 0123", { x: 20, y: 350, size: 12, font });
    const js = { S: "JavaScript", JS: P.PDFString.of("void 0") };
    const annots = [{ Subtype: "Link", Rect: [0, 0, 10, 10], A: { S: "URI", URI: P.PDFString.of("https://example.com/x") } }, { Subtype: "Link", Rect: [0, 20, 10, 30], A: js },
      { Subtype: "Link", Rect: [0, 40, 10, 50], Dest: [z.ref, "Fit"] }, { Subtype: "Text", Rect: [0, 60, 10, 70], Contents: P.PDFHexString.fromText("Ghi chú riêng") },
      { Subtype: "Link", Rect: [0, 80, 10, 90], A: { S: "URI", URI: P.PDFString.of("https://example.com/y"), Next: js } }];
    a.node.set(N("Annots"), c.obj(annots.map(x => c.register(c.obj({ Type: "Annot", ...x })))));
    a.node.set(N("AA"), c.obj({ O: js }));
    a.node.set(N("PieceInfo"), c.obj({ X: { Private: P.PDFHexString.fromText("Bí mật trang") } }));
    const data = "a,b\\n1,2\\n", ef = c.register(c.stream(data, { Type: "EmbeddedFile", Params: { Size: data.length, ModDate: P.PDFString.of("D:20260101000000Z") } }));
    b.node.set(N("Annots"), c.obj([c.register(c.obj({ Type: "Annot", Subtype: "FileAttachment", Rect: [0, 0, 10, 10], FS: { Type: "Filespec", F: P.PDFString.of("x.csv"), EF: { F: ef } } }))]));
    d.catalog.set(N("OpenAction"), c.obj(js));
    d.addJavaScript("demo", "void 0");
    return (await d.save({ useObjectStreams: objstm })).buffer;
  }`, ctx);
  const src = await make(true);
  const args = (pages, more = {}) => JSON.stringify({ srcs: [{ bytes: "#", password: null }], pages, ...more });
  const run = async (name, pages, more, bytes = src) => vm.runInContext("(h, a, b) => { const x = JSON.parse(a); x.srcs[0].bytes = b.slice(0); return h(x, () => {}); }", ctx)(H[name], args(pages, more), bytes);
  const three = [0, 1, 2].map(i => ({ s: 0, i, r: 0 }));

  const sc = await run("scan", three);
  assert.deepEqual(plain(sc.found), { js: 3, aa: 1, launch: 0, files: 1, media: 0, links: 2, annots: 1, xmp: 0 });
  assert.deepEqual(plain(sc.doc).sort(), ["js", "open"]);

  const clean = await run("build", three, { encrypt: null, extra: { clean: { js: true, aa: true, files: true, links: true, annots: true } } });
  const cl = await P.PDFDocument.load(clean.$value);
  const ci = await run("inspect", [], {}, clean.$value.buffer.slice(clean.$value.byteOffset, clean.$value.byteOffset + clean.$value.byteLength));
  assert.equal(ci.actions.JavaScript, undefined, "no script left");
  assert.equal(ci.actions.URI, undefined, "no web link left");
  assert.equal(ci.files, 0, "no attachment left");
  assert.deepEqual(plain(ci.annots), { Link: 2 }, "script link kept inert + the internal link");
  assert.equal(cl.getPage(0).node.get(P.PDFName.of("AA")), undefined);

  // Scripts only: a web link whose /Next runs a script loses its action, the plain web link stays.
  const jsOnly = await run("build", three, { encrypt: null, extra: { clean: { js: true } } });
  const ji = await run("inspect", [], {}, jsOnly.$value.buffer.slice(jsOnly.$value.byteOffset, jsOnly.$value.byteOffset + jsOnly.$value.byteLength));
  assert.equal(ji.actions.JavaScript, undefined, "chained script removed");
  assert.equal(ji.actions.URI, 1, "plain web link kept");

  // Only page 1 written: its link to page 3 must not drag page 3 along.
  const one = await run("build", [{ s: 0, i: 0, r: 0 }], { encrypt: null });
  const od = await P.PDFDocument.load(one.$value), leaves = od.context.enumerateIndirectObjects().filter(([, o]) => o instanceof P.PDFDict && o.get(P.PDFName.of("Type")) === P.PDFName.of("Page"));
  assert.equal(leaves.length, 1, "no ghost page");
  const dests = od.getPage(0).node.Annots().asArray().map(r => od.context.lookup(r)).map(x => x.get(P.PDFName.of("Dest"))).filter(Boolean);
  assert.equal(dests.length, 0, "a link into a page not written loses its destination, no [null /Fit]");

  for (const alg of ["AES-256", "AES-128"]) {
    const enc = await run("build", three, { encrypt: { password: "u", owner: "o", alg, perms: plain(S.perms({ print: "low" })) } });
    await assert.rejects(P.PDFDocument.load(enc.$value), alg + " locked");
    const e = await P.PDFDocument.load(enc.$value, { password: "u" }), c = e.context, N = P.PDFName.of, pg = e.getPage(0);
    const piece = c.lookup(c.lookup(c.lookup(pg.node.get(N("PieceInfo"))).get(N("X"))).get(N("Private")));
    assert.equal(piece.decodeText(), "Bí mật trang", alg + ": page string readable");
    const notes = pg.node.Annots().asArray().map(r => c.lookup(r)).map(x => c.lookup(x.get(N("Contents")))).filter(Boolean);
    assert.equal(notes[0].decodeText(), "Ghi chú riêng", alg + ": annotation string readable");
    const ef = c.enumerateIndirectObjects().map(([, o]) => o).find(o => o instanceof P.PDFRawStream && o.dict.get(N("Type")) === N("EmbeddedFile"));
    assert.equal(c.lookup(c.lookup(ef.dict.get(N("Params"))).get(N("ModDate"))).decodeText(), "D:20260101000000Z", alg + ": stream dict string readable");
  }

  const meta = await run("build", three, { encrypt: null, extra: { meta: { title: "Tiêu đề mới", author: "", producer: "", created: Date.UTC(2027, 0, 2), modified: null } } });
  const md = await P.PDFDocument.load(meta.$value, { updateMetadata: false });
  assert.equal(md.getTitle(), "Tiêu đề mới");
  assert.equal(md.getAuthor(), undefined);
  assert.equal(md.getProducer(), undefined, "no default producer");
  assert.equal(md.getCreationDate().getTime(), Date.UTC(2027, 0, 2));
  assert.equal(md.getModificationDate(), undefined);

  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const pic = await vm.runInContext(`(h, png) => h({ srcs: [], pages: [{ s: -1, i: 0, r: 0, w: 200, h: 300, img: "p" }], encrypt: null, extra: { imgs: [{ id: "p", png: true, bytes: Uint8Array.from(atob(png), c => c.charCodeAt(0)).buffer }] } }, () => {})`, ctx)(H.build, PNG);
  const pd = await P.PDFDocument.load(pic.$value);
  assert.deepEqual([Math.round(pd.getPage(0).getWidth()), Math.round(pd.getPage(0).getHeight())], [200, 300]);
  const ops = pd.context.enumerateIndirectObjects().map(([, o]) => o).filter(o => o instanceof P.PDFRawStream && !o.dict.get(P.PDFName.of("Subtype"))).map(o => new TextDecoder().decode(P.decodePDFRawStream(o).decode())).join(" ");
  assert.match(ops, /200 0 0 300 0 0 cm[\s\S]*Do/);
  await assert.rejects(vm.runInContext(`h => h({ srcs: [], pages: [{ s: -1, i: 0, r: 0, w: 9, h: 9, img: "gone" }], encrypt: null, extra: {} }, () => {})`, ctx)(H.build), /image gone missing/);

  const flat = await make(false), cut = flat.slice(0, Math.floor(flat.byteLength * 0.9));
  const rep = await vm.runInContext("(h, b) => h({ bytes: b, password: null })", ctx)(H.repair, cut);
  assert.equal(rep.$value.n, 3);
  assert.equal((await P.PDFDocument.load(rep.$value.bytes)).getPageCount(), 3);
  const repLocked = await vm.runInContext("(h, b) => h({ bytes: b, password: null, encrypt: { password: 'u' } })", ctx)(H.repair, cut);
  await assert.rejects(P.PDFDocument.load(repLocked.$value.bytes), "repaired copy keeps the password");
});

test("PdfBuild 18h: one /Resources shared by every page ⇒ a page written alone or next to a redacted one carries only its own pictures", { skip: !fs.existsSync(libFile) && "vendor pdf-lib missing" }, async () => {
  if (!ctx.pdfLib) vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  const P = ctx.pdfLib, H = vm.runInContext("(() => {" + ctx.PdfBuild.code() + "\nreturn HANDLERS; })()", ctx), N = P.PDFName.of;
  // Page 1 draws /Im1, page 2 draws /Fm1 (a form without /Resources drawing /Im2), page 3 nothing; /Resources sits on /Pages.
  const src = await vm.runInContext(`async () => {
    const P = pdfLib, d = await P.PDFDocument.create(), c = d.context, N = P.PDFName.of;
    const img = ch => c.register(c.stream(ch, { Type: "XObject", Subtype: "Image", Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: "DeviceGray" }));
    const fm = c.register(c.stream("q 10 0 0 10 0 0 cm /Im2 Do Q", { Type: "XObject", Subtype: "Form", BBox: [0, 0, 10, 10] }));
    const res = c.register(c.obj({ XObject: { Im1: img("A"), Im2: img("B"), Fm1: fm }, ColorSpace: { DefaultRGB: "DeviceRGB", CS9: "DeviceGray" } }));
    const pages = [0, 1, 2].map(() => d.addPage([100, 100]));
    ["q 10 0 0 10 0 0 cm /Im1 Do Q", "/Fm1 Do", "0 0 m"].forEach((s, i) => { pages[i].node.delete(N("Resources")); pages[i].node.set(N("Contents"), c.register(c.stream(s))); });
    d.catalog.Pages().set(N("Resources"), res);
    return (await d.save({ useObjectStreams: true })).buffer;
  }`, ctx)();
  const run = (name, pages, more = {}) => vm.runInContext("(h, a, b) => { const x = JSON.parse(a); x.srcs[0].bytes = b.slice(0); return h(x, () => {}); }", ctx)(H[name], JSON.stringify({ srcs: [{ bytes: "#", password: null }], pages, encrypt: null, ...more }), src);
  const pics = async bytes => { const d = await P.PDFDocument.load(bytes); return d.context.enumerateIndirectObjects().map(([, o]) => o).filter(o => o instanceof P.PDFRawStream && o.dict.get(N("Subtype")) === N("Image")).map(o => String.fromCharCode(o.contents[0])).sort().join(""); };
  assert.equal(await pics((await run("build", [{ s: 0, i: 0, r: 0 }])).$value), "A", "page 1 alone: no /Im2");
  assert.equal(await pics((await run("build", [{ s: 0, i: 1, r: 0 }])).$value), "B", "page 2 alone keeps /Im2 drawn through its form");
  assert.equal(await pics((await run("build", [{ s: 0, i: 2, r: 0 }])).$value), "", "empty page: no picture");
  assert.equal(await pics((await run("build", [0, 1, 2].map(i => ({ s: 0, i, r: 0 })))).$value), "AB", "every page: both kept once");
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const red = await vm.runInContext(`(h, b, png) => h({ srcs: [{ bytes: b.slice(0), password: null }], pages: [{ s: 0, i: 0, r: 0 }, { s: -1, i: 0, r: 0, w: 100, h: 100, img: "p" }, { s: 0, i: 2, r: 0 }], encrypt: null, extra: { imgs: [{ id: "p", png: true, bytes: Uint8Array.from(atob(png), c => c.charCodeAt(0)).buffer }] } }, () => {})`, ctx)(H.build, src, PNG);
  assert.ok(!(await pics(red.$value)).includes("B"), "redacted page 2: its picture is not in the file");
  const d1 = await P.PDFDocument.load((await run("build", [{ s: 0, i: 0, r: 0 }])).$value), r1 = d1.getPage(0).node.Resources();
  assert.ok(r1.lookup(N("ColorSpace")).get(N("DefaultRGB")), "default colour spaces kept (used implicitly)");
  assert.equal(r1.lookup(N("ColorSpace")).get(N("CS9")), undefined);
  const ex = await run("extract", [{ s: 0, i: 0, r: 0 }]);
  assert.equal(ex.$value.files.length + Object.values(ex.$value.skip).reduce((a, b) => a + b, 0), 1, "🖼 extract of page 1 finds only its picture (no OffscreenCanvas in node ⇒ counted in skip)");
});

test("PdfBuild 18g sanitize: a script at the end of a long /Next chain, a popup holding an attachment, an action in an indirect array", { skip: !fs.existsSync(libFile) && "vendor pdf-lib missing" }, async () => {
  if (!ctx.pdfLib) vm.runInContext(fs.readFileSync(libFile, "utf8") + "\n;globalThis.pdfLib = OEWorkerLibs.pdfLib();", ctx);
  const P = ctx.pdfLib, H = vm.runInContext("(() => {" + ctx.PdfBuild.code() + "\nreturn HANDLERS; })()", ctx);
  const src = await vm.runInContext(`async () => {
    const P = pdfLib, d = await P.PDFDocument.create(), c = d.context, N = P.PDFName.of, pg = d.addPage([300, 400]);
    let a = c.obj({ S: "JavaScript", JS: P.PDFString.of("void 0") });
    for (let i = 0; i < 300; i++) a = c.obj({ S: "GoTo", D: [pg.ref, "Fit"], Next: c.register(a) });
    const data = "x", ef = c.register(c.stream(data, { Type: "EmbeddedFile" }));
    const att = c.register(c.obj({ Type: "Annot", Subtype: "FileAttachment", Rect: [0, 0, 10, 10], FS: { Type: "Filespec", F: P.PDFString.of("x.txt"), EF: { F: ef } } }));
    const pop = c.register(c.obj({ Type: "Annot", Subtype: "Popup", Rect: [0, 0, 50, 50], Parent: att }));
    const deep = c.register(c.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 20, 10, 30], A: c.register(a) }));
    const u3d = c.register(c.stream("U3D", { Type: "3D", Subtype: "U3D", OnInstantiate: c.register(c.stream("host.x = 1")) }));
    const d3 = c.register(c.obj({ Type: "Annot", Subtype: "3D", Rect: [0, 40, 10, 50], "3DD": u3d }));
    const play = c.register(c.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 60, 10, 70], A: { S: "Rendition", OP: 0 } }));
    pg.node.set(N("Annots"), c.obj([deep, att, pop, d3, play]));
    pg.node.set(N("PieceInfo"), c.register(c.obj([c.obj({ A: { S: "JavaScript", JS: P.PDFString.of("void 1") } })])));
    return (await d.save({ useObjectStreams: true })).buffer;
  }`, ctx)();
  const run = (name, more) => vm.runInContext("(h, a, b) => { const x = JSON.parse(a); x.srcs[0].bytes = b.slice(0); return h(x, () => {}); }", ctx)(H[name], JSON.stringify({ srcs: [{ bytes: "#", password: null }], pages: [{ s: 0, i: 0, r: 0 }], ...more }), src);
  const sc = await run("scan", {});
  assert.equal(sc.found.js, 2, "script 300 actions down + script in an indirect array");
  assert.equal(sc.found.files, 1);
  assert.equal(sc.found.media, 2, "3D annotation + Rendition action");
  const out = await run("build", { encrypt: null, extra: { clean: { js: true, files: true, media: true } } });
  const d = await P.PDFDocument.load(out.$value), objs = d.context.enumerateIndirectObjects().map(([, o]) => o), N = P.PDFName.of;
  assert.equal(objs.filter(o => o instanceof P.PDFRawStream && o.dict.get(N("Type")) === N("EmbeddedFile")).length, 0, "attachment gone with its popup");
  const scripts = objs.filter(o => o instanceof P.PDFDict && o.get(N("JS"))).length + objs.filter(o => o instanceof P.PDFArray).flatMap(x => x.asArray()).filter(x => x instanceof P.PDFDict && x.get(N("A"))).length;
  assert.equal(scripts, 0, "no script left anywhere");
  assert.equal(objs.filter(o => o instanceof P.PDFRawStream && o.dict.get(N("Type")) === N("3D")).length, 0, "3D stream (and its script) gone");
  assert.equal(objs.filter(o => o instanceof P.PDFDict && o.get(N("S")) === N("Rendition")).length, 0, "Rendition action gone");
});
