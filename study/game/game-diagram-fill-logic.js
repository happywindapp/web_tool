// Logic thuần cho Game #1: Lấp sơ đồ — chuẩn hóa 4 loại sơ đồ và chọn ô che theo level.
const GameDiagramFillLogic = (() => {
  const LEVEL_RATIOS = { 1: 0.3, 2: 0.5, 3: 0.7 };
  const clean = s => String(s || "").replace(/\s*\n+\s*/g, " · ").replace(/\s+/g, " ").trim();

  function sortFlowchartSteps(nodes) {
    return (nodes || []).slice().sort((a, b) => ((a.y || 0) - (b.y || 0)) || ((a.x || 0) - (b.x || 0)));
  }

  function buildFlowchart(fc, idx) {
    const nodes = Array.isArray(fc?.nodes) ? fc.nodes : [];
    const edges = Array.isArray(fc?.edges) ? fc.edges : [];
    const indeg = new Map(nodes.map(n => [n.id, 0]));
    for (const e of edges) if (indeg.has(e.to)) indeg.set(e.to, indeg.get(e.to) + 1);
    let rootIds = new Set(nodes.filter(n => indeg.get(n.id) === 0).map(n => n.id));
    if (!rootIds.size && nodes.length) rootIds.add(nodes[0].id);

    const items = nodes.map(n => ({
      id: String(n.id),
      label: clean(n.text),
      desc: n.desc || (Array.isArray(n.points) ? n.points[0] : "") || "",
      isRoot: rootIds.has(n.id),
      blankable: !rootIds.has(n.id),
      x: Number(n.x) || 0, y: Number(n.y) || 0, w: Number(n.w) || 180, h: Number(n.h) || 56
    }));
    return {
      id: "fc:" + (fc.id || idx),
      kind: "flowchart",
      label: "Lưu đồ: " + (fc.label || ("Lưu đồ " + (idx + 1))),
      topic: fc.label || "",
      width: Number(fc.width) || 920,
      height: Number(fc.height) || 600,
      edges: edges.map(e => ({ from: String(e.from), to: String(e.to), label: e.label || "" })),
      items
    };
  }

  function buildTree(t, idx) {
    const items = [];
    const branches = [];
    const rootText = clean(t.root || t.label || "Cây kiến thức");
    (t.branches || []).forEach((b, bi) => {
      const bItems = [];
      (b.items || []).forEach((it, ii) => {
        if (!it || !it.name) return;
        const id = "t" + bi + "-" + ii;
        const item = { id, label: clean(it.name), note: clean(it.note), desc: clean(it.note), isRoot: false, blankable: true };
        items.push(item);
        bItems.push(item);
      });
      if (bItems.length) branches.push({ title: clean(b.title), items: bItems });
    });
    return {
      id: "tree:" + (t.id || idx), kind: "tree",
      label: "Cây kiến thức: " + (t.label || rootText),
      topic: t.label || rootText, root: rootText, branches, items
    };
  }

  function buildMindmap(mm) {
    const items = [];
    const branches = [];
    const rootText = clean(mm.title || "Sơ đồ tư duy");
    (mm.branches || []).forEach((b, bi) => {
      const bItems = [];
      (b.children || []).forEach((ch, ci) => {
        if (!ch || !ch.label) return;
        const id = "m" + bi + "-" + ci;
        const item = { id, label: clean(ch.label), note: clean(ch.desc), desc: clean(ch.desc), isRoot: false, blankable: true };
        items.push(item);
        bItems.push(item);
      });
      if (bItems.length) branches.push({ title: clean(b.label), items: bItems });
    });
    return {
      id: "mm:root", kind: "mindmap",
      label: "Sơ đồ tư duy: " + rootText,
      topic: rootText, root: rootText, branches, items
    };
  }

  function buildFishbone(fb, idx) {
    const items = [];
    const branches = [];
    const rootText = clean(fb.effect || fb.label || "Xương cá");
    (fb.ribs || []).forEach((r, ri) => {
      const bItems = [];
      (r.causes || []).forEach((c, ci) => {
        const txt = clean(c);
        if (!txt) return;
        const id = "f" + ri + "-" + ci;
        const item = { id, label: txt, note: "", desc: clean(r.desc || ""), isRoot: false, blankable: true };
        items.push(item);
        bItems.push(item);
      });
      if (bItems.length) branches.push({ title: clean(r.title), items: bItems });
    });
    return {
      id: "fb:" + (fb.id || idx), kind: "fishbone",
      label: "Xương cá: " + (fb.label || rootText),
      topic: fb.label || rootText, root: rootText, branches, items
    };
  }

  function extractDiagrams(data) {
    const g = data?.diagram || {};
    const out = [];
    (g.flowcharts || []).forEach((fc, i) => {
      const d = buildFlowchart(fc, i);
      if (d.items.some(x => x.blankable)) out.push(d);
    });
    (g.trees || []).forEach((t, i) => {
      const d = buildTree(t, i);
      if (d.items.length) out.push(d);
    });
    if (g.mindmap) {
      const d = buildMindmap(g.mindmap);
      if (d.items.length) out.push(d);
    }
    (g.fishbones || []).forEach((fb, i) => {
      const d = buildFishbone(fb, i);
      if (d.items.length) out.push(d);
    });
    return out;
  }

  function selectBlanks(diagram, level, rng) {
    const ratio = LEVEL_RATIOS[level] || LEVEL_RATIOS[1];
    const pool = (diagram?.items || []).filter(it => it && it.blankable && !it.isRoot);
    if (!pool.length) return [];
    const count = Math.max(1, Math.min(pool.length, Math.round(pool.length * ratio)));
    return rng.shuffle(pool).slice(0, count).map(it => it.id);
  }

  return { LEVEL_RATIOS, sortFlowchartSteps, extractDiagrams, selectBlanks };
})();
