// Upload / insert image (base64 data URL with optional auto-compress for large photos, or URL) and insert file text / code block at the cursor.
const TextUpload = (() => {
  const MAX_FILE_BYTES = 5 * 1024 * 1024, COMPRESS_OVER = 500 * 1024, MAX_DIM = 1600;
  let imgInput = null, fileInput = null, pendingView = null, pendingAsCode = false;

  const fmtSize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
  const baseName = n => String(n || "image").replace(/\.[^.]+$/, "");

  function insertAt(view, text) {
    if (!view || view.state.readOnly) return;
    const sel = view.state.selection.main;
    view.dispatch({ changes: { from: sel.from, to: sel.to, insert: text }, selection: { anchor: sel.from + text.length }, userEvent: "input.paste" });
    view.focus();
  }

  function readDataUrl(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result || ""));
      r.onerror = () => rej(r.error || new Error("read failed"));
      r.readAsDataURL(blob);
    });
  }

  // Compresses large raster photos (> 500 KB) via canvas so embedded data URLs keep Markdown files fast.
  async function encodeImage(file) {
    const raw = await readDataUrl(file);
    if (file.size <= COMPRESS_OVER || /svg|gif/i.test(file.type)) return { url: raw, compressed: false, bytes: file.size };
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, MAX_DIM / Math.max(bmp.width, bmp.height, 1));
      const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
      bmp.close?.();
      const blob = await new Promise(r => cv.toBlob(r, "image/webp", 0.85)) || await new Promise(r => cv.toBlob(r, "image/jpeg", 0.85));
      if (blob && blob.size < file.size * 0.9) return { url: await readDataUrl(blob), compressed: true, bytes: blob.size };
    } catch { /* fallback to original data URL */ }
    return { url: raw, compressed: false, bytes: file.size };
  }

  async function onImagePicked(file, view) {
    if (!file || !view) return;
    if (!/^image\//i.test(file.type)) { StatusBar.msg(T("File chọn không phải ảnh."), "warn"); return; }
    if (file.size > 15 * 1024 * 1024) { StatusBar.msg(T("Ảnh lớn hơn 15 MB — nên thu nhỏ trước khi nhúng."), "warn"); return; }
    StatusBar.msg(T("Đang xử lý ảnh “{name}”…", { name: file.name }));
    try {
      const r = await encodeImage(file);
      insertAt(view, TextFmt.insertImageMd(baseName(file.name), r.url));
      StatusBar.msg(r.compressed
        ? T("✔ Đã chèn ảnh “{name}” (nén {from} → {to}) — Ctrl+Z để hoàn tác.", { name: file.name, from: fmtSize(file.size), to: fmtSize(r.bytes) })
        : T("✔ Đã chèn ảnh “{name}” ({size}) — Ctrl+Z để hoàn tác.", { name: file.name, size: fmtSize(r.bytes) }), "good");
    } catch (e) { StatusBar.msg(T("Không đọc được ảnh: {msg}", { msg: e.message }), "bad"); }
  }

  async function onFilePicked(file, view, asCode) {
    if (!file || !view) return;
    if (/^image\//i.test(file.type)) { await onImagePicked(file, view); return; }
    if (file.size > MAX_FILE_BYTES) { StatusBar.msg(T("File lớn hơn 5 MB — dùng “Mở file” để mở thành tab riêng."), "warn"); return; }
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const head = buf.subarray(0, Math.min(buf.length, 4096));
      if (head.includes(0)) { StatusBar.msg(T("“{name}” là file nhị phân — không chèn trực tiếp vào văn bản.", { name: file.name }), "warn"); return; }
      const text = new TextDecoder("utf-8", { fatal: false }).decode(buf).replace(/\r\n?/g, "\n");
      if (asCode) {
        const lang = LangDetect.byName(file.name) || "";
        const fence = lang ? lang.toLowerCase().replace(/[^a-z0-9+#.-]/g, "") : "";
        const sel = view.state.selection.main, pre = sel.from > 0 && view.state.sliceDoc(sel.from - 1, sel.from) !== "\n" ? "\n" : "";
        insertAt(view, `${pre}\`\`\`${fence}\n${text.replace(/\n$/, "")}\n\`\`\`\n`);
      } else insertAt(view, text);
      StatusBar.msg(T("✔ Đã chèn nội dung file “{name}” ({size}) — Ctrl+Z để hoàn tác.", { name: file.name, size: fmtSize(file.size) }), "good");
    } catch (e) { StatusBar.msg(T("Không đọc được file: {msg}", { msg: e.message }), "bad"); }
  }

  function ensureInputs() {
    if (!imgInput) {
      imgInput = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true });
      imgInput.addEventListener("change", () => { const f = imgInput.files?.[0]; imgInput.value = ""; if (f) onImagePicked(f, pendingView); });
      document.body.append(imgInput);
    }
    if (!fileInput) {
      fileInput = Object.assign(document.createElement("input"), { type: "file", hidden: true });
      fileInput.addEventListener("change", () => { const f = fileInput.files?.[0]; fileInput.value = ""; if (f) onFilePicked(f, pendingView, pendingAsCode); });
      document.body.append(fileInput);
    }
  }

  function pickImage(view) { ensureInputs(); pendingView = view; imgInput.click(); }
  function pickFile(view, asCode = false) { ensureInputs(); pendingView = view; pendingAsCode = !!asCode; fileInput.click(); }

  function insertImageUrl(view) {
    if (!view || view.state.readOnly) return;
    const raw = prompt(T("Nhập đường dẫn ảnh (https://… hoặc data:image/…):"), "https://");
    if (!raw || !raw.trim() || raw.trim() === "https://") return;
    const url = raw.trim();
    if (!/^(?:https?:\/\/|data:image\/)/i.test(url)) { StatusBar.msg(T("Đường dẫn ảnh phải bắt đầu bằng https://, http:// hoặc data:image/."), "warn"); return; }
    const sel = view.state.selection.main, alt = view.state.sliceDoc(sel.from, sel.to).trim() || "image";
    insertAt(view, TextFmt.insertImageMd(alt, url));
  }

  return { pickImage, pickFile, insertImageUrl };
})();
