// Vẽ Payoff Diagram và Formula Dependency Map cho tab "Trục & Mô hình" của 11 trang Study Flowchart.
const FlowchartModelsPayoffFormula = (() => {
  const { PALETTE, $, el, svgEl, wrapSvgLines, addSvgText, renderInspector, applyZoom, enableDragPan } = FlowchartSvg;

  function evalPayoff(id, s) {
    switch (id) {
      case "long-call": return Math.max(0, s - 100) - 10;
      case "short-call": return 10 - Math.max(0, s - 100);
      case "long-put": return Math.max(0, 100 - s) - 10;
      case "short-put": return 10 - Math.max(0, 100 - s);
      case "protective-put": return (s - 100) + Math.max(0, 100 - s) - 8;
      case "covered-call": return (s - 100) + 6 - Math.max(0, s - 110);
      case "long-straddle": return Math.max(0, s - 100) + Math.max(0, 100 - s) - 15;
      case "bull-call": return Math.max(0, s - 90) - Math.max(0, s - 110) - 9;
      case "leg-stock": return s - 100;
      case "leg-long-put-8": return Math.max(0, 100 - s) - 8;
      case "leg-short-call-6": return 6 - Math.max(0, s - 110);
      case "leg-long-call-8": return Math.max(0, s - 100) - 8;
      case "leg-long-put-7": return Math.max(0, 100 - s) - 7;
      default: return 0;
    }
  }

  function computeFormulaShock(m, startId, startDir) {
    const impact = new Map();
    if (!startId || !startDir) return impact;
    impact.set(startId, startDir);
    const queue = [{ id: startId, dir: startDir }];
    let guard = 0;
    while (queue.length && guard++ < 64) {
      const cur = queue.shift();
      for (const e of m.edges) {
        if (e.from !== cur.id) continue;
        const nextDir = cur.dir * (e.dir || 1);
        const prev = impact.get(e.to);
        if (prev == null) { impact.set(e.to, nextDir); queue.push({ id: e.to, dir: nextDir }); }
        else if (prev !== nextDir && prev !== 0) impact.set(e.to, 0);
      }
    }
    return impact;
  }

  function renderPayoff(ctx, m, subbar) {
    const { state } = ctx, strats = m.strategies;
    const st = strats.find(x => x.id === state.mdSel) || strats[0];
    subbar.hidden = false;
    subbar.append(el("span", "bar-lbl", "Chọn chiến lược:"));
    strats.forEach(s => {
      const b = el("button", s.id === st.id ? "on" : "", s.name);
      b.onclick = () => { state.mdSel = s.id; ctx.renderModels(); };
      subbar.append(b);
    });

    const W = 900, H = 476, x0 = 76, x1 = 852, yTop = 90, yBot = 412;
    const sMin = 60, sMax = 140, pMin = -35, pMax = 35;
    const sx = s => x0 + (s - sMin) / (sMax - sMin) * (x1 - x0);
    const sy = p => yBot - (Math.max(pMin, Math.min(pMax, p)) - pMin) / (pMax - pMin) * (yBot - yTop);
    const yZero = sy(0);
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;

    svg.append(svgEl("rect", { x: 24, y: 12, width: W - 48, height: 46, rx: 10, fill: "var(--panel)", stroke: "var(--line)", "stroke-width": 1.4 }));
    addSvgText(svg, 42, 35, st.name + "  ·  " + st.params, { size: 14, weight: 700, fill: "var(--acc-text)", anchor: "start" });
    addSvgText(svg, W - 42, 35, "BEP: " + st.bep + "  |  Lãi max: " + st.maxProfit + "  |  Lỗ max: " + st.maxLoss, { size: 12.2, weight: 600, fill: "var(--muted)", anchor: "end" });

    for (let p = -30; p <= 30; p += 10) {
      const y = sy(p);
      svg.append(svgEl("line", { x1: x0, y1: y, x2: x1, y2: y, stroke: p === 0 ? "var(--ink)" : "var(--line)", "stroke-width": p === 0 ? 1.8 : 1, "stroke-dasharray": p === 0 ? "none" : "4 4" }));
      addSvgText(svg, x0 - 12, y, (p > 0 ? "+" : "") + p, { size: 12, weight: p === 0 ? 700 : 500, fill: "var(--muted)", anchor: "end" });
    }
    for (let s = 60; s <= 140; s += 10) {
      const x = sx(s);
      svg.append(svgEl("line", { x1: x, y1: yTop, x2: x, y2: yBot, stroke: "var(--line)", "stroke-width": 1, "stroke-dasharray": "4 4" }));
      addSvgText(svg, x, yBot + 20, String(s), { size: 12, weight: 600, fill: "var(--muted)" });
    }
    addSvgText(svg, (x0 + x1) / 2, H - 14, "Giá tài sản cơ sở lúc đáo hạn (S_T)", { size: 13.5, weight: 700, fill: "var(--ink)" });
    addSvgText(svg, 24, yTop - 14, "Lãi / Lỗ (P&L)", { size: 12.8, weight: 700, fill: "var(--ink)", anchor: "start" });

    const pts = [];
    for (let s = sMin; s <= sMax; s += 0.5) pts.push({ s, p: evalPayoff(st.id, s) });
    const buildRegion = isPos => {
      let seg = [];
      const flush = () => {
        if (seg.length < 2) { seg = []; return; }
        const poly = [`${sx(seg[0].s).toFixed(1)},${yZero.toFixed(1)}`, ...seg.map(pt => `${sx(pt.s).toFixed(1)},${sy(pt.p).toFixed(1)}`), `${sx(seg[seg.length - 1].s).toFixed(1)},${yZero.toFixed(1)}`].join(" ");
        svg.append(svgEl("polygon", { points: poly, fill: isPos ? "var(--ok-solid)" : "var(--bad-solid)", opacity: 0.2 }));
        seg = [];
      };
      for (const pt of pts) (isPos ? pt.p >= 0 : pt.p <= 0) ? seg.push(pt) : flush();
      flush();
    };
    buildRegion(true); buildRegion(false);

    if (st.legs) st.legs.forEach((lg, li) => {
      const legPts = [];
      for (let s = sMin; s <= sMax; s += 2) legPts.push(`${sx(s).toFixed(1)},${sy(evalPayoff(lg.legId, s)).toFixed(1)}`);
      svg.append(svgEl("polyline", { points: legPts.join(" "), fill: "none", stroke: li === 0 ? "var(--c2)" : "var(--c5)", "stroke-width": 1.8, "stroke-dasharray": "6 4", opacity: 0.85 }));
    });

    (st.strikes || []).forEach(k => {
      const kx = sx(k.x), kw = k.label.length * 7.2 + 18;
      svg.append(svgEl("line", { x1: kx, y1: yTop, x2: kx, y2: yBot, stroke: "var(--c3)", "stroke-width": 1.8, "stroke-dasharray": "5 4" }));
      svg.append(svgEl("rect", { x: kx - kw / 2, y: yTop + 6, width: kw, height: 24, rx: 7, fill: "var(--c3-bg)", stroke: "var(--c3)", "stroke-width": 1.4 }));
      addSvgText(svg, kx, yTop + 18, k.label, { size: 12, weight: 700, fill: "var(--c3)" });
    });

    svg.append(svgEl("polyline", { points: pts.map(pt => `${sx(pt.s).toFixed(1)},${sy(pt.p).toFixed(1)}`).join(" "), fill: "none", stroke: "var(--acc)", "stroke-width": 3.6, "stroke-linejoin": "round" }));

    (st.beps || []).forEach((b, bi) => {
      const bx = sx(b.x), bw = b.label.length * 7.2 + 18, by = bi % 2 === 0 ? yZero - 34 : yZero + 12;
      svg.append(svgEl("circle", { cx: bx, cy: yZero, r: 6.5, fill: "var(--ok-solid)", stroke: "var(--panel)", "stroke-width": 2.4 }));
      svg.append(svgEl("rect", { x: bx - bw / 2, y: by, width: bw, height: 24, rx: 7, fill: "var(--ok-bg)", stroke: "var(--ok-solid)", "stroke-width": 1.4 }));
      addSvgText(svg, bx, by + 12, b.label, { size: 12, weight: 700, fill: "var(--ok)" });
    });

    svg.append(svgEl("rect", { x: x0 + 10, y: yTop + 6, width: 88, height: 24, rx: 6, fill: "var(--ok-bg)", stroke: "var(--ok-line)" }));
    addSvgText(svg, x0 + 54, yTop + 18, "▲ Vùng Lãi", { size: 11.8, weight: 700, fill: "var(--ok)" });
    svg.append(svgEl("rect", { x: x0 + 10, y: yBot - 30, width: 88, height: 24, rx: 6, fill: "var(--bad-bg)", stroke: "var(--bad-line)" }));
    addSvgText(svg, x0 + 54, yBot - 18, "▼ Vùng Lỗ", { size: 11.8, weight: 700, fill: "var(--bad)" });

    $("stage-md").replaceChildren(svg);
    enableDragPan($("stage-md"));
    applyZoom(state, "md");
    renderInspector("insp-md", {
      title: st.name, badge: st.group, desc: st.desc + " Kỳ vọng thị trường: " + st.outlook + ".",
      formula: st.formula + "  |  BEP: " + st.bep,
      points: ["Lãi tối đa (Max Profit): " + st.maxProfit, "Lỗ tối đa (Max Loss): " + st.maxLoss, ...st.points], trap: st.trap
    });
  }

  function renderFormulaMap(ctx, m, subbar) {
    const { state } = ctx, nodes = m.nodes, edges = m.edges, selId = state.mdSel || nodes[0].id;
    const shock = state.mdShock, impact = shock ? computeFormulaShock(m, shock.nodeId, shock.dir) : new Map();
    subbar.hidden = false;
    subbar.append(el("span", "bar-lbl", "Giả định biến động:"));
    (m.shocks || []).forEach(sh => {
      const on = shock && shock.nodeId === sh.nodeId && shock.dir === sh.dir;
      const b = el("button", on ? "shock-on" : "", sh.label);
      b.onclick = () => { state.mdShock = on ? null : { nodeId: sh.nodeId, dir: sh.dir }; state.mdSel = sh.nodeId; ctx.renderModels(); };
      subbar.append(b);
    });
    const mkBtn = (cls, txt, fn) => { const b = el("button", cls, txt); b.onclick = fn; return b; };
    subbar.append(
      mkBtn(shock && shock.nodeId === selId && shock.dir === 1 ? "on" : "", "Ô đang chọn ↑", () => { state.mdShock = { nodeId: selId, dir: 1 }; ctx.renderModels(); }),
      mkBtn(shock && shock.nodeId === selId && shock.dir === -1 ? "danger" : "", "Ô đang chọn ↓", () => { state.mdShock = { nodeId: selId, dir: -1 }; ctx.renderModels(); }),
      mkBtn("", "Đặt lại", () => { state.mdShock = null; ctx.renderModels(); })
    );

    const colW = 236, colGap = 58, rowH = 92, rowGap = 28, pad = 28;
    const W = pad * 2 + (Math.max(...nodes.map(n => n.col)) + 1) * colW + Math.max(...nodes.map(n => n.col)) * colGap;
    const H = pad * 2 + (Math.max(...nodes.map(n => n.row)) + 1) * rowH + Math.max(...nodes.map(n => n.row)) * rowGap;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;

    const defs = svgEl("defs");
    [["arr-fm", "var(--acc)"], ["arr-fm-ok", "var(--ok-solid)"], ["arr-fm-bad", "var(--bad-solid)"]].forEach(([id, fill]) => {
      const mk = svgEl("marker", { id, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" });
      mk.append(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill }));
      defs.append(mk);
    });
    svg.append(defs);

    const pos = new Map(nodes.map(n => [n.id, { x: pad + n.col * (colW + colGap), y: pad + n.row * (rowH + rowGap), w: colW, h: rowH, n }]));
    const gEdges = svgEl("g"), gNodes = svgEl("g");
    svg.append(gEdges, gNodes);

    edges.forEach(e => {
      const a = pos.get(e.from), b = pos.get(e.to);
      if (!a || !b) return;
      const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
      const activeEdge = shock && impact.has(e.from) && impact.has(e.to), tgtDir = impact.get(e.to);
      const stroke = activeEdge ? (tgtDir > 0 ? "var(--ok-solid)" : tgtDir < 0 ? "var(--bad-solid)" : "var(--warn-solid)") : "var(--line-strong)";
      const mkId = activeEdge ? (tgtDir > 0 ? "arr-fm-ok" : tgtDir < 0 ? "arr-fm-bad" : "arr-fm") : "arr-fm";
      gEdges.append(svgEl("path", { d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`, fill: "none", stroke, "stroke-width": activeEdge ? 3 : 2, "marker-end": `url(#${mkId})`, opacity: shock && !activeEdge ? 0.25 : 1 }));
      if (e.label) {
        const lw = Math.max(26, e.label.length * 7.2 + 12), ly = (y1 + y2) / 2;
        gEdges.append(svgEl("rect", { x: mx - lw / 2, y: ly - 10, width: lw, height: 20, rx: 6, fill: "var(--panel)", stroke: e.dir < 0 ? "var(--bad-line)" : "var(--ok-line)", "stroke-width": 1.2, opacity: shock && !activeEdge ? 0.3 : 1 }));
        addSvgText(gEdges, mx, ly, e.label, { size: 11.5, weight: 700, fill: e.dir < 0 ? "var(--bad)" : "var(--ok)" });
      }
    });

    let active = nodes[0];
    nodes.forEach(n => {
      const p = pos.get(n.id), pal = PALETTE[n.color % PALETTE.length], sel = selId === n.id;
      if (sel) active = n;
      const imp = impact.get(n.id), dimmed = shock && imp == null;
      let fill = pal.fill, stroke = pal.stroke;
      if (imp === 1) { fill = "var(--ok-bg)"; stroke = "var(--ok-solid)"; }
      else if (imp === -1) { fill = "var(--bad-bg)"; stroke = "var(--bad-solid)"; }
      else if (imp === 0) { fill = "var(--warn-bg)"; stroke = "var(--warn-solid)"; }
      const g = svgEl("g", { class: "s-node" + (sel ? " selected" : "") + (dimmed ? " dim" : "") });
      g.append(svgEl("rect", { x: p.x, y: p.y, width: p.w, height: p.h, rx: 12, fill, stroke, "stroke-width": sel || imp != null ? 2.8 : 2 }));
      addSvgText(g, p.x + p.w / 2, p.y + 30, wrapSvgLines(n.title, 25), { size: 13.2, weight: 700, lh: 16.5 });
      addSvgText(g, p.x + p.w / 2, p.y + 70, wrapSvgLines(n.formula, 29), { size: 11.4, weight: 600, fill: "var(--acc-text)", lh: 14 });
      if (imp != null) {
        const tag = imp > 0 ? "↑ TĂNG" : imp < 0 ? "↓ GIẢM" : "± 2 CHIỀU", bw = tag.length * 6.8 + 14;
        g.append(svgEl("rect", { x: p.x + p.w - bw - 6, y: p.y - 11, width: bw, height: 22, rx: 11, fill: imp > 0 ? "var(--ok-solid)" : imp < 0 ? "var(--bad-solid)" : "var(--warn-solid)" }));
        addSvgText(g, p.x + p.w - bw / 2 - 6, p.y, tag, { size: 10.5, weight: 700, fill: "#fff" });
      }
      g.onclick = () => { state.mdSel = n.id; ctx.renderModels(); };
      gNodes.append(g);
    });

    $("stage-md").replaceChildren(svg);
    enableDragPan($("stage-md"));
    applyZoom(state, "md");
    const impText = shock && impact.has(active.id)
      ? (impact.get(active.id) > 0 ? "↑ Bị kéo TĂNG" : impact.get(active.id) < 0 ? "↓ Bị kéo GIẢM" : "± Tác động trái chiều")
      : "Chuỗi công thức";
    renderInspector("insp-md", { title: active.title, badge: impText, formula: active.formula, desc: active.desc, points: active.points, trap: active.trap });
  }

  return { evalPayoff, computeFormulaShock, renderPayoff, renderFormulaMap };
})();
