// Vẽ Timeline và Swimlane cho tab "Trục & Mô hình" của 11 trang Study Flowchart.
const FlowchartModelsTimeSwim = (() => {
  const { PALETTE, $, el, svgEl, wrapSvgLines, addSvgText, renderInspector, applyZoom, enableDragPan } = FlowchartSvg;

  function renderTimeline(ctx, m) {
    const { state } = ctx, items = m.items, selId = state.mdSel || items[0].id;
    const padX = 148, stepX = 200;
    const W = Math.max(1100, padX * 2 + (items.length - 1) * stepX);
    const H = 450, spineY = 225, cw = 246, ch = 104;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;

    svg.append(svgEl("line", { x1: 36, y1: spineY, x2: W - 44, y2: spineY, stroke: "var(--acc)", "stroke-width": 4.5, "stroke-linecap": "round" }));
    svg.append(svgEl("polygon", { points: `${W - 32},${spineY} ${W - 50},${spineY - 9} ${W - 50},${spineY + 9}`, fill: "var(--acc)" }));

    let active = items[0];
    items.forEach((it, idx) => {
      const cx = padX + idx * stepX, top = idx % 2 === 0;
      const pal = PALETTE[it.color % PALETTE.length], sel = selId === it.id;
      if (sel) active = it;
      const cardY = top ? 24 : H - 24 - ch;
      svg.append(svgEl("line", {
        x1: cx, y1: top ? spineY - 18 : spineY + 18, x2: cx, y2: top ? cardY + ch : cardY,
        stroke: pal.stroke, "stroke-width": sel ? 3 : 2, "stroke-dasharray": "4 3"
      }));

      const g = svgEl("g", { class: "s-node" + (sel ? " selected" : "") });
      g.append(svgEl("rect", { x: cx - cw / 2, y: cardY, width: cw, height: ch, rx: 12, fill: pal.fill, stroke: pal.stroke, "stroke-width": sel ? 3 : 2 }));
      addSvgText(g, cx, cardY + 34, wrapSvgLines(it.title, 26), { size: 13.5, weight: 700, lh: 17 });
      addSvgText(g, cx, cardY + 76, wrapSvgLines(it.sub, 30), { size: 11.8, weight: 500, fill: "var(--muted)", lh: 15 });
      g.onclick = () => { state.mdSel = it.id; ctx.renderModels(); };
      svg.append(g);

      const pw = Math.min(176, Math.max(94, it.time.length * 8.2 + 24));
      const pg = svgEl("g", { class: "s-node" + (sel ? " selected" : "") });
      pg.append(svgEl("rect", {
        x: cx - pw / 2, y: spineY - 17, width: pw, height: 34, rx: 17,
        fill: sel ? "#164e63" : "var(--panel)", stroke: sel ? "#67d5ea" : pal.stroke, "stroke-width": sel ? 2.6 : 2
      }));
      addSvgText(pg, cx, spineY, it.time, { size: 12.6, weight: 700, fill: sel ? "#ecfeff" : pal.stroke });
      pg.onclick = () => { state.mdSel = it.id; ctx.renderModels(); };
      svg.append(pg);
    });

    $("stage-md").replaceChildren(svg);
    enableDragPan($("stage-md"));
    applyZoom(state, "md");
    renderInspector("insp-md", {
      title: active.time + " — " + active.title, badge: "Mốc thời hạn",
      desc: active.desc, points: active.points, trap: active.trap, formula: active.formula
    });
  }

  function renderSwimlane(ctx, m) {
    const { state } = ctx, lanes = m.lanes, steps = m.steps, edges = m.edges || [];
    const selId = state.mdSel || steps[0].id;
    const headW = 184, colW = 228, colGap = 32, laneH = 128, pad = 16;
    const maxCol = Math.max(...steps.map(s => s.col));
    const W = headW + (maxCol + 1) * colW + maxCol * colGap + pad * 2 + 16;
    const H = lanes.length * laneH + pad * 2;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;

    const defs = svgEl("defs");
    const mk = svgEl("marker", { id: "arr-md", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" });
    mk.append(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "var(--acc)" }));
    defs.append(mk);
    svg.append(defs);

    lanes.forEach((ln, li) => {
      const y = pad + li * laneH, pal = PALETTE[ln.color % PALETTE.length];
      svg.append(svgEl("rect", { x: pad, y, width: W - pad * 2, height: laneH, fill: li % 2 === 0 ? "var(--panel)" : "var(--soft)", stroke: "var(--line)", "stroke-width": 1 }));
      svg.append(svgEl("rect", { x: pad, y, width: headW - 8, height: laneH, fill: pal.fill, stroke: pal.stroke, "stroke-width": 1.6 }));
      svg.append(svgEl("rect", { x: pad, y, width: 6, height: laneH, fill: pal.stroke }));
      addSvgText(svg, pad + (headW - 8) / 2 + 3, y + laneH / 2, wrapSvgLines(ln.name, 18), { size: 13.5, weight: 700, fill: "var(--ink)", lh: 18 });
    });

    const bw = 208, bh = 88, pos = new Map();
    steps.forEach(s => {
      const x = pad + headW + 12 + s.col * (colW + colGap) + (colW - bw) / 2;
      const y = pad + s.lane * laneH + (laneH - bh) / 2;
      pos.set(s.id, { x, y, w: bw, h: bh, s });
    });

    const gEdges = svgEl("g"), gNodes = svgEl("g");
    svg.append(gEdges, gNodes);
    edges.forEach(e => {
      const a = pos.get(e.from), b = pos.get(e.to);
      if (!a || !b) return;
      let d, lx, ly;
      if (a.s.lane === b.s.lane) {
        const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
        d = `M ${x1} ${y1} L ${x2} ${y2}`; lx = (x1 + x2) / 2; ly = y1 - 12;
      } else if (a.s.col === b.s.col) {
        const down = b.y > a.y, x1 = a.x + a.w / 2, y1 = down ? a.y + a.h : a.y, y2 = down ? b.y : b.y + b.h;
        d = `M ${x1} ${y1} L ${x1} ${y2}`; lx = x1; ly = (y1 + y2) / 2;
      } else {
        const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, midX = (x1 + x2) / 2;
        d = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`; lx = midX; ly = (y1 + y2) / 2;
      }
      gEdges.append(svgEl("path", { d, fill: "none", stroke: "var(--acc)", "stroke-width": 2.2, "marker-end": "url(#arr-md)" }));
      if (e.label) {
        const lw = Math.min(138, e.label.length * 6.5 + 14);
        gEdges.append(svgEl("rect", { x: lx - lw / 2, y: ly - 10, width: lw, height: 20, rx: 6, fill: "var(--panel)", stroke: "var(--acc-line)", "stroke-width": 1 }));
        addSvgText(gEdges, lx, ly, e.label, { size: 10.8, weight: 700, fill: "var(--acc-text)" });
      }
    });

    let active = steps[0];
    steps.forEach(s => {
      const p = pos.get(s.id), pal = PALETTE[lanes[s.lane].color % PALETTE.length], sel = selId === s.id;
      if (sel) active = s;
      const g = svgEl("g", { class: "s-node" + (sel ? " selected" : "") });
      g.append(svgEl("rect", { x: p.x, y: p.y, width: p.w, height: p.h, rx: 11, fill: pal.fill, stroke: pal.stroke, "stroke-width": sel ? 3 : 2 }));
      g.append(svgEl("circle", { cx: p.x + 16, cy: p.y + 16, r: 11, fill: pal.stroke }));
      addSvgText(g, p.x + 16, p.y + 16, String(s.num), { size: 11.5, weight: 700, fill: "#fff" });
      addSvgText(g, p.x + p.w / 2 + 6, p.y + 34, wrapSvgLines(s.title, 22), { size: 13, weight: 700, lh: 16 });
      if (s.sub) addSvgText(g, p.x + p.w / 2, p.y + 70, wrapSvgLines(s.sub, 27), { size: 11.2, weight: 500, fill: "var(--muted)", lh: 14 });
      g.onclick = () => { state.mdSel = s.id; ctx.renderModels(); };
      gNodes.append(g);
    });

    $("stage-md").replaceChildren(svg);
    enableDragPan($("stage-md"));
    applyZoom(state, "md");
    renderInspector("insp-md", {
      title: `Bước ${active.num}: ${active.title}`, badge: lanes[active.lane].name.replace(/\n/g, " "),
      desc: active.desc, points: active.points, trap: active.trap, formula: active.formula
    });
  }

  function autoFitModel(ctx) {
    const { state, MODELS } = ctx;
    const m = MODELS.find(x => x.id === state.mdId) || MODELS[0], st = $("stage-md"), svg = st.querySelector("svg");
    if (state.mdAutoFit) { state.mdAutoFit = false; if (state.zoom.md === "fit") { state.zoom.md = 1; applyZoom(state, "md"); } }
    if (m.type !== "formula" || state.zoom.md !== 1 || !svg) return;
    const w = Number(svg.dataset.w), room = st.clientWidth - 28;
    if (w > room && w <= room * 1.4) { state.zoom.md = "fit"; state.mdAutoFit = true; applyZoom(state, "md"); }
  }

  function renderModelsTabs(ctx) {
    const { state, MODELS } = ctx;
    $("md-tabs").replaceChildren(...MODELS.map(m => {
      const b = el("button", m.id === state.mdId ? "on" : "", m.label);
      b.onclick = () => {
        state.mdId = m.id; state.mdSel = null; state.mdShock = null;
        renderModelsTabs(ctx); renderModels(ctx); autoFitModel(ctx);
      };
      return b;
    }));
  }

  function renderModels(ctx) {
    const { state, MODELS } = ctx;
    const m = MODELS.find(x => x.id === state.mdId) || MODELS[0];
    $("md-heading").textContent = m.title;
    $("md-hint").textContent = m.hint || "Bấm vào từng phần tử trên sơ đồ để xem chi tiết";
    const subbar = $("md-subbar");
    subbar.replaceChildren();
    subbar.hidden = true;
    if (m.type === "timeline") renderTimeline(ctx, m);
    else if (m.type === "swimlane") renderSwimlane(ctx, m);
    else if (m.type === "payoff") FlowchartModelsPayoffFormula.renderPayoff(ctx, m, subbar);
    else if (m.type === "formula") FlowchartModelsPayoffFormula.renderFormulaMap(ctx, m, subbar);
  }

  return { renderTimeline, renderSwimlane, autoFitModel, renderModelsTabs, renderModels };
})();
