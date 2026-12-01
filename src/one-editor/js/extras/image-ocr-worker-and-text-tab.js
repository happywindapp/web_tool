// Image → text (OCR) with Tesseract vendored in tools/vendor/tesseract-ocr-* (Blob Worker, offline, eng / vie): progress in the status bar; scan (text + word boxes) for the image tab, show = a text tab; Explorer "Ảnh ▸ Lấy text" reads many pictures into one tab.
const ImageOcr = (() => {
  const MAX = 64 << 20, LOW = 60, IDLE = 120000;
  const worker = BlobWorker.create({ libs: ["tesseract", "tessEng", "tessVie"], code: () => "const scale = " + OcrPlan.scale + ";\nconst bands = " + OcrPlan.bands + ";\nconst words = " + OcrPlan.words + ";\nconst HANDLERS = (" + OcrPlan.handlers + ")();" });
  let running = false, idle = 0;
  const stop = () => worker.stop();
  const say = text => StatusBar.msg(text, "", stop, T("Bấm để dừng"));

  function why(e, name) {
    if (e.stopped) return e;
    const m = e.message === "OffscreenCanvas" ? T("Trình duyệt không có OffscreenCanvas trong Worker.") : /image|decode|source image/i.test(e.message) ? T("Không đọc được ảnh “{name}” (file hỏng hoặc định dạng không hỗ trợ).", { name }) : e.message;
    return new Error(m);
  }

  // items: [{ name, blob }] read one by one → one temp tab in view gi (a section per picture when there are several).
  async function toTab(items, langs, gi = Views.focused) {
    if (running) { StatusBar.msg(T("Đang nhận dạng chữ — đợi xong hoặc bấm Dừng."), "warn"); return null; }
    running = true;
    clearTimeout(idle);
    const out = [], first = !worker.alive;
    try {
      for (const [k, it] of items.entries()) {
        const head = items.length > 1 ? T("OCR {k} / {n}: {name}", { k: k + 1, n: items.length, name: it.name }) : T("OCR “{name}”", { name: it.name });
        say(head + " — " + (first && !k ? T("đang nạp bộ nhận dạng chữ (~10 MB, lần đầu)…") : T("đang đọc…")));
        try {
          if (it.blob.size > MAX) throw new Error(T("Ảnh lớn hơn {mb} MB — bỏ qua.", { mb: MAX >> 20 }));
          const r = await worker.call("ocr", { image: it.blob, langs: ImageKit.lang(langs) }, { timeout: 180000, progress: p => say(head + " — " + p + "%") });
          out.push({ name: it.name, text: OcrPlan.tidy(r.text), conf: r.conf });
        } catch (e) {
          const err = why(e, it.name);
          if (err.stopped) throw err;
          out.push({ name: it.name, error: err.message });
        }
      }
    } finally {
      running = false;
      // The engine holds tens of MB of WASM memory: let it go when unused.
      idle = setTimeout(stop, IDLE);
    }
    return show(out, gi);
  }

  function show(out, gi) {
    const good = out.filter(r => !r.error && r.text);
    if (out.length === 1 && out[0].error) throw new Error(out[0].error);
    if (!good.length) { StatusBar.msg(out.length > 1 ? T("Không tìm thấy chữ trong {n} ảnh.", { n: out.length }) : T("Không tìm thấy chữ trong ảnh."), "warn"); return null; }
    const text = out.length === 1 ? good[0].text + "\n" : out.map(r => "===== " + r.name + " =====\n" + (r.error ? "⚠ " + r.error : r.text || T("(không có chữ)")) + "\n").join("\n");
    const doc = Docs.create({ kind: "temp", name: out.length === 1 ? OcrPlan.nameOf(out[0].name) : T("OCR {n} ảnh.txt", { n: out.length }), text });
    Views.open(doc, gi);
    PhoneLayout.show(gi + 1);
    const conf = Math.round(good.reduce((s, r) => s + r.conf, 0) / good.length), lines = text.split("\n").filter(Boolean).length, bad = out.length - good.length;
    const msg = T("✔ Đã lấy text: {n} dòng · độ tin cậy {c}%.", { n: I18n.num(lines), c: conf }) + (bad ? " " + T("{n} ảnh không có chữ / lỗi.", { n: bad }) : "") + (conf < LOW ? " " + T("Ảnh mờ / chữ nhỏ — kiểm lại kết quả, hoặc chọn đúng ngôn ngữ.") : "");
    StatusBar.msg(msg, conf < LOW || bad ? "warn" : "good");
    return doc;
  }

  // Image tab "Quét text": the whole picture → { text, conf, words: [{ x, y, w, h, text, line }] } in image px; null when another OCR runs.
  async function scan(blob, name, langs) {
    if (running) { StatusBar.msg(T("Đang nhận dạng chữ — đợi xong hoặc bấm Dừng."), "warn"); return null; }
    running = true;
    clearTimeout(idle);
    const head = T("OCR “{name}”", { name }), first = !worker.alive;
    say(head + " — " + (first ? T("đang nạp bộ nhận dạng chữ (~10 MB, lần đầu)…") : T("đang đọc…")));
    try {
      if (blob.size > MAX) throw new Error(T("Ảnh lớn hơn {mb} MB — bỏ qua.", { mb: MAX >> 20 }));
      const r = await worker.call("ocr", { image: blob, langs: ImageKit.lang(langs) }, { timeout: 180000, progress: p => say(head + " — " + p + "%") });
      return { text: OcrPlan.tidy(r.text), conf: r.conf, words: r.words };
    } catch (e) { throw why(e, name); }
    finally { running = false; idle = setTimeout(stop, IDLE); }
  }

  // Explorer "Ảnh ▸ Lấy text (OCR)": nodes in tree order, language from the image tab's last pick.
  async function fromNodes(nodes) {
    try {
      const items = [];
      for (const n of nodes) { const { file } = await n.read(); items.push({ name: n.name, blob: file }); }
      await toTab(items, Prefs.get("ocrLang", ""), Views.count > 1 ? Views.other(Views.focused) : Views.focused);
    } catch (e) { StatusBar.msg(e.message, e.stopped ? "warn" : "bad"); }
  }

  return { toTab, scan, show, stop, fromNodes, worker };
})();
