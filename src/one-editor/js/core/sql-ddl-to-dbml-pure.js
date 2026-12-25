// Parsed SQL DDL (SqlDdlScript) → DBML text; dropped lists what DBML could not take (e.g. a foreign key to a table that is not in the script).
const SqlDdlToDbml = (() => {
  const RESERVED = new Set(["note", "indexes", "ref", "table", "enum", "project", "tablegroup", "checks", "as"]);
  const id = s => /^[A-Za-z_]\w*$/.test(s) && !RESERVED.has(s.toLowerCase()) ? s : `"${String(s).replace(/"/g, "'")}"`;
  const str = s => `'${String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\s*\r?\n\s*/g, " ")}'`;
  const tick = s => "`" + String(s).replace(/`/g, "'") + "`";
  const DEFAULT_SCHEMA = /^(?:|dbo|public)$/i;

  function write(schema) {
    const dropped = [], lines = [], enumNames = new Set(), all = schema.enums || [];
    // Schema names stay only when the script really has more than one.
    const seen = new Set(schema.tables.map(t => DEFAULT_SCHEMA.test(t.schema || "") ? "" : t.schema.toLowerCase())), many = seen.size > 1;
    const full = (s, name) => many && !DEFAULT_SCHEMA.test(s || "") ? `${id(s)}.${id(name)}` : id(name);

    const addEnum = (name, values) => { enumNames.add(name.toLowerCase()); lines.push(`Enum ${id(name)} {`, ...[...new Set(values)].map(v => "  " + (/^[A-Za-z_]\w*$/.test(v) ? v : `"${v.replace(/"/g, "'")}"`)), "}", ""); };
    const low = s => String(s || "").toLowerCase(), twins = e => all.some(x => x !== e && low(x.name) === low(e.name) && low(x.schema) !== low(e.schema) && x.values.join("\n") !== e.values.join("\n"));
    const enumName = e => twins(e) && e.schema ? `${e.schema}_${e.name}` : e.name;
    for (const e of all) if (e.values.length && !enumNames.has(low(enumName(e)))) addEnum(enumName(e), e.values);

    const typeOf = (t, c) => {
      if (c.enum?.length) { const name = `${t.name}_${c.name}`; if (!enumNames.has(name.toLowerCase())) addEnum(name, c.enum); return id(name); }
      const named = all.filter(e => low(e.name) === low(c.type)), known = named.find(e => low(e.schema) === low(c.typeSchema)) || named[0];
      if (known) return id(enumName(known));
      const type = (c.typeExact ? c.type : c.type.replace(/'[^']*'|[^']+/g, m => m[0] === "'" ? m : m.toLowerCase())).replace(/^(big|small)?serial\d?$/, (m, k) => (k || "") + "int");
      return /^[a-z_]\w*(?:\((?:\d+|max)(?:,-?\d+)?\))?$/.test(type) ? type : `"${type.replace(/"/g, "'")}"`;
    };
    const defOf = d => d.kind === "string" ? str(d.v) : d.kind === "expr" ? tick(d.v) : d.v;

    for (const t of schema.tables) {
      const body = [];
      for (const c of t.cols) {
        if (c.calc) dropped.push(`${t.name}.${c.name} = …`);
        const attrs = [c.pk && "pk", c.auto && "increment", c.notNull && !c.pk && "not null", c.uk && !c.pk && "unique", c.def && `default: ${defOf(c.def)}`, c.note && `note: ${str(c.note)}`].filter(Boolean);
        body.push(`  ${id(c.name)} ${typeOf(t, c)}${attrs.length ? ` [${attrs.join(", ")}]` : ""}`);
      }
      const own = new Set(t.cols.map(c => c.name)), groups = [...(t.uks || []).filter(g => g.length > 1).map(g => ({ cols: g, unique: true })), ...(t.indexes || [])];
      const idx = groups.filter(x => x.cols.length && x.cols.every(c => typeof c !== "string" || own.has(c)));
      for (const x of groups) if (!idx.includes(x)) dropped.push(`INDEX ${t.name}(${x.cols.map(c => c.expr || c).join(", ")})`);
      if (idx.length) body.push("", "  indexes {", ...idx.map(x => {
        const cols = x.cols.map(c => typeof c === "string" ? id(c) : tick(c.expr)), set = [x.unique && "unique", x.name && `name: ${str(x.name)}`].filter(Boolean);
        return `    ${cols.length > 1 ? `(${cols.join(", ")})` : cols[0]}${set.length ? ` [${set.join(", ")}]` : ""}`;
      }), "  }");
      if (t.note) body.push("", `  Note: ${str(t.note)}`);
      lines.push(`Table ${full(t.schema, t.name)} {`, ...body, "}", "");
    }

    const refs = new Set();
    for (const f of schema.fks) {
      if (f.outside || !f.fromCols.length || f.fromCols.length !== f.toCols.length) { dropped.push(`FK ${f.fromTable}(${f.fromCols.join(", ")}) → ${f.toTable}`); continue; }
      const end = (s, t, cols) => `${full(s, t)}.${cols.length > 1 ? `(${cols.map(id).join(", ")})` : id(cols[0])}`;
      const set = [f.onDelete && `delete: ${f.onDelete}`, f.onUpdate && `update: ${f.onUpdate}`].filter(Boolean);
      refs.add(`Ref: ${end(f.fromSchema, f.fromTable, f.fromCols)} > ${end(f.toSchema, f.toTable, f.toCols)}${set.length ? ` [${set.join(", ")}]` : ""}`);
    }
    return { text: [...lines, ...refs].join("\n").trim() + "\n", dropped };
  }
  return { write };
})();
if (typeof module !== "undefined") module.exports = { SqlDdlToDbml };
