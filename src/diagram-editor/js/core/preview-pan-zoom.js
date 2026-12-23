// Diagram Editor's single preview: PanZoomCtl on #view/#stage plus the zoom buttons and preview keyboard shortcuts.
const PanZoom = (() => {
  const pz = PanZoomCtl.attach($("view"), $("stage"), s => { $("zPct").textContent = Math.round(s * 100) + "%"; });
  $("zIn").onclick = () => pz.zoom(1.25); $("zOut").onclick = () => pz.zoom(0.8);
  $("zPct").onclick = () => pz.center(1); $("zFit").onclick = () => pz.center();
  $("view").addEventListener("keydown", e => {
    if (e.target.closest("input,textarea,select") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); pz.zoom(1.25); }
    else if (e.key === "-") { e.preventDefault(); pz.zoom(0.8); }
    else if (e.key === "0") { e.preventDefault(); pz.center(); }
    else if (e.key === "1") { e.preventDefault(); pz.center(1); }
  });
  return { center: pz.center, zoom: pz.zoom, setPos: pz.setPos, focusBox: pz.focusBox, onChange: pz.onChange, getState: pz.getState, get scale() { return pz.scale; } };
})();
