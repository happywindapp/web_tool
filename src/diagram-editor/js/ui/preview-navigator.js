// Preview navigation: node search (pan & zoom to match), focus mode (isolate 1-hop neighbors), Structurizr drill-down, and editor collapse.
const PreviewNav = (() => {
  const view = $("view"), stage = $("stage");
  let focusMode = false, drillMap = {}, drillStack = [];
  let searchItems = [], searchHits = [], hitIdx = -1, downPos = null;

  const mk = (tag, cls) => Object.assign(document.createElement(tag), cls ? { className: cls } : {});
  const sBar = mk("div", "pv-search"); sBar.hidden = true;
  const sIn = mk("input"), sCnt = mk("span", "muted"), sPrev = mk("button"), sNext = mk("button"), sClose = mk("button");
  sIn.type = "text"; sPrev.type = sNext.type = sClose.type = "button";
  sPrev.textContent = "↑"; sNext.textContent = "↓"; sClose.textContent = "✕";
  sBar.append(sIn, sCnt, sPrev, sNext, sClose);
  view.append(sBar);
  for (const ev of ["pointerdown", "wheel", "click", "dblclick"]) sBar.addEventListener(ev, e => e.stopPropagation());

  function labels() {
    sIn.placeholder = T("Tìm node / bảng trên sơ đồ…");
    sPrev.title = T("Kết quả trước (Shift+Enter)");
    sNext.title = T("Kết quả tiếp (Enter)");
    sClose.title = T("Đóng (Esc)");
    const btnFocus = $("btnFocus");
    btnFocus.textContent = focusMode ? T("◎ Đang cô lập") : T("◎ Cô lập");
    btnFocus.classList.toggle("on", focusMode);
    btnFocus.setAttribute("aria-pressed", String(focusMode));
    const btnCol = $("btnCollapseCode"), hidden = $("work").classList.contains("code-hidden");
    btnCol.textContent = hidden ? "◨" : "◧";
    btnCol.title = hidden ? T("Hiện lại ô Mã") : T("Ẩn ô Mã để xem rộng hơn");
  }

  function stageBoxOf(el) {
    const sr = stage.getBoundingClientRect(), er = el.getBoundingClientRect(), sc = PanZoom.scale || 1;
    return { x: (er.left - sr.left) / sc, y: (er.top - sr.top) / sc, w: er.width / sc, h: er.height / sc };
  }

  function indexSearchables() {
    const svg = currentSvg(); searchItems = [];
    if (!svg) return;
    const seen = new Set();
    const add = (el, txt) => {
      const label = String(txt || "").replace(/\s+/g, " ").trim();
      if (!label || seen.has(el)) return;
      seen.add(el); searchItems.push({ el, label, lo: label.toLowerCase() });
    };
    const gvNodes = svg.querySelectorAll("g.node");
    if (gvNodes.length) {
      gvNodes.forEach(g => add(g, g.textContent));
      svg.querySelectorAll("g.cluster").forEach(g => { const t = g.querySelector(":scope > text"); if (t) add(g, t.textContent); });
      return;
    }
    const mmdNodes = svg.querySelectorAll("g.node, g.cluster, g.actor, g[id^='entity-'], g.classGroup");
    if (mmdNodes.length) { mmdNodes.forEach(g => add(g, g.textContent)); return; }
    svg.querySelectorAll("text, foreignObject").forEach(el => {
      if (el.localName === "text" && el.closest("foreignObject")) return;
      add(el.closest("g") || el, el.textContent);
    });
  }

  const clearSearchHit = () => currentSvg()?.querySelectorAll(".nav-hit").forEach(e => e.classList.remove("nav-hit"));

  function jumpHit(idx) {
    clearSearchHit();
    if (!searchHits.length) { sCnt.textContent = sIn.value.trim() ? T("0 khớp") : ""; return; }
    hitIdx = ((idx % searchHits.length) + searchHits.length) % searchHits.length;
    const item = searchHits[hitIdx];
    item.el.classList.add("nav-hit");
    const b = stageBoxOf(item.el);
    PanZoom.focusBox(b.x, b.y, b.w, b.h);
    sCnt.textContent = `${hitIdx + 1}/${searchHits.length}`;
  }

  function runSearch() {
    const q = sIn.value.trim().toLowerCase();
    if (!searchItems.length) indexSearchables();
    searchHits = q ? searchItems.filter(it => it.lo.includes(q)) : [];
    hitIdx = -1;
    if (searchHits.length) jumpHit(0);
    else { clearSearchHit(); sCnt.textContent = q ? T("0 khớp") : ""; }
  }

  function openSearch() { if (engine.external) return; sBar.hidden = false; indexSearchables(); sIn.focus(); sIn.select(); runSearch(); }
  function closeSearch() { sBar.hidden = true; clearSearchHit(); }

  function clearFocus() {
    const svg = currentSvg();
    if (!svg) return;
    svg.classList.remove("pv-focus-active");
    svg.querySelectorAll(".pv-focus-on").forEach(n => n.classList.remove("pv-focus-on"));
  }

  const gvTitle = g => (g.querySelector(":scope > title")?.textContent || "").trim();
  const gvKey = s => s.split(":")[0].trim();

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
    return gvTitle(gv) ? isolateGraphviz(svg, gv) : isolateMermaid(svg, gv);
  }

  const updateDrillBack = () => { $("btnDrillBack").hidden = engine.id !== "structurizr" || !drillStack.length; };

  function drillInto(uid) {
    const target = drillMap[uid];
    if (!target || engine.id !== "structurizr") return false;
    const curView = $("pickSel").value;
    if (curView && curView !== target.id) drillStack.push(curView);
    updateDrillBack();
    patchConfig({ key: "view" }, target.id);
    flash(T("Đã mở view con “{view}”.", { view: target.label }));
    return true;
  }

  function afterRender(res) {
    searchItems = []; searchHits = []; hitIdx = -1;
    clearFocus();
    drillMap = res.drillMap || {};
    const svg = currentSvg();
    if (svg) for (const uid of Object.keys(drillMap)) svg.querySelector(`#sz_${CSS.escape(uid)}`)?.classList.add("sz-drillable");
    updateDrillBack();
    if (!sBar.hidden) runSearch();
    PreviewMinimap.refresh();
  }

  function resetOnEngineSwitch() {
    drillMap = {}; drillStack = [];
    closeSearch(); clearFocus(); updateDrillBack(); PreviewMinimap.clear();
  }

  $("btnPvSearch").onclick = () => sBar.hidden ? openSearch() : closeSearch();
  sIn.oninput = runSearch; sNext.onclick = () => jumpHit(hitIdx + 1); sPrev.onclick = () => jumpHit(hitIdx - 1); sClose.onclick = closeSearch;
  sIn.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); closeSearch(); } else if (e.key === "Enter") { e.preventDefault(); jumpHit(hitIdx + (e.shiftKey ? -1 : 1)); } });

  $("btnFocus").onclick = () => {
    focusMode = !focusMode;
    if (!focusMode) clearFocus();
    else flash(T("Bấm vào 1 node/bảng trên sơ đồ (hoặc Alt+Click) để cô lập các liên kết của nó."));
    labels();
  };
  $("btnDrillBack").onclick = () => { if (drillStack.length && engine.id === "structurizr") { const prev = drillStack.pop(); updateDrillBack(); patchConfig({ key: "view" }, prev); } };
  $("btnCollapseCode").onclick = () => { $("work").classList.toggle("code-hidden"); labels(); setTimeout(() => PanZoom.center(), 40); };

  view.addEventListener("pointerdown", e => { downPos = { x: e.clientX, y: e.clientY }; }, true);
  view.addEventListener("click", e => {
    if (sBar.contains(e.target) || PreviewMinimap.contains(e.target)) return;
    if (downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
    const nodeG = document.elementsFromPoint(e.clientX, e.clientY).map(n => stage.contains(n) && n.closest?.("g.node")).find(Boolean);
    if (e.ctrlKey && nodeG && /^sz_/.test(nodeG.id) && drillInto(nodeG.id.slice(3))) { e.stopImmediatePropagation(); return; }
    if (focusMode || e.altKey) {
      if (nodeG && isolateAt(nodeG)) { e.stopImmediatePropagation(); e.preventDefault(); }
      else {
        clearFocus();
        if (focusMode && !currentSvg()?.querySelector("g.node")) flash(T("Cô lập hỗ trợ sơ đồ có cấu trúc node/cạnh (DBML, Structurizr, Graphviz, Mermaid flowchart)."), "warn");
      }
    }
  }, true);
  view.addEventListener("dblclick", e => {
    if (sBar.contains(e.target) || PreviewMinimap.contains(e.target)) return;
    const sz = document.elementsFromPoint(e.clientX, e.clientY).map(n => stage.contains(n) && n.closest?.("g.sz-drillable")).find(Boolean);
    if (sz && drillInto(sz.id.slice(3))) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { if (!sBar.hidden) closeSearch(); else clearFocus(); }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f" && !engine.external) { e.preventDefault(); openSearch(); }
  });

  I18n.onChange(labels);
  labels();
  return { afterRender, resetOnEngineSwitch, openSearch, clearFocus, labels };
})();
