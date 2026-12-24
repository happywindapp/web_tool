// Data generator output, pure (node test + worker): rows of a plan → JSON / JSONL / CSV / INSERT text in chunks, with a byte cap and the list of deliberate mistakes.
function dataGenWriteFactory(G, Sql) {
  const EXT = { json: "json", jsonl: "jsonl", csv: "csv", sql: "sql" }, MAX_BYTES = 100 * 1024 * 1024, PREVIEW_BYTES = 8 * 1024 * 1024;
  const bytes = s => { let n = s.length; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 127) n += c > 2047 && (c < 0xd800 || c > 0xdfff) ? 2 : 1; } return n; };
  const text = v => typeof v === "object" ? JSON.stringify(v) : String(v);
  const csvCell = v => v == null ? "" : v === "" ? '""' : (s => /[",\r\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s)(text(v));
  const lit = (v, d) => Sql.lit(v == null ? { t: "null" } : typeof v === "number" ? { t: "num", v: String(v) } : typeof v === "boolean" ? { t: "bool", v } : { t: "str", v: text(v) }, d);
  const object = (cols, v) => JSON.stringify(Object.fromEntries(cols.flatMap((c, i) => v[i] === null && c.omit ? [] : [[c.name, v[i]]])));
  const fail = (code, x) => Object.assign(new Error(code), { code }, x);

  // Head, one row, joiner and tail of a table's text; INSERT starts a new statement every `group` rows.
  function shape(spec, ti, o) {
    const t = spec.tables[ti], d = o.dialect === "pg" ? "pg" : "tsql";
    if (o.format === "json") return { head: "[\n", row: v => "  " + object(t.cols, v), sep: () => ",\n", tail: "\n]\n" };
    if (o.format === "jsonl") return { head: "", row: v => object(t.cols, v), sep: () => "\n", tail: "\n" };
    if (o.format === "csv") return { head: t.cols.map(c => csvCell(c.name)).join(",") + "\n", row: v => v.map(csvCell).join(","), sep: () => "\n", tail: "\n" };
    const name = Sql.ident(t.name, d, true), into = "INSERT INTO " + name + " (" + t.cols.map(c => Sql.ident(c.name, d)).join(", ") + ")" + (d === "pg" && t.cols.some(c => c.auto) ? " OVERRIDING SYSTEM VALUE" : "") + " VALUES\n", group = 500;
    const ident = d === "tsql" && t.cols.some(c => c.auto);
    return { head: (ident ? "SET IDENTITY_INSERT " + name + " ON;\n" : "") + into, row: v => "  (" + v.map(x => lit(x, d)).join(", ") + ")", sep: i => i % group ? ",\n" : ";\n" + into, tail: ";\n" + (ident ? "SET IDENTITY_INSERT " + name + " OFF;\n" : "") + "\n" };
  }

  // emit(chunk) gets the text of table ti, `batch` rows at a time → { rows, bad: [{ table, row, col, kind, of }] }.
  function table(spec, plan, ti, o, emit) {
    const s = shape(spec, ti, o), n = Math.min(plan.n(ti), o.limit || Infinity), batch = Math.max(1, Math.min(10000, Math.floor(+o.batch) || 1000)), t = spec.tables[ti], bad = [];
    let buf = s.head;
    for (let i = 0; i < n; i++) {
      const r = plan.row(ti, i);
      if (r.bad) bad.push({ table: t.name, row: i + 1, col: r.bad.set ? r.bad.set.map(([c]) => t.cols[c].name).join(" + ") : t.cols[r.bad.c].name, kind: r.bad.kind, of: r.bad.of });
      buf += (i ? s.sep(i) : "") + s.row(r.v);
      if ((i + 1) % batch === 0) { emit(buf, i + 1); buf = ""; }
    }
    emit(buf + s.tail, n);
    return { rows: n, bad };
  }

  const reportCsv = bad => "table,row,column,rule_broken,duplicate_of_row\n" + bad.map(b => [b.table, b.row, b.col, b.kind, b.of || ""].map(csvCell).join(",") + "\n").join("");
  const fileName = (s, ext, used) => { const b = (s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "") || "table").slice(0, 100); let n = b + "." + ext; for (let k = 2; used.has(n.toLowerCase()); k++) n = b + " (" + k + ")." + ext; used.add(n.toLowerCase()); return n; };

  // Every table in full: one file per table (INSERT: one file, parents first) + the mistakes. Throws code "bytes" past the cap; nothing partial is returned.
  function files(spec, o, progress = () => {}) {
    const plan = G.plan(spec), max = o.maxBytes || MAX_BYTES, out = [], used = new Set(["errors.csv"]), bad = [], total = spec.tables.reduce((a, t, i) => a + plan.n(i), 0);
    if (plan.issues.some(x => x.level === "error")) throw fail("issues");
    let size = 0, done = 0;
    for (const ti of plan.order) {
      const t = spec.tables[ti], one = o.format === "sql" && out[0], f = one || { name: o.format === "sql" ? fileName(o.name || "data", "sql", used) : fileName(t.name, EXT[o.format], used), table: ti, parts: [], rows: 0 };
      if (!one) out.push(f);
      const r = table(spec, plan, ti, o, (chunk, i) => { size += bytes(chunk); if (size > max) throw fail("bytes", { table: t.name, row: i }); f.parts.push(chunk); progress((done + i) / total); });
      f.rows += r.rows;
      done += r.rows;
      for (const b of r.bad) bad.push(b);
    }
    if (bad.length) out.push({ name: "errors.csv", parts: [reportCsv(bad)], rows: bad.length, report: true });
    return { files: out, bytes: size, bad: bad.length, rows: total };
  }

  // What the result tab and pane need: the text of one table (INSERT: all) up to `limit` rows, 3 sample rows per table, the first mistakes.
  function preview(spec, o) {
    const plan = G.plan(spec), blocked = plan.issues.some(x => x.level === "error"), samples = spec.tables.map((t, ti) => blocked ? [] : [0, 1, 2].filter(i => i < plan.n(ti)).map(i => plan.row(ti, i).v.map(v => v == null ? null : text(v).slice(0, 80))));
    const show = Math.max(0, spec.tables.findIndex(t => t.name === o.show)), list = o.format === "sql" ? plan.order : [show], total = list.reduce((a, ti) => a + plan.n(ti), 0);
    let cut = total > o.limit, out, bad;
    const fill = () => {
      let size = 0;
      out = []; bad = [];
      for (const ti of list) bad.push(...table(spec, plan, ti, { ...o, limit: cut ? Math.max(1, Math.floor(o.sample / list.length)) : 0 }, c => { size += c.length; if (!cut && size > PREVIEW_BYTES) throw fail("wide"); out.push(c); }).bad);
    };
    if (blocked) out = bad = [];
    else try { fill(); } catch (e) { if (e.code !== "wide") throw e; cut = true; fill(); }
    return { text: out.join(""), issues: plan.issues, samples, bad: bad.slice(0, 200), badN: bad.length, cut, total, order: plan.order };
  }

  return { files, preview, table, reportCsv, MAX_BYTES };
}
const DataGenWrite = dataGenWriteFactory(DataGen, DataSql);
