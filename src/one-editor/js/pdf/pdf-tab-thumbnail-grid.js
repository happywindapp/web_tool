// 📕 PDF tab page grid: thumbnails drawn lazily (on screen, 2 at a time) and cached as webp per source page; click / Shift / Ctrl select, pointer drag reorders (touch: long-press first).
const PdfGrid = (() => {
  const W = 150, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const VIEWBOX = typeof CSS !== "undefined" && CSS.supports?.("object-view-box", "inset(1%)");
  let running = 0;
  const queue = [];

  // Thumbnail of source page → blob URL (cached per tab; the extra rotation is a CSS transform).
  function thumb(t, s, i) {
    const id = s + ":" + i;
    let c = t.thumbs.get(id);
    if (!c) {
      c = { url: "", wait: new Promise(ok => queue.push({ t, s, i, ok })) };
      t.thumbs.set(id, c);
      pump();
    }
    return c;
  }
  function pump() {
    while (running < 2 && queue.length) {
      const job = queue.shift(), src = job.t.srcs[job.s];
      if (!src) { job.ok(""); continue; }
      running++;
      const cv = document.createElement("canvas");
      PdfEngine.draw(src.pdf, job.i, cv, W)
        .then(() => new Promise(ok => cv.toBlob(b => ok(b ? URL.createObjectURL(b) : ""), "image/webp", 0.8)))
        .catch(e => { console.warn("One Editor PDF thumbnail:", e); return ""; })
        .then(url => { const c = job.t.thumbs.get(job.s + ":" + job.i); if (c) c.url = url; else if (url) URL.revokeObjectURL(url); job.ok(url); })
        .finally(() => { running--; pump(); });
    }
  }
  function clear(t) {
    for (const c of t.thumbs.values()) if (c.url) URL.revokeObjectURL(c.url);
    t.thumbs.clear();
    for (let k = queue.length - 1; k >= 0; k--) if (queue[k].t === t) { queue[k].ok(""); queue.splice(k, 1); }
  }

  // A source page drawn again (form values changed): its thumbnail is redrawn on the next paint.
  function forget(t, s, i) {
    const c = t.thumbs.get(s + ":" + i);
    if (c?.url) URL.revokeObjectURL(c.url);
    t.thumbs.delete(s + ":" + i);
    t.drawn = null;
  }

  function cell(t, p, n) {
    const c = el("div", "pdt-cell"), box = el("div", "pdt-thumb"), num = el("span", "pdt-num", String(n));
    c.dataset.k = p.k;
    c.tabIndex = -1;
    c.classList.toggle("on", t.sel.has(p.k));
    c.setAttribute("aria-selected", String(t.sel.has(p.k)));
    if (p.s < 0) {
      const b = el("div", "pdt-blank");
      b.style.aspectRatio = p.w + " / " + p.h;
      box.append(b);
    } else {
      const img = el("img");
      img.alt = "";
      img.draggable = false;
      // object-view-box: the crop becomes the picture's own size (Chromium); elsewhere clip-path hides the rest.
      if (p.c) img.style[VIEWBOX ? "objectViewBox" : "clipPath"] = PdfGeom.inset(p.c);
      box.append(img);
      if (p.o?.length) PdfMarks.thumb(t, p, img);
      const show = url => { if (url) img.src = url; else box.classList.add("bad"); };
      c.load = () => { c.load = null; const th = thumb(t, p.s, p.i); if (th.url) show(th.url); else th.wait.then(show); };
      if (t.srcs.length > 1 && p.s > 0) c.append(el("span", "pdt-src", "＋" + p.s));
    }
    if (p.r) box.style.transform = "rotate(" + p.r + "deg)";
    c.append(box, num);
    return c;
  }

  function render(t) {
    const body = t.ui.body, keep = body.scrollTop;
    // Only the selection changed: restyle the cells instead of rebuilding (1000-page files).
    if (t.drawn === t.pages && body.children.length === t.pages.length) {
      for (const c of body.children) { const on = t.sel.has(c.dataset.k); c.classList.toggle("on", on); c.setAttribute("aria-selected", String(on)); }
      return;
    }
    t.drawn = t.pages;
    const had = body.contains(document.activeElement);
    t.io?.disconnect();
    t.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.target.load) e.target.load(); }), { root: body, rootMargin: "300px" });
    const cells = t.pages.map((p, k) => cell(t, p, k + 1));
    body.replaceChildren(...cells);
    cells.forEach(c => { if (c.load) t.io.observe(c); });
    body.scrollTop = keep;
    if (had) body.focus({ preventScroll: true });
  }

  function choose(t, k, e) {
    const keys = t.pages.map(p => p.k);
    if (e.shiftKey && t.anchor && keys.includes(t.anchor)) {
      const [a, b] = [keys.indexOf(t.anchor), keys.indexOf(k)].sort((x, y) => x - y);
      if (!(e.ctrlKey || e.metaKey)) t.sel.clear();
      keys.slice(a, b + 1).forEach(x => t.sel.add(x));
    } else if (e.ctrlKey || e.metaKey) { if (!t.sel.delete(k)) t.sel.add(k); t.anchor = k; }
    else { t.sel = new Set([k]); t.anchor = k; }
    t.cur = k;
    PdfView.paint(t);
  }

  // Index the drop lands before, from the pointer position among the cells.
  function dropAt(t, x, y) {
    const cells = [...t.ui.body.children];
    for (let k = 0; k < cells.length; k++) {
      const r = cells[k].getBoundingClientRect();
      if (y < r.top) return k;
      if (y <= r.bottom && x < r.left + r.width / 2) return k;
    }
    return cells.length;
  }

  function wire(t) {
    const body = t.ui.body;
    body.tabIndex = 0;
    let press = null, drag = null;
    const mark = el("div", "pdt-mark");
    const stop = () => { clearTimeout(press?.timer); press = null; if (drag) { drag = null; mark.remove(); body.classList.remove("drag"); } };
    body.addEventListener("pointerdown", e => {
      if (t.mode !== "grid" || e.button || e.offsetX > body.clientWidth || e.offsetY > body.clientHeight) return;
      const c = e.target.closest(".pdt-cell");
      if (!c) { if (!e.shiftKey && !e.ctrlKey && !e.metaKey && t.sel.size) { t.sel.clear(); PdfView.paint(t); } return; }
      press = { c, k: c.dataset.k, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType !== "mouse", long: false };
      if (press.touch) press.timer = setTimeout(() => { if (press) { press.long = true; navigator.vibrate?.(20); } }, 350);
    });
    body.addEventListener("pointermove", e => {
      if (!press || e.pointerId !== press.id) return;
      if (!drag) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
        if (press.touch && !press.long) { clearTimeout(press.timer); press = null; return; }
        if (!t.sel.has(press.k)) { t.sel = new Set([press.k]); t.anchor = press.k; PdfView.paint(t); }
        drag = { to: -1 };
        body.setPointerCapture(e.pointerId);
        body.classList.add("drag");
      }
      e.preventDefault();
      const to = dropAt(t, e.clientX, e.clientY), cells = body.children;
      if (to === drag.to) return;
      drag.to = to;
      const ref = cells[Math.min(to, cells.length - 1)], r = ref.getBoundingClientRect(), br = body.getBoundingClientRect();
      Object.assign(mark.style, { left: (to < cells.length ? r.left : r.right) - br.left + body.scrollLeft - 3 + "px", top: r.top - br.top + body.scrollTop + "px", height: r.height + "px" });
      if (mark.parentNode !== body) body.append(mark);
    });
    body.addEventListener("pointerup", e => {
      if (!press || e.pointerId !== press.id) return;
      const p = press, d = drag;
      stop();
      if (d && d.to >= 0) PdfEdit.apply(t, PdfModel.move(t.pages, t.sel, d.to));
      else if (!d) choose(t, p.k, e);
    });
    body.addEventListener("pointercancel", stop);
    body.addEventListener("touchmove", e => { if (drag || press?.long) e.preventDefault(); }, { passive: false });
    body.addEventListener("contextmenu", e => { if (press?.long || drag) e.preventDefault(); });
    body.addEventListener("dblclick", e => { const c = e.target.closest(".pdt-cell"); if (c && t.mode === "grid") PdfView.setMode(t, "page", c.dataset.k); });
  }

  return { render, wire, clear, thumb, forget };
})();
