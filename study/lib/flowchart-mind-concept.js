// Vẽ Mind Map và Concept Map cho 11 trang Study Flowchart.
const FlowchartMindConcept = (() => {
  const { PALETTE, $, el, svgEl, addSvgText, renderInspector, applyZoom, enableDragPan, anchorPoint } = FlowchartSvg;

  function renderMindMap(ctx) {
    const { state, MINDMAP, CORNELL } = ctx;
    const leftBranches = MINDMAP.branches.filter(b => b.side === "L");
    const rightBranches = MINDMAP.branches.filter(b => b.side === "R");
    const nodeH = 44, subGap = 10, branchGap = 24;

    const measureSide = branches => {
      let total = 0;
      const blocks = branches.map(b => {
        const open = state.mmExpanded.has(b.id), subs = open ? b.children : [];
        const h = Math.max(54, subs.length ? subs.length * nodeH + (subs.length - 1) * subGap : 54);
        const block = { b, open, subs, y: total, h };
        total += h + branchGap;
        return block;
      });
      return { blocks, total: Math.max(440, total - branchGap) };
    };

    const L = measureSide(leftBranches), R = measureSide(rightBranches);
    const padY = 30, H = Math.max(L.total, R.total) + padY * 2, W = 1640, cx = W / 2, cy = H / 2;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;
    const gEdges = svgEl("g"), gNodes = svgEl("g");
    svg.append(gEdges, gNodes);

    let activeItem = MINDMAP;

    const drawSide = (sideData, dir) => {
      const startY = (H - sideData.total) / 2, bW = 344, bH = 46, cW = 316, cH = 38;
      const bx = dir < 0 ? cx - 108 - bW : cx + 108;
      const cxSub = dir < 0 ? bx - 40 - cW : bx + bW + 40;

      sideData.blocks.forEach(blk => {
        const b = blk.b, pal = PALETTE[(b.color ?? 0) % PALETTE.length];
        const by = startY + blk.y + blk.h / 2, p1x = cx + dir * 88, p2x = dir < 0 ? bx + bW : bx, midX = (p1x + p2x) / 2;
        gEdges.append(svgEl("path", { d: `M ${p1x} ${cy} C ${midX} ${cy}, ${midX} ${by}, ${p2x} ${by}`, fill: "none", stroke: pal.stroke, "stroke-width": 2.6, opacity: .85 }));

        const g = svgEl("g", { class: "s-node" + (state.mmSelected === b.id ? " selected" : "") });
        g.append(svgEl("rect", { x: bx, y: by - bH / 2, width: bW, height: bH, rx: 11, fill: pal.fill, stroke: pal.stroke, "stroke-width": 2 }));
        addSvgText(g, bx + bW / 2 + (dir < 0 ? 12 : -12), by, (state.mastered.has(b.id) ? "✓ " : "") + b.label, { size: 14.2, weight: 700 });
        const togX = dir < 0 ? bx + 16 : bx + bW - 16;
        g.append(svgEl("circle", { cx: togX, cy: by, r: 9.5, fill: pal.stroke }));
        addSvgText(g, togX, by, blk.open ? "−" : "+", { size: 14, weight: 700, fill: "#fff" });
        if (ctx.paintBranchBadge) ctx.paintBranchBadge(g, b, { bx, by, bW, bH, dir });

        g.onclick = e => {
          const rect = svg.getBoundingClientRect();
          const mx = (e.clientX - rect.left) * (W / rect.width);
          if (Math.abs(mx - togX) <= 16) state.mmExpanded.has(b.id) ? state.mmExpanded.delete(b.id) : state.mmExpanded.add(b.id);
          state.mmSelected = b.id;
          renderMindMap(ctx);
        };
        gNodes.append(g);
        if (state.mmSelected === b.id) activeItem = b;

        if (blk.open) {
          const subStart = startY + blk.y + (blk.h - (blk.subs.length * nodeH + (blk.subs.length - 1) * subGap)) / 2;
          blk.subs.forEach((ch, idx) => {
            const subY = subStart + idx * (nodeH + subGap) + nodeH / 2;
            const s1x = dir < 0 ? bx : bx + bW, s2x = dir < 0 ? cxSub + cW : cxSub, smx = (s1x + s2x) / 2;
            gEdges.append(svgEl("path", { d: `M ${s1x} ${by} C ${smx} ${by}, ${smx} ${subY}, ${s2x} ${subY}`, fill: "none", stroke: pal.stroke, "stroke-width": 1.8, "stroke-dasharray": "5 3", opacity: .75 }));
            const cg = svgEl("g", { class: "s-node" + (state.mmSelected === ch.id ? " selected" : "") });
            cg.append(svgEl("rect", { x: cxSub, y: subY - cH / 2, width: cW, height: cH, rx: 9, fill: "var(--panel)", stroke: pal.stroke, "stroke-width": 1.6 }));
            addSvgText(cg, cxSub + cW / 2, subY, ch.label, { size: 13.5, weight: 600 });
            cg.onclick = () => { state.mmSelected = ch.id; renderMindMap(ctx); };
            gNodes.append(cg);
            if (state.mmSelected === ch.id) activeItem = { ...ch, badge: b.label };
          });
        }
      });
    };

    drawSide(L, -1); drawSide(R, 1);

    const rg = svgEl("g", { class: "s-node" + (state.mmSelected === "root" ? " selected" : "") });
    rg.append(svgEl("rect", { x: cx - 88, y: cy - 42, width: 176, height: 84, rx: 20, fill: "#164e63", stroke: "#67d5ea", "stroke-width": 2.8 }));
    addSvgText(rg, cx, cy, MINDMAP.title, { size: 16, weight: 700, fill: "#ecfeff", lh: 22 });
    rg.onclick = () => { state.mmSelected = "root"; renderMindMap(ctx); };
    gNodes.append(rg);

    $("stage-mm").replaceChildren(svg);
    enableDragPan($("stage-mm"));
    applyZoom(state, "mm");

    const extra = el("div");
    const branchObj = MINDMAP.branches.find(b => b.id === state.mmSelected || b.children.some(c => c.id === state.mmSelected));
    if (branchObj) {
      if (ctx.branchProgressEl) {
        const pEl = ctx.branchProgressEl(branchObj.id);
        if (pEl) extra.append(pEl);
      }
      if (CORNELL.some(c => c.id === branchObj.id)) {
        const row = el("div");
        row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--line)";
        const done = state.mastered.has(branchObj.id);
        const bMark = el("button", "sm" + (done ? " on" : ""), done ? "✓ Đã thuộc chủ đề này" : "Đánh dấu đã thuộc");
        bMark.onclick = () => {
          state.mastered.has(branchObj.id) ? state.mastered.delete(branchObj.id) : state.mastered.add(branchObj.id);
          ctx.saveMastered(); renderMindMap(ctx); ctx.renderCornell();
        };
        const bNote = el("button", "sm", "Xem Cornell Note →");
        bNote.onclick = () => { ctx.switchView("cornell"); $("cn-filter").value = branchObj.id; ctx.renderCornell(); };
        row.append(bMark, bNote, ...ctx.makeTopicActions(branchObj.id));
        extra.append(row);
      }
    }
    renderInspector("insp-mm", activeItem, extra.childNodes.length ? extra : null);
  }

  function renderConceptMap(ctx) {
    const { state, CONCEPT } = ctx, W = CONCEPT.width || 1160, H = CONCEPT.height || 690, { nodes, edges } = CONCEPT;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = Math.round(W * 1.12);

    const defs = svgEl("defs");
    const mk = svgEl("marker", { id: "arr-cm", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    mk.append(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "var(--acc)" }));
    defs.append(mk);
    svg.append(defs);

    const byId = new Map(nodes.map(n => [n.id, n])), sel = state.cmSelected, connected = new Set();
    if (sel) {
      connected.add(sel);
      edges.forEach(e => { if (e.from === sel || e.to === sel) { connected.add(e.from); connected.add(e.to); } });
    }

    const gEdges = svgEl("g"), gLabels = svgEl("g"), gNodes = svgEl("g");
    svg.append(gEdges, gLabels, gNodes);

    edges.forEach(e => {
      const a = byId.get(e.from), b = byId.get(e.to);
      const isHi = sel && (e.from === sel || e.to === sel), isDim = sel && !isHi;
      let p1, p2, d, mx, my;
      if (e.ctrl) {
        const [cx0, cy0] = e.ctrl;
        p1 = anchorPoint(a, { x: cx0, y: cy0, w: 0, h: 0 }); p2 = anchorPoint(b, { x: cx0, y: cy0, w: 0, h: 0 });
        d = `M ${p1.x} ${p1.y} Q ${cx0} ${cy0} ${p2.x} ${p2.y}`;
        mx = 0.25 * p1.x + 0.5 * cx0 + 0.25 * p2.x; my = 0.25 * p1.y + 0.5 * cy0 + 0.25 * p2.y;
      } else {
        p1 = anchorPoint(a, b); p2 = anchorPoint(b, a);
        d = `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`; mx = (p1.x + p2.x) / 2; my = (p1.y + p2.y) / 2;
      }
      gEdges.append(svgEl("path", { d, fill: "none", stroke: isHi ? "var(--acc)" : "var(--line-strong)", "stroke-width": isHi ? 2.6 : 1.7, "marker-end": "url(#arr-cm)", class: "s-edge" + (isHi ? " hi" : isDim ? " dim" : "") }));

      const lw = Math.max(82, e.label.length * 6.8 + 16), lg = svgEl("g", { class: "s-edge" + (isDim ? " dim" : "") });
      lg.append(svgEl("rect", { x: mx - lw / 2, y: my - 11, width: lw, height: 22, rx: 6, fill: isHi ? "var(--acc-soft)" : "var(--panel)", stroke: isHi ? "var(--acc)" : "var(--line)", "stroke-width": 1 }));
      addSvgText(lg, mx, my, e.label, { size: 11.5, weight: isHi ? 700 : 600, fill: isHi ? "var(--acc-text)" : "var(--muted)" });
      gLabels.append(lg);
    });

    nodes.forEach(n => {
      const pal = PALETTE[(n.color ?? 0) % PALETTE.length], isDim = sel && !connected.has(n.id);
      const g = svgEl("g", { class: "s-node" + (sel === n.id ? " selected" : "") + (isDim ? " dim" : "") });
      g.append(svgEl("rect", { x: n.x, y: n.y, width: n.w, height: n.h, rx: 12, fill: pal.fill, stroke: pal.stroke, "stroke-width": 2 }));
      addSvgText(g, n.x + n.w / 2, n.y + 22, n.title, { size: 13.5, weight: 700 });
      addSvgText(g, n.x + n.w / 2, n.y + n.h - 16, n.sub, { size: 11.2, weight: 500, fill: "var(--muted)" });
      g.onclick = () => { state.cmSelected = state.cmSelected === n.id ? null : n.id; renderConceptMap(ctx); };
      gNodes.append(g);
    });

    $("stage-cm").replaceChildren(svg);
    enableDragPan($("stage-cm"));
    applyZoom(state, "cm");

    if (sel) {
      const n = byId.get(sel), rels = edges.filter(e => e.from === sel || e.to === sel), relBox = el("div");
      const h = el("h3", null, "Mối liên kết trực tiếp"); h.style.cssText = "margin:10px 0 6px;font-size:14px";
      const ul = el("ul");
      rels.forEach(e => { const other = byId.get(e.from === sel ? e.to : e.from); ul.append(el("li", null, `${e.from === sel ? "→" : "←"} ${other.title}: ${e.label}`)); });
      relBox.append(h, ul);
      renderInspector("insp-cm", n, relBox);
    } else {
      renderInspector("insp-cm", CONCEPT.overview || {
        title: "Mạng lưới khái niệm",
        desc: "Bấm vào bất kỳ ô nào trên sơ đồ bên trái để làm nổi bật riêng các mũi tên liên kết trực tiếp.",
        points: nodes.slice(0, 4).map(n => `${n.title}: ${n.sub}`)
      });
    }
  }

  return { renderMindMap, renderConceptMap };
})();
