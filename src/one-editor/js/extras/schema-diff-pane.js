// Pane of "schema-diff": second tab, databases, direction, chips by kind, rows that jump to the DDL of either side, the draft script with the findings of SqlSafety.
const PvSchemaDiff = {
  create(p) {
    const { mk, button, appendSliced } = PowerUi, O = SchemaDiffOp, X = SchemaDiffText;
    const v = { el: mk("div", "pv-schema2"), tools: [], last: null }, off = new Set();
    const pickBar = mk("div", "sql-actions"), right = mk("select", "sd-tab"), dl = mk("select"), dr = mk("select"), flipB = button("", () => send({ flip: !v.last.o.flip })), lName = mk("span", "sd-name");
    const outBar = mk("div", "sql-actions"), openB = button("", () => O.openScript(v.last)), mdCopy = button("", () => copy(X.markdown(v.last))), mdB = button("", () => Dom.download(X.markdown(v.last), "schema-diff.md", "text/markdown")), msB = button("", () => copy(SchemaRead.QUERY.tsql)), pgB = button("", () => copy(SchemaRead.QUERY.pg));
    const goal = mk("div", "sd-goal"), info = mk("div", "sql-info"), checks = mk("div", "sd-checks"), chips = mk("div", "sd-chips", null, { role: "group" }), list = mk("div", "sd-list");
    const copy = t => Dom.copy(t).then(ok => StatusBar.msg(ok ? T("✔ Đã chép.") : T("Trình duyệt chặn chép clipboard."), ok ? "good" : "warn"));
    const send = part => v.last && O.set(v.last.srcId, part);
    right.onchange = () => send({ right: right.value, dr: "auto" });
    dl.onchange = () => send({ dl: dl.value }); dr.onchange = () => send({ dr: dr.value });
    pickBar.append(lName, dl, mk("span", "", "↔"), right, dr, flipB);
    outBar.append(openB, mdCopy, mdB, msB, pgB);
    v.el.append(pickBar, goal, info, outBar, checks, chips, list);

    function goto(side, spot) {
      const src = Docs.get(side.id);
      if (!src) { StatusBar.msg(T("Tab nguồn của kết quả này đã đóng."), "warn"); return; }
      if (spot.at !== null) PowerUi.select(src, spot.at); else Views.revealLine(src, spot.line);
    }
    function row(x) {
      const d = v.last, r = mk("div", "sd-row " + x.state + (x.risk ? " risk" : "")), main = mk("button", "sd-main", null, { type: "button" }), first = x.a || x.b;
      main.append(mk("b", "sd-mark", X.MARK[x.state]), mk("span", "sd-kind", T(X.KINDS[x.kind])), mk("span", "sd-text", x.text));
      main.setAttribute("aria-label", T({ add: "Thêm", drop: "Thừa", change: "Đổi" }[x.state]) + " " + T(X.KINDS[x.kind]) + " " + x.text);
      if (first) main.onclick = () => goto(x.a ? d.a : d.b, first); else main.disabled = true;
      r.append(main);
      if (x.a && x.b) { const b = button(T("Bên kia"), () => goto(d.b, x.b), T("Tới DDL trong “{name}”", { name: d.b.name })); b.className = "sd-other"; r.append(b); }
      return r;
    }
    function rows() {
      const shown = v.last.rows.filter(x => !off.has(x.kind)), items = [];
      let table = null;
      for (const x of shown) { if (x.table !== table) items.push({ head: x.table }); table = x.table; items.push(x); }
      list.replaceChildren();
      appendSliced(list, items, x => x.head !== undefined ? mk("div", "sqlck-h", x.head) : row(x), list, 150);
      if (!shown.length) list.append(mk("div", "rp-none", v.last.rows.length ? T("Các loại khác biệt đều đang tắt.") : T("Không có khác biệt nào trong phần đã so.")));
    }
    function chipsBar() {
      const n = {};
      v.last.rows.forEach(x => { n[x.kind] = (n[x.kind] || 0) + 1; });
      chips.replaceChildren(...Object.keys(X.KINDS).filter(k => n[k]).map(k => { const b = button(T(X.KINDS[k]) + " " + I18n.num(n[k]), () => { if (!off.delete(k)) off.add(k); b.setAttribute("aria-pressed", !off.has(k)); rows(); }); b.setAttribute("aria-pressed", !off.has(k)); return b; }));
    }
    function render() {
      const d = v.last, side = x => x.name + " · " + X.NAME[x.use] + (x.guess ? " (" + T("đoán") + ")" : "") + " · " + T("{n} bảng", { n: I18n.num(x.tables) });
      lName.textContent = d.left.name; lName.title = d.left.name;
      right.replaceChildren(...d.tabs.map(k => new Option(k, k))); right.value = d.right.name;
      dl.value = d.o.dl; dr.value = d.o.dr;
      goal.textContent = T("Sửa “{a}” cho giống “{b}”", { a: d.a.name, b: d.b.name });
      info.replaceChildren(mk("div", "", side(d.left)), mk("div", "", side(d.right)), mk("div", "", X.summary(d.stats)), ...X.warnings(d).map(x => mk("div", "sqlck-warn", "⚠ " + x)), ...d.renames.map(x => mk("div", "", "❓ " + x)), mk("div", "", T(X.LIMITS)));
      openB.disabled = !d.sql;
      openB.title = d.sql ? T("Bản nháp: {n} mục chạy được, {h} mục để trong comment, ROLLBACK ở cuối", { n: I18n.num(d.made.ran), h: I18n.num(d.made.held) }) : d.cross ? T("Hai loại database khác nhau: chỉ so gần đúng và không sinh script.") : T("Không có gì để sửa.");
      checks.replaceChildren(...(d.sql ? [mk("div", "sql-info", (d.made.risky ? "⚠ " + T("{n} cột đổi kiểu có thể mất dữ liệu hoặc chạy lỗi, xem chỗ có dấu ⚠.", { n: I18n.num(d.made.risky) }) + " " : "") + (d.checks.length ? T("6 luật kiểm SQL thấy trong script:") : T("6 luật kiểm SQL không thấy gì trong script.")))] : []), ...d.checks.slice(0, 50).map(x => mk("div", "sqlck-row " + x.sev, (x.sev === "error" ? "✖ " : "⚠ ") + T("dòng {n}: {msg}", { n: x.line, msg: x.msg }))));
      chipsBar();
      rows();
    }
    v.labels = () => {
      p.type.textContent = T("So 2 schema");
      for (const s of [dl, dr]) s.replaceChildren(...O.DIALECTS.map(([k, l]) => new Option(T(l), k)));
      dl.title = dr.title = T("Loại database của tab bên cạnh"); right.title = T("Tab schema thứ hai");
      [dl, dr, right].forEach(s => s.setAttribute("aria-label", s.title));
      flipB.textContent = T("⇄ Đổi chiều"); flipB.title = T("Đổi bên được sửa");
      openB.textContent = T("Mở script ALTER nháp"); mdCopy.textContent = T("⧉ Markdown"); mdB.textContent = T("⬇ Markdown");
      mdCopy.title = T("Chép danh sách khác biệt (Markdown)"); mdB.title = T("Tải danh sách khác biệt (Markdown)");
      msB.textContent = "⧉ SELECT SQL Server"; pgB.textContent = "⧉ SELECT PostgreSQL";
      msB.title = pgB.title = T("Câu SELECT chỉ đọc lấy danh sách cột. Chạy trong công cụ DB của bạn, xuất CSV rồi mở thành tab.");
      chips.setAttribute("aria-label", T("Lọc theo loại khác biệt"));
      if (v.last) render();
    };
    v.show = d => { if (v.last?.srcId !== d.srcId) off.clear(); v.last = d; render(); return true; };
    return v;
  },
};
