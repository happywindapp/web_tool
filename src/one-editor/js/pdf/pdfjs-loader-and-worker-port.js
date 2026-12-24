// pdf.js on file:// (phase 18a spike): the IIFE worker runs as a Blob Worker handed over as GlobalWorkerOptions.workerPort (it starts itself);
// useWorkerFetch false ⇒ the worker asks this page for binary data: JBIG2 / JPX wasm from the vendored base64, nothing fetched. No standardFontDataUrl / cMapUrl (CSP font-src).
const PdfEngine = (() => {
  let ready = null, warned = false;
  const wasm = new Map();
  const b64 = s => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(s) : Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  class MemFactory {
    constructor() {}
    async fetch({ kind, filename }) {
      if (kind === "wasmUrl") {
        if (!wasm.has(filename)) {
          try {
            await VendorPaths.load("pdfjsWasm");
            const s = globalThis.OEWorkerLibs?.pdfjsWasm?.()[filename];
            if (!s) throw new Error(filename);
            wasm.set(filename, b64(s));
          } catch (e) {
            // pdf.js then leaves those pictures blank: say so once.
            if (!warned) { warned = true; console.warn("One Editor PDF image decoder:", e); StatusBar.msg(T("Không nạp được bộ giải mã ảnh JBIG2 / JPEG 2000 — ảnh loại này hiện trống."), "warn"); }
            throw e;
          }
        }
        return wasm.get(filename).slice();
      }
      throw new Error(kind + " " + filename);
    }
  }
  const missing = file => new Error(T("Không nạp được thư viện ({file}) — cần thư mục vendor nằm cạnh one-editor.html.", { file }));

  function load() {
    return ready ??= (async () => {
      for (const n of ["pdfjs", "pdfjsWorker"]) await VendorPaths.load(n).catch(e => { throw missing(e.message); });
      const url = URL.createObjectURL(new Blob(["(" + globalThis.OEWorkerLibs.pdfjsWorker + ")();"], { type: "text/javascript" }));
      const w = new Worker(url);
      // A worker that dies on start would leave every open waiting: report it, the next open starts a new one.
      w.onerror = e => { console.warn("One Editor PDF worker:", e.message || e); ready = null; StatusBar.msg(T("Bộ đọc PDF không chạy được: {msg} — mở lại tab PDF.", { msg: e.message || "" }), "bad"); };
      pdfjsLib.GlobalWorkerOptions.workerPort = w;
    })().catch(e => { ready = null; throw e; });
  }

  // All docs share one PDFWorker per port: a destroy() overlapping a getDocument() throws "the worker is being destroyed" ⇒ opens and closes take turns.
  let queue = Promise.resolve();
  const turn = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

  // → { doc, encrypted } or { need: true, wrong } when a password is missing / wrong; throws on a broken file.
  async function open(blob, password) {
    await load();
    const data = new Uint8Array(await blob.arrayBuffer());
    const doc = await turn(async () => {
      const task = pdfjsLib.getDocument({ data, password: password || undefined, useWorkerFetch: false, BinaryDataFactory: MemFactory, wasmUrl: "mem:/", enableScripting: false, isEvalSupported: false });
      try { return await task.promise; }
      catch (e) {
        await task.destroy().catch(() => {});
        if (e?.name === "PasswordException") return { need: true, wrong: e.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD };
        throw e;
      }
    });
    if (doc.need) return doc;
    const md = await doc.getMetadata().catch(e => { console.warn("One Editor PDF metadata:", e); return null; }), encrypted = md ? !!md.info?.EncryptFilterName : !!password;
    // pdf.js 6 hands a Set of allowed PermissionFlag values over; unreadable ⇒ "?" (written with every permission off).
    const flags = encrypted ? await doc.getPermissions().catch(e => { console.warn("One Editor PDF permissions:", e); return "?"; }) : null;
    return { doc, encrypted, flags: flags === "?" ? flags : flags ? [...flags] : null };
  }
  const close = doc => (doc?.loadingTask ? turn(() => doc.loadingTask.destroy()).catch(() => {}) : Promise.resolve());

  // Page i drawn into canvas c: width in CSS px (height follows), extra rotation r on top of the page's own.
  async function draw(doc, i, c, cssWidth, r = 0, task = {}) {
    const page = await doc.getPage(i + 1), rot = (page.rotate + r) % 360, base = page.getViewport({ scale: 1, rotation: rot });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    await paint(page, page.getViewport({ scale: (cssWidth / base.width) * dpr, rotation: rot }), c, task);
    return { w: base.width, h: base.height };
  }
  // Page i at scale (1 = 72 dpi) into canvas c, own rotation only → its size in pt.
  async function raster(doc, i, scale, c) {
    const page = await doc.getPage(i + 1), base = page.getViewport({ scale: 1 });
    await paint(page, page.getViewport({ scale }), c, {});
    return { w: base.width, h: base.height };
  }
  async function paint(page, vp, c, task) {
    c.width = Math.max(1, Math.floor(vp.width));
    c.height = Math.max(1, Math.floor(vp.height));
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    // Form fields painted with their values (edited ones come from doc.annotationStorage).
    task.render = page.render({ canvas: c, canvasContext: g, viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE_STORAGE });
    try { await task.render.promise; } finally { task.render = null; page.cleanup(); }
  }
  // Size in pt (own rotation applied) — blank pages copy their neighbour's.
  async function size(doc, i) { const v = (await doc.getPage(i + 1)).getViewport({ scale: 1 }); return { w: Math.round(v.width), h: Math.round(v.height) }; }

  return { load, open, close, draw, raster, size };
})();
