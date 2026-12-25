// Two schema models (SchemaRead) → what has to change in a to get b. Order of columns and statements and the names of keys and indexes do not count; a possible rename is only suggested.
const SchemaDiff = (() => {
  const low = s => String(s || "").toLowerCase(), plain = s => /^(?:dbo|public)?$/i.test(s || "") ? "" : low(s);
  // Names compare without case, unless one side has two names that differ only by case.
  function keyer(a, b) {
    const twice = new Set();
    for (const list of [a, b]) { const seen = new Set(); for (const n of list) { const k = low(n); if (seen.has(k)) twice.add(k); seen.add(k); } }
    return n => twice.has(low(n)) ? n : low(n);
  }
  const colText = c => (c.name ?? c.expr) + (c.ops ? " " + c.ops : "") + (c.desc ? " DESC" : "") + (c.nulls ? " NULLS " + c.nulls : "");
  const keyText = x => x.kind === "fk" ? `FOREIGN KEY (${x.cols.join(", ")}) → ${x.toTable}(${x.toCols.join(", ")})${x.onDelete ? " ON DELETE " + x.onDelete.toUpperCase() : ""}${x.onUpdate ? " ON UPDATE " + x.onUpdate.toUpperCase() : ""}${x.defer ? " " + x.defer : ""}`
    : x.kind === "pk" ? `PRIMARY KEY ${x.mode ? x.mode + " " : ""}(${x.cols.join(", ")})` : `${x.unique ? "UNIQUE" : "INDEX"} ${x.mode ? x.mode + " " : ""}${x.using ? "USING " + x.using + " " : ""}(${x.cols.map(colText).join(", ")})${x.include?.length ? ` INCLUDE (${x.include.join(", ")})` : ""}${x.where ? " WHERE " + x.where : ""}`;

  function keysOf(t) {
    const cols = l => l.map(low).join(",");
    return [...(t.pk?.cols.length ? [{ kind: "pk", name: t.pk.name, cols: t.pk.cols, mode: t.pk.mode, id: "pk", key: `pk:${t.pk.mode || ""}:${cols(t.pk.cols)}` }] : []),
      ...t.indexes.map(x => { const c = x.cols.map(y => (y.name !== undefined ? low(y.name) : "=" + y.key) + low(y.ops && " " + y.ops) + (y.desc ? " desc" : "") + (y.nulls || "")).join(","); return { ...x, id: "ix:" + c, key: `ix:${x.unique ? "u" : ""}${x.mode || ""}${x.using || ""}:${c}:${(x.include || []).map(low).sort().join(",")}:${x.whereKey || ""}` }; }),
      ...t.fks.map(f => { const id = `fk:${cols(f.cols)}>${plain(f.toSchema)}.${low(f.toTable)}(${cols(f.toCols)})`; return { ...f, kind: "fk", id, key: `${id}:${f.onDelete}:${f.onUpdate}:${f.defer || ""}` }; })];
  }
  function diffKeys(a, b) {
    const A = new Map(keysOf(a).map(x => [x.key, x])), B = new Map(keysOf(b).map(x => [x.key, x])), out = [];
    const drop = [...A].filter(([k]) => !B.has(k)).map(x => x[1]), add = [...B].filter(([k]) => !A.has(k)).map(x => x[1]);
    for (const y of add) {
      // The same key or index written another way, or an index that keeps its name: a replacement.
      const i = drop.findIndex(x => x.id === y.id || (x.name && low(x.name) === low(y.name))), x = i < 0 ? null : drop.splice(i, 1)[0];
      out.push({ state: x ? "change" : "add", kind: y.kind, a: x, b: y, text: (x ? keyText(x) + " → " : "") + keyText(y) });
    }
    return [...out, ...drop.map(x => ({ state: "drop", kind: x.kind, a: x, b: null, text: keyText(x) }))];
  }

  const defText = c => c.def ? (c.def.kind === "string" ? "'" + c.def.v + "'" : c.def.v) : "—";
  function colChanges(x, y) {
    const out = [];
    // INFORMATION_SCHEMA may not tell the formula; SQL Server works out type and NULL of a computed column itself.
    if (x.calc !== y.calc || (x.exprKey !== y.exprKey && (!x.calc || (x.expr && y.expr)))) out.push({ what: "calc", from: x.calc ? x.expr || "?" : "—", to: y.calc ? y.expr || "?" : "—" });
    const known = x.calc === y.calc && x.norm.base !== "computed" && y.norm.base !== "computed";
    if (known && x.norm.key !== y.norm.key) out.push({ what: "type", from: x.type, to: y.type, risk: SchemaNorm.change(x.norm, y.norm) });
    if (known && x.notNull !== y.notNull) out.push({ what: "null", from: x.notNull ? "NOT NULL" : "NULL", to: y.notNull ? "NOT NULL" : "NULL" });
    if (x.auto !== y.auto) out.push({ what: "auto", from: x.auto ? "IDENTITY" : "—", to: y.auto ? "IDENTITY" : "—" });
    if (x.defKey !== y.defKey && !(x.auto !== y.auto)) out.push({ what: "default", from: defText(x), to: defText(y) });
    return out;
  }

  // 0–1: how alike two names are (shared letters pairs).
  function alike(a, b) {
    const pairs = s => { const x = low(s).replace(/[^\p{L}\p{N}]/gu, ""), out = new Map(); for (let i = 0; i < x.length - 1; i++) out.set(x.slice(i, i + 2), (out.get(x.slice(i, i + 2)) || 0) + 1); return [out, Math.max(0, x.length - 1)]; };
    const [p, n] = pairs(a), [q, m] = pairs(b);
    let hit = 0;
    for (const [k, c] of p) hit += Math.min(c, q.get(k) || 0);
    return n + m ? 2 * hit / (n + m) : 0;
  }
  const MAX_GUESS = 60;
  function guess(drop, add, score) {
    if (drop.length > MAX_GUESS || add.length > MAX_GUESS) return [];
    const all = drop.flatMap(a => add.map(b => ({ a, b, s: score(a, b) }))).filter(x => x.s >= 0.6).sort((x, y) => y.s - x.s), used = new Set();
    return all.filter(x => !used.has(x.a) && !used.has(x.b) && used.add(x.a) && used.add(x.b));
  }

  // opts.cross: two kinds of database. A side read from INFORMATION_SCHEMA has no keys, so none are compared.
  function compare(a, b) {
    const noKeys = a.source === "csv" || b.source === "csv", id = keyer(a.tables.map(t => plain(t.schema) + "." + t.name), b.tables.map(t => plain(t.schema) + "." + t.name)), of = t => id(plain(t.schema) + "." + t.name);
    const B = new Map(b.tables.map(t => [of(t), t])), A = new Map(a.tables.map(t => [of(t), t])), tables = [], renames = [];
    const label = t => (plain(t.schema) ? t.schema + "." : "") + t.name;
    for (const [k, x] of A) {
      const y = B.get(k);
      if (!y) { tables.push({ name: label(x), state: "drop", a: x, b: null, cols: [], keys: [] }); continue; }
      const ck = keyer(x.cols.map(c => c.name), y.cols.map(c => c.name)), X = new Map(x.cols.map(c => [ck(c.name), c])), Y = new Map(y.cols.map(c => [ck(c.name), c])), cols = [];
      for (const [n, c] of X) { const d = Y.get(n), changes = d ? colChanges(c, d) : []; if (!d) cols.push({ name: c.name, state: "drop", a: c, b: null, changes }); else if (changes.length) cols.push({ name: c.name, state: "change", a: c, b: d, changes }); }
      for (const [n, d] of Y) if (!X.has(n)) cols.push({ name: d.name, state: "add", a: null, b: d, changes: [] });
      const gone = cols.filter(c => c.state === "drop"), come = cols.filter(c => c.state === "add");
      for (const g of guess(gone, come, (p, q) => p.a.norm.key !== q.b.norm.key ? 0 : alike(p.name, q.name) + (x.cols.indexOf(p.a) === y.cols.indexOf(q.b) ? 0.35 : 0))) renames.push({ kind: "column", table: label(x), from: g.a.name, to: g.b.name, t: x });
      const keys = noKeys ? [] : diffKeys(x, y);
      if (cols.length || keys.length) tables.push({ name: label(x), state: "change", a: x, b: y, cols, keys });
    }
    for (const [k, y] of B) if (!A.has(k)) tables.push({ name: label(y), state: "add", a: null, b: y, cols: [], keys: [] });
    const cols = t => new Set(t.cols.map(c => low(c.name))), both = (p, q) => { const m = cols(p), n = cols(q); return 2 * [...m].filter(c => n.has(c)).length / (m.size + n.size); };
    for (const g of guess(tables.filter(t => t.state === "drop"), tables.filter(t => t.state === "add"), (p, q) => { const s = both(p.a, q.b); return s < 0.5 ? 0 : s; })) renames.push({ kind: "table", from: g.a.name, to: g.b.name, t: g.a.a });
    const E = m => new Map(m.enums.map(e => [plain(e.schema) + "." + low(e.name), e])), ea = E(a), eb = E(b), enums = [];
    if (!noKeys) { for (const [k, e] of eb) { const o = ea.get(k); if (!o) enums.push({ name: e.name, state: "add", a: null, b: e }); else if (o.values.join("\n") !== e.values.join("\n")) enums.push({ name: e.name, state: "change", a: o, b: e }); } for (const [k, e] of ea) if (!eb.has(k)) enums.push({ name: e.name, state: "drop", a: e, b: null }); }
    tables.sort((x, y) => x.name.localeCompare(y.name, "en"));
    const count = s => tables.filter(t => t.state === s).length;
    return { tables, enums, renames, noKeys, schemas: [...new Set(a.tables.map(t => plain(t.schema)))], stats: { add: count("add"), drop: count("drop"), change: count("change"), same: a.tables.length - count("drop") - count("change") } };
  }
  return { compare, keyText, alike };
})();
if (typeof module !== "undefined") module.exports = { SchemaDiff };
