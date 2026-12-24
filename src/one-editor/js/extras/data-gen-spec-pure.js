// Source text → data generator spec, pure: CREATE TABLE (keys, foreign keys, CHECK … IN), JSON Schema, a JSON sample or a column list "id:uuid, name"; plus the user's own column rules on top. SQL is only read, never run.
const DataGenSpec = (() => {
  const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"], MAX_TABLES = 50, MAX_COLS = 300, NUM = /^(?:tiny|small|medium|big)?int(?:eger|\d)?\b|^(?:small|big)?serial|^int\d/i;
  const isSchema = s => !!s && typeof s === "object" && !Array.isArray(s) && ("$schema" in s || "$ref" in s || (s.properties && typeof s.properties === "object") || (TYPES.includes(s.type) && !Object.keys(s).some(k => !/^(?:type|title|description|items|properties|required|enum|format|minimum|maximum|\$|additional)/.test(k))) || ["allOf", "oneOf", "anyOf"].some(k => Array.isArray(s[k])));

  function fromType(c, note) {
    const type = c.type.toLowerCase(), arg = /\(([^)]*)\)/.exec(c.type)?.[1] || "", [a, b] = arg.split(",").map(x => parseInt(x, 10)), req = !!c.notNull;
    const out = { name: c.name, type: c.type, req, nul: req ? 0 : 10, ...(c.auto && { auto: true }) }, set = (rule, p, x) => Object.assign(out, { rule, p: p || {} }, x);
    const enumOf = s => { const list = [...s.matchAll(/'((?:[^']|'')*)'|(-?\d+(?:\.\d+)?)/g)].map(m => m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]); return list.length ? list : null; };
    const vals = c.in ? enumOf(c.in) : /^(?:enum|set)\b/.test(type) ? enumOf(arg) : null;
    if (vals) return set("list", { items: vals.length > 1 ? vals.join("|") : vals[0] + "|" }, { num: NUM.test(type) });
    if (/uuid|uniqueidentifier/.test(type)) return set("uuid");
    if (NUM.test(type)) return c.auto || (c.pk && !c.fk) ? set("seq", { from: 1, step: 1 }, { num: true }) : set("num", FakeData.guess(c.name, true) === "qty" ? { min: /tiny/.test(type) ? 1 : 100, max: /tiny/.test(type) ? 100 : 5000, step: /tiny/.test(type) ? 1 : 100 } : { min: 0, max: /tiny/.test(type) ? 100 : 1000, step: 1 }, { num: true });
    if (/^(?:decimal|numeric|money|smallmoney|float|double|real|number)\b/.test(type)) { const s = b >= 0 ? b : a > 0 ? 0 : 2, top = a > 0 ? Math.min(1000, a > s ? 10 ** (a - s) - 1 : +(1 - 10 ** -Math.min(s, 6)).toFixed(6)) : 1000; return set("num", { min: 0, max: Math.max(top, 0), step: s ? (10 ** -Math.min(s, 6)).toFixed(Math.min(s, 6)) : 1 }, { num: true }); }
    if (/^(?:bit|bool)/.test(type)) return set("bool");
    if (/^date$/.test(type)) return set("date", { from: -365, to: 0 });
    if (/^(?:datetime|timestamp|smalldatetime)/.test(type)) return set("date", { from: -365, to: 0, time: 1 });
    if (/^time\b/.test(type)) return set("time");
    if (/^inet/.test(type)) return set("ip");
    if (/char|text|clob|string|sysname|citext/.test(type)) {
      const max = a > 0 ? a : 0, k = FakeData.guess(c.name);
      if (max) out.max = max;
      return /^n?char\b/.test(type) && max ? set("pattern", { re: "[A-Z0-9]{" + Math.min(max, 64) + "}" }) : k === "uuid" && (!max || max >= 36) ? set("uuid") : k && k !== "uuid" && (!max || max >= 6 || ["currency", "country"].includes(k)) ? set(k) : max && max < 8 ? set("pattern", { re: "[A-Z]{" + max + "}" }) : set("word");
    }
    note("noinfer", c.name, { type: c.type });
    return req ? set("const", { v: "" }) : set("empty");
  }

  function fromDdl(text) {
    const d = SqlDdlPure.parse(text), notes = [];
    const tables = d.tables.slice(0, MAX_TABLES).map(t => {
      const note = (code, col, x) => notes.push({ level: "warn", code, table: t.name, col, ...x });
      const calc = t.cols.filter(c => c.calc), cols = t.cols.filter(c => !c.calc).slice(0, MAX_COLS).map(c => fromType(c, note));
      if (calc.length) note("calc", calc.map(c => c.name).join(", "));
      const pk = t.cols.filter(c => c.pk).map(c => c.name), grouped = new Set((t.uks || []).filter(g => g.length > 1).flat());
      return { name: t.name, n: 100, cols, keys: [...(pk.length ? [pk] : []), ...(t.uks || []), ...t.cols.filter(c => c.uk && !c.pk && !grouped.has(c.name) && !(t.uks || []).some(g => g.length === 1 && g[0] === c.name)).map(c => [c.name])] };
    });
    const at = new Map(tables.map(t => [t.name, t]));
    for (const f of d.fks) {
      const from = f.fromCols || [f.fromCol], to = f.toCols || [f.toCol];
      from.forEach((name, i) => {
        const c = at.get(f.fromTable)?.cols.find(x => x.name === name);
        if (!c) return;
        if (!at.has(f.toTable)) { notes.push({ level: "warn", code: "outside", table: f.fromTable, col: name, to: f.toTable }); return; }
        const own = at.get(f.toTable).cols.map(x => x.name), col = own.includes(to[i]) ? to[i] : own.find(x => x.toLowerCase() === String(to[i]).toLowerCase()) || to[i];
        Object.assign(c, { rule: "fk", p: { t: f.toTable, c: col, g: from.join("+") } });
      });
    }
    return { kind: "ddl", tables, notes };
  }

  function fromSchema(s, name, kind) {
    const root = s.type === "array" || (!s.type && s.items) ? s.items || {} : s, notes = [], defs = { ...(s.$defs && { $defs: s.$defs }), ...(s.definitions && { definitions: s.definitions }) };
    const deref = x => { for (let k = 0; k < 8 && x && typeof x.$ref === "string"; k++) { const m = /^#\/(\$defs|definitions)\/([^/]+)$/.exec(x.$ref); x = m && s[m[1]]?.[m[2]]; } return x; };
    const obj = deref(root), note = (code, col, x) => notes.push({ level: "warn", code, table: name, col, ...x });
    if (!obj?.properties || typeof obj.properties !== "object") return null;
    const required = new Set(Array.isArray(obj.required) ? obj.required : []);
    const cols = Object.entries(obj.properties).slice(0, MAX_COLS).map(([k, raw]) => {
      const x = deref(raw) || {}, types = Array.isArray(x.type) ? x.type : [x.type], type = types.find(t => t !== "null"), nullable = types.includes("null"), req = required.has(k) && !nullable;
      const out = { name: k, type: type || "?", req, nul: 0, omit: !nullable }, set = (rule, p, y) => Object.assign(out, { rule, p: p || {} }, y);
      if (typeof x.maxLength === "number") out.max = x.maxLength;
      if ("const" in x && typeof x.const !== "object") return set("const", { v: String(x.const) }, { num: typeof x.const === "number" });
      if (Array.isArray(x.enum) && x.enum.length && x.enum.every(v => ["string", "number"].includes(typeof v)) && !x.enum.some(v => String(v).includes("|") || String(v).trim() === "")) return set("list", { items: x.enum.length > 1 ? x.enum.join("|") : x.enum[0] + "|" }, { num: x.enum.every(v => typeof v === "number") });
      if (x.type === "object" || x.type === "array" || x.enum || x.oneOf || x.anyOf || x.allOf || x.properties || "const" in x) return set("nested", { schema: { ...defs, ...x } });
      if (type === "integer" || type === "number") {
        const int = type === "integer", ex = (v, d) => typeof v === "number" ? v + d : undefined, st = x.multipleOf > 0 ? x.multipleOf : int ? 1 : 0.01, min = x.minimum ?? ex(x.exclusiveMinimum, st);
        if (int && /^id$/i.test(k) && min === undefined) return set("seq", { from: 1, step: 1 }, { num: true });
        const lo = min ?? Math.min(0, x.maximum ?? 0);
        return set("num", { min: lo, max: x.maximum ?? ex(x.exclusiveMaximum, -st) ?? lo + 1000, step: st }, { num: true });
      }
      if (type === "boolean") return set("bool");
      if (type === "null" || (!type && nullable)) return set("empty", {}, { omit: false, req: false });
      const F = { email: "email", uuid: "uuid", time: "time", uri: "url", url: "url", ipv4: "ip" };
      if (typeof x.pattern === "string") { if (FakeData.fromPattern(x.pattern, FakeData.rng("1")) != null) return set("pattern", { re: x.pattern }); note("badpattern", k); }
      if (x.format === "date") return set("date", { from: -365, to: 0 });
      if (x.format === "date-time") return set("date", { from: -365, to: 0, time: 1 });
      if (x.minLength > 0) return set("nested", { schema: x });
      const g = FakeData.guess(k);
      if (!type) note("noinfer", k, { type: "?" });
      return set(F[x.format] || (g === "uuid" ? "uuid" : g) || "word");
    });
    return { kind, tables: [{ name, n: 100, cols, keys: [] }], notes };
  }

  // → { kind: "ddl" | "schema" | "sample" | "cols", tables, notes, fixes }; throws code "none" when the text is none of them.
  function read(text, name) {
    const table = DataSql.tableName(name);
    if (/\bcreate\s+table\b/i.test(text)) { const r = fromDdl(text); if (r.tables.some(t => t.cols.length)) return r; }
    if (/^\s*[[{]/.test(text)) {
      let s = null;
      try { s = JSON.parse(text); } catch { /* the tolerant reader below reports the fixes */ }
      if (isSchema(s)) { const r = fromSchema(s, table, "schema"); if (r) return r; }
      const g = JsonSchemaGen.generate(text), r = fromSchema(JSON.parse(g.text), table, "sample");
      if (r?.tables[0].cols.length) return { ...r, fixes: g.fixes };
    } else {
      const p = FakeData.parseCols(text.replace(/\bdatetime\b/gi, "date"));
      if (p.cols.length && !p.bad.length && text.length < 20000) {
        const OWN = { id: ["seq", { from: 1, step: 1 }], int: ["num", { min: 0, max: 1000, step: 1 }], number: ["num", { min: 0, max: 1000, step: "0.01" }], date: ["date", { from: -365, to: 0 }] };
        const cols = p.cols.map(c => ({ name: c.name, type: c.kind, rule: OWN[c.kind]?.[0] || c.kind, p: OWN[c.kind]?.[1] || {}, req: false, nul: 0, num: ["id", "int", "number", "price", "qty"].includes(c.kind) }));
        return { kind: "cols", tables: [{ name: table, n: 100, cols, keys: [] }], notes: [] };
      }
    }
    throw Object.assign(new Error("none"), { code: "none" });
  }

  const str = (v, n) => typeof v === "string" || typeof v === "number" ? String(v).slice(0, n) : "";
  // One user rule: known rule, known parameters, plain values only (it may come from a link).
  function cleanCol(o) {
    const out = {};
    if (DataGen.RULES.includes(o?.rule) && o.rule !== "nested") { out.rule = o.rule; out.p = Object.fromEntries((DataGen.PARAMS[o.rule] || []).filter(k => o.p && Object.hasOwn(o.p, k)).map(k => [k, str(o.p[k], 2000)])); }
    if (o?.nul >= 0 && o.nul <= 100) out.nul = Math.round(o.nul);
    if (typeof o?.uniq === "boolean") out.uniq = o.uniq;
    return out;
  }
  function clean(o) {
    const over = {};
    for (const [t, x] of Object.entries(o?.over && typeof o.over === "object" ? o.over : {}).slice(0, MAX_TABLES)) {
      const cols = Object.fromEntries(Object.entries(x?.cols && typeof x.cols === "object" ? x.cols : {}).slice(0, MAX_COLS).map(([c, y]) => [c.slice(0, 200), cleanCol(y)]));
      over[t.slice(0, 200)] = { ...(x?.n >= 1 && { n: Math.min(DataGen.MAX_ROWS, Math.floor(x.n)) }), cols };
    }
    const pick = (v, list) => list.includes(v) ? v : list[0];
    return { seed: str(o?.seed, 64) || "1", base: /^\d{4}-\d{2}-\d{2}$/.test(o?.base) ? o.base : "2026-01-01", err: Math.max(0, Math.min(50, Math.floor(+o?.err) || 0)), format: pick(o?.format, ["json", "jsonl", "csv", "sql"]), dialect: pick(o?.dialect, ["tsql", "pg"]),
      batch: Math.max(1, Math.min(10000, Math.floor(+o?.batch) || 1000)), show: str(o?.show, 200), over };
  }

  // Source spec + the user's rules; rules whose table / column is gone are listed, not applied.
  function merge(src, o) {
    const gone = [];
    for (const [t, x] of Object.entries(o.over)) { const table = src.tables.find(y => y.name === t); for (const c of Object.keys(x.cols)) if (!table?.cols.some(y => y.name === c)) gone.push(t + "." + c); }
    const own = (x, k) => x && Object.hasOwn(x, k) ? x[k] : undefined;
    const tables = src.tables.map(t => { const x = own(o.over, t.name); return { ...t, n: x?.n || t.n, cols: t.cols.map(c => { const y = own(x?.cols, c.name) || {}; return { ...c, ...y, ...(y.rule && { p: { ...y.p, ...(y.rule === "fk" && !y.p.g && { g: c.name }) } }) }; }) }; });
    return { spec: { seed: o.seed, base: o.base, err: o.err, tables }, gone };
  }

  return { read, clean, cleanCol, merge };
})();
