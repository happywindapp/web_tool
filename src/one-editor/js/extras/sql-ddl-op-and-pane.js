// SQL DDL → ERD (Mermaid / DBML) & Struct (TS / Go / C# / Java) op + 1-click ERD button from SQLite databases in PvSql.
const SqlDdlOp = (() => {
  const TARGETS = [["mermaid", "Mermaid erDiagram"], ["dbml", "DBML"], ["ts", "TypeScript interface"], ["go", "Go struct"], ["cs", "C# class"], ["java", "Java class"]];
  const LANG_OF = { mermaid: "Mermaid", dbml: "DBML", ts: "TypeScript", go: "Go", cs: "C#", java: "Java" };

  function generate(schema, target) {
    if (target === "mermaid") return SqlDdlPure.toMermaid(schema);
    if (target === "dbml") return SqlDdlPure.toDbml(schema);
    return SqlDdlPure.toStructs(schema, target);
  }

  function run(text, c) {
    const s = PowerTools.state(c.id, "sql-erd");
    const target = s.target || "mermaid";
    const schema = SqlDdlPure.parse(text);
    if (!schema.tables.length) throw new Error(T("Không tìm thấy câu lệnh CREATE TABLE nào."));
    const out = generate(schema, target);
    return { text: out, view: { kind: "sql-erd", srcId: c.id, target, schema, text: out }, notes: [T("{t} bảng · {f} khoá ngoại.", { t: schema.tables.length, f: schema.fks.length }), ...(schema.skipped.length ? [T("⚠ Không chuyển được: {list}", { list: schema.skipped.slice(0, 8).join(" · ") })] : [])] };
  }

  function openMermaidTab(mermaidText, name = "schema-erd.mmd") {
    const doc = Docs.create({ kind: "temp", name, lang: "Mermaid", text: mermaidText });
    Views.open(doc, Views.focused, true);
    OutputLink.run(doc, "preview");
  }

  return { TARGETS, LANG_OF, generate, run, openMermaidTab };
})();

const PvSqlErd = {
  create(p) {
    const { mk, button } = PowerUi;
    const sel = mk("select", ""), prevB = button("", () => last && SqlDdlOp.openMermaidTab(SqlDdlPure.toMermaid(last.schema)));
    const copyB = button("", () => last && Dom.copy(out.value).then(ok => ok && StatusBar.msg(T("✔ Đã chép."), "good")));
    const bar = mk("div", "sql-actions"), info = mk("div", "sql-info"), out = mk("textarea", "sql-box an-out", null, { readOnly: true, rows: 16, spellcheck: false });
    let last = null;
    for (const [k, label] of SqlDdlOp.TARGETS) sel.append(new Option(label, k));
    sel.onchange = () => {
      if (!last) return;
      PowerTools.state(last.srcId, "sql-erd").target = sel.value;
      const src = Docs.get(last.srcId);
      if (src) OutputLink.run(src, "sql-erd", true);
    };
    bar.append(sel, prevB, copyB);
    const v = { el: mk("div", "pv-sql"), tools: [] };
    v.el.append(bar, info, out);
    v.labels = () => {
      p.type.textContent = "SQL DDL → ERD / Struct";
      prevB.textContent = T("🗺 Mở sơ đồ Mermaid");
      copyB.textContent = T("⧉ Chép");
    };
    v.show = d => {
      last = d;
      sel.value = d.target;
      out.value = d.text;
      prevB.disabled = !d.schema.tables.length;
      info.textContent = T("{t} bảng · {f} quan hệ khoá ngoại.", { t: d.schema.tables.length, f: d.schema.fks.length });
      return true;
    };
    return v;
  },
};
