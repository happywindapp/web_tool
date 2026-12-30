// Vẽ Flowchart (lưu đồ) và Tree Diagram cho 11 trang Study Flowchart.
const FlowchartFlowTree = (() => {
  const { PALETTE, $, el, svgEl, addSvgText, renderInspector, applyZoom, enableDragPan } = FlowchartSvg;

  function renderFlowchartTabs(ctx) {
    const { state, FLOWCHARTS } = ctx;
    $("fc-tabs").replaceChildren(...FLOWCHARTS.map(f => {
      const b = el("button", f.id === state.fcId ? "on" : "", f.label);
      b.onclick = () => { state.fcId = f.id; state.fcSelected = f.nodes[0].id; renderFlowchartTabs(ctx); renderFlowchart(ctx); };
      return b;
    }));
  }

  function renderFlowchart(ctx) {
    const { state, FLOWCHARTS } = ctx;
    const fc = FLOWCHARTS.find(f => f.id === state.fcId) || FLOWCHARTS[0];
    const W = fc.width || 920, H = fc.height || 600, { nodes, edges } = fc;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = Math.round(W * 1.22);

    const defs = svgEl("defs");
    const mk = svgEl("marker", { id: "arr-fc", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" });
    mk.append(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "var(--acc)" }));
    defs.append(mk);
    svg.append(defs);

    const byId = new Map(nodes.map(n => [n.id, n]));
    const gEdges = svgEl("g"), gNodes = svgEl("g"), gLabels = svgEl("g", { "pointer-events": "none" });
    svg.append(gEdges, gNodes, gLabels);

    edges.forEach(e => {
      const a = byId.get(e.from), b = byId.get(e.to);
      const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
      let d, lx, ly;
      if (Math.abs(ax - bx) < 25) {
        d = `M ${ax} ${a.y + a.h} L ${bx} ${b.y}`; lx = ax + 8; ly = (a.y + a.h + b.y) / 2;
      } else if (a.type === "diamond" && by > ay + 40) {
        const sx = bx < ax ? a.x : a.x + a.w;
        d = `M ${sx} ${ay} L ${bx} ${ay} L ${bx} ${b.y}`; lx = (sx + bx) / 2; ly = ay - 11;
      } else {
        const midY = (a.y + a.h + b.y) / 2;
        d = `M ${ax} ${a.y + a.h} L ${ax} ${midY} L ${bx} ${midY} L ${bx} ${b.y}`; lx = (ax + bx) / 2; ly = midY - 10;
      }
      gEdges.append(svgEl("path", { d, fill: "none", stroke: "var(--acc)", "stroke-width": 2, "marker-end": "url(#arr-fc)" }));
      if (e.label) {
        const lw = e.label.length * 6.4 + 14;
        const clear = (x, y) => nodes.every(n => x + lw / 2 < n.x - 2 || x - lw / 2 > n.x + n.w + 2 || y + 10 < n.y - 2 || y - 10 > n.y + n.h + 2);
        if (!clear(lx, ly)) {
          const pts = [...d.matchAll(/[ML] ([-\d.]+) ([-\d.]+)/g)].map(m => [+m[1], +m[2]]);
          const alt = pts.slice(1).map((p, i) => [(p[0] + pts[i][0]) / 2, (p[1] + pts[i][1]) / 2]).find(([x, y]) => clear(x, y));
          if (alt) [lx, ly] = alt;
        }
        gLabels.append(svgEl("rect", { x: lx - lw / 2, y: ly - 10, width: lw, height: 20, rx: 6, fill: "var(--panel)", stroke: "var(--acc-line)", "stroke-width": 1 }));
        addSvgText(gLabels, lx, ly, e.label, { size: 11, weight: 700, fill: "var(--acc-text)" });
      }
    });

    let activeNode = nodes[0];
    nodes.forEach(n => {
      const pal = PALETTE[(n.color ?? 0) % PALETTE.length];
      const g = svgEl("g", { class: "s-node" + (state.fcSelected === n.id ? " selected" : "") });
      if (n.type === "diamond") {
        const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
        g.append(svgEl("polygon", { points: `${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}`, fill: pal.fill, stroke: pal.stroke, "stroke-width": 2 }));
      } else {
        g.append(svgEl("rect", {
          x: n.x, y: n.y, width: n.w, height: n.h, rx: n.type === "pill" ? 22 : 11,
          fill: n.type === "pill" ? "#164e63" : pal.fill, stroke: n.type === "pill" ? "#67d5ea" : pal.stroke, "stroke-width": 2
        }));
      }
      addSvgText(g, n.x + n.w / 2, n.y + n.h / 2, n.text, { size: 12.4, weight: 700, fill: n.type === "pill" ? "#ecfeff" : "var(--ink)", lh: 16.5 });
      g.onclick = () => { state.fcSelected = n.id; renderFlowchart(ctx); };
      gNodes.append(g);
      if (state.fcSelected === n.id) activeNode = n;
    });

    $("stage-fc").replaceChildren(svg);
    enableDragPan($("stage-fc"));
    applyZoom(state, "fc");
    renderInspector("insp-fc", activeNode);
  }

  function renderTreeTabs(ctx) {
    const { state, TREES } = ctx;
    $("tr-tabs").replaceChildren(...TREES.map(t => {
      const b = el("button", t.id === state.trId ? "on" : "", t.label);
      b.onclick = () => { state.trId = t.id; renderTreeTabs(ctx); renderTree(ctx); };
      return b;
    }));
  }

  function renderTree(ctx) {
    const { state, TREES } = ctx;
    const tr = TREES.find(t => t.id === state.trId) || TREES[0];
    const bCount = tr.branches.length, totalLeaves = tr.branches.reduce((s, b) => s + b.items.length, 0);
    const leafH = 40, leafGap = 10, groupGap = 22;
    const H = Math.max(360, totalLeaves * (leafH + leafGap) + bCount * groupGap + 36), W = 1320;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;
    const gE = svgEl("g"), gN = svgEl("g");
    svg.append(gE, gN);

    const rx = 20, rw = 256, rh = 60, ry = H / 2, bx = 344, bw = 348, bh = 46, lx = 758, lw = 540;
    let curY = 20;
    tr.branches.forEach(br => {
      const pal = PALETTE[(br.color ?? 0) % PALETTE.length];
      const gh = br.items.length * leafH + (br.items.length - 1) * leafGap, by = curY + gh / 2;
      gE.append(svgEl("path", { d: `M ${rx + rw} ${ry} C ${rx + rw + 34} ${ry}, ${bx - 34} ${by}, ${bx} ${by}`, fill: "none", stroke: pal.stroke, "stroke-width": 2.4 }));
      const bg = svgEl("g");
      bg.append(svgEl("rect", { x: bx, y: by - bh / 2, width: bw, height: bh, rx: 10, fill: pal.fill, stroke: pal.stroke, "stroke-width": 2 }));
      addSvgText(bg, bx + bw / 2, by, br.title.replace(/\s*\(.*?\)/g, ""), { size: 13.8, weight: 700 });
      gN.append(bg);

      br.items.forEach((it, idx) => {
        const ly = curY + idx * (leafH + leafGap) + leafH / 2;
        gE.append(svgEl("path", { d: `M ${bx + bw} ${by} C ${bx + bw + 30} ${by}, ${lx - 30} ${ly}, ${lx} ${ly}`, fill: "none", stroke: pal.stroke, "stroke-width": 1.6, opacity: .8 }));
        const lg = svgEl("g");
        lg.append(svgEl("rect", { x: lx, y: ly - leafH / 2, width: lw, height: leafH, rx: 8, fill: "var(--panel)", stroke: pal.stroke, "stroke-width": 1.4 }));
        addSvgText(lg, lx + 14, ly, it.name, { size: 13.4, weight: 600, anchor: "start" });
        gN.append(lg);
      });
      curY += gh + groupGap;
    });

    gN.append(svgEl("rect", { x: rx, y: ry - rh / 2, width: rw, height: rh, rx: 16, fill: "#164e63", stroke: "#67d5ea", "stroke-width": 2.4 }));
    addSvgText(gN, rx + rw / 2, ry, tr.root, { size: 14.8, weight: 700, fill: "#ecfeff" });

    $("stage-tr").replaceChildren(svg);
    enableDragPan($("stage-tr"));
    applyZoom(state, "tr");

    $("tree-list").replaceChildren(...tr.branches.map(br => {
      const box = el("div", "tree-branch"), head = el("div", "tree-head"), tog = el("span", "tog", "−");
      const chip = el("span", "chip", `${br.items.length} nhánh`); chip.style.marginLeft = "auto";
      head.append(tog, el("span", null, br.title), chip);
      head.onclick = () => { const c = box.classList.toggle("collapsed"); tog.textContent = c ? "+" : "−"; };
      const body = el("div", "tree-body");
      br.items.forEach(it => { const leaf = el("div", "tree-leaf"); leaf.append(el("b", null, it.name + ": "), document.createTextNode(it.note)); body.append(leaf); });
      box.append(head, body);
      return box;
    }));
  }

  return { renderFlowchartTabs, renderFlowchart, renderTreeTabs, renderTree };
})();
