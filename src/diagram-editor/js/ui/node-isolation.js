// Focus mode / node isolation: dims unrelated nodes and edges for Graphviz-backed tabs and Mermaid flowcharts,
// and offers a "redraw around this table" bar (1/2/3 hops) when isolating a DBML table.
const NodeIsolation = (() => {
  const view = $("view");
  const gvTitle = g => (g.querySelector(":scope > title")?.textContent || "").trim();
  const gvKey = s => s.split(":")[0].trim();
  let focusedTable = null;

  const bar = document.createElement("div");
  bar.className = "pv-isolate-bar";
  bar.hidden = true;
  view.append(bar);
  for (const ev of ["pointerdown", "wheel", "click", "dblclick"]) bar.addEventListener(ev, e => e.stopPropagation());

  function renderBar() {
    if (!focusedTable || engine.id !== "dbml") { bar.hidden = true; bar.replaceChildren(); return; }
    const info = focusedTable;
    const lbl = document.createElement("span");
    lbl.textContent = T("Vẽ lại quanh bảng này ({table}):", { table: info.title });
    const btns = [1, 2, 3].map(n => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.hops = String(n);
      b.textContent = T("{n} bước", { n });
      b.onclick = () => {
        clearFocus();
        fitNext = true;
        patchConfig({ key: "group" }, `near:${n}:${info.key}`);
      };
      return b;
    });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "✕";
    close.title = T("Đóng (Esc)");
    close.onclick = clearFocus;
    bar.replaceChildren(lbl, ...btns, close);
    bar.hidden = false;
  }

  function clearFocus() {
    focusedTable = null;
    bar.hidden = true;
    bar.replaceChildren();
    const svg = currentSvg();
    if (!svg) return;
    svg.classList.remove("pv-focus-active");
    svg.querySelectorAll(".pv-focus-on").forEach(n => n.classList.remove("pv-focus-on"));
  }

  function isolateGraphviz(svg, nodeG) {
    const id = gvTitle(nodeG);
    if (!id) return false;
    const keepNodes = new Set([id]), keepEdges = [];
    svg.querySelectorAll("g.edge").forEach(eg => {
      const m = /^(.+?)\s*(?:->|--)\s*(.+)$/.exec(gvTitle(eg));
      if (!m) return;
      const a = gvKey(m[1]), b = gvKey(m[2]);
      if (a === id || b === id) { keepNodes.add(a); keepNodes.add(b); keepEdges.push(eg); }
    });
    svg.classList.add("pv-focus-active");
    svg.querySelectorAll("g.node").forEach(g => { if (keepNodes.has(gvTitle(g))) g.classList.add("pv-focus-on"); });
    keepEdges.forEach(eg => eg.classList.add("pv-focus-on"));
    return true;
  }

  // Every Mermaid type names its edges differently, so an edge belongs to the two boxes its ends touch.
  function isolateMermaid(svg, nodeG) {
    const root = svg.getScreenCTM().inverse(), toRoot = el => root.multiply(el.getScreenCTM());
    const boxes = [...svg.querySelectorAll("g.node, g.cluster, g.statediagram-cluster")].map(el => {
      const b = el.getBBox(), m = toRoot(el), p = new DOMPoint(b.x, b.y).matrixTransform(m), q = new DOMPoint(b.x + b.width, b.y + b.height).matrixTransform(m);
      return { el, x1: p.x, y1: p.y, x2: q.x, y2: q.y, frame: !el.classList.contains("node") };
    });
    // Outside distance for nodes; distance to the border for clusters, which also contain other ends.
    const dist = (b, p) => {
      const dx = Math.max(b.x1 - p.x, 0, p.x - b.x2), dy = Math.max(b.y1 - p.y, 0, p.y - b.y2);
      return dx || dy || !b.frame ? Math.hypot(dx, dy) : Math.min(p.x - b.x1, b.x2 - p.x, p.y - b.y1, b.y2 - p.y);
    };
    const touched = p => boxes.reduce((best, b) => { const d = dist(b, p); return d < best.d ? { el: b.el, d } : best; }, { el: null, d: Infinity }).el;
    const keep = new Set([nodeG]);
    svg.querySelectorAll("[data-edge]").forEach(edge => {
      const path = edge.localName === "path" ? edge : edge.querySelector("path");
      if (!path) return;
      const m = toRoot(path), ends = [0, path.getTotalLength()].map(l => touched(path.getPointAtLength(l).matrixTransform(m)));
      if (!ends.includes(nodeG)) return;
      ends.forEach(el => el && keep.add(el));
      keep.add(edge);
      svg.querySelectorAll(`g.edgeLabel [data-id="${CSS.escape(edge.dataset.id || "")}"]`).forEach(l => keep.add(l.closest("g.edgeLabel")));
    });
    svg.classList.add("pv-focus-active");
    keep.forEach(el => el.classList.add("pv-focus-on"));
    return true;
  }

  function isolateAt(target) {
    const svg = currentSvg(), gv = target.closest?.("g.node");
    if (!svg || !gv) return false;
    clearFocus();
    const title = gvTitle(gv);
    const ok = title ? isolateGraphviz(svg, gv) : isolateMermaid(svg, gv);
    if (ok && engine.id === "dbml" && title) {
      focusedTable = DbmlEngine.tableAt(title);
      renderBar();
    }
    return ok;
  }

  I18n.onChange(() => { if (!bar.hidden) renderBar(); });
  return { clearFocus, isolateAt, gvTitle };
})();
