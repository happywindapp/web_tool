const GraphvizDotEngine = (() => {
  const keywords = new Set("digraph graph subgraph strict node edge rankdir shape style fillcolor color fontname fontsize label labelloc compound layout overlap splines nodesep ranksep dir arrowhead arrowtail penwidth weight constraint same min max".split(" "));
  const LAYOUTS = ["dot", "neato", "fdp", "circo", "twopi"];

  function errorOf(msg) {
    const m = /line\s+(\d+)/i.exec(msg);
    return new DiagramError(msg, { line: m ? +m[1] : 0, syntax: /syntax error/i.test(msg) });
  }

  async function render(code, cfg) {
    const engine = LAYOUTS.includes(cfg.engine) ? cfg.engine : "dot";
    try {
      return { svg: Graphviz.svg(code, engine), type: `Graphviz (${engine})`, bg: "#ffffff" };
    } catch (e) {
      throw errorOf(String(e?.message || e));
    }
  }

  async function exportDrawio(code, cfg, name = "Graphviz") {
    const engine = LAYOUTS.includes(cfg.engine) ? cfg.engine : "dot";
    try {
      const out = DotToDrawio.buildWithWarnings(Graphviz.json(code, engine), { kind: "graphviz", name });
      return { xml: out.xml, warnings: out.warnings };
    } catch (e) {
      throw errorOf(String(e?.message || e));
    }
  }

  return {
    id: "graphviz", label: "Graphviz", lib: "Graphviz", ext: ".dot", accept: ".dot,.gv,.md,.txt", fence: "dot",
    defaultConfig: "{}", comment: "//.*$|/\\*[\\s\\S]*?\\*/|^\\s*#.*$", keywords, errorOf, exportDrawio,
    placeholder: "Gõ mã Graphviz DOT, ví dụ: digraph G {\n  A -> B\n}",
    get samples() { return GRAPHVIZ_SAMPLES; },
    firstSample: "flow",
    controls: [
      { key: "engine", title: "Thuật toán bố cục", dflt: "dot", options: LAYOUTS.map(l => [l, `Layout: ${l}`]) },
    ],
    ready: () => Graphviz.ready(),
    render,
  };
})();
if (typeof module !== "undefined") module.exports = { GraphvizDotEngine };
