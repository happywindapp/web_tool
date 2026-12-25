// Token helpers + one column definition / one table constraint of a CREATE / ALTER TABLE statement (k = token list, ranges are [from, to)).
const SqlDdlColumn = (() => {
  const is = (tok, ...words) => !!tok && tok.t === "w" && words.includes(tok.u);
  const punct = (tok, v) => !!tok && tok.t === "p" && tok.v === v;
  const isName = tok => !!tok && (tok.t === "w" || tok.t === "q");
  const seek = (k, from, to, ...words) => { for (let i = from; i < to; i++) if (is(k[i], ...words)) return i; return -1; };
  const raw = (k, src, from, to) => to > from ? src.slice(k[from].a, k[to - 1].b).replace(/\s+/g, " ") : "";

  // Index just past the ")" that closes the "(" at i.
  function closeAt(k, i) { let d = 0; for (; i < k.length; i++) { if (punct(k[i], "(")) d++; else if (punct(k[i], ")") && --d === 0) return i + 1; } return k.length; }
  function split(k, from, to) {
    const out = []; let a = from;
    for (let i = from; i < to; i++) { if (punct(k[i], "(")) { i = Math.min(closeAt(k, i), to) - 1; continue; } if (punct(k[i], ",")) { out.push([a, i]); a = i + 1; } }
    if (a < to) out.push([a, to]);
    return out;
  }
  // [db.][schema.]name → { name, schema, end }
  function nameAt(k, i) {
    const parts = [];
    while (isName(k[i])) { parts.push(k[i].v); i++; if (!punct(k[i], ".")) break; while (punct(k[i], ".")) i++; }
    return { name: parts.at(-1) || "", schema: parts.at(-2) || "", end: i };
  }
  // One index item [a, b): end of its column or expression, then what PostgreSQL may write after it (collation, operator class, order of NULLs).
  function item(k, src, a, b) {
    let e = b, nulls = "", desc = false;
    if (is(k[e - 2], "NULLS") && is(k[e - 1], "FIRST", "LAST")) { nulls = k[e - 1].u; e -= 2; }
    if (e - a > 1 && is(k[e - 1], "ASC", "DESC")) desc = is(k[--e], "DESC");
    let c = punct(k[a], "(") ? closeAt(k, a) : nameAt(k, a).end;
    if (!punct(k[a], "(") && punct(k[c], "(")) c = closeAt(k, c);
    if (c <= a || c > e || !k.slice(c, e).every(x => isName(x) || punct(x, "."))) c = e;
    return { end: c, desc, ops: raw(k, src, c, e), nulls: nulls && nulls !== (desc ? "FIRST" : "LAST") ? nulls : "" };
  }
  // Column list of a key / index: names, or { expr } for a functional index.
  const columns = (k, src, from, to) => split(k, from, to).map(([a, b]) =>
    isName(k[a]) && !(punct(k[a + 1], "(") && k[a + 2]?.t !== "n") && !punct(k[a + 1], "::") ? k[a].v : { expr: raw(k, src, a, item(k, src, a, b).end).replace(/^\((.*)\)$/, "$1") });
  // INCLUDE / WHERE after the column list, up to the storage options.
  function indexTail(k, src, from, to) {
    const top = (i, ...words) => { for (; i < to; i++) { if (punct(k[i], "(")) { i = closeAt(k, i) - 1; continue; } if (is(k[i], ...words)) return i; } return -1; };
    const w = top(from, "WHERE"), inc = top(from, "INCLUDE"), stop = w < 0 ? -1 : top(w + 1, "WITH", "ON", "TABLESPACE");
    return { ...(w >= 0 && { where: raw(k, src, w + 1, stop < 0 ? to : stop) }), ...(inc >= 0 && { include: columns(k, src, inc + 2, closeAt(k, inc + 1) - 1) }) };
  }
  const clustering = (k, from, to) => seek(k, from, to, "NONCLUSTERED") >= 0 ? false : seek(k, from, to, "CLUSTERED") >= 0 ? true : undefined;

  const NORMAL = [[/^national char(?:acter)? varying/i, "nvarchar"], [/^char(?:acter)? varying/i, "varchar"], [/^character\b/i, "char"],
    [/^timestamp(\(\d+\))? with time zone$/i, "timestamptz$1"], [/^timestamp(\(\d+\))? without time zone$/i, "timestamp$1"], [/^time(\(\d+\))? with time zone$/i, "timetz$1"], [/^time(\(\d+\))? without time zone$/i, "time$1"]];
  const SECOND = { DOUBLE: ["PRECISION"], CHARACTER: ["VARYING"], CHAR: ["VARYING"], BIT: ["VARYING"], LONG: ["RAW", "VARCHAR"], NATIONAL: ["CHARACTER", "CHAR", "VARCHAR"] };

  function typeAt(k, src, i, to) {
    const n = nameAt(k, i), first = k[n.end - 1];
    let type = n.name, e = n.end, last = first;
    while (e < to && last.t === "w" && SECOND[last.u] && is(k[e], ...SECOND[last.u])) { last = k[e]; type += " " + last.v; e++; }
    let list = null;
    if (e < to && punct(k[e], "(")) {
      const c = closeAt(k, e);
      if (/^(?:enum|set)$/i.test(type)) list = k.slice(e + 1, c - 1).filter(x => x.t === "s").map(x => x.v);
      type += k.slice(e, c).map((x, j, l) => (j && x.t !== "p" && l[j - 1].t !== "p" ? " " : "") + src.slice(x.a, x.b)).join(""); e = c;
    }
    if (is(k[e], "WITH", "WITHOUT") && (is(k[e + 1], "TIME") || (is(k[e + 1], "LOCAL") && is(k[e + 2], "TIME")))) { const c = e + (is(k[e + 1], "LOCAL") ? 4 : 3); type += " " + raw(k, src, e, Math.min(c, to)); e = Math.min(c, to); }
    if (is(first, "INTERVAL")) while (e < to && is(k[e], "YEAR", "MONTH", "DAY", "HOUR", "MINUTE", "SECOND", "TO")) e = punct(k[e + 1], "(") ? closeAt(k, e + 1) : e + 1;
    while (e < to && is(k[e], "UNSIGNED", "SIGNED", "ZEROFILL")) { if (!is(k[e], "SIGNED")) type += " " + k[e].v; e++; }
    while (e < to && punct(k[e], "[]")) { type += "[]"; e++; }
    for (const [re, to2] of NORMAL) if (re.test(type)) { type = type.replace(re, (m, p1) => to2.replace("$1", typeof p1 === "string" ? p1 : "")); break; }
    return { type, schema: n.schema, exact: first.t === "q" && !!first.dq, list: /^enum/i.test(type) ? list : null, end: e };
  }

  const STOP = ["NOT", "NULL", "CONSTRAINT", "PRIMARY", "UNIQUE", "REFERENCES", "CHECK", "COMMENT", "COLLATE", "GENERATED", "ON", "IDENTITY", "AUTO_INCREMENT", "AUTOINCREMENT", "ENABLE", "DISABLE", "FOR", "WITH", "AS"];
  // DEFAULT value from i → { def: { kind, v } | null, auto, end }
  function defaultAt(k, src, i, to) {
    if (is(k[i], "NEXT") && is(k[i + 1], "VALUE")) { const end = Math.min(nameAt(k, i + 3).end, to); return { def: null, auto: true, seq: raw(k, src, i, end), end }; }
    let e = punct(k[i], "(") ? closeAt(k, i) : i + 1;
    while (e < to && !is(k[e], ...STOP)) e = punct(k[e], "(") ? closeAt(k, e) : e + 1;
    let a = i, b = Math.min(e, to);
    while (b - a > 2 && punct(k[a], "(") && closeAt(k, a) === b) { a++; b--; }
    const text = raw(k, src, a, b), x = k[a], casts = i => { while (i < b && punct(k[i], "::")) i = typeAt(k, src, i + 1, b).end; return i; }, one = casts(a + 1) === b;
    if (/^(?:nextval\s*\(|next value for\b)/i.test(text) || /\.nextval$/i.test(text)) return { def: null, auto: true, seq: text, end: Math.min(e, to) };
    const def = one && (x.t === "s" || (x.t === "q" && x.dq)) ? { kind: "string", v: x.v }
      : one && x.t === "n" ? { kind: "number", v: x.v } : b - a === 2 && punct(x, "-") && k[a + 1].t === "n" ? { kind: "number", v: "-" + k[a + 1].v }
      : one && is(x, "TRUE", "FALSE", "NULL") ? { kind: "word", v: x.v.toLowerCase() } : { kind: "expr", v: text };
    return { def, auto: false, end: Math.min(e, to) };
  }

  function actions(k, from, to) {
    const out = {};
    for (let i = from; i < to - 2; i++) if (is(k[i], "ON") && is(k[i + 1], "DELETE", "UPDATE")) {
      const v = is(k[i + 2], "SET", "NO") ? `${k[i + 2].u} ${k[i + 3]?.u || ""}`.trim() : k[i + 2].u;
      if (["CASCADE", "RESTRICT", "SET NULL", "SET DEFAULT", "NO ACTION"].includes(v)) out[k[i + 1].u === "DELETE" ? "onDelete" : "onUpdate"] = v.toLowerCase();
    }
    const late = seek(k, from, to, "DEFERRABLE");
    if (late >= 0 && !is(k[late - 1], "NOT")) out.defer = is(k[late + 1], "INITIALLY") && is(k[late + 2], "DEFERRED") ? "DEFERRABLE INITIALLY DEFERRED" : "DEFERRABLE";
    return out;
  }
  // REFERENCES at i → { to: {schema, name}, toCols, onDelete, onUpdate, end }
  function references(k, src, i, to) {
    const n = nameAt(k, i + 1), open = punct(k[n.end], "("), end = open ? closeAt(k, n.end) : n.end;
    return { toSchema: n.schema, toTable: n.name, toCols: open ? columns(k, src, n.end + 1, end - 1).filter(c => typeof c === "string") : [], ...actions(k, end, to), end };
  }

  // → { name, type, notNull, … , refs?, checks } ; a definition without a type (SQLite) is "any".
  function column(k, src, from, to) {
    const c = { name: k[from].v, exact: k[from].t === "q", at: k[from].a, type: "any", notNull: false, pk: false, uk: false }, extra = { ref: null, lost: [], names: {} };
    let i = from + 1, given = "";
    if (is(k[i], "AS")) return { col: { ...c, type: "computed", calc: true, expr: raw(k, src, i + 1, to) }, ...extra };
    if (i < to && isName(k[i]) && !is(k[i], ...STOP.filter(w => w !== "AS"))) { const t = typeAt(k, src, i, to); c.type = t.type; if (t.schema) c.typeSchema = t.schema; if (t.exact) c.typeExact = true; if (t.list) c.enum = t.list; i = t.end; }
    if (/^(?:big|small)?serial\d?$/i.test(c.type)) c.auto = c.notNull = true;
    while (i < to) {
      const x = k[i], y = k[i + 1];
      if (is(x, "NOT") && is(y, "NULL")) { c.notNull = true; i += 2; }
      else if (is(x, "PRIMARY")) { c.pk = c.notNull = true; extra.names.pk = given; extra.clustered = clustering(k, i + 2, i + 3); i += 2; }
      else if (is(x, "UNIQUE")) { c.uk = true; extra.names.uk = given; extra.ukClustered = clustering(k, i + 1, i + 2); i += is(y, "KEY") ? 2 : 1; }
      else if (is(x, "CONSTRAINT")) { given = y?.v || ""; i += 2; continue; }
      else if (is(x, "DEFAULT") && !is(y, "ON")) { const d = defaultAt(k, src, i + 1, to); if (d.auto) { c.auto = true; if (d.seq) c.seq = d.seq; } else if (d.def) c.def = d.def; i = d.end; }
      else if (is(x, "IDENTITY", "AUTO_INCREMENT", "AUTOINCREMENT")) { c.auto = true; if (is(x, "IDENTITY")) c.notNull = true; const e = punct(y, "(") ? closeAt(k, i + 1) : i + 1; if (e > i + 3) c.seed = raw(k, src, i + 2, e - 1); i = e; }
      else if (is(x, "GENERATED")) { const j = seek(k, i + 1, to, "AS"); if (j < 0) { i++; continue; } if (is(k[j + 1], "IDENTITY")) { c.auto = c.notNull = true; if (is(y, "ALWAYS")) c.always = true; } else { c.calc = true; c.expr = raw(k, src, j + 1, punct(k[j + 1], "(") ? closeAt(k, j + 1) : to); } i = j + 2; }
      else if (is(x, "AS") && punct(y, "(")) { c.calc = true; i = closeAt(k, i + 1); }
      else if (is(x, "REFERENCES")) { extra.ref = { ...references(k, src, i, to), name: given }; i = extra.ref.end; }
      else if (is(x, "CHECK") && punct(y, "(")) { const e = closeAt(k, i + 1), m = /^\(+\s*[["`]?[\w$]+[\]"`]?\s+IN\s*\(([^)]*)\)/i.exec(raw(k, src, i + 1, e)); if (m) c.in = m[1]; extra.lost.push("CHECK"); i = e; }
      else if (is(x, "COMMENT") && (y?.t === "s" || y?.dq)) { c.note = y.v; i += 2; }
      else if (is(x, "ON") && is(y, "UPDATE", "DELETE")) { if (/^(?:CURRENT_TIMESTAMP|NOW)$/.test(k[i + 2]?.u)) extra.lost.push("ON UPDATE CURRENT_TIMESTAMP"); i += is(k[i + 2], "SET", "NO") ? 4 : 3; }
      else if (is(x, "COLLATE")) { const e = nameAt(k, i + 1).end; c.collate = raw(k, src, i + 1, e); i = e; }
      else i = punct(x, "(") ? closeAt(k, i) : i + 1;
      if (!is(x, "NOT", "NULL")) given = "";
    }
    return { col: c, ...extra };
  }

  // KEY | INDEX | FULLTEXT | SPATIAL [name] [USING x] ( … ) — anything else is a column that happens to have that name.
  function inlineIndex(k, src, i, to) {
    const special = is(k[i], "FULLTEXT", "SPATIAL");
    let j = i + 1, name = "";
    if (special && is(k[j], "KEY", "INDEX")) j++;
    if (isName(k[j]) && !is(k[j], "USING")) name = k[j++].v;
    const flags = j;
    while (is(k[j], "UNIQUE", "CLUSTERED", "NONCLUSTERED")) j++;
    const unique = seek(k, flags, j, "UNIQUE") >= 0, clustered = clustering(k, flags, j);
    if (is(k[j], "USING")) j += 2;
    if (j >= to || !punct(k[j], "(") || ["n", "s"].includes(k[j + 1]?.t) || is(k[j + 1], "MAX")) return null;
    if (special) return { kind: "skip", what: `${k[i].u} INDEX ${name}`.trim() };
    const end = closeAt(k, j) - 1, prefix = split(k, j + 1, end).filter(([a]) => punct(k[a + 1], "(") && k[a + 2]?.t === "n").map(([a]) => `${k[a].v}(${k[a + 2].v})`);
    const more = indexTail(k, src, end + 1, to);
    if (more.where && unique) more.partialUnique = true;
    return { kind: "index", name, unique: unique && !more.where, cols: columns(k, src, j + 1, end), prefix, more: { ...more, ...(clustered && { clustered }) } };
  }

  // Table-level constraint / inline index in [from, to), or null when it is a column definition.
  function constraint(k, src, from, to) {
    let i = from, name = "";
    if (is(k[i], "CONSTRAINT")) { i++; if (!is(k[i], "PRIMARY", "UNIQUE", "FOREIGN", "CHECK", "DEFAULT")) name = k[i++]?.v || ""; }
    const open = j => { while (j < to && !punct(k[j], "(")) j++; return j; };
    const list = j => columns(k, src, j + 1, closeAt(k, j) - 1), plain = l => l.filter(c => typeof c === "string");
    if (is(k[i], "PRIMARY") && is(k[i + 1], "KEY")) return { kind: "pk", name, clustered: clustering(k, i, open(i)), cols: plain(list(open(i))) };
    if (is(k[i], "UNIQUE")) { const j = open(i); return j < to ? { kind: "unique", name: name || (isName(k[j - 1]) && !is(k[j - 1], "UNIQUE", "KEY", "INDEX", "CLUSTERED", "NONCLUSTERED", "DISTINCT") ? k[j - 1].v : ""), clustered: clustering(k, i, j), cols: list(j) } : null; }
    if (is(k[i], "FOREIGN") && is(k[i + 1], "KEY")) { const j = open(i), r = seek(k, j + 1, to, "REFERENCES"); return r < 0 ? { kind: "skip", what: "FOREIGN KEY" } : { kind: "fk", name, cols: plain(list(j)), ...references(k, src, r, to) }; }
    if (is(k[i], "CHECK") && punct(k[i + 1], "(")) return { kind: "skip", what: "CHECK" };
    if (is(k[i], "EXCLUDE")) return { kind: "skip", what: "EXCLUDE" };
    if (is(k[i], "DEFAULT")) { const d = defaultAt(k, src, i + 1, to), f = seek(k, d.end, to, "FOR"); return f < 0 ? { kind: "skip", what: "DEFAULT" } : { kind: "default", col: k[f + 1]?.v, def: d.def, auto: d.auto, seq: d.seq }; }
    if (is(k[i], "KEY", "INDEX", "FULLTEXT", "SPATIAL")) return inlineIndex(k, src, i, to);
    return name ? { kind: "skip", what: "CONSTRAINT " + name } : null;
  }

  return { is, punct, seek, isName, raw, closeAt, split, nameAt, columns, item, indexTail, defaultAt, column, constraint };
})();
if (typeof module !== "undefined") module.exports = { SqlDdlColumn };
