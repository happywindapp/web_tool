// "sql-plan" op + pane: a SQL Server .sqlplan or PostgreSQL EXPLAIN tab → summary, flags, five most expensive nodes, foldable tree with details. Reads text only; the result tab holds the report without data.
const SqlPlanOp = (() => {
  const MAX = 20 * 1048576;
  const WHY = {
    notplan: "File XML này không phải execution plan (cần thẻ ShowPlanXML).", empty: "Không thấy plan nào. Cần file .sqlplan của SQL Server, hoặc kết quả EXPLAIN của PostgreSQL có (cost=… rows=…).",
    noroot: "Thiếu dòng đầu của plan: phần chép vào bắt đầu từ giữa cây.",
  };
  function say(e) {
    if (!e.code) return e;
    const msg = WHY[e.code] ? T(WHY[e.code]) : e.code === "cut" ? T("Plan bị cắt cụt: “{node}” thiếu phần dữ liệu vào.", { node: e.detail }) : e.code === "badnode" ? T("Plan JSON sai cấu trúc: {path} không có Node Type.", { path: e.detail }) : T("Plan không đọc được trọn vẹn: {msg}", { msg: e.detail });
    return Object.assign(new Error(msg), { line: e.line || 0, warn: false });
  }
  function read(text) {
    if (text.length > MAX) throw Object.assign(new Error(T("Plan lớn hơn {n} MB, chưa đọc được.", { n: 20 })), { warn: true });
    const head = text.slice(0, 4096), engine = SqlPlan.detect(head) || (/^\s*</.test(head) ? "mssql" : "pg");
    try { return SqlPlan.build((engine === "mssql" ? PlanMssql : PlanPg).read(text)); } catch (e) { throw say(e); }
  }
  function run(text, c) {
    const plan = read(text), flags = plan.statements.reduce((s, x) => s + x.flags.length, 0), cut = plan.statements.some(s => s.cut), left = SqlPlanText.leftNote(plan);
    const notes = [T("{n} câu lệnh · {f} điểm đáng chú ý.", { n: I18n.num(plan.statements.length), f: I18n.num(flags) }), ...(cut ? ["⚠ " + SqlPlanText.cutNote()] : []), ...(left ? [left] : [])];
    return { text: SqlPlanText.markdown(plan), notes, tone: flags || cut ? "warn" : "good", view: { kind: "sqlplan", srcId: c.id, plan } };
  }
  // App 🔗: a plan holds server names and real values, so the link carries the report instead.
  function maskViews(list) {
    for (const x of list) {
      try { x.text = SqlPlanText.markdown(read(x.text)); } catch { x.text = T("(Execution plan không đọc được, nội dung không đưa vào link để tránh lộ dữ liệu.)") + "\n"; }
      x.name = OutputOps.baseName(x.name) + "-plan.md"; x.lang = "Markdown"; x.preview = false;
    }
  }
  return { run, read, maskViews };
})();

const PvSqlPlan = {
  create(p) {
    const { mk, button, appendSliced } = PowerUi, X = SqlPlanText;
    const v = { el: mk("div", "pv-plan"), tools: [], last: null }, folded = new Set();
    let at = 0, rows = [];
    const bar = mk("div", "sql-actions"), sel = mk("select"), copyB = button("", () => Dom.copy(X.markdown(v.last.plan)).then(ok => StatusBar.msg(ok ? T("✔ Đã chép.") : T("Trình duyệt chặn chép clipboard."), ok ? "good" : "warn"))), saveB = button("", () => Dom.download(X.markdown(v.last.plan), "execution-plan.md", "text/markdown")), idxB = button("", () => openIndexes()), foldB = button("", () => foldAll());
    const info = mk("div", "sql-info"), flags = mk("div", "plan-flags"), topH = mk("div", "sqlck-h"), top = mk("div", "plan-top"), treeH = mk("div", "sqlck-h"), tree = mk("div", "plan-tree", null, { role: "tree" }), more = mk("div", "plan-more");
    bar.append(sel, foldB, copyB, saveB, idxB);
    v.el.append(bar, info, flags, topH, top, treeH, tree, more);
    const st = () => v.last.plan.statements[at];
    sel.onchange = () => { at = +sel.value; folded.clear(); render(); };

    function openIndexes() {
      const src = Docs.get(v.last.srcId), out = Docs.create({ kind: "temp", name: "missing-indexes.sql", lang: "SQL", text: X.indexes(st()) });
      if (src && (HotExit.hidden(src) || HotExit.fromSecret(src))) out.noKeep = "secret";
      Views.open(out, Math.max(0, Views.where(v.last.srcId)));
    }
    const parents = () => st().nodes.filter(n => n.children.length);
    function foldAll() { whole(); const all = folded.size > 0; folded.clear(); if (!all) parents().filter(n => n.depth).forEach(n => folded.add(n.key)); fold(); }
    // Rows below a folded node are hidden; the list is in tree order.
    function hidden() { const off = new Set(); let deep = Infinity; for (const n of st().nodes) { if (n.depth > deep) { off.add(n.key); continue; } deep = folded.has(n.key) ? n.depth : Infinity; } return off; }
    function fold() {
      const off = hidden();
      rows.forEach((r, i) => { r.hidden = off.has(i); const n = st().nodes[i]; if (n.children.length) { r.firstChild.setAttribute("aria-expanded", !folded.has(i)); r.querySelector(".plan-tw").textContent = folded.has(i) ? "▸" : "▾"; } });
      foldB.textContent = folded.size ? T("Mở hết cây") : T("Gập cây");
    }
    // A long tree is added in slices: folding and jumping need all of it.
    function whole() { if (rows.length < st().nodes.length) { appendSliced(tree, [], null, tree); while (rows.length < st().nodes.length) make(st().nodes[rows.length]); } }
    function toggle(key, on = folded.has(key)) { whole(); if (on) folded.delete(key); else folded.add(key); fold(); }

    function detail(n) {
      const box = mk("div", "plan-detail"), t = mk("table", "rx-tab"), line = (k, val, code) => { const tr = mk("tr"); tr.append(mk("th", "", k), mk("td", code ? "plan-code" : "", val)); t.append(tr); };
      n.flags.forEach(f => box.append(mk("div", "plan-flag " + f.level, (f.level === "bad" ? "✖ " : "⚠ ") + X.flag(f))));
      if (n.self !== null) line(T("Thời gian riêng / cả nhánh"), X.ms(n.self) + " / " + X.ms(n.total));
      if (n.workers) line(T("Tiến trình song song"), I18n.num(Math.round(n.workers * 10) / 10));
      if (n.cost !== null) line(T("Chi phí ước lượng riêng / cả nhánh"), I18n.num(Math.round(n.selfCost * 1000) / 1000) + " / " + I18n.num(n.cost));
      n.props.forEach(x => line(x.k, x.v, x.code));
      box.append(t);
      return box;
    }
    function open(key, on) {
      const r = rows[key], old = r?.querySelector(".plan-detail");
      if (!r || (on && old)) return;
      if (old) old.remove(); else r.append(detail(st().nodes[key]));
      r.querySelector(".plan-name").setAttribute("aria-pressed", !old);
    }
    function goto(key) {
      let deep = st().nodes[key].depth;
      for (let i = key - 1; i >= 0 && deep; i--) if (st().nodes[i].depth < deep) { deep = st().nodes[i].depth; folded.delete(i); }
      whole(); fold(); open(key, true);
      rows[key].scrollIntoView({ block: "center" });
      rows[key].querySelector(".plan-name").focus({ preventScroll: true });
    }
    function make(n) {
      if (rows[n.key]) return rows[n.key];
      const r = mk("div", "plan-row", null, { role: "treeitem" }), line = mk("div", "plan-line"), tw = mk("button", "plan-tw", n.children.length ? "▾" : "", { type: "button", tabIndex: -1, disabled: !n.children.length }), name = mk("button", "plan-name", null, { type: "button" }), meter = mk("span", "plan-bar"), fill = mk("i");
      r.setAttribute("aria-level", n.depth + 1);
      line.style.paddingLeft = Math.min(n.depth, 24) * 12 + "px";
      tw.setAttribute("aria-label", T("Gập / mở nhánh"));
      tw.onclick = () => toggle(n.key);
      fill.style.width = Math.max(n.pct ? 1 : 0, n.pct) + "%";
      meter.append(fill);
      name.append(meter, mk("b", "plan-pct", X.pct(n.pct)), mk("span", "plan-op" + (n.loops === 0 ? " off" : ""), X.title(n)), mk("small", "", X.rows(n) + (st().by === "time" && n.loops ? " · " + X.ms(n.self) : "")));
      n.flags.forEach(f => name.append(mk("span", "plan-mark " + f.level, f.level === "bad" ? "✖" : "⚠", { title: X.flag(f) })));
      name.setAttribute("aria-pressed", "false");
      name.onclick = () => open(n.key);
      name.onkeydown = e => {
        const key = e.key, step = d => { let i = n.key + d; while (rows[i]?.hidden) i += d; rows[i]?.querySelector(".plan-name").focus(); };
        if (key === "ArrowDown") step(1); else if (key === "ArrowUp") step(-1); else if (key === "ArrowLeft" && n.children.length) toggle(n.key, false); else if (key === "ArrowRight" && n.children.length) toggle(n.key, true); else return;
        e.preventDefault();
      };
      line.append(tw, name);
      r.append(line);
      rows[n.key] = r;
      tree.append(r);
      return r;
    }

    function render() {
      copyB.title = saveB.title = T(DataMasking.on() ? "Báo cáo đã bỏ giá trị tham số, chuỗi và số trong câu SQL" : "Báo cáo giữ nguyên câu SQL và giá trị trong plan");
      const s = st(), list = v.last.plan.statements;
      sel.replaceChildren(...list.map((x, i) => new Option(X.stName(x), i)));
      sel.value = at; sel.hidden = list.length < 2; sel.setAttribute("aria-label", T("Câu lệnh"));
      idxB.hidden = !s.missing.length;
      info.replaceChildren(mk("div", s.actual ? "" : "sqlck-warn", X.ENGINE[v.last.plan.engine] + " · " + X.facts(s).join(" · ")));
      if (s.cut) info.append(mk("div", "sqlck-warn", "⚠ " + X.cutNote()));
      for (const x of [s.noEnd ? X.noEndNote() : "", X.leftNote(v.last.plan)]) if (x) info.append(mk("div", "", x));
      if (s.sql.trim()) { const d = mk("details"), pre = mk("pre", "sqlck-sql", s.sql.trim()); d.append(mk("summary", "", T("Câu SQL")), pre); info.append(d); }
      if (s.params.length) { const d = mk("details"), t = mk("table", "rx-tab"), head = mk("tr"); head.append(...["Tham số", "Kiểu", "Lúc biên dịch", "Lúc chạy"].map(x => mk("th", "", T(x)))); t.append(head, ...s.params.map(x => { const tr = mk("tr", x.compiled !== undefined && x.runtime !== undefined && x.compiled !== x.runtime ? "plan-diff" : ""); tr.append(...[x.name, x.type, x.compiled ?? "—", x.runtime ?? "—"].map(y => mk("td", "", y))); return tr; })); d.append(mk("summary", "", T("Tham số ({n})", { n: s.params.length })), t); info.append(d); }
      flags.replaceChildren(...s.flags.slice(0, 100).map(f => { const b = mk(f.node === null ? "div" : "button", "sqlck-row " + (f.level === "bad" ? "error" : "warning"), null, f.node === null ? undefined : { type: "button" }); b.append(mk("span", "sqlck-n", f.level === "bad" ? "✖" : "⚠"), mk("span", "", (f.node === null ? "" : X.title(s.nodes[f.node]) + ": ") + X.flag(f))); if (f.node !== null) b.onclick = () => goto(f.node); return b; }));
      if (!s.flags.length) flags.append(mk("div", "rp-none", T("Không có cờ nào.")));
      if (s.flags.length > 100) flags.append(mk("div", "rp-none", T("Chỉ hiện {n} điểm đầu trong {total}.", { n: 100, total: I18n.num(s.flags.length) })));
      topH.textContent = s.top.length ? T("Node tốn nhất") : "";
      top.replaceChildren(...s.top.map(n => { const b = button("", () => goto(n.key)); b.append(mk("b", "", X.pct(n.pct)), " " + X.title(n)); return b; }));
      treeH.textContent = T("Cây plan — bấm một node để xem chi tiết");
      rows = [];
      tree.replaceChildren();
      appendSliced(tree, s.nodes, n => make(n), tree, 150);
      if (folded.size) whole();
      foldB.disabled = s.nodes.length < 3;
      fold();
      more.replaceChildren(...[...s.others.map(x => "⚠ " + x), ...s.info.map(([k, x]) => k + ": " + x)].map(x => mk("div", "sql-info", x)));
    }
    v.labels = () => {
      p.type.textContent = "Execution plan";
      copyB.textContent = T("⧉ Chép báo cáo"); saveB.textContent = "⬇ Markdown"; idxB.textContent = T("Mở script index gợi ý");
      if (v.last) render();
    };
    // Folds and the chosen statement belong to one plan: another plan in the same tab starts afresh.
    let shape = "";
    v.show = d => { const now = d.srcId + d.plan.statements.map(s => s.nodes.map(n => n.depth + n.op + n.object).join()).join("\n"); if (now !== shape) { shape = now; at = d.plan.statements.reduce((best, s, i, l) => s.weight > l[best].weight ? i : best, 0); folded.clear(); } v.last = d; render(); return true; };
    return v;
  },
};
