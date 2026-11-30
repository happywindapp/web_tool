// Phase 15e demo content (labels in core/demo-samples-text-utils-15a.js): QR of a share link; pictures drawn on a canvas at run time → the page's private OPFS (writable) or a read-only folder on file://. All data fake.
Object.assign(PowerDemos, (() => {
  const t = (n, text, l = "") => ({ n, l, t: text });
  const NOTE = "# Order desk hand-over (fake demo)\n\n- Open orders: 12 (ACME 4, BOLT 8)\n- Settlement cut-off: 16:00\n- On call: desk-b@demo-broker.example\n";
  const README = "# Image convert demo (fake)\n\nThe folder `image-convert-demo` holds pictures drawn on a canvas when the demo ran:\n\n- `photo-2400x1600.jpg` — big JPEG (try WebP 80 + longest edge 1200)\n- `logo-transparent.png` — PNG with alpha (JPEG ⇒ white background)\n- `screenshot.bmp` — uncompressed BMP (large savings)\n- `banner.webp`\n- `spinner-animated.gif` — 2 frames (only the first is kept)\n\nRight-click pictures ▸ Image ▸ Compress / Convert format / Resize…; Ctrl+Z in the Explorer undoes the write.\n";

  // Seeded noise so the photo is the same on every run (and compresses like a real one).
  function photo(c, w, h) {
    const g = c.getContext("2d"), sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#0e7490"); sky.addColorStop(0.6, "#fde68a"); sky.addColorStop(1, "#166534");
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) { g.fillStyle = `hsla(${Math.floor(rnd() * 360)},60%,${30 + Math.floor(rnd() * 50)}%,0.35)`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 4 + rnd() * 60, 0, 7); g.fill(); }
    g.fillStyle = "#fff"; g.font = "bold 96px sans-serif"; g.fillText("Demo Harbor", 80, h - 120);
  }
  function logo(c, w) {
    const g = c.getContext("2d");
    g.fillStyle = "#164e63"; g.beginPath(); g.arc(w / 2, w / 2, w * 0.45, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.font = `bold ${w * 0.3}px sans-serif`; g.textAlign = "center"; g.fillText("OE", w / 2, w * 0.6);
  }
  function screen(c, w, h) {
    const g = c.getContext("2d");
    g.fillStyle = "#f8fafc"; g.fillRect(0, 0, w, h); g.fillStyle = "#164e63"; g.fillRect(0, 0, w, 48);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? "#e2e8f0" : "#fff"; g.fillRect(24, 72 + i * 42, w - 48, 40); g.fillStyle = "#0f172a"; g.font = "16px sans-serif"; g.fillText(`ORD-${1001 + i}  ACME  BUY  ${100 * (i + 1)}`, 36, 98 + i * 42); }
  }
  // 24-bit bottom-up BMP of a canvas.
  function bmp(c) {
    const { width: w, height: h } = c, px = c.getContext("2d").getImageData(0, 0, w, h).data, row = (w * 3 + 3) & ~3, out = new Uint8Array(54 + row * h), v = new DataView(out.buffer);
    out[0] = 0x42; out[1] = 0x4d; v.setUint32(2, out.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, o = 54 + y * row + x * 3; out[o] = px[i + 2]; out[o + 1] = px[i + 1]; out[o + 2] = px[i]; }
    return out;
  }
  // 1×1 GIF with its frame (control block + image) repeated: an "animated" GIF of 2 frames.
  function gif() {
    const b = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), ch => ch.charCodeAt(0)), head = b.subarray(0, 19), frame = b.subarray(19, b.length - 1);
    return new Uint8Array([...head, ...frame, ...frame, 0x3b]);
  }
  const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const blobOf = (c, type, q) => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error(type))), type, q));

  async function pictures() {
    const p = canvas(2400, 1600), l = canvas(512, 512), s = canvas(800, 500), w = canvas(1600, 400);
    photo(p, 2400, 1600); logo(l, 512); screen(s, 800, 500); photo(w, 1600, 400);
    const at = Date.parse("2026-11-20T09:00:00Z");
    return [["photo-2400x1600.jpg", await blobOf(p, "image/jpeg", 0.95)], ["logo-transparent.png", await blobOf(l, "image/png")], ["screenshot.bmp", new Blob([bmp(s)], { type: "image/bmp" })],
      ["banner.webp", await blobOf(w, "image/webp", 0.9)], ["spinner-animated.gif", new Blob([gif()], { type: "image/gif" })]].map(([n, b]) => {
      const f = new File([b], n, { type: b.type, lastModified: at });
      Object.defineProperty(f, "webkitRelativePath", { value: "image-convert-demo/" + n });
      return f;
    });
  }
  async function opfs(files) {
    if (location.protocol === "file:" || !navigator.storage?.getDirectory) return null;
    try {
      const top = await (await navigator.storage.getDirectory()).getDirectoryHandle("one-editor-demo", { create: true });
      await top.removeEntry("image-convert-demo", { recursive: true }).catch(() => {});
      const root = await top.getDirectoryHandle("image-convert-demo", { create: true });
      for (const f of files) { const w = await (await root.getFileHandle(f.name, { create: true })).createWritable(); await w.write(f); await w.close(); }
      return LocalFs.fromHandle(root);
    } catch { return null; }
  }
  async function imageDemo() {
    const files = await pictures(), disk = await opfs(files), root = disk || LocalFs.fromFileList(files);
    Explorer.setRoot(root, true);
    const kids = (await Explorer.loadKids(root)).filter(k => !k.dir && ImgPlan.INPUT.test(k.name));
    FolderView.setMode("lg");
    FolderItems.show(root, kids[0]?.name);
    ImgConv.open(kids, "compress");
    StatusBar.msg(disk ? T("Đã nạp mẫu ảnh (bản có quyền ghi trong bộ nhớ riêng của trang): chỉnh định dạng / chất lượng / cạnh dài rồi Ghi file; Ctrl+Z trong Explorer hoàn tác.")
      : T("Đã nạp mẫu ảnh (chỉ đọc — mở qua http(s) để thử ghi file): xem trước cỡ trước → sau."), "good");
  }

  return {
    "share-qr": { payload: () => ({ v: 1, views: [[t("desk-handover.md", NOTE, "Markdown")], []] }), after: () => ShareLoader.showQr() },
    "image-convert": { payload: () => ({ v: 1, views: [[t("image-convert-demo.md", README, "Markdown")], []] }), after: () => imageDemo().catch(e => StatusBar.msg(e.message, "bad")) },
  };
})());
