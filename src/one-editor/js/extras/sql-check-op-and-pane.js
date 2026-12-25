// "sql-check" op + pane: findings of SqlSafety (click = go to the line), a read-only preview of every UPDATE / DELETE, the script wrapped in a transaction as a new tab. Text only: no SQL is run.
const SqlCheckOp = (() => {
  const OP = "sql-check", DIALECTS = [["auto", "Tự nhận"], ["tsql", "SQL Server"], ["pg", "PostgreSQL"]], MAX = 200, OWN = { transactsql: "tsql", postgresql: "pg" }, OTHER = new Set(["mysql", "plsql"]);
  const clean = o => ({ dialect: DIALECTS.some(d => d[0] === o?.dialect) ? o.dialect : "auto" });
  const opts = srcId => PowerUi.opts(srcId, OP, clean, () => clean({}));
  const LIMITS = "Chỉ đọc văn bản, không chạy SQL: không thấy trigger, khoá ngoại CASCADE, SQL động nằm trong chuỗi.";

  function run(text, c) {
    const mysql = Formatter.opts.sql === "mysql", r = SqlSafety.check(text, { mysql }), o = opts(c.id), dialect = o.dialect === "auto" ? SqlDmlPreview.dialectOf(r.tokens) || OWN[Formatter.opts.sql] || "tsql" : o.dialect;
    if (!r.tokens.length) throw Object.assign(new Error(T("Tab không có câu SQL nào.")), { warn: true });
    // Rules and previews are written for SQL Server and PostgreSQL only.
    const other = o.dialect === "auto" && OTHER.has(Formatter.opts.sql), starts = [0];
    for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
    const lineOf = at => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= at) lo = m; else hi = m - 1; } return lo + 1; };
    const items = r.items.map(x => ({ ...x, line: lineOf(x.a), msg: SqlSafety.message(x) })), red = items.filter(x => x.sev === "error").length;
    const dml = r.statements.filter(s => s.verb === "UPDATE" || s.verb === "DELETE");
    const cards = dml.slice(0, MAX).map(s => { const a = r.tokens[s.main].a, b = r.tokens[s.b - 1].b; return { a, b, line: lineOf(a), verb: s.verb, ...SqlDmlPreview.build(r.tokens, text, s, dialect) }; });
    const head = items.length ? T("{e} cảnh báo đỏ · {w} cảnh báo vàng", { e: I18n.num(red), w: I18n.num(items.length - red) }) : T("Không thấy dấu hiệu nào trong 6 luật đã kiểm");
    const open = r.open >= 0 ? T("Chuỗi, tên, comment hoặc dữ liệu COPY mở ở dòng {n} không có chỗ kết thúc: phần sau đó chưa được kiểm.", { n: lineOf(r.open) }) : "";
    const more = dml.length > MAX ? T("Chỉ dựng câu xem trước cho {n} câu đầu trong {total}.", { n: MAX, total: I18n.num(dml.length) }) : "";
    const limits = [other ? "⚠ " + T("Format đang đặt {dialect}: luật và câu xem trước chỉ viết cho SQL Server và PostgreSQL, có thể sót.", { dialect: Formatter.SQL_DIALECTS[Formatter.opts.sql] }) : "",
      r.bodies ? T("{n} câu UPDATE / DELETE trong thân hàm hoặc DO: có kiểm nhưng không có câu xem trước.", { n: I18n.num(r.bodies) }) : "", T(LIMITS)].filter(Boolean);
    const out = ["-- " + head + ".", ...(open ? ["-- ⚠ " + open] : []), ...limits.map(x => "-- " + x), ...items.map(x => "-- " + (x.sev === "error" ? "✖ " : "⚠ ") + T("dòng {n}: {msg}", { n: x.line, msg: x.msg.replace(/[\r\n]+/g, " ") })), ...cards.map(x => "\n" + cardText(x)), ...(more ? ["\n-- " + more] : [])].join("\n") + "\n";
    return { text: out, tone: red || open || other ? "warn" : "", notes: [head + ".", ...(open ? ["⚠ " + open] : [])], view: { kind: "sqlcheck", srcId: c.id, items, cards, head, open, more, limits, dialect, other, wrap: other ? null : SqlDmlPreview.wrap(r, text, dialect), tran: r.tran } };
  }
  const title = x => T("dòng {n}", { n: I18n.num(x.line) }) + " · " + x.verb + " " + (x.name || "");
  const cardText = x => "-- " + title(x).trim().replace(/[\r\n]+/g, " ") + (x.why ? "\n-- " + T("Không dựng được câu xem trước: {why}.", { why: x.why }) : x.notes.map(n => "\n-- " + n).join("") + "\n" + x.count + "\n\n" + x.rows);

  function wrap(d) {
    const src = Docs.get(d.srcId);
    if (!src || !d.wrap) return;
    const out = Docs.create({ kind: "temp", name: OutputOps.baseName(src.name) + "-rollback.sql", lang: "SQL", text: d.wrap });
    if (HotExit.hidden(src) || HotExit.fromSecret(src)) out.noKeep = "secret";
    Views.open(out, Math.max(0, Views.where(src.id)));
    StatusBar.msg(T("✔ Đã mở script bọc trong transaction, kết thúc bằng ROLLBACK."), "good");
  }

  return { DIALECTS, run, opts, title, cardText, wrap, setDialect: (srcId, dialect) => PowerUi.saveOpts(srcId, OP, clean({ dialect })) };
})();

const PvSqlCheck = {
  create(p) {
    const { mk, button, appendSliced } = PowerUi, O = SqlCheckOp, SHOW = 1000;
    const v = { el: mk("div", "pv-sqlck"), tools: [], last: null }, bar = mk("div", "sql-actions"), sel = mk("select"), wrapB = button("", () => v.last && O.wrap(v.last)), copyB = button("", () => v.last && copy(v.last.cards.map(O.cardText).join("\n\n") + "\n"));
    const info = mk("div", "sql-info"), list = mk("div", "iv-list"), head = mk("div", "sqlck-h"), cards = mk("div", "sqlck-cards");
    const copy = t => Dom.copy(t).then(ok => StatusBar.msg(ok ? T("✔ Đã chép.") : T("Trình duyệt chặn chép clipboard."), ok ? "good" : "warn"));
    sel.onchange = () => { const src = v.last && Docs.get(v.last.srcId); if (src) { O.setDialect(src.id, sel.value); OutputLink.run(src, "sql-check", true); } };
    bar.append(sel, wrapB, copyB);
    v.el.append(bar, info, list, head, cards);

    function finding(x) {
      const b = mk("button", "sqlck-row " + x.sev, null, { type: "button" });
      b.append(mk("span", "sqlck-n", (x.sev === "error" ? "✖ " : "⚠ ") + I18n.num(x.line)), mk("span", "", x.msg));
      b.onclick = () => PowerUi.select(Docs.get(v.last.srcId), x.a, x.b);
      return b;
    }
    function card(x) {
      const c = mk("div", "sqlck-card"), top = mk("div", "sqlck-top"), go = mk("button", "sqlck-row", O.title(x), { type: "button" });
      go.onclick = () => PowerUi.select(Docs.get(v.last.srcId), x.a, x.b);
      top.append(go);
      c.append(top);
      if (x.why) { c.append(mk("div", "sql-info", T("Không dựng được câu xem trước: {why}.", { why: x.why }))); return c; }
      top.append(button(T("⧉ COUNT"), () => copy(x.count)), button(T("⧉ 100 dòng đầu"), () => copy(x.rows)));
      if (x.notes.length) c.append(mk("div", "sql-info", x.notes.join(" · ")));
      c.append(mk("pre", "sqlck-sql", x.count + "\n\n" + x.rows));
      return c;
    }
    v.labels = () => {
      p.type.textContent = T("Kiểm SQL trước khi chạy");
      sel.replaceChildren(...O.DIALECTS.map(([k, l]) => new Option(T(l), k)));
      sel.title = T("Kiểu viết của câu xem trước");
      wrapB.textContent = T("Bọc trong transaction"); copyB.textContent = T("⧉ Chép mọi câu xem trước");
      if (v.last) render();
    };
    function render() {
      const d = v.last;
      sel.value = O.opts(d.srcId).dialect;
      wrapB.disabled = !d.wrap;
      wrapB.title = d.wrap ? T("Mở tab mới: ROLLBACK ở cuối, COMMIT để trong comment") : d.other ? T("Chưa bọc được cho MySQL và PL/SQL. Script là của SQL Server hoặc PostgreSQL thì chọn ở ô bên trái.") : d.tran ? T("Script đã có lệnh transaction của riêng nó") : T("Có chuỗi hoặc comment chưa đóng");
      copyB.disabled = !d.cards.length;
      info.replaceChildren(mk("div", d.open ? "sqlck-warn" : "", d.head + "." + (d.open ? " ⚠ " + d.open : "")), ...d.limits.map(x => mk("div", x[0] === "⚠" ? "sqlck-warn" : "", x)));
      list.replaceChildren(...d.items.slice(0, SHOW).map(finding), ...(d.items.length > SHOW ? [mk("div", "rp-none", T("Chỉ hiện {n} cảnh báo đầu.", { n: I18n.num(SHOW) }))] : []));
      head.textContent = d.cards.length ? T("Câu xem trước ({dialect}) — chép sang công cụ DB của bạn để xem dòng nào sẽ bị đổi", { dialect: d.dialect === "pg" ? "PostgreSQL" : "SQL Server" }) + (d.more ? ". " + d.more : "") : "";
      cards.replaceChildren();
      appendSliced(cards, d.cards, card, cards, 40);
    }
    v.show = d => { v.last = d; render(); return true; };
    return v;
  },
};
