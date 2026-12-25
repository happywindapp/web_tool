// "schema-diff" op: this tab and a second one (DDL or INFORMATION_SCHEMA.COLUMNS) → differences, plus a draft ALTER script that makes one side like the other. Text only: no database, nothing is run.
const SchemaDiffOp = (() => {
  const OP = "schema-diff", X = SchemaDiffText, DIALECTS = [["auto", "Tự nhận"], ["tsql", "SQL Server"], ["pg", "PostgreSQL"]], OWN = { transactsql: "tsql", postgresql: "pg" };
  const dia = v => v === "tsql" || v === "pg" ? v : "auto", clean = o => ({ right: typeof o?.right === "string" ? o.right.slice(0, 300) : "", dl: dia(o?.dl), dr: dia(o?.dr), flip: o?.flip === true });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const warn = msg => Object.assign(new Error(msg), { warn: true });
  const LIKE = /\bCREATE\s+(?:\w+\s+){0,2}TABLE\b|^[^\n]*\btable_name\b[^\n]*\bcolumn_name\b/i;
  const isSchema = d => !!d && !d.hex && !d.big && d.kind !== "output" && !PreviewPane.isPane(d) && LIKE.test(Docs.text(d).slice(0, 300000));
  // Two files called schema.sql are common, so a repeated name gets a number.
  function tabs(src) {
    const out = [], seen = new Map();
    for (const g of Views.groups.slice(0, Views.count)) for (const id of g.tabs) {
      const d = Docs.get(id);
      if (d === src || out.some(x => x.doc === d) || !isSchema(d)) continue;
      const n = (seen.get(d.name) || 0) + 1;
      seen.set(d.name, n);
      out.push({ key: d.name + (n > 1 ? ` (${n})` : ""), doc: d });
    }
    return out;
  }
  const pick = (list, o) => list.find(x => x.key === o.right) || list[0] || null;
  const rightOf = id => { const src = Docs.get(id); return src ? pick(tabs(src), opts(id))?.doc || null : null; };

  const lineOf = (text, at) => { let n = 1; for (let i = text.indexOf("\n"); i >= 0 && i < at; i = text.indexOf("\n", i + 1)) n++; return n; };
  const WHY = { open: "chuỗi, tên hoặc comment mở ở đây không có chỗ kết thúc", paren: "CREATE TABLE {detail} thiếu dấu ngoặc đóng", nocols: "bảng INFORMATION_SCHEMA thiếu cột {detail}", empty: "không thấy CREATE TABLE hoặc dòng INFORMATION_SCHEMA nào đọc được" };
  function say(e, name, text, own) {
    if (!WHY[e.code]) return e;
    const line = e.line || (e.code === "open" || e.code === "paren" ? lineOf(text, e.at) : 0), msg = T(WHY[e.code], { detail: e.detail });
    return Object.assign(new Error(line ? T("“{name}” dòng {line}: {msg}.", { name, line: I18n.num(line), msg }) : T("“{name}”: {msg}.", { name, msg })), own && line ? { line } : {});
  }
  // The side that is not being typed in keeps its reading.
  const cache = new Map();
  function scan(text, lang) {
    const key = lang + "\n" + text, hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    const s = { ...SchemaRead.scan(text, lang), models: {} };
    cache.set(key, s);
    if (cache.size > 2) cache.delete(cache.keys().next().value);
    return s;
  }
  const model = (s, dialect, cross) => s.models[dialect + cross] ||= SchemaRead.model(s, dialect, cross);
  const breathe = () => new Promise(r => setTimeout(r, 0));

  async function run(text, c) {
    const src = Docs.get(c.id), o = opts(c.id), list = src ? tabs(src) : [], hit = pick(list, o);
    if (!hit) throw warn(T("Mở thêm tab schema thứ hai để so: script CREATE TABLE, hoặc bảng INFORMATION_SCHEMA.COLUMNS dạng CSV."));
    const lost = o.right && o.right !== hit.key ? o.right : "";
    if (!o.right) PowerUi.saveOpts(c.id, OP, { ...o, right: hit.key });
    const sides = [{ name: c.name, text, lang: Docs.effectiveLang(src), id: c.id, own: true, dialect: o.dl }, { name: hit.key, text: Docs.text(hit.doc), lang: Docs.effectiveLang(hit.doc), id: hit.doc.id, own: false, dialect: o.dr }];
    const step = (s, fn) => { try { return fn(); } catch (e) { throw say(e, s.name, s.text, s.own); } };
    for (const s of sides) { s.scan = step(s, () => scan(s.text, s.lang)); await breathe(); }
    for (const [s, other] of [sides, [...sides].reverse()]) {
      const found = s.dialect === "auto" ? s.scan.dialect : s.dialect;
      if (found === "mysql") throw warn(T("“{name}” là script MySQL: phép này chỉ hiểu SQL Server và PostgreSQL.", { name: s.name }));
      s.use = found || dia(other.dialect === "auto" ? other.scan.dialect : other.dialect).replace("auto", "") || OWN[Formatter.opts.sql] || "tsql";
      s.guess = !found;
    }
    const cross = sides[0].use !== sides[1].use;
    for (const s of sides) { s.model = step(s, () => model(s.scan, s.use, cross)); await breathe(); }
    const [left, right] = sides.map(s => ({ name: s.name, id: s.id, use: s.use, guess: s.guess, source: s.scan.source, tables: s.model.tables.length, skipped: s.model.skipped }));
    const [a, b] = o.flip ? [sides[1], sides[0]] : sides, r = SchemaDiff.compare(a.model, b.model);
    const d = { left, right, a: o.flip ? right : left, b: o.flip ? left : right, cross, lost, noKeys: r.noKeys, stats: r.stats, rows: X.rows(r), renames: r.renames.map(X.rename) };
    const made = cross ? null : SchemaAlter.write(r, a.use), sql = made && (made.body || made.held.length) ? X.script(d, made, a.use) : "";
    const secret = [src, hit.doc].some(x => HotExit.hidden(x) || HotExit.fromSecret(x)), warns = X.warnings(d);
    return {
      text: X.markdown(d), tone: d.rows.length || warns.length ? "warn" : "good",
      notes: [T("{a} → {b}: {n} khác biệt.", { a: d.a.name, b: d.b.name, n: I18n.num(d.rows.length) }), ...warns.map(x => "⚠ " + x)],
      view: { kind: "schemadiff", srcId: c.id, ...d, o, tabs: list.map(x => x.key), sql, made: made && { ran: made.ran, held: made.held.length, risky: made.risky }, checks: sql ? SqlSafety.check(sql).items.map(x => ({ sev: x.sev, a: x.a, msg: SqlSafety.message(x), line: lineOf(sql, x.a) })) : [], secret },
    };
  }
  function set(srcId, part) {
    const src = Docs.get(srcId);
    if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
    PowerUi.saveOpts(srcId, OP, clean({ ...opts(srcId), ...part }));
    OutputLink.run(src, OP, true);
  }
  function openScript(d) {
    const out = Docs.create({ kind: "temp", name: "alter-" + OutputOps.baseName(d.a.name) + ".sql", lang: "SQL", text: d.sql });
    if (d.secret) out.noKeep = "secret";
    Views.open(out, Math.max(0, Views.where(d.srcId)));
    StatusBar.msg(T("✔ Đã mở script nháp, kết thúc bằng ROLLBACK. Đọc lại trước khi chạy."), "good");
  }
  return { DIALECTS, run, rightOf, set, openScript };
})();
