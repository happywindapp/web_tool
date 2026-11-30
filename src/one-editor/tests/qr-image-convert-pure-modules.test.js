// Run: node --test src/one-editor/tests/qr-image-convert-pure-modules.test.js — phase 15e: QR (real qrcode-generator) limits / SVG / pixels, image convert plan (fit, names, GIF frames, notes). JSQR=<path to jsQR.js> also decodes the QR pixels.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const libs = path.join(root, "../../tools/" + "vendor");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const ctx = vm.createContext({ TextEncoder, atob });
ctx.globalThis = ctx;
vm.runInContext(["js/extras/qr-code-svg-matrix-pure.js", "js/extras/image-convert-plan-pure.js"].map(read).join("\n;\n") + "\n;Object.assign(globalThis, { QrSvg, ImgPlan });", ctx);
vm.runInContext(fs.readFileSync(path.join(libs, "qrcode-generator-2.0.4/qrcode-generator.js"), "utf8"), ctx);
const { QrSvg: Q, ImgPlan: P } = ctx;
const lib = ctx.OEWorkerLibs.qrcode();
lib.stringToBytes = lib.stringToBytesFuncs["UTF-8"];
const plain = v => JSON.parse(JSON.stringify(v));

// Dark modules drawn by the SVG path (runs "Mx yhNv1h-Nz") → set of "r,c" inside the quiet zone.
function svgCells(svg) {
  const d = svg.match(/ d="([^"]*)"/)[1], out = new Set();
  for (const [, x, y, n] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) for (let i = 0; i < +n; i++) out.add((+y - Q.QUIET) + "," + (+x - Q.QUIET + i));
  return out;
}
// RGBA pixels of QrSvg.draw on a fake 2D context.
function pixels(m, scale) {
  const side = (m.n + 2 * Q.QUIET) * scale, data = new Uint8ClampedArray(side * side * 4);
  let fill = "#fff";
  const ctx2d = { set fillStyle(v) { fill = v; }, fillRect(x, y, w, h) { const v = fill === "#000" ? 0 : 255; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = (j * side + i) * 4; data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255; } } };
  assert.equal(Q.draw(ctx2d, m, scale), side);
  return { data, side };
}

test("QR limits: byte mode version 40, M = 2.331 B for links, L = 2.953 B for text; UTF-8 bytes count, never cut", () => {
  assert.equal(Q.encode(lib, "a".repeat(2331), "M").n, 177);
  assert.deepEqual(plain(Q.encode(lib, "a".repeat(2332), "M")), { tooLong: true, bytes: 2332, max: 2331 });
  assert.equal(Q.encode(lib, "a".repeat(2953), "L").version, 40);
  assert.equal(Q.encode(lib, "a".repeat(2954), "L").tooLong, true);
  // "ệ" is 3 bytes: 800 of them = 2.400 B > 2.331.
  assert.equal(Q.encode(lib, "ệ".repeat(800), "M").tooLong, true);
  const small = Q.encode(lib, "https://example.test/#pako:abc", "M");
  assert.equal(small.ecc, "M");
  assert.ok(small.version >= 1 && small.version <= 3);
});

test("QR SVG path = the library matrix, white quiet zone of 4 modules, crisp edges", () => {
  for (const text of ["Hello QR", "https://tools.example/one-editor.html#pako:" + "x".repeat(900), "Tiếng Việt có dấu ✓ 🚀"]) {
    const m = Q.encode(lib, text, "M"), svg = Q.svg(m), cells = svgCells(svg);
    let dark = 0;
    for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) { assert.equal(cells.has(r + "," + c), m.dark(r, c), text + " @" + r + "," + c); if (m.dark(r, c)) dark++; }
    assert.equal(cells.size, dark);
    assert.match(svg, new RegExp('viewBox="0 0 ' + (m.n + 8) + " " + (m.n + 8) + '" shape-rendering="crispEdges"><rect width="' + (m.n + 8) + '"[^>]*fill="#fff"'));
    assert.doesNotMatch(svg, /[<>]\s*[a-z]+\s+on|script/i);
  }
});

test("QR pixels: each module = scale × scale px; jsQR decodes them back (when JSQR is set)", { skip: !process.env.JSQR && "JSQR not set" }, () => {
  const jsQR = require(process.env.JSQR);
  for (const [text, ecc] of [["https://tools.example/one-editor.html#pako:eNqrVkrOz0nVSc7PK0nNK8nMS1WyUkpKLEnUTUrMS1WqBQCBXgjS", "M"], ["Order desk: ACME 4, BOLT 8 — đã đối chiếu ✓", "L"], ["#enc:" + "Ab0_-".repeat(400), "M"]]) {
    const m = Q.encode(lib, text, ecc), { data, side } = pixels(m, 4), got = jsQR(data, side, side);
    assert.ok(got, "decoded " + text.slice(0, 20));
    assert.equal(got.data, text);
  }
});

test("image fit: longest edge ≤ max, keeps the ratio, never enlarges; empty / 0 / bad = keep", () => {
  assert.deepEqual(plain(P.fit(2400, 1600, 1200)), { w: 1200, h: 800, resized: true });
  assert.deepEqual(plain(P.fit(1080, 1920, 800)), { w: 450, h: 800, resized: true });
  assert.deepEqual(plain(P.fit(640, 480, 1600)), { w: 640, h: 480, resized: false });
  for (const bad of ["", 0, -5, "abc", null]) assert.equal(P.fit(640, 480, bad).resized, false);
  assert.deepEqual(plain(P.fit(5000, 3, 100)), { w: 100, h: 1, resized: true });
});

test("image output names: new extension, -<width>w when resized", () => {
  assert.equal(P.outName("photo.png", "webp", { w: 10, resized: false }), "photo.webp");
  assert.equal(P.outName("photo.png", "jpeg", { w: 800, resized: true }), "photo-800w.jpg");
  assert.equal(P.outName("scan.2026.11.BMP", "png", { w: 1, resized: false }), "scan.2026.11.png");
  assert.equal(P.outName(".hidden", "webp", { w: 1, resized: false }), ".hidden.webp");
});

test("GIF frames: image descriptors counted through extensions / color tables; not a GIF = 0", () => {
  const one = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), c => c.charCodeAt(0));
  const two = new Uint8Array([...one.subarray(0, 19), ...one.subarray(19, one.length - 1), ...one.subarray(19, one.length - 1), 0x3b]);
  assert.equal(P.gifFrames(one), 1);
  assert.equal(P.gifFrames(two), 2);
  // Comment extension holding 0x2C bytes must not count as a frame.
  const comment = [0x21, 0xfe, 4, 0x2c, 0x2c, 0x2c, 0x2c, 0];
  assert.equal(P.gifFrames(new Uint8Array([...one.subarray(0, 19), ...comment, ...one.subarray(19)])), 1);
  assert.equal(P.gifFrames(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 0);
});

test("image notes: EXIF always; animated GIF, browser fallback type, PNG barely smaller, bigger files, JPEG alpha", () => {
  const codes = (rows, fmt) => plain(P.notes(rows, fmt).map(n => n.code + (n.n ? ":" + n.n : "")));
  assert.deepEqual(codes([{ name: "a.jpg", before: 1000, after: 300, type: "image/webp" }], "webp"), ["exif"]);
  assert.deepEqual(codes([{ name: "a.gif", before: 100, after: 80, type: "image/webp", animated: true }, { name: "b.png", before: 100, after: 90, type: "image/png" }], "webp"), ["exif", "gif:1", "type:1"]);
  assert.deepEqual(codes([{ name: "a.png", before: 1000, after: 950, type: "image/png" }], "png"), ["exif", "png"]);
  assert.deepEqual(codes([{ name: "a.png", before: 1000, after: 1200, type: "image/jpeg" }], "jpeg"), ["exif", "bigger:1", "alpha"]);
  assert.equal(P.saving(1000, 250), 75);
  assert.equal(P.saving(1000, 1100), -10);
});

test("image options from prefs: unknown values fall back", () => {
  assert.deepEqual(plain(P.clean({ fmt: "gif", quality: 500, max: "1e9", overwrite: "yes" })), { fmt: "webp", quality: 80, max: 0, overwrite: false });
  assert.deepEqual(plain(P.clean({ fmt: "jpeg", quality: "72", max: "1200", overwrite: true })), { fmt: "jpeg", quality: 72, max: 1200, overwrite: true });
});
