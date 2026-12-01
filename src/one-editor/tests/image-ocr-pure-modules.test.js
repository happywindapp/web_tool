// Run: node --test src/one-editor/tests/image-ocr-pure-modules.test.js — image tab + OCR: ImageKit sniff / zoom, OcrPlan scale / tidy, and the worker handlers reading a real PNG with the vendored Tesseract (eng + vie).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ atob, WebAssembly, TextDecoder, TextEncoder, Blob, Response, DecompressionStream, console: { log() {}, warn() {}, error() {} } });
ctx.globalThis = ctx;
ctx.self = ctx;
vm.runInContext(fs.readFileSync(path.join(root, "js/core/image-sniff-and-zoom-pure.js"), "utf8") + "\n;globalThis.ImageKit = ImageKit;", ctx);
vm.runInContext(fs.readFileSync(path.join(root, "js/extras/image-ocr-plan-pure.js"), "utf8") + "\n;globalThis.OcrPlan = OcrPlan;", ctx);
const { ImageKit, OcrPlan } = ctx;

const bytes = (...xs) => { const u = new Uint8Array(16); xs.flat().forEach((x, i) => { u[i] = typeof x === "string" ? x.charCodeAt(0) : x; }); return u; };

test("ImageKit.mimeOf: magic bytes decide, extension only without a head", () => {
  assert.equal(ImageKit.mimeOf("a.txt", bytes(0x89, ..."PNG")), "image/png");
  assert.equal(ImageKit.mimeOf("x", bytes(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg");
  assert.equal(ImageKit.mimeOf("x", bytes(..."GIF89a")), "image/gif");
  assert.equal(ImageKit.mimeOf("x", bytes(..."RIFF", 1, 2, 3, 4, ..."WEBP")), "image/webp");
  assert.equal(ImageKit.mimeOf("x.bmp", bytes(..."BM", 1, 2, 3, 4)), "image/bmp");
  assert.equal(ImageKit.mimeOf("notes.txt", bytes(..."BMW 320i sold")), "");
  assert.equal(ImageKit.mimeOf("x", bytes(0, 0, 1, 0, 2)), "image/x-icon");
  assert.equal(ImageKit.mimeOf("x", bytes(0, 0, 0, 0x1c, ..."ftypavif")), "image/avif");
  assert.equal(ImageKit.mimeOf("fake.png", bytes(..."hello world!")), "");
  assert.equal(ImageKit.mimeOf("photo.JPG"), "image/jpeg");
  assert.equal(ImageKit.mimeOf("logo.svg"), "");
  assert.equal(ImageKit.mimeOf("x.png", new Uint8Array(4)), "");
  assert.equal(ImageKit.isName("a.WebP"), true);
  assert.equal(ImageKit.label("image/jpeg"), "JPEG");
  assert.equal(ImageKit.label("image/webp"), "WEBP");
});

test("ImageKit zoom: fit never enlarges, steps go up / down and stop at the ends", () => {
  assert.equal(ImageKit.fit(400, 300, 800, 600), 1);
  assert.equal(ImageKit.fit(1600, 900, 800, 600), 0.5);
  assert.equal(ImageKit.fit(0, 0, 800, 600), 1);
  assert.equal(ImageKit.step(1, 1), 1.25);
  assert.equal(ImageKit.step(1, -1), 0.75);
  assert.equal(ImageKit.step(0.42, 1), 0.5);
  assert.equal(ImageKit.step(16, 1), 16);
  assert.equal(ImageKit.step(0.05, -1), 0.05);
  assert.equal(ImageKit.clamp(100), 16);
});

test("ImageKit.lang + OcrPlan: language sets, scale, tidy, tab name", () => {
  assert.equal(ImageKit.lang("vie"), "vie");
  assert.equal(ImageKit.lang("fra"), "eng+vie");
  assert.equal(ImageKit.lang(undefined), "eng+vie");
  assert.deepEqual([undefined, "25", 3, 500, "", "abc", 32.6, null].map(v => ImageKit.textMin(v)), [40, 25, 10, 90, 40, 40, 33, 40]);
  assert.deepEqual({ ...OcrPlan.scale(800, 400) }, { w: 1600, h: 800, k: 2 });
  assert.deepEqual({ ...OcrPlan.scale(3000, 2000) }, { w: 3000, h: 2000, k: 1 });
  const big = OcrPlan.scale(8000, 6000);
  assert.ok(big.k < 1 && big.w * big.h <= 24e6 + 8000);
  // Stringified into the worker: no closure variables.
  assert.deepEqual({ ...vm.runInNewContext("(" + OcrPlan.scale + ")(8000, 6000)") }, { ...big });
  assert.equal(OcrPlan.tidy("  a  \r\n\r\n\r\n\nb\t\n\n"), "  a\n\nb");
  assert.equal(OcrPlan.tidy(null), "");
  assert.equal(OcrPlan.nameOf("Screenshot 2026-12-01.png"), "Screenshot 2026-12-01 (OCR).txt");
  assert.equal(OcrPlan.nameOf(""), "image (OCR).txt");
});

test("OcrPlan words / pick / join: drag → words in reading order or in a box → text", () => {
  const row = (b, p, l, x, y, w, h, text) => ["5", "1", b, p, l, "1", x, y, w, h, "91", text].join("\t");
  const tsv = ["level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext", "4\t1\t1\t1\t1\t0\t0\t0\t400\t40\t-1\t",
    row(1, 1, 1, 20, 20, 120, 40, "Order"), row(1, 1, 1, 160, 20, 100, 40, "ACME"), row(1, 1, 2, 20, 80, 80, 40, "Qty"), row(1, 1, 2, 120, 80, 60, 40, "1,200"), row(1, 1, 2, 200, 80, 40, 40, " ")].join("\n");
  const ws = OcrPlan.words(tsv, 2);
  assert.equal(ws.length, 4);
  assert.deepEqual({ ...ws[0] }, { x: 10, y: 10, w: 60, h: 20, text: "Order", conf: 91, line: "1.1.1" });
  assert.deepEqual([...OcrPlan.pick(ws, { x: 85, y: 18 }, { x: 72, y: 50 })], [1, 2, 3]);
  assert.deepEqual([...OcrPlan.pick(ws, { x: 72, y: 50 }, { x: 85, y: 18 })], [1, 2, 3]);
  assert.deepEqual([...OcrPlan.pick(ws, { x: 0, y: 0 }, { x: 55, y: 70 }, true)], [0, 2]);
  assert.deepEqual([...OcrPlan.pick([], { x: 0, y: 0 }, { x: 5, y: 5 })], []);
  assert.equal(OcrPlan.join(ws, [3, 1, 2]), "ACME\nQty 1,200");
  assert.equal(OcrPlan.join(ws, []), "");
});

test("OcrPlan.sensitive: emails / phones per line, boxes cut to the match; dates, ids, amounts stay", () => {
  // One word = 10 px per character, words 10 px apart, each line 30 px lower.
  const line = (s, l) => { let x = 0; return s.split(" ").map(text => { const w = { x, y: l * 30, w: text.length * 10, h: 20, text, conf: 90, line: "1.1." + l }; x += w.w + 10; return w; }); };
  const ws = [...line("Email:ops@demo-broker.example call +84 912 345 678", 0), ...line("Hotline (028) 3823 3299 or 0912-345-678", 1), ...line("US 555-123-4567 · fax 555.987.6543", 2),
    ...line("ORD-20261201-0042 on 2026-12-01 10:42 total 54,600.00 acct 068C-123456 ref X7Q-0091 qty 1200000000", 3)];
  const hits = OcrPlan.sensitive(ws);
  assert.deepEqual([...hits.map(h => h.kind + ":" + h.text)], ["email:ops@demo-broker.example", "phone:+84 912 345 678", "phone:(028) 3823 3299", "phone:0912-345-678", "phone:555-123-4567", "phone:555.987.6543"]);
  // "Email:" stays visible: the box starts 6 characters into the word.
  assert.deepEqual({ ...hits[0].boxes[0] }, { x: 60, y: 0, w: 230, h: 20 });
  assert.equal(hits[1].boxes.length, 4);
  assert.deepEqual([...OcrPlan.sensitive(ws, { email: true, phone: false }).map(h => h.kind)], ["email"]);
  assert.equal(OcrPlan.covered(ws[0], hits[0].boxes) > 0.7, true);
  assert.equal(OcrPlan.covered(ws[1], hits[0].boxes), 0);
  assert.equal(OcrPlan.join(ws, [0, 1, 2], w => (OcrPlan.covered(w, hits.flatMap(h => h.boxes)) >= 0.5 ? "███" : w.text)), "███ call ███");
});

test("OcrPlan.bands: split where the row background changes; thin rules / glyph rows don't split; self-contained", () => {
  const w = 200, h = 300, px = new Uint8ClampedArray(w * h * 4).fill(255);
  const fill = (y0, y1, v, x0 = 0, x1 = w) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = v; } };
  fill(0, 60, 40);
  fill(20, 40, 255, 10, 80);
  fill(150, 152, 120);
  fill(200, 210, 0, 0, 120);
  assert.deepEqual(JSON.parse(JSON.stringify(OcrPlan.bands(px, w, h))), [{ y0: 0, y1: 60 }, { y0: 60, y1: 300 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext("(" + OcrPlan.bands + ")(px, 200, 300)", { px }))), [{ y0: 0, y1: 60 }, { y0: 60, y1: 300 }]);
  for (let k = 0; k < 20; k++) fill(k * 15, k * 15 + 15, k % 2 ? 30 : 230);
  assert.deepEqual(JSON.parse(JSON.stringify(OcrPlan.bands(px, w, h))), [{ y0: 0, y1: 300 }]);
});

test("OcrPlan.textShare: text-heavy box ≥ 0.5, picture box ~0", () => {
  const ws = [{ x: 10, y: 10, w: 100, h: 20, line: "a" }, { x: 120, y: 10, w: 60, h: 20, line: "a" }, { x: 10, y: 40, w: 170, h: 20, line: "b" }];
  // One line, loose box (margins ≈ the line height): still text.
  assert.ok(OcrPlan.textShare(ws, { x: 0, y: 0, w: 190, h: 36 }) >= 0.5);
  assert.ok(OcrPlan.textShare(ws, { x: 5, y: 5, w: 180, h: 60 }) >= 0.5);
  assert.equal(OcrPlan.textShare(ws, { x: 300, y: 0, w: 100, h: 100 }), 0);
  assert.ok(OcrPlan.textShare(ws, { x: 0, y: 0, w: 400, h: 300 }) < 0.5);
  assert.equal(OcrPlan.textShare(ws, { x: 0, y: 0, w: 0, h: 10 }), 0);
});

// The vendored engine through the real worker handlers, built from source text as in BlobWorker (no OffscreenCanvas in node: "read" takes the PNG bytes).
const LIBS = path.join(root, "../../tools/" + "vendor/tesseract-ocr-6.1.2");
test("worker handlers: vendored Tesseract reads English + Vietnamese from a PNG", { skip: !fs.existsSync(LIBS) && "vendor missing" }, async () => {
  for (const [name, file] of [["tesseract", "tesseract-core-simd-lstm.js"], ["tessEng", "tesseract-lang-eng.js"], ["tessVie", "tesseract-lang-vie.js"]]) {
    vm.runInContext(fs.readFileSync(path.join(LIBS, file), "utf8"), ctx);
    ctx[name] = ctx.OEWorkerLibs[name]();
  }
  const H = vm.runInContext("const scale = " + OcrPlan.scale + ";\n(" + OcrPlan.handlers + ")()", ctx);
  const png = new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures/image-ocr/order-note-en-vi.png")));
  const seen = [];
  const r = await H.read({ png, langs: "eng+vie" }, p => seen.push(p));
  const text = OcrPlan.tidy(r.text);
  assert.match(text, /Order ACME 1,200 @ 45\.50 settled 16:00/);
  assert.match(text, /Lệnh mua đã khớp toàn bộ/);
  assert.ok(r.conf >= 80, "confidence " + r.conf);
  assert.ok(seen.length > 0 && seen.every(p => p >= 0 && p <= 100));
  // Word boxes: two lines, the Vietnamese words inside the 640×110 picture, joined back to the same text.
  const ws = OcrPlan.words(r.tsv);
  assert.equal(new Set(ws.map(w => w.line)).size, 2);
  const lenh = ws.find(w => w.text === "Lệnh");
  assert.ok(lenh && lenh.y > 50 && lenh.x < 40 && lenh.w > 20, JSON.stringify(lenh));
  assert.match(OcrPlan.join(ws, ws.map((_, i) => i)), /Order ACME 1,200 @ 45\.50 settled 16:00\nLệnh mua đã khớp toàn bộ/);
  // Same worker, other language set: the API is set up again, the module stays.
  const en = await H.read({ png, langs: "eng" });
  assert.match(OcrPlan.tidy(en.text), /Order ACME/);
  await assert.rejects(H.read({ png: new Uint8Array([1, 2, 3]), langs: "eng" }), /image/);
});
