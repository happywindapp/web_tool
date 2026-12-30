// Column types, defaults and enums of a diff → the ones the target database has. A column already written for that database stays as it is.
const AlterTypeMap = (() => {
  const TEXT = "text|ntext|tinytext|mediumtext|longtext|clob|string", BLOB = "bytea|blob|tinyblob|mediumblob|longblob|image";
  const map = o => new Map(Object.entries(o).flatMap(([to, from]) => from.split("|").map(f => [f, to])));
  const COMMON = { int: "integer|int4|mediumint|serial|serial4", bigint: "int8|bigserial|serial8", smallint: "int2|smallserial|serial2", "varchar(45)": "inet|cidr|macaddr", "varchar(50)": "interval" };
  // varchar of other databases holds Unicode, on SQL Server only nvarchar does. A target with its own brackets drops the size.
  const TYPES = {
    tsql: map({ ...COMMON, bit: "boolean|bool", datetime2: "timestamp|timestamp without time zone", datetimeoffset: "timestamptz|timestamp with time zone", time: "timetz|time without time zone|time with time zone", uniqueidentifier: "uuid", "nvarchar(max)": TEXT + "|json|jsonb", "varbinary(max)": BLOB, float: "double|double precision|float8", real: "float4", nvarchar: "varchar|character varying", char: "character|bpchar", smallint: "int2|smallserial|serial2|year" }),
    pg: map({ integer: "int|mediumint|serial|serial4", bigint: "bigserial|serial8", smallint: "tinyint|smallserial|serial2|year", boolean: "bit|bool", timestamp: "datetime|datetime2|smalldatetime", timestamptz: "datetimeoffset", uuid: "uniqueidentifier", text: TEXT, varchar: "nvarchar|character varying", char: "nchar", bytea: BLOB + "|varbinary|binary|rowversion", "double precision": "double|float", real: "float4" }),
    mysql: map({ int: "integer|int4|serial|serial4", bigint: "int8|bigserial|serial8", smallint: "int2|smallserial|serial2", "varchar(45)": "inet|cidr|macaddr", "varchar(50)": "interval", "tinyint(1)": "bit|bool|boolean", timestamp: "timestamptz|timestamp with time zone|timestamp without time zone|datetimeoffset", datetime: "datetime2|smalldatetime", time: "timetz|time without time zone|time with time zone", "char(36)": "uuid|uniqueidentifier", json: "jsonb", longtext: "ntext|clob", text: "string", longblob: "bytea|image", varchar: "nvarchar|character varying", char: "nchar|character|bpchar", double: "float8|double precision", float: "float4", "decimal(19,4)": "money", "decimal(10,4)": "smallmoney", "binary(8)": "rowversion" }),
  };
  const SIZED = /^(?:n?varchar|n?char|(?:var)?binary|decimal|numeric|datetime2|datetimeoffset|datetime|timestamp|timestamptz|time|float|bit|varbit|tinyint|int|bigint|smallint)$/;
  const LONG = { tsql: { varchar: "varchar(max)", nvarchar: "nvarchar(max)", varbinary: "varbinary(max)" }, pg: { varchar: "text", bytea: "bytea" }, mysql: { varchar: "longtext", varbinary: "longblob" } };

  function type(raw, target, from = "dbml") {
    let s = String(raw || "text").trim().replace(/\s+/g, " ").replace(/^(timestamp|time)\s*(\([\d ]+\)) (with(?:out)? time zone)$/i, "$1 $3$2");
    if (/\[\s*\d*\s*\]$/.test(s)) { if (target === "pg") return type(s.replace(/\s*\[\s*\d*\s*\]$/, ""), target, from) + "[]"; return target === "mysql" ? "json" : "nvarchar(max)"; }
    if (target !== "mysql") s = s.replace(/ unsigned$/i, "").replace(/^((?:big|small|medium|tiny)?int(?:eger)?)\s*\(\d+\)$/i, "$1");
    const m = /^([^(]+?)\s*(?:\(([^)]*)\))?( unsigned)?$/i.exec(s);
    if (!m) return s;
    const base = m[1].toLowerCase(), args = (m[2] || "").replace(/\s+/g, "");
    if (target === "pg" && from === "tsql" && /money$/.test(base)) return base === "money" ? "numeric(19,4)" : "numeric(10,4)";
    // Outside SQL Server a timestamp is a date and time; there it is a row version.
    const src = from === "tsql" && base === "timestamp" ? "rowversion" : base, to = target === "tsql" && src === "rowversion" ? "rowversion" : TYPES[target].get(src) || m[1];
    const low = to.toLowerCase();
    if (args.toLowerCase() === "max") return LONG[target][low] || to;
    if (!args && /^n?varchar$/.test(low)) return target === "pg" ? to : to + "(255)";
    if (low === "nvarchar" && +args > 4000) return "nvarchar(max)";
    if (low.includes("(") || !args || !SIZED.test(low)) return low === base ? s : to + (m[3] && !low.includes("(") ? m[3] : "");
    if (target === "pg" && low === "boolean") return to;
    return `${to}(${/^(?:datetime|time|timestamp)/.test(low) && +args > (target === "tsql" ? 7 : 6) ? (target === "tsql" ? 7 : 6) : args})${m[3] || ""}`;
  }

  const NOW = /^(?:now|getdate|sysdatetime|getutcdate|sysutcdatetime|current_timestamp|localtimestamp)(?:\(\d*\))?$/i, UUID = /^(?:gen_random_uuid|uuid_generate_v4|newid|newsequentialid|uuid)\(\)$/i;
  // Functions the target has under that very name.
  const OWN = { tsql: /^(?:getdate|sysdatetime|getutcdate|sysutcdatetime|newid|newsequentialid)\(\)$/i, pg: /^(?:localtimestamp|uuid_generate_v4\(\))$/i };
  function def(d, target, colType) {
    if (!d) return d;
    const v = String(d.v), bare = v.replace(/^\((.*)\)$/, "$1"), yes = /^(?:true|1)$/i.test(v);
    if (/^(?:true|false)$/i.test(v) && d.kind !== "string") return target !== "pg" ? { kind: "number", v: yes ? "1" : "0" } : { kind: "word", v: v.toLowerCase() };
    if (target === "pg" && colType === "boolean" && /^[01]$/.test(v)) return { kind: "word", v: String(yes) };
    if (d.kind !== "expr") return d;
    if (OWN[target]?.test(bare)) return d;
    if (NOW.test(bare)) return { kind: "expr", v: target === "tsql" ? "sysdatetime()" : target === "pg" ? "now()" : "CURRENT_TIMESTAMP" + (/\((\d)\)$/.exec(colType || "")?.[0] || "") };
    if (UUID.test(bare)) return { kind: "expr", v: target === "tsql" ? "newid()" : target === "pg" ? "gen_random_uuid()" : "uuid()" };
    return d;
  }

  const quote = v => "'" + String(v).replace(/'/g, "''") + "'";
  function col(c, target) {
    if (!c || !c.from || c.from === target || c.calc) return c;
    const t = c.enumValues ? (target === "mysql" ? `ENUM(${c.enumValues.map(v => quote(v.replace(/\\/g, "\\\\"))).join(", ")})` : target === "tsql" ? "nvarchar(64)" : c.type) : type(c.type, target, c.from);
    return { ...c, type: t, def: def(c.def, target, t), collate: "" };
  }

  // What MySQL stores for a default: quotes round numbers and a character set before a text are its own.
  function mysqlDef(d, t) {
    if (d?.kind === "string" && /^(?:(?:tiny|small|medium|big)?int|decimal|numeric|float|double|year)\b/i.test(t) && /^[-+]?\d*\.?\d+$/.test(d.v)) return { kind: "number", v: d.v };
    return d?.kind === "expr" ? { ...d, v: d.v.replace(/\b_utf8(?:mb[34])?\s*(?=')/gi, "") } : d;
  }
  // Compares the columns of a schema as the database `target` would hold them, so that boolean and tinyint(1) are one type on MySQL.
  function compareAs(model, target, cross) {
    const d = target === "tsql" ? "tsql" : "pg";
    for (const t of model.tables) for (const c of t.cols) {
      if (c.calc || (c.from === target && target !== "mysql")) continue;
      const as = col(c, target), name = target === "mysql" ? as.type.replace(/^tinyint\((?!1\))\d+\)/i, "tinyint") : as.type;
      if (!c.enumValues || target === "tsql") c.norm = SchemaNorm.type(name, d, { cross });
      const v = target === "mysql" ? mysqlDef(def(c.def, target, name), name) : as.def;
      c.defKey = c.auto ? "" : SchemaNorm.def(v, c.norm, d, cross);
    }
    return model;
  }

  function forDialect(diff, target) {
    const cols = new Map(), tables = new Map(), checks = [];
    const C = c => { if (!c) return c; if (!cols.has(c)) cols.set(c, col(c, target)); return cols.get(c); };
    const X = t => { if (!t) return t; if (!tables.has(t)) tables.set(t, { ...t, cols: t.cols.map(C) }); return tables.get(t); };
    const out = [];
    for (const x of diff.tables) {
      const list = [];
      for (const c of x.cols) {
        const a = C(c.a), typed = c.changes?.some(y => y.what === "type"), kept = C(c.b), b = kept && a?.from === target && /^varchar/i.test(a.type) ? { ...kept, type: kept.type.replace(/^nvarchar/i, "varchar") } : kept, same = a && b && a.type.toLowerCase() === b.type.toLowerCase();
        // Two source types can be one type of the target: nothing to change then.
        const changes = typed && same ? c.changes.filter(y => y.what !== "type") : c.changes;
        if (c.state === "change" && !changes.length) continue;
        list.push({ ...c, a, b: a && b && !typed && !same ? { ...b, type: a.type, collate: a.collate } : b, changes });
      }
      if (target === "tsql") for (const c of x.state === "add" ? x.b.cols : x.cols.filter(y => y.state !== "drop").map(y => y.b)) if (c.enumValues) checks.push({ table: x.state === "add" ? x.b : x.a, col: x.cols.find(y => y.b === c)?.a?.name || c.name, values: c.enumValues });
      if (x.state !== "change" || list.length || x.keys.length) out.push({ ...x, a: X(x.a), b: X(x.b), cols: list });
    }
    return { diff: { ...diff, tables: out, enums: target === "tsql" ? [] : diff.enums, renames: diff.renames.map(r => ({ ...r, t: X(r.t) })) }, checks };
  }

  return { type, def, compareAs, forDialect };
})();
if (typeof module !== "undefined") module.exports = { AlterTypeMap };
