// Vẽ Venn Diagram, Fishbone (Ishikawa) và Cheat Sheet cho 11 trang Study Flowchart.
const FlowchartVennFishCheat = (() => {
  const { PALETTE, $, el, svgEl, addSvgText, renderInspector, applyZoom, enableDragPan } = FlowchartSvg;

  function renderVennTabs(ctx) {
    const { state, VENNS } = ctx;
    $("vn-tabs").replaceChildren(...VENNS.map(v => {
      const b = el("button", v.id === state.vnId ? "on" : "", v.label);
      b.onclick = () => { state.vnId = v.id; state.vnZone = "all"; renderVennTabs(ctx); renderVenn(ctx); };
      return b;
    }));
  }

  function renderVenn(ctx) {
    const { state, VENNS } = ctx, v = VENNS.find(x => x.id === state.vnId) || VENNS[0], cards = [];
    if (v.mode === 2) {
      const svg = svgEl("svg", { viewBox: "0 0 720 310", width: "100%", style: "max-width:960px;height:auto" });
      const drawCircle = (cx, cy, r, fill, stroke, zone) => {
        const c = svgEl("circle", { cx, cy, r, fill, stroke, "stroke-width": state.vnZone === zone ? 3.5 : 2, class: "venn-zone" + (state.vnZone === zone ? " active" : ""), opacity: state.vnZone === "all" || state.vnZone === zone ? 1 : 0.45 });
        c.onclick = () => { state.vnZone = state.vnZone === zone ? "all" : zone; renderVenn(ctx); };
        svg.append(c);
      };
      drawCircle(255, 155, 132, v.left.fill || "rgb(14 116 144 / .22)", v.left.color || "var(--c1)", "left");
      drawCircle(465, 155, 132, v.right.fill || "rgb(37 99 235 / .22)", v.right.color || "var(--c2)", "right");
      const ig = svgEl("g", { class: "venn-zone" + (state.vnZone === "both" ? " active" : ""), style: "cursor:pointer" });
      ig.append(svgEl("rect", { x: 312, y: 126, width: 96, height: 58, rx: 12, fill: "var(--panel)", stroke: "var(--c4)", "stroke-width": state.vnZone === "both" ? 3 : 1.6 }));
      addSvgText(ig, 360, 155, "ĐIỂM\nCHUNG", { size: 12.5, weight: 700, fill: "var(--c4)", lh: 16 });
      ig.onclick = () => { state.vnZone = state.vnZone === "both" ? "all" : "both"; renderVenn(ctx); };
      svg.append(ig);
      addSvgText(svg, 200, 145, v.left.title.replace(/^Chỉ\s+/i, ""), { size: 13, weight: 700, fill: v.left.color || "var(--c1)" });
      addSvgText(svg, 200, 170, `(${v.left.items.length} đặc điểm)`, { size: 11.5, weight: 600, fill: "var(--muted)" });
      addSvgText(svg, 520, 145, v.right.title.replace(/^Chỉ\s+/i, ""), { size: 13, weight: 700, fill: v.right.color || "var(--c2)" });
      addSvgText(svg, 520, 170, `(${v.right.items.length} đặc điểm)`, { size: 11.5, weight: 600, fill: "var(--muted)" });
      $("stage-vn").replaceChildren(svg);
      cards.push({ z: "left", color: "var(--c1)", ...v.left }, { z: "both", color: "var(--c4)", ...v.both }, { z: "right", color: "var(--c2)", ...v.right });
    } else {
      const svg = svgEl("svg", { viewBox: "0 0 720 390", width: "100%", style: "max-width:960px;height:auto" });
      const draw3 = (cx, cy, r, fill, stroke, zone) => {
        const c = svgEl("circle", { cx, cy, r, fill, stroke, "stroke-width": state.vnZone === zone ? 3.5 : 2, class: "venn-zone" + (state.vnZone === zone ? " active" : ""), opacity: state.vnZone === "all" || state.vnZone === zone ? 1 : 0.42 });
        c.onclick = () => { state.vnZone = state.vnZone === zone ? "all" : zone; renderVenn(ctx); };
        svg.append(c);
      };
      draw3(275, 145, 122, v.a.fill || "rgb(14 116 144 / .20)", v.a.color || "var(--c1)", "a");
      draw3(445, 145, 122, v.b.fill || "rgb(217 119 6 / .20)", v.b.color || "var(--c5)", "b");
      draw3(360, 260, 122, v.c.fill || "rgb(124 58 237 / .20)", v.c.color || "var(--c3)", "c");
      addSvgText(svg, 218, 118, v.a.title, { size: 12.5, weight: 700, fill: v.a.color || "var(--c1)" });
      addSvgText(svg, 502, 118, v.b.title, { size: 12.5, weight: 700, fill: v.b.color || "var(--c5)" });
      addSvgText(svg, 360, 326, v.c.title, { size: 12.5, weight: 700, fill: v.c.color || "var(--c3)" });
      const addBadge = (x, y, txt, z) => {
        const g = svgEl("g", { class: "venn-zone", style: "cursor:pointer" });
        g.append(svgEl("rect", { x: x - 34, y: y - 14, width: 68, height: 28, rx: 8, fill: "var(--panel)", stroke: state.vnZone === z ? "var(--acc)" : "var(--line-strong)", "stroke-width": state.vnZone === z ? 2.5 : 1.2 }));
        addSvgText(g, x, y, txt, { size: 11, weight: 700, fill: "var(--acc-text)" });
        g.onclick = () => { state.vnZone = state.vnZone === z ? "all" : z; renderVenn(ctx); };
        svg.append(g);
      };
      addBadge(360, 115, "A ∩ B", "ab"); addBadge(280, 224, "A ∩ C", "ac"); addBadge(440, 224, "B ∩ C", "bc"); addBadge(360, 185, "CHUNG", "center");
      $("stage-vn").replaceChildren(svg);
      cards.push(
        { z: "a", color: "var(--c1)", ...v.a }, { z: "b", color: "var(--c5)", ...v.b }, { z: "c", color: "var(--c3)", ...v.c },
        { z: "ab", color: "var(--acc)", ...v.ab }, { z: "ac", color: "var(--acc)", ...v.ac },
        { z: "bc", color: "var(--acc)", ...v.bc }, { z: "center", color: "var(--c4)", ...v.all }
      );
    }

    $("vn-cards").replaceChildren(...cards.map(c => {
      const active = state.vnZone === c.z, box = el("div", "venn-card" + (active ? " active" : ""));
      box.hidden = state.vnZone !== "all" && !active;
      const h = el("h4"), dot = el("span", "dot"); dot.style.background = c.color || "var(--acc)";
      h.append(dot, document.createTextNode(c.title));
      const ul = el("ul"); c.items.forEach(t => ul.append(el("li", null, t)));
      box.append(h, ul);
      box.onclick = () => { state.vnZone = state.vnZone === c.z ? "all" : c.z; renderVenn(ctx); };
      return box;
    }));
  }

  function renderFishboneTabs(ctx) {
    const { state, FISHBONES } = ctx;
    $("fb-tabs").replaceChildren(...FISHBONES.map(f => {
      const b = el("button", f.id === state.fbId ? "on" : "", f.label);
      b.onclick = () => { state.fbId = f.id; state.fbSelected = f.ribs[0].id; renderFishboneTabs(ctx); renderFishbone(ctx); };
      return b;
    }));
  }

  function renderFishbone(ctx) {
    const { state, FISHBONES } = ctx, fb = FISHBONES.find(f => f.id === state.fbId) || FISHBONES[0];
    const W = 1380, H = 600, spineY = H / 2;
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    svg.dataset.w = W;
    svg.append(
      svgEl("line", { x1: 34, y1: spineY, x2: 1116, y2: spineY, stroke: "var(--acc)", "stroke-width": 4.5, "stroke-linecap": "round" }),
      svgEl("polygon", { points: `1126,${spineY} 1106,${spineY - 10} 1106,${spineY + 10}`, fill: "var(--acc)" }),
      svgEl("polygon", { points: `34,${spineY} 14,${spineY - 28} 14,${spineY + 28}`, fill: "var(--acc-soft)", stroke: "var(--acc)", "stroke-width": 2.2 })
    );

    const hg = svgEl("g", { class: "s-node" + (state.fbSelected === "head" ? " selected" : "") });
    hg.append(svgEl("rect", { x: 1130, y: spineY - 54, width: 230, height: 108, rx: 18, fill: "#164e63", stroke: "#67d5ea", "stroke-width": 2.8 }));
    addSvgText(hg, 1245, spineY, fb.effect, { size: 15.5, weight: 700, fill: "#ecfeff", lh: 21 });
    hg.onclick = () => { state.fbSelected = "head"; renderFishbone(ctx); };
    svg.append(hg);

    const xs = [405, 725, 1045];
    let activeItem = { title: fb.effect.replace(/\n/g, " "), desc: fb.effectDesc, points: fb.ribs.map(r => `${r.title}: ${r.causes.join(" · ")}`) };
    const drawRibs = (list, dir) => list.forEach((r, idx) => {
      const pal = PALETTE[(r.color ?? idx) % PALETTE.length], xBase = xs[idx], xTop = xBase - 100, yTop = spineY + dir * 238, sel = state.fbSelected === r.id;
      if (sel) activeItem = r;
      svg.append(svgEl("line", { x1: xBase, y1: spineY, x2: xTop, y2: yTop, stroke: pal.stroke, "stroke-width": sel ? 3.8 : 2.6 }));
      const g = svgEl("g", { class: "s-node" + (sel ? " selected" : "") }), bw = 230, bh = 42, bx = xTop - bw / 2, by = dir < 0 ? yTop - bh + 2 : yTop - 2;
      g.append(svgEl("rect", { x: bx, y: by, width: bw, height: bh, rx: 10, fill: pal.fill, stroke: pal.stroke, "stroke-width": 2 }));
      addSvgText(g, xTop, by + bh / 2, r.title, { size: 14.2, weight: 700 });
      g.onclick = () => { state.fbSelected = r.id; renderFishbone(ctx); };
      svg.append(g);
      r.causes.forEach((c, ci) => {
        const frac = 0.27 + ci * 0.24, sx = xBase + (xTop - xBase) * frac, sy = spineY + (yTop - spineY) * frac;
        svg.append(svgEl("line", { x1: sx, y1: sy, x2: sx - 18, y2: sy, stroke: pal.stroke, "stroke-width": 1.8 }));
        const t = svgEl("text", { x: sx - 24, y: sy, "text-anchor": "end", "dominant-baseline": "central", fill: "var(--ink)", "font-size": 13.4, "font-weight": 600, "font-family": '"Segoe UI", Arial, sans-serif', style: "cursor:pointer" }, c);
        t.onclick = () => { state.fbSelected = r.id; renderFishbone(ctx); };
        svg.append(t);
      });
    });
    drawRibs(fb.ribs.filter(r => r.pos === "top"), -1);
    drawRibs(fb.ribs.filter(r => r.pos === "bot"), 1);

    $("stage-fb").replaceChildren(svg);
    enableDragPan($("stage-fb"));
    applyZoom(state, "fb");
    renderInspector("insp-fb", activeItem);
  }

  function renderCheatTabs(ctx) {
    const { state, CHEATSHEETS } = ctx;
    $("cs-tabs").replaceChildren(...CHEATSHEETS.map(c => {
      const b = el("button", c.id === state.csId ? "on" : "", c.label);
      b.onclick = () => { state.csId = c.id; renderCheatTabs(ctx); renderCheatSheet(ctx); };
      return b;
    }));
  }

  function buildTable(headers, rows) {
    const wrap = el("div", "table-wrap"), tb = el("table"), thead = el("thead"), trh = el("tr"), tbody = el("tbody");
    headers.forEach(h => trh.append(el("th", null, h)));
    thead.append(trh);
    rows.forEach(r => {
      const tr = el("tr");
      r.forEach(cell => {
        const td = el("td");
        if (cell && typeof cell === "object" && cell.tag) td.append(el("span", "num-tag", cell.tag));
        else td.textContent = String(cell ?? "");
        tr.append(td);
      });
      tbody.append(tr);
    });
    tb.append(thead, tbody); wrap.append(tb);
    return wrap;
  }

  function renderCheatSheet(ctx) {
    const { state, CHEATSHEETS } = ctx, box = $("cs-content");
    box.replaceChildren();
    const cs = CHEATSHEETS.find(c => c.id === state.csId) || CHEATSHEETS[0];
    if (cs.type === "table") box.append(buildTable(cs.headers, cs.rows));
    else if (cs.type === "cards") {
      const grid = el("div", "cs-grid");
      cs.items.forEach(it => {
        const c = el("div", "cs-card"), h = el("h3");
        h.append(document.createTextNode(it.title));
        if (it.badge) h.append(el("span", "chip", it.badge));
        c.append(h);
        if (it.formula) c.append(el("div", "formula-pill", it.formula));
        if (it.example) c.append(el("div", "muted", it.example));
        if (it.bullets?.length) {
          const ul = el("ul"); ul.style.cssText = "margin:0;padding-left:18px;font-size:13.5px";
          it.bullets.forEach(b => ul.append(el("li", null, b)));
          c.append(ul);
        }
        grid.append(c);
      });
      box.append(grid);
    }
  }

  return { renderVennTabs, renderVenn, renderFishboneTabs, renderFishbone, renderCheatTabs, buildTable, renderCheatSheet };
})();
