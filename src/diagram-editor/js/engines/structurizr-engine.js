const StructurizrEngine = (() => {
  const keywords = new Set("workspace model views styles person softwareSystem softwaresystem container component group deploymentEnvironment deploymentenvironment deploymentNode deploymentnode infrastructureNode infrastructurenode softwareSystemInstance softwaresysteminstance containerInstance containerinstance instances deployment dynamic tags description technology include exclude autoLayout autolayout systemLandscape systemContext element relationship background color shape this title !identifiers".split(" "));

  const message = i => `${i.line}: ${T(i.msg, i.args)}`;

  function parseWorkspace(code) {
    const ws = StructurizrParser.parse(code);
    if (ws.errors.length) throw new DiagramError(ws.errors.map(message).join("\n"), { line: ws.errors[0].line, syntax: true });
    const views = StructurizrViews.list(ws);
    if (!views.length) throw new DiagramError(T("Workspace chưa có phần tử nào để vẽ."), { syntax: true });
    return { ws, views };
  }

  async function render(code, cfg) {
    const { ws, views } = parseWorkspace(code);
    const view = views.find(v => v.id === cfg.view) || views[0];
    const drills = StructurizrViews.drillMap(ws, view, views);
    const out = StructurizrViews.dot(ws, view, { rankdir: cfg.rankdir, legend: cfg.legend, drillMap: drills });
    if (!out.count) throw new DiagramError(T("View “{name}” không có phần tử nào.", { name: view.label }), { line: view.line || 0 });
    return {
      svg: Graphviz.svg(out.text), type: view.label, bg: "#ffffff",
      warnings: [...ws.warnings, ...out.warnings].map(message),
      pick: { key: "view", value: view.id, title: T("Chọn view cần vẽ"), options: views.map(v => [v.id, v.label]) },
      drillMap: drills,
      viewCount: views.length,
    };
  }

  async function renderAllViews(code, cfg) {
    await Graphviz.ready();
    const { ws, views } = parseWorkspace(code);
    const items = [];
    for (const v of views) {
      const drills = StructurizrViews.drillMap(ws, v, views);
      const out = StructurizrViews.dot(ws, v, { rankdir: cfg.rankdir, legend: cfg.legend, drillMap: drills });
      if (out.count) items.push({ id: v.id, label: v.label, svg: Graphviz.svg(out.text), drillMap: drills });
    }
    return items;
  }

  async function exportDrawio(code, cfg) {
    await Graphviz.ready();
    const { ws, views } = parseWorkspace(code);
    const pages = [];
    for (const v of views) {
      const out = StructurizrViews.dot(ws, v, { rankdir: cfg.rankdir, legend: cfg.legend });
      if (out.count) pages.push({ kind: "structurizr", id: v.id, name: v.label, ws, view: v, json: Graphviz.json(out.text, "dot") });
    }
    if (!pages.length) throw new DiagramError(T("Không có view nào để xuất."));
    const built = DotToDrawio.buildMulti(pages);
    return { xml: built.xml, warnings: [...ws.warnings.map(message), ...built.warnings], pageCount: pages.length };
  }

  return {
    id: "structurizr", label: "Structurizr", lib: "Graphviz", ext: ".dsl", accept: ".dsl,.md,.txt", fence: "structurizr",
    defaultConfig: "{}", comment: "(?://|^\\s*#).*$|/\\*[\\s\\S]*?\\*/", keywords, renderAllViews, exportDrawio,
    placeholder: "Gõ Structurizr DSL, ví dụ: workspace {\n  model {\n    user = person \"User\"\n  }\n}",
    get samples() { return STRUCTURIZR_SAMPLES; },
    firstSample: "banking",
    controls: [
      { key: "rankdir", title: "Hướng bố cục", dflt: "auto", options: [["auto", "Hướng: theo DSL"], ["TB", "Trên → dưới"], ["LR", "Trái → phải"]] },
      { key: "legend", title: "Chú thích ký hiệu C4", dflt: "hide", options: [["hide", "Ẩn chú thích"], ["show", "Hiện chú thích"]] },
    ],
    ready: () => Graphviz.ready(),
    render,
  };
})();
