// Pan (drag) + zoom (wheel around cursor, two-finger pinch) of one stage inside its view; the transform lives on the stage only, never on body/html.
const PanZoomCtl = {
  attach(view, stage, onScale = () => {}) {
    const touches = new Map(), listeners = [];
    let s = 1, x = 0, y = 0, drag = null, pinch = null;
    const apply = () => {
      stage.style.transform = `translate(${x}px,${y}px) scale(${s})`;
      onScale(s);
      for (const fn of listeners) fn({ x, y, s });
    };
    function zoomAt(f, cx, cy) { const n = Math.min(20, Math.max(0.05, s * f)); x = cx - (cx - x) * n / s; y = cy - (cy - y) * n / s; s = n; apply(); }
    // false while the view or the stage has no size yet (hidden tab, nothing drawn).
    function center(scale) {
      const r = view.getBoundingClientRect(), w = stage.offsetWidth, h = stage.offsetHeight;
      if (!w || !h || !r.width || !r.height) return false;
      s = Math.max(0.05, scale ?? Math.min((r.width - 32) / w, (r.height - 32) / h));
      x = (r.width - w * s) / 2; y = Math.max(16, (r.height - h * s) / 2); apply();
      return true;
    }
    function setPos(nx, ny, ns = s) { s = Math.min(20, Math.max(0.05, ns)); x = nx; y = ny; apply(); }
    function focusBox(bx, by, bw, bh) {
      const r = view.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const fitS = Math.min((r.width * 0.65) / Math.max(bw, 40), (r.height * 0.65) / Math.max(bh, 40));
      const ns = Math.min(2.5, Math.max(0.6, fitS));
      setPos(r.width / 2 - (bx + bw / 2) * ns, r.height / 2 - (by + bh / 2) * ns, ns);
    }
    const mid = f => { const r = view.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2); };
    view.addEventListener("wheel", e => { e.preventDefault(); const r = view.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const spread = () => { const [a, b] = touches.values(), r = view.getBoundingClientRect(); return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top }; };
    const seat = () => { const [t] = touches.values(); drag = t && { dx: t.x - x, dy: t.y - y }; pinch = touches.size === 2 ? spread() : null; };
    view.addEventListener("pointerdown", e => { if (e.button) return; touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); seat(); view.setPointerCapture(e.pointerId); view.classList.add("grab"); });
    view.addEventListener("pointermove", e => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) { const p = spread(); x += p.cx - pinch.cx; y += p.cy - pinch.cy; zoomAt(p.d / pinch.d, p.cx, p.cy); pinch = p; }
      else if (drag && touches.size === 1) { x = e.clientX - drag.dx; y = e.clientY - drag.dy; apply(); }
    });
    const stop = e => { touches.delete(e.pointerId); seat(); if (!touches.size) view.classList.remove("grab"); };
    view.addEventListener("pointerup", stop); view.addEventListener("pointercancel", stop);
    const onChange = fn => { listeners.push(fn); };
    const getState = () => ({ x, y, s });
    return { center, zoom: mid, setPos, focusBox, onChange, getState, get scale() { return s; } };
  },
};
