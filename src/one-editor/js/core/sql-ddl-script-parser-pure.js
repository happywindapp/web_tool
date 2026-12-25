// Whole DDL script (pg_dump, SSMS, mysqldump, Oracle, SQLite) → { tables, fks, enums, skipped }: CREATE TABLE / INDEX / TYPE, ALTER TABLE, comments. skipped lists what was read but not kept, never silently.
const SqlDdlScript = (() => {
  const { is, punct, seek, isName, raw, closeAt, split, nameAt, columns, item: indexItem, indexTail, defaultAt, column, constraint } = SqlDdlColumn;
  const FLAGS = ["GLOBAL", "LOCAL", "TEMP", "TEMPORARY", "UNLOGGED", "EXTERNAL", "FOREIGN", "PRIVATE", "UNIQUE", "CLUSTERED", "NONCLUSTERED", "BITMAP", "FULLTEXT", "SPATIAL", "OR", "REPLACE", "ALTER", "EDITIONABLE", "NONEDITIONABLE", "FORCE", "MATERIALIZED"];
  const OTHERS = ["VIEW", "TRIGGER", "FUNCTION", "PROCEDURE", "PROC", "PACKAGE", "DOMAIN", "EVENT", "SYNONYM"];
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

  function parse(sql) {
    // Offsets stay those of the text given.
    const blank = m => m.replace(/[^\n]/g, " ");
    // Rows of a pg_dump COPY block hold unbalanced quotes; the Down half of a goose / sql-migrate file would undo the Up half.
    const src = String(sql ?? "").replace(/^COPY\s[^;]*\bFROM\s+stdin\b[^;]*;[\s\S]*?^\\\.$/gim, blank).replace(/^[ \t]*--[ \t]*\+(?:goose|migrate)[ \t]+Down\b[\s\S]*?(?=^[ \t]*--[ \t]*\+(?:goose|migrate)[ \t]+Up\b|(?![\s\S]))/gim, blank), k = SqlDdlTokens.tokenize(src), tables = [], fks = [], enums = [], skipped = new Map();
    const skip = what => skipped.set(what, (skipped.get(what) || 0) + 1);
    const byName = new Map(), low = v => String(v).toLowerCase(), named = name => byName.get(low(name)) || [];
    const register = t => byName.set(low(t.name), [...named(t.name), t]), forget = t => byName.set(low(t.name), named(t.name).filter(x => x !== t));
    const find = (schema, name) => { const hit = named(name); return hit.find(t => same(t.schema, schema)) || (schema && hit.some(t => t.schema) ? null : hit[0]) || null; };
    const colOf = (t, name) => t.cols.find(c => same(c.name, name));

    function add(t, kind, x) {
      if (kind === "pk") { t.pk = { name: x.name || "", ...(x.clustered === false && { clustered: false }), cols: x.cols.map(n => colOf(t, n)?.name || n) }; x.cols.forEach(n => { const c = colOf(t, n); if (c) c.pk = c.notNull = true; else skip(`PRIMARY KEY (${n})`); }); }
      else if (kind === "unique") { const names = x.cols.filter(c => typeof c === "string").map(n => colOf(t, n)?.name || n); if (names.length !== x.cols.length) t.indexes.push({ ...x, unique: true }); else { t.uks.push(names); t.uniques.push({ name: x.name || "", cols: names, ...(x.clustered && { clustered: true }) }); if (names.length === 1 && colOf(t, names[0])) colOf(t, names[0]).uk = true; } }
      else if (kind === "index") { t.indexes.push({ name: x.name, cols: x.cols, unique: !!x.unique, ...x.more }); (x.prefix || []).forEach(p => skip("INDEX … " + p)); }
      else if (kind === "fk") fks.push({ from: t, name: x.name || "", cols: x.cols, toSchema: x.toSchema, toTable: x.toTable, toCols: x.toCols, onDelete: x.onDelete, onUpdate: x.onUpdate, defer: x.defer });
      else if (kind === "default") { const c = colOf(t, x.col); if (c) { if (x.auto) { c.auto = true; if (x.seq) c.seq = x.seq; } else c.def = x.def; } }
      else if (kind === "skip") skip(x.what);
    }
    function item(t, from, to) {
      const x = constraint(k, src, from, to);
      if (x) return add(t, x.kind, x);
      if (is(k[from], "LIKE")) return skip("LIKE " + nameAt(k, from + 1).name);
      if (is(k[from], "PERIOD") && is(k[from + 1], "FOR")) return;
      if (!isName(k[from])) return;
      const d = column(k, src, from, to), old = colOf(t, d.col.name);
      if (old && old.name !== d.col.name) skip(`${t.name}: ${old.name} / ${d.col.name}`);
      if (old) Object.assign(old, d.col, { pk: old.pk || d.col.pk, uk: old.uk || d.col.uk }); else t.cols.push(d.col);
      if (d.ref) add(t, "fk", { cols: [d.col.name], ...d.ref });
      if (d.col.pk) t.pk = { name: d.names.pk || "", ...(d.clustered === false && { clustered: false }), cols: [d.col.name] };
      if (d.col.uk) { t.uks.push([d.col.name]); t.uniques.push({ name: d.names.uk || "", cols: [d.col.name], ...(d.ukClustered && { clustered: true }) }); }
      d.lost.forEach(skip);
    }
    // End of the statement that starts before j: ";", GO, or the start of the next one.
    function stmtEnd(j) {
      for (; j < k.length; j++) {
        if (punct(k[j], "(")) { j = closeAt(k, j) - 1; continue; }
        if (punct(k[j], ";") || is(k[j], "GO", "CREATE", "EXEC", "EXECUTE", "INSERT")) return j;
        if (is(k[j], "ALTER") && is(k[j + 1], "TABLE", "DATABASE", "SCHEMA", "SEQUENCE")) return j;
        if (is(k[j], "COMMENT") && is(k[j + 1], "ON")) return j;
      }
      return j;
    }

    function createTable(j, temp) {
      while (is(k[j], "IF", "NOT", "EXISTS")) j++;
      const n = nameAt(k, j);
      if (!punct(k[n.end], "(")) { const e = stmtEnd(n.end); skip(is(k[n.end], "PARTITION") ? "PARTITION " + n.name : "CREATE TABLE " + n.name + " AS …"); return e; }
      const close = closeAt(k, n.end), end = stmtEnd(close);
      if (n.name.startsWith("#") || temp) { skip("TEMP TABLE " + n.name); return end; }
      const plain = s => /^(?:dbo|public)?$/i.test(s) ? "" : s;
      if (named(n.name).some(x => same(plain(x.schema), plain(n.schema)))) { skip(`CREATE TABLE ${n.name} ×2`); return end; }
      if (is(k[close], "PARTITION") && is(k[close + 1], "BY")) skip(`CREATE TABLE ${n.name} PARTITION BY`);
      if (is(k[close], "INHERITS")) skip("INHERITS " + nameAt(k, close + 2).name);
      const t = { name: n.name, schema: n.schema, exact: k[n.end - 1].t === "q", at: k[j].a, cols: [], pk: null, uks: [], uniques: [], indexes: [] };
      for (const [a, b] of split(k, n.end + 1, close - 1)) item(t, a, b);
      const c = seek(k, close, end, "COMMENT"), v = c < 0 ? null : k[punct(k[c + 1], "=") ? c + 2 : c + 1];
      if (v && (v.t === "s" || v.dq)) t.note = v.v;
      if (t.cols.length) { tables.push(t); register(t); } else skip("CREATE TABLE " + n.name);
      return end;
    }

    // Renames (to = new name) or removes (to = null) a column everywhere the script already used it.
    function moveCol(t, name, to, exact) {
      const swap = list => to === null ? list : list.map(c => typeof c === "string" && same(c, name) ? to : c), uses = list => list.some(c => typeof c === "string" && same(c, name));
      const c = colOf(t, name);
      if (!c) return skip(`ALTER TABLE ${t.name} ${to === null ? "DROP" : "RENAME"} COLUMN ${name}`);
      if (to === null) t.cols.splice(t.cols.indexOf(c), 1); else { c.name = to; c.exact = !!exact; }
      if (t.pk && uses(t.pk.cols)) t.pk = to === null ? null : { ...t.pk, cols: swap(t.pk.cols) };
      t.uniques = t.uniques.filter(g => to !== null || !uses(g.cols)).map(g => ({ ...g, cols: swap(g.cols) }));
      t.uks = t.uks.filter(g => to !== null || !uses(g)).map(swap);
      t.indexes = t.indexes.filter(x => to !== null || !uses(x.cols)).map(x => ({ ...x, cols: swap(x.cols) }));
      for (let i = fks.length; i--;) {
        const own = fks[i].from === t, far = find(fks[i].toSchema || fks[i].from.schema, fks[i].toTable) === t;
        if (to === null && ((own && uses(fks[i].cols)) || (far && uses(fks[i].toCols)))) { fks.splice(i, 1); continue; }
        if (own) fks[i].cols = swap(fks[i].cols);
        if (far) fks[i].toCols = swap(fks[i].toCols);
      }
    }
    function dropTable(j) {
      const end = stmtEnd(j);
      if (is(k[j], "IF")) j += 2;
      for (const [a] of split(k, j, end)) {
        const n = nameAt(k, a), t = find(n.schema, n.name);
        if (t) { tables.splice(tables.indexOf(t), 1); forget(t); for (let i = fks.length; i--;) if (fks[i].from === t) fks.splice(i, 1); }
      }
      return end;
    }
    // Statements without ";" (T-SQL): the ALTER also ends where another statement starts.
    function alterEnd(j) {
      const end = stmtEnd(j), OBJECTS = ["TABLE", "VIEW", "INDEX", "PROCEDURE", "PROC", "FUNCTION", "TRIGGER", "SEQUENCE", "SCHEMA", "DATABASE", "TYPE"];
      for (let i = j + 1; i < end; i++) {
        if (punct(k[i], "(")) { i = closeAt(k, i) - 1; continue; }
        const p = k[i - 1];
        if (punct(p, ",") || is(p, "ON", "ADD", "COLUMN", "DROP", "ALTER", "MODIFY", "CHANGE", "CONSTRAINT", "PARTITION", "INDEX", "KEY", "TO", "RENAME")) continue;
        if (is(k[i], "UPDATE", "DELETE", "SELECT", "PRINT", "DECLARE", "BEGIN", "END", "ELSE", "IF", "MERGE", "RAISERROR", "THROW", "RETURN", "WHILE", "COMMIT", "GRANT", "TRUNCATE")) return i;
        if (is(k[i], "DROP") && is(k[i + 1], ...OBJECTS)) return i;
        if (is(k[i], "SET") && (/^@/.test(k[i + 1]?.v) || is(k[i + 1], "ANSI_NULLS", "ANSI_PADDING", "ANSI_WARNINGS", "QUOTED_IDENTIFIER", "IDENTITY_INSERT", "NOCOUNT", "XACT_ABORT", "ARITHABORT"))) return i;
      }
      return end;
    }

    // Storage, ownership and trigger options: nothing a diagram would show.
    const QUIET = ["OWNER", "SET", "ENABLE", "DISABLE", "VALIDATE", "CONVERT", "ORDER", "DEFAULT", "CHARACTER", "CHARSET", "COLLATE", "ENGINE", "REPLICA", "CLUSTER", "ATTACH", "DETACH", "NO", "FORCE", "SWITCH", "REBUILD", "CHECK", "NOCHECK", "RESET", "WITHOUT", "AUTO_INCREMENT", "ALGORITHM", "LOCK", "ROW_FORMAT", "NOT"];
    const VERBS = ["ADD", "ALTER", "MODIFY", "CHANGE", "DROP", "RENAME"];

    function alterColumn(t, verb, x, y) {
      const c = colOf(t, k[x]?.v), at = verb === "CHANGE" ? x + 1 : x, [p, q] = [k[x + 1], k[x + 2]];
      if (!c) return skip(`ALTER TABLE ${t.name} ${verb} ${k[x]?.v ?? ""}`);
      const retype = from => { const d = column(k, src, from, y).col; delete c.enum; delete c.typeSchema; delete c.typeExact; for (const key of ["type", "typeSchema", "typeExact", "enum"]) if (key in d) c[key] = d[key]; };
      if (verb === "ALTER") {
        if (is(p, "SET") && is(q, "DEFAULT")) { const d = defaultAt(k, src, x + 3, y); if (d.auto) { c.auto = true; if (d.seq) c.seq = d.seq; } else c.def = d.def; return; }
        if (is(p, "DROP")) { if (is(q, "DEFAULT")) delete c.def; else if (is(q, "NOT")) c.notNull = c.pk; else if (is(q, "IDENTITY")) c.auto = false; return; }
        if (is(p, "SET") && is(q, "NOT")) { c.notNull = true; return; }
        if (is(p, "TYPE")) return retype(x + 1);
        if (is(p, "SET") && is(q, "DATA")) return retype(x + 3);
        if (is(p, "ADD") && is(q, "GENERATED")) { c.auto = true; if (is(k[x + 3], "ALWAYS")) c.always = true; return; }
        if (is(p, "SET", "RESET", "ADD")) return;
      }
      if (y - at < 2) return;
      const d = column(k, src, at, y).col;
      if (verb === "CHANGE" && !same(d.name, c.name)) moveCol(t, c.name, d.name, d.exact);
      if (d.type === "any") { d.type = c.type; if (c.enum) d.enum = c.enum; } else { delete c.enum; delete c.typeSchema; delete c.typeExact; }
      Object.assign(c, d, { name: verb === "CHANGE" ? d.name : c.name, exact: c.exact, at: c.at, pk: c.pk, uk: c.uk, auto: c.auto || d.auto, notNull: c.pk || d.notNull });
    }

    function alterTable(j) {
      while (is(k[j], "IF", "EXISTS", "ONLY")) j++;
      const n = nameAt(k, j), end = alterEnd(n.end), t = find(n.schema, n.name);
      let from = n.end, last = "";
      if (is(k[from], "WITH")) from += 2;
      for (const [a0, b] of split(k, from, end)) {
        let a = a0, verb = is(k[a], ...VERBS) ? k[a++].u : "";
        // T-SQL: "ADD a int, b int" and "DROP COLUMN a, b" name the verb once.
        if (!verb && last === "ADD" && (is(k[a], "CONSTRAINT", "PRIMARY", "UNIQUE", "FOREIGN") || (is(k[a], "CHECK", "DEFAULT") && !punct(k[a + 1], "=")) || (isName(k[a]) && isName(k[a + 1]) && !is(k[a], ...QUIET, "COMMENT")))) verb = "ADD";
        if (!verb && last === "DROP" && isName(k[a]) && b - a === 1) verb = "DROP";
        if (!verb && is(k[a], "COMMENT") && t) { const v = k[punct(k[a + 1], "=") ? a + 2 : a + 1]; if (v?.t === "s" || v?.dq) t.note = v.v; continue; }
        last = verb;
        if (!verb) { if (isName(k[a]) && !is(k[a], ...QUIET)) skip(`ALTER TABLE ${n.name} ${k[a].v}`); continue; }
        if (!t) { skip("ALTER TABLE " + n.name); continue; }
        const column1 = is(k[a], "COLUMN"); if (column1) a++;
        while (is(k[a], "IF", "NOT", "EXISTS")) a++;
        if (is(k[a], "PARTITION")) continue;
        if (verb === "DROP") {
          if (!column1 && is(k[a], "CONSTRAINT", "INDEX", "KEY", "PRIMARY", "FOREIGN", "CHECK")) { skip(`ALTER TABLE ${n.name} DROP ${k[a].u}`); last = ""; }
          else for (const [x] of punct(k[a], "(") ? split(k, a + 1, closeAt(k, a) - 1) : [[a]]) if (isName(k[x])) moveCol(t, k[x].v, null);
          continue;
        }
        if (verb === "RENAME") {
          if (is(k[a], "TO", "AS")) { const to = nameAt(k, a + 1).name; for (const f of fks) if (find(f.toSchema || f.from.schema, f.toTable) === t) f.toTable = to; forget(t); t.name = to; t.exact = k[a + 1]?.t === "q"; register(t); }
          else if (is(k[a + 1], "TO") && k[a + 2]) moveCol(t, k[a].v, k[a + 2].v, k[a + 2].t === "q");
          continue;
        }
        for (const [x, y] of punct(k[a], "(") ? split(k, a + 1, closeAt(k, a) - 1) : [[a, b]]) if (verb === "ADD") item(t, x, y); else alterColumn(t, verb, x, y);
      }
      return end;
    }

    function createIndex(j, unique, clustered) {
      while (is(k[j], "CONCURRENTLY", "IF", "NOT", "EXISTS")) j++;
      const name = is(k[j], "ON") ? "" : nameAt(k, j).name, on = is(k[j], "ON") ? j : nameAt(k, j).end;
      if (!is(k[on], "ON")) return stmtEnd(j);
      const n = nameAt(k, is(k[on + 1], "ONLY") ? on + 2 : on + 1), t = find(n.schema, n.name);
      let o = n.end, using = ""; if (is(k[o], "USING")) { using = String(k[o + 1]?.v || "").toLowerCase(); o += 2; }
      const end = stmtEnd(o);
      if (!t || !punct(k[o], "(")) { skip("INDEX " + name); return end; }
      // A partial index is unique only for some rows, DBML cannot say so.
      const close = closeAt(k, o), partial = seek(k, close, end, "WHERE") >= 0;
      if (partial) skip(`INDEX ${name} WHERE …`);
      if (seek(k, close, end, "INCLUDE") >= 0) skip(`INDEX ${name} INCLUDE …`);
      const items = split(k, o + 1, close - 1).map(([a, b]) => indexItem(k, src, a, b)), any = key => items.some(x => x[key]) && { [key]: items.map(x => x[key]) };
      const more = { ...indexTail(k, src, close, end), ...(partial && { partialUnique: unique }), ...any("desc"), ...any("ops"), ...any("nulls"), ...(using && using !== "btree" && { using }), ...(clustered && { clustered }) };
      add(t, "index", { name, unique: unique && !partial, cols: columns(k, src, o + 1, close - 1), more });
      return end;
    }

    // COMMENT ON TABLE / COLUMN … IS '…'
    function comment(j) {
      const end = stmtEnd(j + 1), kind = k[j]?.u, text = k[end - 1];
      if (text?.t !== "s") return end;
      if (kind === "TABLE") { const n = nameAt(k, j + 1), t = find(n.schema, n.name); if (t) t.note = text.v; }
      if (kind === "COLUMN") { const path = k.slice(j + 1, end).filter(isName).filter(x => !is(x, "IS")).map(x => x.v), c = path.length > 1 && find(path.at(-3) || "", path.at(-2)); if (c && colOf(c, path.at(-1))) colOf(c, path.at(-1)).note = text.v; }
      return end;
    }
    // SQL Server: sp_addextendedproperty MS_Description
    function extended(j) {
      const end = stmtEnd(j), args = {}, list = [];
      for (const [a, b] of split(k, j, end)) { const own = /^@/.test(k[a].v) && punct(k[a + 1], "="), v = k[own ? a + 2 : a], text = v?.t === "s" ? v.v : ""; if (own) args[k[a].v.toLowerCase()] = text; else list.push(text); }
      const g = (key, i) => args[key] ?? list[i];
      if (g("@name", 0) !== "MS_Description" || !same(g("@level1type", 4), "TABLE")) return end;
      const t = find(g("@level0name", 3) || "", g("@level1name", 5)), col = g("@level2name", 7), c = t && col && colOf(t, col);
      if (c) c.note = g("@value", 1); else if (t && !col && !g("@level2type", 6)) t.note = g("@value", 1); else skip("sp_addextendedproperty");
      return end;
    }

    for (let i = 0; i < k.length;) {
      if (is(k[i], "CREATE")) {
        let j = i + 1; const flags = new Set();
        while (is(k[j], ...FLAGS)) flags.add(k[j++].u);
        if (is(k[j], "TABLE")) i = createTable(j + 1, flags.has("TEMP") || flags.has("TEMPORARY"));
        else if (is(k[j], "INDEX")) i = createIndex(j + 1, flags.has("UNIQUE"), flags.has("CLUSTERED"));
        else if (k.slice(j, j + 3).some(x => is(x, "INDEX")) && is(k[j], "COLUMNSTORE", "PRIMARY", "XML")) { const x = seek(k, j, j + 3, "INDEX"); skip(`${raw(k, src, j, x)} INDEX ${nameAt(k, x + 1).name}`); i = stmtEnd(x); }
        else if (is(k[j], "TYPE")) { const n = nameAt(k, j + 1), o = n.end + 2; if (is(k[n.end + 1], "ENUM") && punct(k[o], "(")) enums.push({ name: n.name, schema: n.schema, ...(k[n.end - 1].t === "q" && { exact: true }), values: k.slice(o, closeAt(k, o)).filter(x => x.t === "s").map(x => x.v) }); else skip("TYPE " + n.name); i = stmtEnd(n.end); }
        else {
          // MySQL writes DEFINER = … / ALGORITHM = … / SQL SECURITY … first.
          const what = is(k[j], ...OTHERS) ? k[j] : is(k[j], "DEFINER", "ALGORITHM", "SQL") ? k.slice(j, j + 16).find(x => is(x, ...OTHERS)) : null;
          if (what) skip(what.u === "PROC" ? "PROCEDURE" : what.u);
          i = j + 1;
        }
        i = Math.max(i, j);
      } else if (is(k[i], "ALTER") && is(k[i + 1], "TABLE")) i = alterTable(i + 2);
      else if (is(k[i], "DROP") && is(k[i + 1], "TABLE")) i = dropTable(i + 2);
      else if (is(k[i], "COMMENT") && is(k[i + 1], "ON")) i = comment(i + 2);
      else if (is(k[i], "EXEC", "EXECUTE")) { const n = nameAt(k, i + 1); i = same(n.name, "sp_addextendedproperty") ? extended(n.end) : Math.max(n.end, i + 1); }
      else i++;
    }

    const out = [];
    for (const f of fks) {
      const to = find(f.toSchema || f.from.schema, f.toTable) || (f.toSchema ? null : named(f.toTable)[0]);
      const pk = to ? to.cols.filter(c => c.pk).map(c => c.name) : [];
      const toCols = (f.toCols.length ? f.toCols : pk.length ? pk : ["id"]).map(n => (to && colOf(to, n)?.name) || n), cols = f.cols.map(n => colOf(f.from, n)?.name || n);
      out.push({ name: f.name, fromTable: f.from.name, fromSchema: f.from.schema, fromCol: cols[0], fromCols: cols, toTable: to?.name || f.toTable, toSchema: to ? to.schema : f.toSchema, toCol: toCols[0], toCols, ...(to ? {} : { outside: true }), ...(f.onDelete && { onDelete: f.onDelete }), ...(f.onUpdate && { onUpdate: f.onUpdate }), ...(f.defer && { defer: f.defer }) });
      cols.forEach(n => { const c = colOf(f.from, n); if (c) c.fk = true; });
    }
    for (const t of tables) for (const c of t.cols) c.fk = !!c.fk;
    return { tables, fks: out, enums, skipped: [...skipped].map(([w, n]) => n > 1 ? `${w} ×${n}` : w) };
  }
  return { parse };
})();
if (typeof module !== "undefined") module.exports = { SqlDdlScript };
