// Suggests probable foreign keys by column name (<table_singular>_id / <Table>Id) when DB has no declared FK.
const FkGuess = (() => {
  const DEFAULT_SCHEMA = /^(?:|dbo|public)$/i;
  const colKey = (schema, table, col) => `${String(schema || "").toLowerCase()}\0${String(table || "").toLowerCase()}\0${String(col || "").toLowerCase()}`;

  function typeFamily(raw) {
    const t = String(raw || "").toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+unsigned$/, "").trim();
    if (/^(?:bigint|bigserial|int8)$/.test(t)) return "bigint";
    if (/^(?:smallint|smallserial|int2|tinyint)$/.test(t)) return "smallint";
    if (/^(?:int|integer|serial|int4|mediumint)$/.test(t)) return "int";
    if (/^(?:uuid|uniqueidentifier)$/.test(t)) return "uuid";
    if (/^(?:varchar|nvarchar|char|nchar|text|ntext|character varying|character)$/.test(t)) return "text";
    return t;
  }

  function stemWord(word) {
    const w = String(word || "").toLowerCase().replace(/_/g, "");
    const out = new Set([w]);
    if (w.endsWith("ies") && w.length > 3) out.add(w.slice(0, -3) + "y");
    if (/(?:ses|xes|zes|ches|shes)$/.test(w) && w.length > 3) out.add(w.slice(0, -2));
    if (w.endsWith("s") && !w.endsWith("ss") && w.length > 2) out.add(w.slice(0, -1));
    return out;
  }

  function candidateBase(colName) {
    const m1 = /^(.+)_id$/i.exec(colName);
    if (m1) return m1[1].toLowerCase();
    const m2 = /^(\w*[a-z0-9])I[dD]$/.exec(colName);
    if (m2) return m2[1].toLowerCase();
    return "";
  }

  function suggest(schema) {
    const tables = schema?.tables || [], fks = schema?.fks || [];
    const covered = new Set();
    for (const f of fks) {
      for (const c of f.fromCols || []) covered.add(colKey(f.fromSchema, f.fromTable, c));
    }

    // Index tables that have a single-column PK, keyed by stemmed name(s).
    const byStem = new Map();
    for (const t of tables) {
      const pkCols = t.cols.filter(c => c.pk);
      if (pkCols.length !== 1) continue;
      const pk = pkCols[0], entry = { table: t, pk, fam: typeFamily(pk.type) };
      for (const st of stemWord(t.name)) {
        if (!byStem.has(st)) byStem.set(st, []);
        byStem.get(st).push(entry);
      }
    }

    const suggestions = [];
    for (const t of tables) {
      for (const c of t.cols) {
        if (c.pk && t.cols.filter(x => x.pk).length === 1) continue;
        if (covered.has(colKey(t.schema, t.name, c.name))) continue;
        const base = candidateBase(c.name);
        if (!base) continue;
        const myFam = typeFamily(c.type);
        const matches = new Map();
        for (const st of stemWord(base)) {
          for (const entry of byStem.get(st) || []) {
            if (entry.fam !== myFam) continue;
            const tk = `${entry.table.schema.toLowerCase()}\0${entry.table.name.toLowerCase()}`;
            matches.set(tk, entry);
          }
        }
        // Ambiguous (0 or >=2 candidates) -> never guess.
        if (matches.size !== 1) continue;
        const hit = [...matches.values()][0];
        if (hit.table === t) continue;
        suggestions.push({
          fromSchema: t.schema, fromTable: t.name, fromCol: c.name,
          toSchema: hit.table.schema, toTable: hit.table.name, toCol: hit.pk.name,
        });
      }
    }
    return suggestions;
  }

  function appendToDbml(dbml, selected, tables) {
    if (!selected?.length) return dbml;
    const seen = new Set((tables || []).map(t => DEFAULT_SCHEMA.test(t.schema || "") ? "" : t.schema.toLowerCase()));
    const many = seen.size > 1;
    const id = s => /^[A-Za-z_]\w*$/.test(s) ? s : `"${String(s).replace(/"/g, "'")}"`;
    const full = (s, name) => many && !DEFAULT_SCHEMA.test(s || "") ? `${id(s)}.${id(name)}` : id(name);
    const note = typeof T === "function" ? T("đoán theo tên cột") : "guessed from column name";
    const lines = selected.map(s => `Ref: ${full(s.fromSchema, s.fromTable)}.${id(s.fromCol)} > ${full(s.toSchema, s.toTable)}.${id(s.toCol)} // ${note}`);
    return `${String(dbml || "").trimEnd()}\n\n${lines.join("\n")}\n`;
  }

  return { suggest, appendToDbml, typeFamily };
})();
if (typeof module !== "undefined") module.exports = { FkGuess };
