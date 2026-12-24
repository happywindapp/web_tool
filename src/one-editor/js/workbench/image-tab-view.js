// Image tab (kind "image", 🖼): a picture from disk / a drop / a paste — fit, 1:1, zoom (Ctrl+wheel, + − 0 1), middle / Alt+drag to pan; "🔤 Quét text" selects words on the picture (ImageText), ⇢ puts the text in a tab of the other view.
const ImageTab = (() => {
  const tabs = new Map(), KEEP = 20 << 20;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (cls, text, run) => { const b = el("button", cls, text); b.type = "button"; b.onclick = run; return b; };

  function build(doc, s = {}) {
    const t = { doc, blob: null, url: "", w: 0, h: 0, z: 0, err: null, ask: false, busy: false, scan: null, mode: false, sel: null };
    const ui = t.ui = { root: el("div", "fi imt"), title: el("b", "tr-title"), info: el("span", "fi-count"), stage: el("div", "imt-stage"), wrap: el("div", "imt-wrap"), img: el("img", "imt-img"), layer: el("div", "imt-layer"), red: el("div", "imt-redlayer"), note: el("div", "imt-note"), lang: el("select", "imt-lang") };
    ui.fit = btn("fi-nav", "⤢", () => zoom(t, 0));
    ui.one = btn("fi-nav", "1:1", () => zoom(t, 1));
    ui.out = btn("fi-nav", "−", () => zoom(t, ImageKit.step(scale(t), -1)));
    ui.pct = el("span", "imt-pct");
    ui.in = btn("fi-nav", "+", () => zoom(t, ImageKit.step(scale(t), 1)));
    ui.ocr = btn("fi-nav imt-ocr", "", () => ImageText.toggle(t));
    ui.ann = btn("fi-nav imt-ann-btn", "✎", () => PowerTools.use(() => ImageAnnotate.toggle(t)));
    ui.all = btn("fi-nav", "", () => ImageText.copyAll(t));
    ui.tab = btn("fi-nav", "", () => ocr(t));
    ui.rq = btn("fi-nav", "", () => ImageRedact.quick(t));
    ui.rqMenu = btn("fi-nav imt-rqm", "▾", () => ImageRedact.menu(t, ui.rqMenu.getBoundingClientRect()));
    ui.cp = btn("fi-nav", "⧉", () => ImageRedact.copyImage(t));
    ui.save = btn("fi-nav", "⬇", () => save(t));
    ui.lang.onchange = () => { Prefs.set("ocrLang", ImageKit.lang(ui.lang.value)); if (t.scan) ImageText.reset(t); paint(t); };
    Object.assign(t, { repaint: () => paint(t), toTab: () => ocr(t) });
    const bar = el("div", "fi-bar");
    bar.append(ui.title, ui.info, ui.fit, ui.one, ui.out, ui.pct, ui.in, ui.lang, ui.ocr, ui.ann, ui.all, ui.tab, ui.rq, ui.rqMenu, ui.cp, ui.save);
    ui.img.alt = "";
    ui.img.draggable = false;
    ui.img.onload = () => { t.w = ui.img.naturalWidth; t.h = ui.img.naturalHeight; t.err = null; paint(t); };
    ui.img.onerror = () => { if (t.url) { t.err = () => T("Trình duyệt không hiển thị được ảnh này ({type}) — file hỏng hoặc định dạng không hỗ trợ.", { type: ImageKit.label(t.blob?.type) || "?" }); paint(t); } };
    ui.stage.tabIndex = 0;
    ui.wrap.append(ui.img, ui.layer, ui.red);
    ui.stage.append(ui.wrap, ui.note);
    Object.assign(ui.root.dataset, { i18nSkip: "" });
    ui.root.hidden = true;
    ui.root.append(bar, ui.stage);
    wire(t);
    ImageText.wire(t);
    new ResizeObserver(() => { if (!t.z && visible(t)) layout(t); }).observe(ui.stage);
    tabs.set(doc.id, t);
    if (s.blob instanceof Blob) setBlob(t, s.blob);
    return t;
  }

  const visible = t => Views.groups.some(g => g.i < Views.count && g.active === t.doc.id);
  const scale = t => t.z || ImageKit.fit(t.w, t.h, t.ui.stage.clientWidth - 16, t.ui.stage.clientHeight - 16);

  function setBlob(t, blob) {
    if (t.url) URL.revokeObjectURL(t.url);
    t.blob = blob;
    t.ask = false;
    ImageText.reset(t);
    ImageRedact.reset(t);
    t.url = URL.createObjectURL(blob);
    t.ui.img.src = t.url;
  }

  function layout(t) {
    const { img, wrap, pct } = t.ui, z = scale(t);
    wrap.style.width = Math.max(1, Math.round(t.w * z)) + "px";
    wrap.style.height = Math.max(1, Math.round(t.h * z)) + "px";
    img.classList.toggle("px", z >= 2);
    pct.textContent = Math.round(z * 100) + "%";
  }

  // z: 0 = fit; at = pointer event whose spot stays under the pointer.
  function zoom(t, z, at) {
    if (!t.w) return;
    const { stage, img } = t.ui, r0 = img.getBoundingClientRect();
    const fx = at ? (at.clientX - r0.left) / r0.width : 0.5, fy = at ? (at.clientY - r0.top) / r0.height : 0.5;
    const sr = stage.getBoundingClientRect(), cx = at ? at.clientX : sr.left + sr.width / 2, cy = at ? at.clientY : sr.top + sr.height / 2;
    t.z = z ? ImageKit.clamp(z) : 0;
    layout(t);
    const r1 = img.getBoundingClientRect();
    stage.scrollLeft += r1.left + fx * r1.width - cx;
    stage.scrollTop += r1.top + fy * r1.height - cy;
  }

  function wire(t) {
    const { stage } = t.ui;
    stage.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(t, ImageKit.step(scale(t), e.deltaY < 0 ? 1 : -1), e); }, { passive: false });
    stage.addEventListener("dblclick", e => zoom(t, t.z ? 0 : 1, e));
    stage.addEventListener("keydown", e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = { "+": 1, "=": 1, "-": -1, _: -1 }[e.key];
      if (k) zoom(t, ImageKit.step(scale(t), k));
      else if (e.key === "0") zoom(t, 0);
      else if (e.key === "1") zoom(t, 1);
      else return;
      e.preventDefault();
    });
    // Middle button / Alt+drag pans a picture larger than the view (plain drag selects text: ImageText); touch scrolls natively.
    let drag = null;
    stage.addEventListener("pointerdown", e => {
      if (e.pointerType !== "mouse" || !(e.button === 1 || (!e.button && e.altKey)) || !t.ui.wrap.contains(e.target) || (stage.scrollWidth <= stage.clientWidth && stage.scrollHeight <= stage.clientHeight)) return;
      drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
      stage.setPointerCapture(e.pointerId);
      stage.classList.add("drag");
      e.preventDefault();
    });
    stage.addEventListener("pointermove", e => { if (drag) { stage.scrollLeft = drag.l - (e.clientX - drag.x); stage.scrollTop = drag.t - (e.clientY - drag.y); } });
    const end = () => { drag = null; stage.classList.remove("drag"); };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
  }

  function paint(t) {
    const { ui, doc, blob } = t;
    ui.title.textContent = "🖼 " + doc.name;
    ui.title.title = doc.name;
    ui.info.textContent = t.w ? [t.w + "×" + t.h, ImageKit.label(blob?.type), blob ? FolderFmt.size(blob.size) : ""].filter(Boolean).join(" · ") : "";
    ui.stage.title = t.mode ? T("Kéo chuột qua chữ để chọn text (tự chép vào clipboard) · Shift+kéo: chọn theo khung · chuột giữa / Alt+kéo để cuộn · Ctrl+cuộn để phóng to")
      : T("Kéo chuột tô 1 vùng: nhiều chữ ⇒ chọn text, chủ yếu là hình ⇒ cắt hình sang view bên cạnh (đều tự chép vào clipboard) · chuột giữa / Alt+kéo để cuộn · Ctrl+cuộn để phóng to");
    [[ui.fit, "Vừa khung (0 · nhấp đúp)"], [ui.one, "Cỡ thật 100% (1)"], [ui.out, "Thu nhỏ (− · Ctrl+cuộn)"], [ui.in, "Phóng to (+ · Ctrl+cuộn)"], [ui.lang, "Ngôn ngữ chữ trong ảnh"], [ui.ann, "Chú thích ảnh chụp (mũi tên, khung, đánh số bước, làm mờ, chữ)"], [ui.save, "Lưu ảnh thành file…"],
      [ui.all, "Chép toàn bộ text trong ảnh vào clipboard"], [ui.tab, "Mở toàn bộ text thành tab ở view bên cạnh"],
      [ui.rq, "Che nhanh email / số điện thoại trong ảnh (Ctrl+Z bỏ che)"], [ui.rqMenu, "Chọn loại cần che · bỏ che tất cả"], [ui.cp, "Chép ảnh vào clipboard (kèm phần đã che)"]].forEach(([b, s]) => { b.title = T(s); });
    ui.ocr.textContent = t.busy ? "■ " + T("Dừng") : "🔤 " + T("Quét text");
    ui.ocr.title = t.busy ? T("Dừng nhận dạng chữ") : t.mode ? T("Tắt chế độ chọn text (Esc)") : T("Nhận dạng chữ trong ảnh (OCR, chạy trên máy) rồi kéo chuột để chọn text như Snipping Tool");
    ui.ocr.classList.toggle("on", t.mode);
    ui.ocr.setAttribute("aria-pressed", String(t.mode));
    ui.all.textContent = "📋 " + T("Chép tất cả");
    ui.tab.textContent = "⇢ " + T("Tab text");
    ui.all.hidden = ui.tab.hidden = ui.rq.hidden = ui.rqMenu.hidden = !t.mode;
    ui.rq.textContent = "⬛ " + T("Che nhanh");
    const lang = ImageKit.lang(Prefs.get("ocrLang", ""));
    ui.lang.replaceChildren(...Object.entries(ImageKit.LANGS).map(([k, label]) => new Option(T(label), k)));
    ui.lang.value = lang;
    const ok = !!t.w && !t.err;
    for (const b of [ui.fit, ui.one, ui.out, ui.in, ui.ann, ui.cp, ui.save]) b.disabled = !ok;
    ui.ocr.disabled = !ok && !t.busy;
    ui.wrap.hidden = !ok;
    ui.note.replaceChildren();
    if (t.err) ui.note.append(el("p", "bad", t.err()));
    else if (t.ask) ui.note.append(btn("imt-ask", T("Bấm để đọc lại ảnh “{name}” từ đĩa (trình duyệt cần bạn cho phép).", { name: doc.name }), () => reread(t, true)));
    else if (!blob) ui.note.append(el("p", "", doc.handle ? T("Đang đọc ảnh…") : T("Ảnh này không còn sau khi tải lại trang (lớn hơn 20 MB) — mở lại file.")));
    if (ok) layout(t);
  }

  async function reread(t, ask) {
    const h = t.doc.handle;
    if (!h || t.blob) return;
    try {
      let perm = h.queryPermission ? await h.queryPermission({ mode: "read" }) : "granted";
      if (perm !== "granted" && ask && h.requestPermission) perm = await h.requestPermission({ mode: "read" });
      if (perm !== "granted") { t.ask = true; paint(t); return; }
      setBlob(t, await h.getFile());
    } catch (e) { t.err = () => T("Không đọc lại được “{name}”: {msg}", { name: t.doc.name, msg: e.message }); paint(t); }
  }

  async function save(t) {
    try {
      // Redacted / annotated: a new PNG, the tab keeps showing the original.
      const ann = typeof ImageAnnotate !== "undefined" && ImageAnnotate.has(t);
      if (ImageRedact.has(t) || ann) {
        const outName = ImageRedact.has(t) ? ImageRedact.redactedName(t.doc.name) : ImageAnnotate.annotatedName(t.doc.name);
        const r = await LocalFs.saveAs(outName, await ImageRedact.bake(t));
        if (r) StatusBar.msg(r.downloaded ? T("Đã tải “{name}” xuống.", { name: r.name }) : T("✔ Đã lưu ảnh “{name}”.", { name: r.name }), "good");
        return;
      }
      const r = await LocalFs.saveAs(t.doc.name, t.blob);
      if (!r) return;
      if (r.handle) { Docs.update(t.doc, { handle: r.handle }); Docs.rename(t.doc, r.name); RecentFiles.add(r.handle); }
      StatusBar.msg(r.downloaded ? T("Đã tải “{name}” xuống.", { name: r.name }) : T("✔ Đã lưu “{name}”.", { name: r.name }), "good");
    } catch (e) { StatusBar.msg(T("Không lưu được: {msg}", { msg: e.message }), "bad"); }
  }

  // The picture's text (scanned once) → a text tab in the other view.
  async function ocr(t) {
    if (!await ImageText.ensure(t)) return;
    const at = Views.where(t.doc.id), gi = Views.count > 1 ? Views.other(at >= 0 ? at : Views.focused) : Views.focused;
    try { ImageOcr.show([{ name: t.doc.name, text: ImageText.textAll(t), conf: t.scan.conf }], gi); } catch (e) { StatusBar.msg(e.message, "bad"); }
  }

  // blob: File / Blob; o: { name, handle, gi, show }. A handle already open in an image tab ⇒ that tab.
  async function open(blob, o = {}) {
    const gi = o.gi ?? Views.focused;
    if (o.handle) for (const t of tabs.values()) if (t.doc.handle && await t.doc.handle.isSameEntry(o.handle).catch(() => false)) { if (o.show === false) Views.add(t.doc, gi); else Views.open(t.doc, Views.where(t.doc.id) >= 0 ? Views.where(t.doc.id) : gi); return t.doc; }
    const t = build(Docs.create({ kind: "image", name: o.name || blob.name || "image.png", handle: o.handle || null, readOnly: true }), { blob });
    if (o.show === false) Views.add(t.doc, gi); else Views.open(t.doc, gi);
    return t.doc;
  }

  // Called by Views.refresh after FolderItems.mount: the active image tab replaces the editor of that view.
  function mount(g) {
    const t = tabs.get(g.active);
    for (const x of tabs.values()) if (x !== t && x.ui.root.parentNode === g.el) x.ui.root.hidden = true;
    if (!t) return;
    g.el.classList.add("is-folder");
    if (t.ui.root.parentNode !== g.el) g.el.append(t.ui.root);
    t.ui.root.hidden = false;
    paint(t);
    if (!t.blob && !t.ask) reread(t, false);
  }

  const active = () => tabs.get(Views.activeDoc()?.id) || null;
  // Hot exit: a file tab keeps its handle (read again on show); a pasted / dropped picture keeps its bytes up to 20 MB.
  const saved = doc => { const t = tabs.get(doc.id); return t && !doc.handle && t.blob && t.blob.size <= KEEP ? { blob: t.blob } : {}; };
  const adopt = (doc, s) => { if (!tabs.has(doc.id)) build(doc, s && typeof s === "object" ? s : {}); };

  Docs.on((type, doc) => {
    const t = tabs.get(doc.id);
    if (!t) return;
    if (type === "remove") { if (t.url) URL.revokeObjectURL(t.url); t.ui.root.remove(); tabs.delete(doc.id); }
    else if (type === "rename" && visible(t)) paint(t);
  });
  const repaint = () => tabs.forEach(t => { if (visible(t)) paint(t); });
  I18n.onChange(repaint);
  // ⚙ OCR language changed elsewhere: the bar's picker follows.
  Settings.onChange(Dom.debounce(repaint, 50));
  return { open, mount, saved, adopt, active, ocr: () => { const t = active(); if (t) ocr(t); }, scan: () => { const t = active(); if (t && !t.mode) ImageText.toggle(t); } };
})();
