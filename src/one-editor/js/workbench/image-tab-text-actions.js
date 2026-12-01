// Image tab "Quét text" (like Snipping Tool's Text actions): the picture is read once (ImageOcr.scan, lazy bundle), it dims and every word is outlined; dragging selects words in reading order
// (a box — Shift+drag, or any drag before the scan — selects its words when text covers ≥ the ⚙ threshold (default 40%) of it, else cuts that part of the picture into the other view + clipboard),
// the selection lights up and goes to the clipboard; Ctrl+C / right-click copy again and say so; Esc clears, then leaves.
const ImageText = (() => {
  const el = cls => { const e = document.createElement("div"); e.className = cls; return e; };
  const pct = (v, of) => (v / of) * 100 + "%";
  const place = (e, r, t) => Object.assign(e.style, { left: pct(r.x, t.w), top: pct(r.y, t.h), width: pct(r.w, t.w), height: pct(r.h, t.h) });
  const toImg = (t, e) => { const r = t.ui.wrap.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * t.w, y: ((e.clientY - r.top) / r.height) * t.h }; };
  const oneLine = s => { const x = s.replace(/\s+/g, " ").trim(); return x.length > 60 ? x.slice(0, 59) + "…" : x; };
  const count = s => I18n.num(s.length);
  const textMin = () => ImageKit.textMin(Prefs.get("ocrTextMin", 40)) / 100;

  // New picture / language: the scan is redone on the next use.
  function reset(t) {
    Object.assign(t, { scan: null, mode: false, sel: null });
    t.ui.layer.replaceChildren();
    t.ui.wrap.classList.remove("scan");
  }
  function mark(t, idx) {
    const on = new Set(idx);
    for (const m of t.ui.layer.children) m.classList.toggle("on", on.has(+m.dataset.i));
  }
  function setMode(t, on) {
    t.mode = on;
    t.ui.wrap.classList.toggle("scan", on);
    if (!on) { t.sel = null; mark(t, []); }
    t.repaint();
  }

  // → true when the words of the picture (current language) are there.
  async function ensure(t) {
    const lang = ImageKit.lang(t.ui.lang.value), blob = t.blob;
    if (t.scan?.lang === lang) return true;
    if (!blob || t.busy) return false;
    t.busy = true;
    t.repaint();
    try {
      await PowerTools.load();
      const r = await ImageOcr.scan(blob, t.doc.name, lang);
      if (!r || t.blob !== blob) return false;
      t.scan = { lang, ...r };
      t.ui.layer.replaceChildren(...r.words.map((w, i) => { const m = el("imt-w"); m.dataset.i = i; place(m, w, t); return m; }));
      return true;
    } catch (e) { StatusBar.msg(e.message, e.stopped ? "warn" : "bad"); return false; }
    finally { t.busy = false; if (Docs.get(t.doc.id)) t.repaint(); }
  }

  // 🔤 Quét text: on (scan once) / off; while scanning it stops.
  async function toggle(t) {
    if (t.busy) { if (typeof ImageOcr !== "undefined") ImageOcr.stop(); return; }
    if (t.mode) { setMode(t, false); return; }
    if (!await ensure(t)) return;
    if (!t.scan.words.length) { StatusBar.msg(T("Không tìm thấy chữ trong ảnh."), "warn"); return; }
    setMode(t, true);
    t.ui.stage.focus({ preventScroll: true });
    StatusBar.msg(T("Đã quét {n} chữ — kéo chuột để chọn text (tự chép vào clipboard), Shift+kéo chọn theo khung, 📋 chép tất cả.", { n: I18n.num(t.scan.words.length) }), "good");
  }

  async function copy(t, text, what) {
    const keep = t.ui.root.contains(document.activeElement), ok = await Dom.copy(text);
    if (keep) t.ui.stage.focus({ preventScroll: true });
    StatusBar.msg(ok ? T("✔ Đã chép {what} vào clipboard ({n} ký tự): {text}", { what, n: count(text), text: oneLine(text) }) : T("Chưa chép được — nhấn Ctrl+C để chép vào clipboard."), ok ? "good" : "warn");
  }
  function select(t, idx) {
    mark(t, idx);
    const text = OcrPlan.join(t.scan.words, idx, ImageRedact.show(t));
    t.sel = text ? { idx, text } : null;
    if (text) copy(t, text, T("text đã chọn"));
  }
  const deselect = t => { t.sel = null; mark(t, []); };
  // Whole text of a scanned picture; covered words become ███ once something is redacted.
  const textAll = t => (ImageRedact.has(t) ? OcrPlan.join(t.scan.words, t.scan.words.map((_, i) => i), ImageRedact.show(t)) : t.scan.text);
  const copyAll = async t => { if (await ensure(t)) { const s = textAll(t); if (s) copy(t, s, T("toàn bộ text")); else StatusBar.msg(T("Không tìm thấy chữ trong ảnh."), "warn"); } };

  // Cut region r (image px, with redactions) → a new image tab in the other view + the clipboard.
  async function crop(t, r) {
    try {
      const png = await ImageRedact.bake(t, r), name = T("{name} (cắt {w}×{h}).png", { name: t.doc.name.replace(/\.[^./\\]+$/, ""), w: r.w, h: r.h });
      const at = Views.where(t.doc.id), gi = Views.count > 1 ? Views.other(at >= 0 ? at : Views.focused) : Views.focused;
      await ImageTab.open(new File([png], name, { type: "image/png" }), { gi });
      PhoneLayout.show(gi + 1);
      const copied = await ImageRedact.clip(png);
      StatusBar.msg((copied ? T("✂ Vùng chọn chủ yếu là hình — đã cắt {w}×{h} px sang View {v} và chép vào clipboard.", { w: r.w, h: r.h, v: gi + 1 }) : T("✂ Đã cắt {w}×{h} px sang View {v}.", { w: r.w, h: r.h, v: gi + 1 })), copied ? "good" : "warn");
    } catch (e) { StatusBar.msg(T("Không cắt được hình: {msg}", { msg: e.message }), "bad"); }
  }

  function wire(t) {
    const { wrap, stage } = t.ui;
    let drag = null;
    wrap.addEventListener("pointerdown", e => {
      if (e.pointerType !== "mouse" || e.button || e.altKey || !t.w || t.err) return;
      e.preventDefault();
      stage.focus({ preventScroll: true });
      const rect = e.shiftKey || !t.mode;
      drag = { a: toImg(t, e), x: e.clientX, y: e.clientY, rect, box: rect ? el("imt-sel") : null };
      if (drag.box) { wrap.append(drag.box); place(drag.box, { ...drag.a, w: 0, h: 0 }, t); }
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener("pointermove", e => {
      if (!drag) return;
      const b = toImg(t, e);
      if (drag.box) place(drag.box, { x: Math.min(drag.a.x, b.x), y: Math.min(drag.a.y, b.y), w: Math.abs(b.x - drag.a.x), h: Math.abs(b.y - drag.a.y) }, t);
      else if (t.mode) mark(t, OcrPlan.pick(t.scan.words, drag.a, b));
    });
    const end = async e => {
      if (!drag) return;
      const d = drag, b = toImg(t, e), tiny = Math.abs(e.clientX - d.x) < 5 && Math.abs(e.clientY - d.y) < 5;
      drag = null;
      if (tiny || e.type === "pointercancel") { d.box?.remove(); if (t.mode) { t.sel = null; mark(t, []); } return; }
      if (d.box) d.box.classList.add("busy");
      const ok = t.mode || await ensure(t);
      d.box?.remove();
      if (!ok) return;
      if (d.rect) {
        // A box: mostly text ⇒ select its words, mostly picture ⇒ cut it out.
        const x0 = Math.max(0, Math.floor(Math.min(d.a.x, b.x))), y0 = Math.max(0, Math.floor(Math.min(d.a.y, b.y)));
        const r = { x: x0, y: y0, w: Math.min(t.w, Math.ceil(Math.max(d.a.x, b.x))) - x0, h: Math.min(t.h, Math.ceil(Math.max(d.a.y, b.y))) - y0 };
        if (r.w < 2 || r.h < 2) return;
        if (OcrPlan.textShare(t.scan.words, r) < textMin()) { crop(t, r); return; }
        if (!t.mode) setMode(t, true);
      }
      select(t, OcrPlan.pick(t.scan.words, d.a, b, d.rect));
    };
    wrap.addEventListener("pointerup", end);
    wrap.addEventListener("pointercancel", end);
    wrap.addEventListener("contextmenu", e => {
      if (!t.mode || ExplorerMenu.wantsNative(e)) return;
      e.preventDefault();
      const E = TabMenu.entry;
      const sel = t.sel ? [E(T("Chép text đã chọn"), "Ctrl+C", () => copy(t, t.sel.text, T("text đã chọn"))), E("⬛ " + T("Che text đã chọn"), "", () => ImageRedact.selected(t))] : [];
      TabMenu.show([...sel, E(T("Chép toàn bộ text"), "", () => copyAll(t)), E(T("Mở text thành tab"), "", () => t.toTab()), ...(ImageRedact.has(t) ? [E(T("Bỏ lần che gần nhất"), "Ctrl+Z", () => ImageRedact.undo(t))] : [])], e.clientX, e.clientY);
    });
    stage.addEventListener("keydown", e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") { if (ImageRedact.undo(t)) e.preventDefault(); return; }
      if (e.key !== "Escape" || !t.mode) return;
      if (t.sel) deselect(t); else setMode(t, false);
      e.preventDefault();
    });
  }

  // Ctrl+C (or Copy) while the image tab has the focus: the selected words.
  function onCopy(e) {
    const t = ImageTab.active(), a = document.activeElement;
    if (!t?.sel?.text || !(a === document.body || t.ui.root.contains(a))) return;
    e.clipboardData.setData("text/plain", t.sel.text);
    e.preventDefault();
    StatusBar.msg(T("✔ Text đã chọn đã được chép vào clipboard ({n} ký tự).", { n: count(t.sel.text) }), "good");
  }

  const init = () => document.addEventListener("copy", onCopy, true);
  return { wire, reset, ensure, toggle, copyAll, deselect, textAll, init };
})();
