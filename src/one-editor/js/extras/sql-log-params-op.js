// "sql-inline-params" op: every SQL + parameters found in a log → runnable SQL text, formatted by sql-formatter; guesses go to fixes, everything left open to notes and to a comment above its statement. Text only: nothing is run.
const SqlLogOp = (() => {
  const MAX_ITEMS = 2000, FORMAT_MS = 1500, MAX_NOTES = 5;
  const FMT = { tsql: "transactsql", pg: "postgresql", mysql: "mysql" }, OWN = { transactsql: "tsql", postgresql: "pg", mysql: "mysql" };

  // Second try: a placeholder left open ("?" in T-SQL) is no syntax error.
  function format(sql, language) {
    const f = more => { try { return globalThis.sqlFormatter.format(sql, { language, tabWidth: 2, ...more }); } catch { return null; } };
    return f() ?? f({ paramTypes: { positional: true, numbered: ["$"], named: ["@"] } });
  }

  async function run(text) {
    const { items, broken } = SqlLogParse.parse(text), fixes = [], open = [], out = [];
    if (!items.length) {
      const b = broken[0];
      throw Object.assign(new Error(b ? T("Không dựng được câu SQL nào: {msg}", { msg: b.msg }) : T("Không thấy câu SQL kèm tham số — nhận sp_executesql, EF Core, PostgreSQL log, TypeORM, MyBatis, hoặc SQL + mảng [ … ].")), { line: b?.line || 0, warn: true });
    }
    await VendorPaths.load("sqlFormatter");
    const list = items.slice(0, MAX_ITEMS), t0 = performance.now();
    let raw = 0, late = 0, params = 0;
    for (const it of list) {
      const dialect = it.dialect || OWN[Formatter.opts.sql] || "", r = SqlInline.apply(it.sql, it.params, it.style, dialect), warn = [...it.problems];
      if (r.missing.length) warn.push(T("thiếu giá trị của {list}", { list: r.missing.join(", ") }));
      if (r.masked.length) warn.push(T("log che hoặc không ghi giá trị của {list}", { list: r.masked.join(", ") }));
      if (r.unused) warn.push(T("thừa {n} tham số không có chỗ dùng", { n: r.unused }));
      if (it.guessed.length) fixes.push({ line: it.line, col: 1, msg: T("Đoán là số vì log không ghi kiểu: {list}", { list: it.guessed.join(", ") }) });
      params += r.used;
      let sql = null;
      if (performance.now() - t0 > FORMAT_MS) late++; else { sql = format(r.sql, FMT[dialect] || Formatter.opts.sql); if (sql === null) raw++; }
      sql = (sql ?? r.sql).trimEnd();
      warn.forEach(w => open.push(T("dòng {n}: {msg}", { n: it.line, msg: w })));
      out.push(["-- " + T("dòng {n} · {source} · {k} tham số", { n: it.line, source: it.source, k: r.used }), ...warn.map(w => "-- ⚠ " + w.replace(/[\r\n]+/g, " ")), sql + (/;$/.test(sql) ? "" : /--[^\n]*$/.test(sql) ? "\n;" : ";")].join("\n"));
    }
    broken.forEach(b => open.push(T("dòng {n}: {msg}", { n: b.line, msg: b.msg })));
    const notes = [T("{n} câu SQL · {k} giá trị đã thay. Chỉ là văn bản — kiểm lại rồi chạy bằng công cụ DB của bạn.", { n: I18n.num(list.length), k: I18n.num(params) })];
    if (open.length) notes.push("⚠ " + open.slice(0, MAX_NOTES).join(" · ") + (open.length > MAX_NOTES ? " · " + T("và {n} chỗ nữa (xem comment ⚠)", { n: open.length - MAX_NOTES }) : "") + ".");
    if (items.length > list.length) notes.push(T("Chỉ lấy {n} câu đầu trong {total}.", { n: I18n.num(list.length), total: I18n.num(items.length) }));
    if (raw) notes.push(T("{n} câu không format được — giữ nguyên dạng trong log.", { n: raw }));
    if (late) notes.push(T("{n} câu cuối không format để khỏi treo trang.", { n: late }));
    return { text: "-- " + T("SQL dựng lại từ log — kiểm lại trước khi chạy.") + "\n\n" + out.join("\n\n") + "\n", fixes, notes, tone: open.length ? "warn" : "" };
  }

  return { run };
})();
