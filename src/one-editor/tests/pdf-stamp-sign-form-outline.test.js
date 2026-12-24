// Run: node --test src/one-editor/tests/pdf-stamp-sign-form-outline.test.js — PDF 18d: PdfStampPure placement, PdfOutlineTree edits, PdfDocState bookmark mapping,
// PdfBuild worker writes (form kept after page edits + filled in Vietnamese + flatten, bookmarks, stamps, placed signature) with the vendored @cantoo/pdf-lib + fontkit.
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
ctx.T = (s, o) => s.replace(/\{(\w+)\}/g, (m, k) => o?.[k] ?? m);
ctx.PdfTab = { KEEP: 20 << 20 };
ctx.self = ctx;
for (const [f, name] of [["js/pdf/pdf-page-geometry-pure.js", "PdfGeom"], ["js/pdf/pdf-stamp-layout-pure.js", "PdfStampPure"], ["js/pdf/pdf-outline-tree-pure.js", "PdfOutlineTree"],
  ["js/pdf/pdf-write-form-outline-marks-worker.js", "PdfWriteParts"], ["js/pdf/pdf-image-pure.js", "PdfImgPure"], ["js/pdf/pdf-image-worker-ops.js", "PdfImageParts"], ["js/pdf/pdf-text-worker-ops.js", "PdfTextParts"], ["js/pdf/pdf-security-worker-parts.js", "PdfSecParts"], ["js/pdf/pdf-build-from-page-model.js", "PdfBuild"], ["js/pdf/pdf-doc-state-outline-form.js", "PdfDocState"]]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8") + `\n;globalThis.${name} = ${name};`, ctx);
const { PdfStampPure: S, PdfOutlineTree: O, PdfDocState, PdfGeom } = ctx;
const plain = x => JSON.parse(JSON.stringify(x));
const near = (a, b) => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 1e-6, `${a} ≈ ${b}`));

test("PdfStampPure: variables, Bates, numbering with skip / start, positions, seen → content", () => {
  assert.equal(S.stampFill("Trang {n}/{total} · {file} · {date} · {x}", { n: 3, total: 9, file: "a.pdf", date: "01/02/2026" }), "Trang 3/9 · a.pdf · 01/02/2026 · {x}");
  assert.equal(S.stampBates("ABC-", 42, 6), "ABC-000042");
  assert.deepEqual(plain(S.stampNumbers([0, 1, 2, 3], 1, 1)), [{ at: 1, n: 1, total: 3 }, { at: 2, n: 2, total: 3 }, { at: 3, n: 3, total: 3 }]);
  assert.deepEqual(plain(S.stampNumbers([2, 4], 0, 10)), [{ at: 2, n: 10, total: 11 }, { at: 4, n: 11, total: 11 }]);
  const bc = S.textAt("bc", 600, 800, 100, 10, 20, 0);
  near([bc.x, bc.y], [250, 20 + 5 - 3.5]);
  const tr = S.textAt("tr", 600, 800, 100, 10, 20, 0);
  near([tr.x], [600 - 20 - 100]);
  // Rotated 90° the text's middle stays at the anchor centre.
  const mc = S.textAt("mc", 600, 800, 100, 10, 0, 90), mid = S.rotPt(50, 3.5, 90);
  near([mc.x + mid[0], mc.y + mid[1]], [300, 400]);
  const b = { x: 10, y: 20, width: 100, height: 200 };
  near(S.toContent(b, 0, 5, 6), [15, 26]);
  near(S.toContent(b, 90, 0, 0), [110, 20]);
  near(S.toContent(b, 180, 0, 0), [110, 220]);
  near(S.toContent(b, 270, 0, 0), [10, 220]);
  const sg = S.sigAt([0.5, 0.1, 0.7, 0.2], 0, 600, 800);
  near([sg.x, sg.y, sg.w, sg.h, sg.angle], [300, 80, 120, 80, -0]);
  const s90 = S.sigAt([0.5, 0.1, 0.7, 0.2], 90, 600, 800);
  near([s90.w, s90.h], [80, 120]);
});

test("PdfOutlineTree: add / rename / remove / move / indent / outdent keep the old tree", () => {
  const n = (id, kids = []) => ({ id, title: id, s: 0, i: 0, kids });
  const t0 = [n("a"), n("b", [n("b1")]), n("c")];
  const ids = t => O.rows(t).map(r => "-".repeat(r.depth) + r.node.id).join(" ");
  assert.equal(ids(t0), "a b -b1 c");
  assert.equal(ids(O.add(t0, "a", n("x"))), "a x b -b1 c");
  assert.equal(ids(O.add(t0, "zz", n("x"))), "a b -b1 c x");
  assert.equal(O.rename(t0, "a", "A")[0].title, "A");
  assert.equal(t0[0].title, "a");
  assert.equal(ids(O.remove(t0, "b")), "a c");
  assert.equal(ids(O.move(t0, "c", -1)), "a c b -b1");
  assert.equal(O.move(t0, "a", -1), t0);
  assert.equal(ids(O.indent(t0, "c")), "a b -b1 -c");
  assert.equal(O.indent(t0, "a"), t0);
  assert.equal(ids(O.outdent(t0, "b1")), "a b b1 c");
  assert.equal(O.outdent(t0, "a"), t0);
});

test("PdfDocState.mapOutline: bookmarks follow moved pages, a gone page points at its first kid or drops", () => {
  const tree = [{ title: "A", s: 0, i: 0, kids: [] }, { title: "B", s: 0, i: 1, kids: [{ title: "B1", s: 0, i: 2, kids: [] }] }, { title: "C", s: 0, i: 3, kids: [] }, { title: "N", s: -1, i: -1, k: "kb", kids: [] }];
  const pages = [{ k: "k2", s: 0, i: 2 }, { k: "k0", s: 0, i: 0 }, { k: "kb", s: -1, i: -1 }];
  assert.deepEqual(plain(PdfDocState.mapOutline(tree, pages)), [{ title: "A", at: 1, kids: [] }, { title: "B", at: 0, kids: [{ title: "B1", at: 0, kids: [] }] }, { title: "N", at: 2, kids: [] }]);
});

test("PdfDocState: a bookmark pointing at no page becomes a note; blank-page bookmarks and kept signatures survive hot exit", () => {
  const sig = id => ({ id, b: [0, 0, 1, 1], a: 0 });
  const pages = [{ k: "k0", s: 0, i: 0, r: 0 }, { k: "kb", s: -1, i: -1, w: 10, h: 10, r: 0, o: [sig("s1"), sig("s2")] }];
  const t = { srcs: [{ password: null }], pages, form: {}, imgs: new Map([["s1", { blob: new Blob(["x"]), kept: true }], ["s2", { blob: new Blob(["y"]) }]]), outline0: [], outline: [{ title: "Web", s: 0, i: -1, kids: [] }, { title: "Blank", s: -1, i: -1, k: "kb", kids: [] }] };
  const ex = PdfDocState.extra(t, pages, { outline: true });
  assert.deepEqual(plain(ex.outline), [{ title: "Blank", at: 1, kids: [] }]);
  assert.deepEqual(plain(ex.notes), ["1 bookmark không trỏ tới trang nào (liên kết web / lệnh) — bỏ qua"]);
  // After F5 the page keys change; s2 was not ticked “remember” ⇒ its picture is not kept, its mark goes, counted.
  const u = { pages: [{ k: "n0", s: 0, i: 0, r: 0 }, { k: "nb", s: -1, i: -1, w: 10, h: 10, r: 0, o: [sig("s1"), sig("s2")] }], form: {}, imgs: new Map() };
  assert.equal(PdfDocState.restore(u, PdfDocState.save(t)), 1);
  assert.deepEqual(u.pages[1].o.map(x => x.id), ["s1"]);
  assert.deepEqual(plain(PdfDocState.mapOutline(u.outline, u.pages)), [{ title: "Blank", at: 1, kids: [] }]);
  assert.equal(PdfDocState.save({ ...t, form: { name: "x" } }).form.name, "x");
  assert.equal(PdfDocState.save({ ...t, form: { name: "x" }, srcs: [{ password: "" }] }).form, undefined, "values of a protected file are not kept in clear");
});

test("PdfBuild 18d: form kept after reorder, filled in Vietnamese, flatten; bookmarks; stamps + signature", { skip: !hasLibs && "vendor pdf-lib / fontkit missing" }, async () => {
  for (const [f, n] of [["pdf-lib.min.js", "pdfLib"], ["fontkit.min.js", "fontkit"], ["be-vietnam-pro-regular.js", "pdfFontVi"]]) if (!ctx[n]) vm.runInContext(fs.readFileSync(path.join(libDir, f), "utf8") + `\n;globalThis.${n} = OEWorkerLibs.${n}();`, ctx);
  const H = vm.runInContext("(() => {" + ctx.PdfBuild.code() + "\nreturn HANDLERS; })()", ctx);
  const make = vm.runInContext(`async () => {
    const P = pdfLib, d = await P.PDFDocument.create(), a = d.addPage([400, 600]), b = d.addPage([400, 600]), f = d.getForm();
    f.createTextField("name").addToPage(a, { x: 20, y: 500, width: 200, height: 24 });
    f.createCheckBox("agree").addToPage(a, { x: 20, y: 450, width: 16, height: 16 });
    const city = f.createDropdown("city"); city.addOptions(["HN", "HCM"]); city.addToPage(b, { x: 20, y: 500, width: 120, height: 24 });
    a.drawText("A", { x: 20, y: 20, size: 9 }); b.drawText("B", { x: 20, y: 20, size: 9 }); b.setRotation(P.degrees(90));
    return d.save();
  }`, ctx);
  const src = await make(), png = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
  const args = vm.runInContext("(bytes, pages, extra, png) => ({ srcs: [{ bytes, password: null }], pages: JSON.parse(pages), encrypt: null, extra: extra ? Object.assign(JSON.parse(extra), { imgs: [{ id: 's1', bytes: png, png: true }] }) : undefined })", ctx);
  const notes = [], call = async (pages, extra) => (await H.build(args(src, JSON.stringify(pages), extra && JSON.stringify(extra), png), p => p?.note && notes.push(p.note))).$value;
  const reread = vm.runInContext(`async bytes => {
    const d = await pdfLib.PDFDocument.load(bytes), f = d.getForm(), N = pdfLib.PDFName.of, out = [];
    let it = d.catalog.lookupMaybe(N("Outlines"), pdfLib.PDFDict)?.lookup(N("First"));
    const refs = d.getPages().map(p => p.ref.tag);
    while (it) { out.push(it.lookup(N("Title")).decodeText() + "@" + refs.indexOf(it.lookup(N("Dest")).get(0).tag)); it = it.lookup(N("Next")); }
    const get = n => { const x = f.getFieldMaybe(n); return !x ? null : x.getText ? x.getText() ?? "" : x.isChecked ? x.isChecked() : x.getSelected(); };
    const content = d.getPages().map(p => { const c = p.node.get(N("Contents")), v = c && d.context.lookup(c); return typeof v?.size === "function" ? v.size() : v ? 1 : 0; });
    return { n: d.getPageCount(), fields: f.getFields().map(x => x.getName()).sort().join(","), name: get("name"), agree: get("agree"), city: get("city"), outline: out.join(" | "), content };
  }`, ctx);
  // Page 2 first, page 1 after: the form survives copyPages; values written with the Vietnamese font.
  const filled = await call([{ s: 0, i: 1, r: 0 }, { s: 0, i: 0, r: 0 }], { form: { values: { name: "Nguyễn Văn Ấn", agree: true, city: "HCM" }, flatten: false },
    outline: [{ title: "Phụ lục", at: 0, kids: [] }, { title: "Hợp đồng", at: 1, kids: [{ title: "Chữ ký", at: 1, kids: [] }] }] });
  const r1 = plain(await reread(filled));
  assert.equal(r1.n, 2);
  assert.equal(r1.fields, "agree,city,name");
  assert.deepEqual([r1.name, r1.agree, r1.city], ["Nguyễn Văn Ấn", true, ["HCM"]]);
  assert.equal(r1.outline, "Phụ lục@0 | Hợp đồng@1");
  assert.deepEqual(notes, []);
  // Dropping page 2 keeps only page 1's fields; a plain save (no extra) still keeps the form.
  assert.equal(plain(await reread(await call([{ s: 0, i: 0, r: 0 }]))).fields, "agree,name");
  // A value for a field on a dropped page is skipped quietly; a field missing from a written page is reported.
  await call([{ s: 0, i: 0, r: 0 }], { form: { values: { city: "HN", ghost: "x" }, flatten: false, at: { city: 1, ghost: 0 } } });
  assert.deepEqual(plain(notes), ["ghost: field not found"]);
  // Flatten: no fields left.
  assert.equal(plain(await reread(await call([{ s: 0, i: 0, r: 0 }, { s: 0, i: 1, r: 0 }], { form: { values: { name: "Đã ký" }, flatten: true } }))).fields, "");
  // Stamps (text, Vietnamese) + a placed signature on a rotated page: drawn as extra content streams wrapped in q … Q.
  const marks = [[{ t: "txt", s: "Trang 1/2 — bản sao", size: 10, rgb: [0.2, 0.2, 0.2], op: 1, pos: "bc", m: 20, a: 0 }], [{ t: "sig", id: "s1", b: [0.6, 0.05, 0.9, 0.2], rot: 0 }, { t: "txt", s: "BẢN SAO", size: 40, rgb: [1, 0, 0], op: 0.3, pos: "mc", m: 0, a: 45 }]];
  const stamped = plain(await reread(await call([{ s: 0, i: 0, r: 0 }, { s: 0, i: 1, r: 90 }], { marks })));
  assert.equal(stamped.fields, "agree,city,name");
  assert.ok(stamped.content.every(n => n >= 4), "page content = q + original + Q + stamp: " + stamped.content);
  // The same page twice, signed on the second copy only: the first copy keeps its own content list.
  const twice = plain(await reread(await call([{ s: 0, i: 0, r: 0 }, { s: 0, i: 0, r: 0 }], { marks: [[], [{ t: "sig", id: "s1", b: [0.1, 0.1, 0.3, 0.2], rot: 0 }]] })));
  assert.ok(twice.content[1] > twice.content[0], "copy 1 unsigned, copy 2 signed: " + twice.content);
  // Characters outside the Vietnamese font are named, not printed as silent empty boxes.
  notes.length = 0;
  await call([{ s: 0, i: 0, r: 0 }], { marks: [[{ t: "txt", s: "Bản sao 漢 😀", size: 10, rgb: [0, 0, 0], op: 1, pos: "bc", m: 20, a: 0 }]], form: { values: { city: "Hà Nội" }, flatten: false } });
  assert.deepEqual(plain(notes), ["Font tiếng Việt không có ký tự: {list} — chỗ đó in ra ô trống."]);
  notes.length = 0;
  await call([{ s: 0, i: 0, r: 0 }], { marks: [[{ t: "txt", s: "Đã duyệt — ĐỦ", size: 10, rgb: [0, 0, 0], op: 1, pos: "bc", m: 20, a: 0 }]] });
  assert.deepEqual(plain(notes), [], "Vietnamese text: nothing missing");
  // Merge of two files with the same field names: the later file's fields renamed, source 0's value goes to source 0's field.
  notes.length = 0;
  const both = vm.runInContext("(bytes, png, values) => ({ srcs: [{ bytes, password: null }, { bytes: bytes.slice(0), password: null }], pages: [{ s: 1, i: 0, r: 0 }, { s: 0, i: 0, r: 0 }], encrypt: null, extra: { form: { values: JSON.parse(values), flatten: false }, imgs: [] } })", ctx);
  const merged = plain(await reread((await H.build(both(src, png, JSON.stringify({ name: "Bản A" })), p => p?.note && notes.push(ctx.T(p.note, p.vars)))).$value));
  assert.equal(merged.fields, "agree,agree_2,name,name_2");
  assert.equal(merged.name, "Bản A");
  assert.match(notes.join(" "), /name → name_2/);
  // One field with a widget on each page, page 2 written alone: the page-1 widget (and its appearance) leaves /Kids.
  const shared = await vm.runInContext(`async () => { const d = await pdfLib.PDFDocument.create(), a = d.addPage([200, 200]), b = d.addPage([200, 200]), x = d.getForm().createTextField("both");
    x.addToPage(a, { x: 10, y: 10, width: 60, height: 20 }); x.addToPage(b, { x: 10, y: 10, width: 60, height: 20 }); x.setText("v"); return d.save(); }`, ctx)();
  const alone = (await H.build(args(shared, JSON.stringify([{ s: 0, i: 1, r: 0 }])), () => {})).$value;
  assert.equal(await vm.runInContext(`async b => (await pdfLib.PDFDocument.load(b)).getForm().getField("both").acroField.getWidgets().length`, ctx)(alone), 1);
});
