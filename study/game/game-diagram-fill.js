// Game #1: Lấp sơ đồ — kéo thẻ nhãn vào các ô bị che trong lưu đồ/cây/mindmap/xương cá.
const GameDiagramFill = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const svgEl = (tag, attrs) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    return n;
  };

  function setup(ctx) {
    const diagrams = GameDiagramFillLogic.extractDiagrams(ctx.data);
    if (!diagrams.length) { ctx.root.replaceChildren(el("div", "card", "Môn chưa có sơ đồ phù hợp.")); return () => {}; }

    let curIdx = 0, level = 1, dd = null, rerenderView = null;
    const mq = typeof matchMedia === "function" ? matchMedia("(max-width: 599px)") : { matches: false };

    const bar = el("div", "g-bar");
    const sel = el("select"); sel.setAttribute("aria-label", "Chọn sơ đồ");
    diagrams.forEach((d, i) => { const o = el("option", null, d.label); o.value = String(i); sel.append(o); });
    const seg = el("div", "seg");
    const lvBtns = [[1, "Mức 1 (30%)"], [2, "Mức 2 (50%)"], [3, "Mức 3 (70%)"]].map(([lv, txt]) => {
      const b = el("button", "sm" + (lv === level ? " is-on" : ""), txt);
      b.type = "button"; b.dataset.level = String(lv);
      b.onclick = () => {
        level = lv;
        lvBtns.forEach(x => x.classList.toggle("is-on", Number(x.dataset.level) === level));
        mountDiagram();
      };
      seg.append(b);
      return b;
    });
    bar.append(sel, seg);
    const stage = el("div");
    ctx.root.replaceChildren(bar, stage);

    const onMq = () => { if (rerenderView) rerenderView(); };
    if (mq.addEventListener) mq.addEventListener("change", onMq);

    function mountDiagram() {
      if (dd) { dd.destroy(); dd = null; }
      const d = diagrams[curIdx] || diagrams[0];
      const byId = new Map(d.items.map(it => [it.id, it]));
      const blankIds = GameDiagramFillLogic.selectBlanks(d, level, ctx.rng);
      const blankSet = new Set(blankIds), filled = new Set();
      let tray = ctx.rng.shuffle(blankIds), selectedId = null, wrongId = null;

      const card = el("div", "g-card");
      const meta = el("div", "g-meta");
      const progChip = el("span", "chip");
      meta.append(progChip, el("span", "muted", "Kéo thẻ vào ô trống hoặc chạm thẻ rồi chạm ô."));
      const board = el("div"), fullBox = el("div", "df-full"), trayBox = el("div", "df-tray"), fb = el("div", "g-fb");
      fullBox.hidden = fb.hidden = true;
      card.append(meta, board, fullBox, trayBox, fb);
      stage.replaceChildren(card);

      function handleDrop(cardId, zoneId) {
        if (!cardId || !zoneId || !blankSet.has(zoneId) || filled.has(zoneId)) return false;
        const target = byId.get(zoneId), picked = byId.get(cardId);
        if (!target || !picked) return false;
        selectedId = null;
        if (cardId === zoneId) {
          filled.add(zoneId);
          tray = tray.filter(id => id !== cardId);
          wrongId = null;
          ctx.correct({ title: target.label });
          fb.className = "g-fb ok";
          fb.replaceChildren(el("b", null, "Chính xác: " + target.label), el("div", "g-exp", target.desc || ""));
          fb.hidden = false;
          render();
          if (filled.size >= blankSet.size) ctx.finish();
          return true;
        }
        wrongId = zoneId;
        ctx.wrong(d.label + " — ô trống", { answer: target.label, explain: target.desc, topic: d.topic });
        fb.className = "g-fb bad";
        fb.replaceChildren(
          el("b", null, "Chưa khớp! Thẻ «" + picked.label + "» không thuộc ô này."),
          el("div", null, "Đáp án đúng của ô này: " + target.label),
          el("div", "g-exp", target.desc || "")
        );
        fb.hidden = false;
        render();
        return false;
      }

      const stateCls = (base, it, isBlank) =>
        base + (it.isRoot ? " is-root" : "") + (isBlank ? " is-blank" : "") +
        (filled.has(it.id) ? " is-filled" : "") + (wrongId === it.id ? " is-wrong" : "");

      const makeLeafRow = (it, prefix) => {
        const isBlank = blankSet.has(it.id) && !filled.has(it.id);
        const row = el("div", it.isRoot ? "df-root-box" : stateCls("df-leaf", it, isBlank));
        row.append(el("span", null, (prefix || "") + (isBlank ? "Ô trống — thả thẻ vào đây" : it.label)));
        if (it.note) row.append(el("span", "df-note", it.note));
        if (isBlank) { row.dataset.drop = it.id; row.onclick = () => { if (selectedId) handleDrop(selectedId, it.id); }; }
        return row;
      };

      function renderFlowchartSvg() {
        const wrap = el("div", "df-svg-wrap");
        const svg = svgEl("svg", { class: "df-svg", viewBox: "0 0 " + d.width + " " + d.height, role: "img", "aria-label": d.label });
        const defs = svgEl("defs");
        const mk = svgEl("marker", { id: "df-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto" });
        mk.append(svgEl("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: "var(--line-strong)" }));
        defs.append(mk); svg.append(defs);

        for (const e of d.edges) {
          const s = byId.get(e.from), t = byId.get(e.to);
          if (!s || !t) continue;
          const x1 = s.x + s.w / 2, y1 = s.y + s.h, x2 = t.x + t.w / 2, y2 = t.y, midY = (y1 + y2) / 2;
          const pathD = (Math.abs(x1 - x2) < 2 || y2 < y1)
            ? ("M " + x1 + " " + y1 + " L " + x2 + " " + y2)
            : ("M " + x1 + " " + y1 + " L " + x1 + " " + midY + " L " + x2 + " " + midY + " L " + x2 + " " + y2);
          svg.append(svgEl("path", { class: "df-edge", d: pathD, "marker-end": "url(#df-arrow)" }));
        }
        for (const it of d.items) {
          const fo = svgEl("foreignObject", { x: it.x, y: it.y, width: it.w, height: it.h });
          const isBlank = blankSet.has(it.id) && !filled.has(it.id);
          const box = el("div", stateCls("df-node", it, isBlank), isBlank ? "Ô trống" : it.label);
          box.title = isBlank ? "Thả nhãn vào ô này" : it.label;
          if (isBlank) { box.dataset.drop = it.id; box.onclick = () => { if (selectedId) handleDrop(selectedId, it.id); }; }
          fo.append(box); svg.append(fo);
        }
        wrap.append(svg);
        board.replaceChildren(wrap);
      }

      function renderBoard() {
        if (d.kind === "flowchart" && !mq.matches) { renderFlowchartSvg(); return; }
        const wrap = el("div", "df-tree");
        if (d.kind === "flowchart") {
          wrap.dataset.view = "list";
          GameDiagramFillLogic.sortFlowchartSteps(d.items).forEach((it, i) => wrap.append(makeLeafRow(it, (i + 1) + ". ")));
        } else {
          wrap.append(el("div", "df-root-box", d.root));
          for (const br of d.branches) {
            const bBox = el("div", "df-branch");
            bBox.append(el("div", "df-branch-h", br.title));
            br.items.forEach(it => bBox.append(makeLeafRow(it, "")));
            wrap.append(bBox);
          }
        }
        board.replaceChildren(wrap);
      }

      function render() {
        progChip.textContent = "Đã lấp " + filled.size + "/" + blankSet.size + " ô";
        renderBoard();
        if (selectedId && byId.has(selectedId)) {
          fullBox.textContent = "Đang chọn thẻ: " + byId.get(selectedId).label;
          fullBox.hidden = false;
        } else fullBox.hidden = true;
        trayBox.replaceChildren();
        for (const id of tray) {
          const it = byId.get(id);
          const btn = el("button", "df-chip" + (selectedId === id ? " is-sel" : ""));
          btn.type = "button"; btn.dataset.drag = id; btn.title = it.label;
          btn.append(el("span", "df-chip-txt", it.label));
          btn.onclick = () => { selectedId = selectedId === id ? null : id; render(); };
          trayBox.append(btn);
        }
        if (dd) dd.refresh();
      }

      rerenderView = render;
      dd = DragDrop.attach(card, {
        cardSelector: "[data-drag]", dropSelector: "[data-drop]",
        onDrop: (cardEl, zoneEl) => handleDrop(cardEl.dataset.drag, zoneEl.dataset.drop)
      });
      render();
    }

    sel.onchange = () => { curIdx = Number(sel.value) || 0; mountDiagram(); };
    mountDiagram();
    return () => {
      if (dd) { dd.destroy(); dd = null; }
      if (mq.removeEventListener) mq.removeEventListener("change", onMq);
    };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "diagram-fill", setup });
  return { setup };
})();
