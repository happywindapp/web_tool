// Ctrl+V of a picture (Win+Shift+S, "Copy image") anywhere but a text field ⇒ a new image tab in the focused view; a clipboard that also has text pastes the text as usual.
const ImagePaste = (() => {
  const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp" };
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return p(d.getHours()) + "-" + p(d.getMinutes()) + "-" + p(d.getSeconds()); };
  const nameOf = type => T("Ảnh dán {time}", { time: stamp() }) + "." + (EXT[type] || "png");

  function onPaste(e) {
    const dt = e.clipboardData;
    if (!dt || e.target.closest?.("input, textarea, select, [contenteditable]:not(.cm-content)")) return;
    const item = [...dt.items].find(i => i.kind === "file" && /^image\//.test(i.type));
    if (!item || dt.getData("text/plain").trim()) return;
    const file = item.getAsFile();
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    ImageTab.open(file, { name: nameOf(file.type), gi: Views.focused });
    PhoneLayout.show(Views.focused + 1);
    StatusBar.msg(T("Đã mở ảnh dán thành tab — bấm 🔤 Quét text để chọn chữ trong ảnh."), "good");
  }

  const init = () => document.addEventListener("paste", onPaste, true);
  return { init };
})();
