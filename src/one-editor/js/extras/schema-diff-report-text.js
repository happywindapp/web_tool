// SchemaDiff result → rows in words, Markdown and the draft script (first line says draft, ROLLBACK at the end). Shared by the "schema-diff" op and its pane.
const SchemaDiffText = (() => {
  const KINDS = { tadd: "Bảng thêm", tdrop: "Bảng thừa", col: "Cột", key: "Khoá và index", enum: "Kiểu ENUM" }, MARK = { add: "+", drop: "−", change: "~" }, NAME = { tsql: "SQL Server", pg: "PostgreSQL" };
  const LIMITS = "Không so: CHECK, view, trigger, function, sequence, quyền, collation, số bắt đầu và bước của số tự tăng. Tên của khoá và index cũng không tính là khác.";
  const one = s => String(s).replace(/\s+/g, " ").trim();
  const colText = c => one([c.name, c.calc ? "AS " + c.expr : c.type, c.auto ? "IDENTITY" : "", c.notNull ? "NOT NULL" : "", c.def && !c.auto ? "DEFAULT " + (c.def.kind === "string" ? "'" + c.def.v + "'" : c.def.v) : ""].filter(Boolean).join(" "));
  const RISK = { narrow: "có thể cắt dữ liệu", convert: "phải chuyển đổi dữ liệu" };
  const change = x => (x.what === "calc" ? T("công thức") + " " : x.what === "default" ? "DEFAULT " : "") + one(x.from) + " → " + one(x.to) + (RISK[x.risk] ? " (" + T(RISK[x.risk]) + ")" : "");
  const place = x => x && { at: x.at ?? null, line: x.line ?? null };

  // One row per difference; a / b: where its DDL is.
  function rows(r) {
    const out = [];
    for (const t of r.tables) {
      const own = { table: t.name, a: place(t.a), b: place(t.b) };
      if (t.state !== "change") { const x = t.a || t.b; out.push({ ...own, kind: "t" + t.state, state: t.state, text: T("{n} cột", { n: I18n.num(x.cols.length) }) }); continue; }
      for (const c of t.cols) out.push({ ...own, kind: "col", state: c.state, a: place(c.a) || own.a, b: place(c.b) || own.b, risk: c.changes.some(x => RISK[x.risk]), text: c.state === "change" ? c.name + ": " + c.changes.map(change).join("; ") : colText(c.a || c.b) });
      for (const k of t.keys) out.push({ ...own, kind: "key", state: k.state, text: one(k.text) });
    }
    for (const e of r.enums) out.push({ kind: "enum", state: e.state, table: e.name, a: null, b: null, text: [e.a, e.b].filter(Boolean).map(x => x.values.join(", ")).join(" → ") });
    return out;
  }
  const rename = x => T("Có thể đổi tên: {from} → {to}", { from: (x.table ? x.table + "." : "") + x.from, to: x.to });
  const summary = s => T("Bảng: thiếu {add} · thừa {drop} · khác {change} · giống {same}", { add: I18n.num(s.add), drop: I18n.num(s.drop), change: I18n.num(s.change), same: I18n.num(s.same) });

  // What this comparison cannot see, for the pane, the Markdown and the script.
  function warnings(d) {
    const skip = list => { const seen = [...new Set(list.map(one))]; return seen.slice(0, 12).join(" · ") + (seen.length > 12 ? " … +" + I18n.num(seen.length - 12) : ""); };
    return [
      d.lost ? T("“{old}” không còn mở, đang so với “{name}”.", { old: d.lost, name: d.right.name }) : "",
      d.cross ? T("Hai loại database khác nhau: chỉ so gần đúng và không sinh script.") : "",
      d.noKeys ? T("Có bên là bảng INFORMATION_SCHEMA: không có khoá, index và khoá ngoại nên phần đó không được so.") : "",
      ...[d.left, d.right].filter(x => x.skipped.length).map(x => T("“{name}” có phần không đọc: {list}", { name: x.name, list: skip(x.skipped) })),
    ].filter(Boolean);
  }
  function markdown(d) {
    const code = s => "`" + one(s).replace(/`/g, "'") + "`", list = d.rows, out = ["# " + T("So schema: {a} → {b}", { a: one(d.a.name), b: one(d.b.name) }).replace(/[<>[\]*_`]/g, "\\$&"), "", T("Muốn “{a}” giống “{b}”: + là cần thêm, − là đang thừa, ~ là cần đổi.", { a: one(d.a.name), b: one(d.b.name) }).replace(/[<>[\]*_`]/g, "\\$&"), "", summary(d.stats) + ".", ""];
    warnings(d).forEach(x => out.push("> ⚠ " + one(x).replace(/[<>[\]*_`]/g, "\\$&"), ""));
    let table = null;
    for (const x of list) { if (x.table !== table) { out.push(...(table === null ? [] : [""]), "## " + code(x.table), ""); table = x.table; } out.push(`- ${MARK[x.state]} ${T(KINDS[x.kind])}: ${code(x.text)}`); }
    if (!list.length) out.push(T("Không có khác biệt nào trong phần đã so."));
    if (d.renames.length) out.push("", ...d.renames.map(x => "- ❓ " + code(x)));
    out.push("", T(LIMITS));
    return out.join("\n") + "\n";
  }

  function script(d, made, dialect) {
    const c = s => "-- " + one(s), head = [c(T("BẢN NHÁP: đọc lại trước khi chạy. One Editor không chạy câu nào.")), c(T("Sửa “{a}” cho giống “{b}” ({db}).", { a: d.a.name, b: d.b.name, db: NAME[dialect] })), ...warnings(d).map(x => c("⚠ " + x)), c(T(LIMITS)), ...(made.risky ? [c("⚠ " + T("{n} cột đổi kiểu có thể mất dữ liệu hoặc chạy lỗi, xem chỗ có dấu ⚠.", { n: I18n.num(made.risky) }))] : [])].join("\n") + "\n\n";
    const held = made.held.length ? "\n\n" + c(T("Các mục dưới để trong comment vì có thể mất dữ liệu hoặc phải tự quyết. Bỏ dấu -- ở câu nào thì câu đó mới chạy.")) + "\n\n" + made.held.join("\n\n") : "";
    if (!made.body) return head + held.trim() + "\n";
    const body = made.body + held, wrapped = SqlDmlPreview.wrap(SqlSafety.check(body), body, dialect);
    return head + (wrapped || c("⚠ " + T("Không bọc được trong transaction: tự thêm trước khi chạy.")) + "\n" + body + "\n");
  }
  return { KINDS, MARK, NAME, LIMITS, rows, rename, summary, warnings, markdown, script };
})();
