// Draggable minimap overlay inside #view, kept in sync with PanZoom.
const PreviewMinimap = (() => {
  const view = $("view"), stage = $("stage");
  let on = false, dragging = false;

  const mk = (tag, cls) => Object.assign(document.createElement(tag), cls ? { className: cls } : {});
  const mm = mk("div", "pv-minimap"); mm.hidden = true;
  const svgBox = mk("div", "pv-mm-svg"), vp = mk("div", "pv-mm-vp");
  mm.append(svgBox, vp);
  view.append(mm);
  for (const ev of ["wheel", "click", "dblclick"]) mm.addEventListener(ev, e => e.stopPropagation());

  function updateViewport() {
    if (!on) return;
    const svg = currentSvg();
    if (!svg || !stage.offsetWidth || !stage.offsetHeight) { vp.hidden = true; return; }
    const mr = mm.getBoundingClientRect(), vr = view.getBoundingClientRect();
    const sw = stage.offsetWidth, sh = stage.offsetHeight;
    const fit = Math.min((mr.width - 8) / sw, (mr.height - 8) / sh);
    const ox = (mr.width - sw * fit) / 2, oy = (mr.height - sh * fit) / 2;
    const { x, y, s } = PanZoom.getState();
    const vx = (-x / s) * fit + ox, vy = (-y / s) * fit + oy;
    const vw = (vr.width / s) * fit, vh = (vr.height / s) * fit;
    vp.hidden = false;
    vp.style.left = Math.max(0, Math.min(mr.width - 6, vx)) + "px";
    vp.style.top = Math.max(0, Math.min(mr.height - 6, vy)) + "px";
    vp.style.width = Math.max(8, Math.min(mr.width, vw)) + "px";
    vp.style.height = Math.max(8, Math.min(mr.height, vh)) + "px";
  }

  function refresh() {
    if (!on) return;
    const svg = currentSvg();
    svgBox.replaceChildren();
    if (!svg) { vp.hidden = true; return; }
    const clone = svg.cloneNode(true);
    clone.removeAttribute("width"); clone.removeAttribute("height");
    clone.style.cssText = "width:100%;height:100%;display:block;pointer-events:none;";
    svgBox.append(clone);
    updateViewport();
  }

  function panTo(e) {
    const sw = stage.offsetWidth, sh = stage.offsetHeight;
    if (!sw || !sh) return;
    const mr = mm.getBoundingClientRect(), vr = view.getBoundingClientRect();
    const fit = Math.min((mr.width - 8) / sw, (mr.height - 8) / sh);
    const ox = (mr.width - sw * fit) / 2, oy = (mr.height - sh * fit) / 2;
    const sx = (e.clientX - mr.left - ox) / fit, sy = (e.clientY - mr.top - oy) / fit;
    const { s } = PanZoom.getState();
    PanZoom.setPos(vr.width / 2 - sx * s, vr.height / 2 - sy * s, s);
  }

  mm.addEventListener("pointerdown", e => { e.stopPropagation(); dragging = true; mm.setPointerCapture(e.pointerId); panTo(e); });
  mm.addEventListener("pointermove", e => { if (dragging) { e.stopPropagation(); panTo(e); } });
  mm.addEventListener("pointerup", e => { if (dragging) { e.stopPropagation(); dragging = false; } });

  function syncBtn() {
    const btn = $("btnMinimap");
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }

  $("btnMinimap").onclick = () => { on = !on; mm.hidden = !on; syncBtn(); if (on) refresh(); };
  PanZoom.onChange(updateViewport);
  syncBtn();

  return {
    refresh,
    clear() { svgBox.replaceChildren(); vp.hidden = true; },
    contains: el => mm.contains(el),
  };
})();
