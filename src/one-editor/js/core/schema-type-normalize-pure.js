// One spelling per type, default and expression, so that int4 = integer, ((0)) = 0 and 'a'::text = 'a' do not count as differences (tsql, pg; cross = SQL Server against PostgreSQL, approximate).
const SchemaNorm = (() => {
  const map = o => new Map(Object.entries(o).flatMap(([to, from]) => from.split("|").map(f => [f, to])));
  const PG = map({ integer: "int|int4|serial|serial4", bigint: "int8|bigserial|serial8", smallint: "int2|smallserial|serial2", boolean: "bool", "double precision": "float8", real: "float4", numeric: "decimal|dec", varchar: "character varying", char: "character|bpchar", varbit: "bit varying", timestamptz: "timestamp with time zone", timestamp: "timestamp without time zone", timetz: "time with time zone", time: "time without time zone" });
  const MS = map({ int: "integer", numeric: "decimal|dec", varchar: "character varying|char varying", char: "character", nvarchar: "national character varying|national char varying", nchar: "national character|national char", varbinary: "binary varying", rowversion: "timestamp", float: "double precision" });
  const BOTH = map({ integer: "int", boolean: "bit", smallint: "tinyint", varchar: "nvarchar", char: "nchar", text: "ntext", timestamp: "datetime|datetime2|smalldatetime", timestamptz: "datetimeoffset", uuid: "uniqueidentifier", bytea: "varbinary|binary|image", "double precision": "float", jsonb: "json" });
  const ONE = { tsql: { char: 1, varchar: 1, nchar: 1, nvarchar: 1, binary: 1, varbinary: 1, datetime2: 7, time: 7, datetimeoffset: 7 }, pg: { char: 1, bit: 1, timestamp: 6, timestamptz: 6, time: 6, timetz: 6, interval: 6 } };

  // Type as written → { base, args, arr, key }; key is what gets compared.
  function type(raw, dialect, { schema = "", cross = false } = {}) {
    let s = String(raw || "").trim().replace(/\s+/g, " ").toLowerCase().replace(/^pg_catalog\./, "").replace(/^(timestamp|time)(\([\d ]+\)) (with(?:out)? time zone)$/, "$1 $3$2"), arr = "";
    while (/\[\s*\d*\s*\]$/.test(s)) { arr += "[]"; s = s.replace(/\s*\[\s*\d*\s*\]$/, ""); }
    const m = /^([^(]*?)\s*(?:\(([^)]*)\))?$/.exec(s), names = dialect === "pg" ? PG : MS;
    let base = m ? names.get(m[1]) || m[1] : s, args = m?.[2] !== undefined ? m[2].split(",").map(x => x.trim()) : [];
    if (base === "sysname") { base = "nvarchar"; args = ["128"]; }
    if (base === "float") { base = args[0] && +args[0] <= 24 ? "real" : dialect === "pg" ? "double precision" : "float"; args = []; }
    if (base === "numeric") args = args.length === 1 ? [args[0], "0"] : args.length || dialect === "pg" ? args : ["18", "0"];
    const def = ONE[dialect === "pg" ? "pg" : "tsql"][base];
    if (!args.length && def && !(dialect === "pg" && /^(?:time|interval)/.test(base))) args = [String(def)];
    if (dialect === "pg" && /^(?:time|interval)/.test(base) && args[0] === "6") args = [];
    if (cross) {
      if (/^n?varchar$/.test(base) && (args[0] === "max" || !args.length)) { base = "text"; args = []; }
      if (base === "money") { base = "numeric"; args = ["19", "4"]; }
      base = BOTH.get(base) || base;
      if (/^(?:time|bytea|uuid|boolean|double)/.test(base)) args = [];
    }
    const own = schema && !/^(?:dbo|public|pg_catalog|sys)$/i.test(schema) ? schema.toLowerCase() + "." : "";
    return { base, args, arr, key: own + base + (args.length ? "(" + args.join(",") + ")" : "") + arr };
  }

  const NUMERIC = /^(?:numeric|integer|int|bigint|smallint|tinyint|real|float|double precision|money|smallmoney|bit)$/;
  const number = v => { const m = /^([-+]?)0*(\d*)(?:\.(\d*?)0*)?$/.exec(String(v).trim()); if (!m || (!m[2] && !m[3] && !/0/.test(v))) return String(v).toLowerCase(); const t = (m[2] || "0") + (m[3] ? "." + m[3] : ""); return (m[1] === "-" && t !== "0" ? "-" : "") + t; };

  // Expression without what the databases add on their own: brackets round one name, casts of literals, case and spaces.
  function expr(text, dialect, cross = false) {
    const parts = String(text || "").split(/('(?:[^']|'')*')/);
    let s = parts.map((x, i) => i % 2 ? x : x.replace(/\bN$/i, "").replace(/[[\]"]/g, "").toLowerCase().replace(/::\s*(?:character varying|double precision|(?:timestamp|time)(?:\(\d+\))? with(?:out)? time zone|[\w.]+)(?:\([\d, ]+\))?(?:\[\])?/g, "").replace(/\s+/g, " ").replace(/ ?([^\w$@#. ]) ?/g, "$1").replace(/\bcurrent_timestamp\b(?:\(\))?/g, dialect === "pg" ? "now()" : "getdate()").replace(/\btransaction_timestamp\(\)/g, "now()")).join("").trim();
    if (cross) s = s.replace(/\b(?:getdate|sysdatetime)\(\)/g, "now()").replace(/\bnewid\(\)/g, "gen_random_uuid()");
    for (let was = ""; was !== s;) {
      was = s;
      s = s.replace(/(^|[^\w$'])\(([\w$@#.]+|'(?:[^']|'')*')\)/g, "$1$2");
      if (s[0] === "(" && s.endsWith(")") && closes(s)) s = s.slice(1, -1);
    }
    return s;
  }
  // Does the first bracket close at the very end?
  function closes(s) { let d = 0, q = false; for (let i = 0; i < s.length; i++) { if (s[i] === "'") q = !q; else if (!q && s[i] === "(") d++; else if (!q && s[i] === ")" && --d === 0) return i === s.length - 1; } return false; }

  // Default of a column → text to compare, "" = none.
  function def(d, t, dialect, cross = false) {
    if (!d) return "";
    if (d.kind === "word") return d.v === "null" ? "" : "=" + d.v;
    let v = d.v, kind = d.kind;
    if (kind === "string" && NUMERIC.test(t.base) && /^[-+]?\d*\.?\d+$/.test(v)) kind = "number";
    if (kind === "string" && t.base === "boolean" && /^(?:t|f|true|false)$/i.test(v)) return "=" + (/^t/i.test(v) ? "true" : "false");
    if (kind === "number") { const n = number(v); return cross && t.base === "boolean" ? (n === "0" ? "=false" : "=true") : "=" + n; }
    if (kind === "string") return "'" + v + "'";
    return expr(v, dialect, cross);
  }

  const INT = { tinyint: 3, smallint: 5, int: 10, integer: 10, bigint: 19 }, WIDE = /^n(?:var)?char$|^ntext$/;
  const CHARS = /^n?(?:var)?char$|^n?text$/, len = t => /text$/.test(t.base) || t.args[0] === "max" || (t.base === "varchar" && !t.args.length) ? Infinity : +(t.args[0] || 1);
  // What a type change can do to the rows: "safe", "narrow" (values may not fit) or "convert" (another kind of value).
  function change(a, b) {
    if (a.key === b.key) return "safe";
    if (a.arr || b.arr) return "convert";
    if (CHARS.test(a.base) && CHARS.test(b.base)) return len(b) >= len(a) && !(WIDE.test(a.base) && !WIDE.test(b.base)) ? "safe" : "narrow";
    if (INT[a.base] && INT[b.base]) return INT[b.base] >= INT[a.base] ? "safe" : "narrow";
    const whole = t => INT[t.base] ?? (t.args.length ? t.args[0] - (t.args[1] || 0) : Infinity), scale = t => INT[t.base] ? 0 : t.args.length ? +(t.args[1] || 0) : Infinity;
    // As many digits do not fit: 9,999,999,999 has 10, an int stops at 2,147,483,647.
    if (a.base === "numeric" && INT[b.base]) return whole(b) > whole(a) && scale(a) === 0 ? "safe" : "narrow";
    if ((INT[a.base] || a.base === "numeric") && (INT[b.base] || b.base === "numeric")) return whole(b) >= whole(a) && scale(b) >= scale(a) ? "safe" : "narrow";
    if (a.base === "real" && /^(?:float|double precision)$/.test(b.base)) return "safe";
    if (a.base === "date" && /^(?:datetime2?|timestamp)$/.test(b.base)) return "safe";
    if (a.base === b.base && /^(?:time|timestamp|timestamptz|datetime2|datetimeoffset|varbinary|binary|varbit)$/.test(a.base)) { const n = t => t.args[0] === "max" || !t.args.length ? Infinity : +t.args[0]; return n(b) >= n(a) ? "safe" : "narrow"; }
    return "convert";
  }
  return { type, def, expr, change, chars: t => CHARS.test(t.base), numeric: t => NUMERIC.test(t.base), len };
})();
if (typeof module !== "undefined") module.exports = { SchemaNorm };
