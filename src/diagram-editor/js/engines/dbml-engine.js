const DbmlEngine = (() => {
  const keywords = new Set("Table table Ref ref Enum enum Project project TableGroup tablegroup TablePartial Note note indexes as pk primary key unique increment null not default delete update cascade headercolor".split(" "));
  let lastParsed = null;

  async function ready() {
    await VendorScripts.load("dbml");
    await Graphviz.ready();
  }

  // Compiler positions are 0-based; EOF errors carry the end of the file.
  const lineOf = e => (e.nodeOrToken?.startPos?.line ?? -1) + 1;

  function parse(code) {
    const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
    layout.setSource(file, code);
    const report = new DbmlParse.Compiler(layout).interpretFile(file), errors = report.getErrors();
    if (errors.length) {
      const sorted = [...errors].sort((a, b) => lineOf(a) - lineOf(b));
      throw new DiagramError(sorted.map(e => `${lineOf(e)}: ${e.diagnostic}`).join("\n"), { line: lineOf(sorted[0]), syntax: true });
    }
    const db = report.getValue();
    if (!db?.tables?.length) throw new DiagramError(T("Chưa có bảng nào (cần ít nhất 1 khối Table)."), { syntax: true, what: T("Chưa có bảng nào") });
    return db;
  }

  function tableAt(nodeId) {
    const m = /^t(\d+)$/.exec(String(nodeId || ""));
    const t = m && lastParsed?.tables?.[+m[1]];
    if (!t) return null;
    return { key: DbmlToDot.keyOf(t.schemaName, t.name), title: DbmlToDot.titleOf(t) };
  }

  let activeDiff = null, activeDiffOnly = false;
  function setDiff(diff, diffOnly = false) { activeDiff = diff || null; activeDiffOnly = !!diffOnly; }
  function getDiff() { return { diff: activeDiff, diffOnly: activeDiffOnly }; }

  function resolveView(db, cfg) {
    const groups = db.tableGroups || [], warnings = [];
    const near = activeDiff ? null : DbmlToDot.parseNear(cfg.group);
    let nearOpt = null;
    if (near) {
      const set = DbmlToDot.visibleTables(db, cfg.group);
      if (set) {
        nearOpt = [`near:${near.hops}:${near.tableKey}`, T("Quanh {table} · {n} bước ({count} bảng)", { table: near.display, n: near.hops, count: set.size })];
      } else {
        warnings.push(T("Không tìm thấy bảng “{table}” — đang hiện toàn bộ sơ đồ.", { table: near.display }));
      }
    }
    const opts = !activeDiff && (groups.length || nearOpt) ? [
      ["all", groups.length ? T("Mọi nhóm ({n} bảng)", { n: db.tables.length }) : T("Mọi bảng ({n} bảng)", { n: db.tables.length })],
      ...(nearOpt ? [nearOpt] : []),
      ...groups.flatMap(g => [
        [`rel:${g.name}`, T("Nhóm: {name} (+ liên kết)", { name: g.name })],
        [`only:${g.name}`, T("Chỉ nhóm: {name}", { name: g.name })],
      ]),
    ] : null;
    const desired = nearOpt ? nearOpt[0] : cfg.group;
    const valid = opts && opts.some(o => o[0] === desired) ? desired : "all";
    return { opts, valid, warnings };
  }

  async function render(code, cfg) {
    const db = parse(code);
    lastParsed = db;
    const { opts, valid, warnings } = resolveView(db, cfg);
    return {
      svg: Graphviz.svg(DbmlToDot.build(db, { ...cfg, group: valid, diff: activeDiff, diffOnly: activeDiffOnly })),
      type: activeDiff ? T("So sánh schema ({n} bảng)", { n: db.tables.length }) : T("{n} bảng", { n: db.tables.length }),
      bg: "#ffffff",
      warnings,
      pick: opts ? { key: "group", value: valid, title: T("Lọc theo TableGroup"), options: opts } : null,
    };
  }

  async function exportDrawio(code, cfg, name = "DBML ERD") {
    await ready();
    const db = parse(code);
    const { valid, warnings } = resolveView(db, cfg);
    const effCfg = { ...cfg, group: valid };
    const dot = DbmlToDot.build(db, { ...effCfg, diff: activeDiff, diffOnly: activeDiffOnly });
    const out = DotToDrawio.buildWithWarnings(Graphviz.json(dot, "dot"), { kind: "dbml", name, db, cfg: effCfg, diff: activeDiff });
    return { xml: out.xml, warnings: [...warnings, ...out.warnings] };
  }

  return {
    id: "dbml", label: "DBML", lib: "DBML", ext: ".dbml", accept: ".dbml,.md,.txt", fence: "dbml",
    defaultConfig: "{}", comment: "//.*$", keywords, parse, lastDb: () => lastParsed, tableAt, setDiff, getDiff, exportDrawio,
    placeholder: "Gõ mã DBML, ví dụ: Table users {\n  id int [pk]\n}",
    get samples() { return DBML_SAMPLES; },
    firstSample: "shop",
    controls: [
      { key: "rankdir", title: "Hướng bố trí bảng", dflt: "LR", options: [["LR", "Trái → phải"], ["TB", "Trên → dưới"]] },
      { key: "fields", title: "Cột hiển thị trong mỗi bảng", dflt: "all", options: [["all", "Mọi cột"], ["keys", "Chỉ cột khoá"]] },
      { key: "enums", title: "Hiển thị bảng Enum", dflt: "show", options: [["show", "Hiện Enum"], ["hide", "Ẩn Enum"]] },
    ],
    ready, render,
  };
})();
