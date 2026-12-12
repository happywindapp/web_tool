// Logic thuần cho Game #2: Xếp quy trình — tìm đường đơn dài nhất (4–8 bước).
const GameProcessSequenceLogic = (() => {
  const MIN_STEPS = 4;
  const MAX_STEPS = 8;
  const DFS_CAP = 12;

  const cleanText = s => String(s || "").replace(/\s*\n+\s*/g, " · ").replace(/\s+/g, " ").trim();

  function longestSimplePath(nodes, edges) {
    if (!Array.isArray(nodes) || !nodes.length) return [];
    const byId = new Map();
    const adj = new Map();
    const indeg = new Map();
    for (const n of nodes) {
      if (!n || !n.id) continue;
      byId.set(n.id, n);
      adj.set(n.id, []);
      indeg.set(n.id, 0);
    }
    for (const e of (edges || [])) {
      if (!e || !byId.has(e.from) || !byId.has(e.to) || e.from === e.to) continue;
      const list = adj.get(e.from);
      if (!list.includes(e.to)) {
        list.push(e.to);
        indeg.set(e.to, indeg.get(e.to) + 1);
      }
    }
    let starts = [...byId.keys()].filter(id => indeg.get(id) === 0);
    if (!starts.length) starts = [[...byId.keys()][0]];

    let best = [];
    let visits = 0;
    const vis = new Set();
    function dfs(u, path) {
      if (++visits > 5000) return;
      if (path.length > best.length) best = path.slice();
      if (path.length >= DFS_CAP) return;
      for (const v of adj.get(u)) {
        if (vis.has(v)) continue;
        vis.add(v);
        path.push(v);
        dfs(v, path);
        path.pop();
        vis.delete(v);
      }
    }
    for (const s of starts) {
      vis.add(s);
      dfs(s, [s]);
      vis.delete(s);
    }
    return best.slice(0, MAX_STEPS).map(id => byId.get(id));
  }

  function extractProcesses(data) {
    const out = [];
    const fcs = data?.diagram?.flowcharts || [];
    for (const fc of fcs) {
      if (!fc || !Array.isArray(fc.nodes) || !Array.isArray(fc.edges)) continue;
      const path = longestSimplePath(fc.nodes, fc.edges);
      if (path.length >= MIN_STEPS && path.length <= MAX_STEPS) {
        out.push({
          id: "fc:" + (fc.id || out.length),
          label: "Lưu đồ: " + (fc.label || fc.id || ("Lưu đồ " + (out.length + 1))),
          topic: fc.label || "",
          steps: path.map((n, i) => ({
            id: String(n.id),
            order: i,
            text: cleanText(n.text),
            desc: n.desc || (Array.isArray(n.points) ? n.points[0] : "") || ""
          }))
        });
      }
    }
    const models = data?.models || [];
    for (const m of models) {
      if (!m || m.type !== "swimlane" || !Array.isArray(m.steps)) continue;
      let path = Array.isArray(m.edges) && m.edges.length
        ? longestSimplePath(m.steps, m.edges)
        : m.steps.slice().sort((a, b) => (a.num || 0) - (b.num || 0)).slice(0, MAX_STEPS);
      if (path.length >= MIN_STEPS && path.length <= MAX_STEPS) {
        out.push({
          id: "sw:" + (m.id || out.length),
          label: "Swimlane: " + cleanText(m.title || m.label || "Quy trình"),
          topic: cleanText(m.title || m.label || ""),
          steps: path.map((s, i) => ({
            id: String(s.id),
            order: i,
            text: cleanText(s.title) + (s.sub ? " (" + cleanText(s.sub) + ")" : ""),
            desc: s.desc || (Array.isArray(s.points) ? s.points[0] : "") || ""
          }))
        });
      }
    }
    return out;
  }

  function shuffleSteps(steps, rng) {
    if (steps.length < 2) return steps.slice();
    let arr = rng.shuffle(steps);
    if (arr.every((s, i) => s.id === steps[i].id)) arr = arr.slice(1).concat(arr[0]);
    return arr;
  }

  function calcProcessStars(checks, hints) {
    if (checks <= 1 && hints === 0) return 3;
    if (checks + hints <= 3) return 2;
    if (checks + hints <= 5) return 1;
    return 0;
  }

  return { longestSimplePath, extractProcesses, shuffleSteps, calcProcessStars, MIN_STEPS, MAX_STEPS };
})();
