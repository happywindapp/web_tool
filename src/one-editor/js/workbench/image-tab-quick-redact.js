// Image tab Quick redact (like Snipping Tool): ⬛ blacks out the emails / phone numbers the scan found (▾ picks which, or removes all), right-click ▸ the selected words; Ctrl+Z takes the last one back.
// Boxes (image px) sit on top of the picture; ⬇ save / ⧉ copy bake them into a PNG, copied text shows ███ for a covered word. Not kept over F5.
const ImageRedact = (() => {
  const PAD = 2;
  const div = cls => { const e = document.createElement("div"); e.className = cls; return e; };
  const pct = (v, of) => (v / of) * 100 + "%";
  const kinds = () => ({ email: true, phone: true, ...Prefs.get("redactKinds", {}) });
  const all = t => (t.red || []).flat();
  const has = t => !!t.red?.length;

  function paint(t) {
    t.ui.red.replaceChildren(...all(t).map(r => Object.assign(div("imt-red"), { style: `left:${pct(r.x, t.w)};top:${pct(r.y, t.h)};width:${pct(r.w, t.w)};height:${pct(r.h, t.h)}` })));
    t.repaint();
  }
  function add(t, boxes) {
    const pad = r => ({ x: Math.max(0, r.x - PAD), y: Math.max(0, r.y - PAD), w: r.w + 2 * PAD, h: r.h + 2 * PAD });
    (t.red ||= []).push(boxes.map(pad));
    paint(t);
  }
  const clear = t => { t.red = []; paint(t); };
  const reset = t => { t.red = []; t.ui.red.replaceChildren(); if (typeof ImageAnnotate !== "undefined") ImageAnnotate.reset(t); };

  async function quick(t) {
    if (!await ImageText.ensure(t)) return;
    const k = kinds();
    if (!k.email && !k.phone) { StatusBar.msg(T("Chưa chọn loại nào để che — bấm ▾ bên cạnh."), "warn"); return; }
    // Matches already under a box are skipped (a second click adds nothing).
    const done = all(t), fresh = OcrPlan.sensitive(t.scan.words, k).filter(h => !h.boxes.every(b => OcrPlan.covered(b, done) > 0.9));
    if (!fresh.length) { StatusBar.msg(T("Không thấy email / số điện thoại nào chưa che."), "warn"); return; }
    add(t, fresh.flatMap(h => h.boxes));
    const n = kind => fresh.filter(h => h.kind === kind).length;
    StatusBar.msg(T("⬛ Đã che {e} email · {p} số điện thoại — Ctrl+Z bỏ che, ⬇ / ⧉ lưu / chép ảnh đã che.", { e: n("email"), p: n("phone") }), "good");
  }
  function selected(t) {
    if (!t.sel) return;
    add(t, t.sel.idx.map(i => t.scan.words[i]));
    ImageText.deselect(t);
    StatusBar.msg(T("⬛ Đã che text đã chọn — Ctrl+Z bỏ che."), "good");
  }
  function undo(t) {
    if (!has(t)) return false;
    t.red.pop();
    paint(t);
    StatusBar.msg(T("Đã bỏ lần che gần nhất."), "good");
    return true;
  }

  // ▾ menu: which kinds the button covers, remove all.
  function menu(t, at) {
    const k = kinds(), E = TabMenu.entry, flip = key => () => Prefs.set("redactKinds", { ...k, [key]: !k[key] });
    TabMenu.show([E((k.email ? "✓ " : "   ") + T("Địa chỉ email"), "", flip("email")), E((k.phone ? "✓ " : "   ") + T("Số điện thoại"), "", flip("phone")),
      ...(has(t) ? [Object.assign(document.createElement("hr"), { className: "menu-sep" }), E(T("Bỏ che tất cả"), "", () => { clear(t); StatusBar.msg(T("Đã bỏ che tất cả."), "good"); })] : [])], at.left, at.bottom);
  }

  const show = t => w => (has(t) && OcrPlan.covered(w, all(t)) >= 0.5 ? "███" : w.text);
  // The picture (EXIF orientation applied), or its part cut (image px), with the boxes painted black → PNG.
  async function bake(t, cut = null) {
    const bmp = await createImageBitmap(t.blob, { imageOrientation: "from-image" }), r0 = cut || { x: 0, y: 0, w: bmp.width, h: bmp.height };
    const c = Object.assign(document.createElement("canvas"), { width: r0.w, height: r0.h }), g = c.getContext("2d");
    g.drawImage(bmp, -r0.x, -r0.y);
    if (typeof ImageAnnotate !== "undefined") ImageAnnotate.paintOnto(g, t, bmp, r0);
    bmp.close();
    g.fillStyle = "#000";
    for (const r of all(t)) g.fillRect(r.x - r0.x, r.y - r0.y, r.w, r.h);
    // Async PNG encoding (toBlob / convertToBlob) is held back ~1 s right after mouse input: up to 4 MP encode synchronously (a few ms for a cut).
    if (r0.w * r0.h > 4e6) return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("PNG"))), "image/png"));
    const b = atob(c.toDataURL("image/png").split(",")[1]), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return new Blob([u], { type: "image/png" });
  }
  // png: Blob or Promise<Blob> → true when on the clipboard.
  const clip = png => navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(() => true, e => { StatusBar.msg(T("Không chép được ảnh: {msg}", { msg: e.message }), "bad"); return false; });
  async function copyImage(t) {
    if (await clip(bake(t))) StatusBar.msg(has(t) ? T("✔ Đã chép ảnh (đã che) vào clipboard.") : T("✔ Đã chép ảnh vào clipboard."), "good");
  }
  const redactedName = name => String(name).replace(/\.[^./\\]+$/, "") + " (redacted).png";

  return { quick, selected, undo, menu, reset, has, show, bake, clip, copyImage, redactedName };
})();
