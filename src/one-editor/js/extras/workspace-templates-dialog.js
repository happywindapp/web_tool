// Workspace templates: layout + empty tabs by role + the tool ready on ▶, added next to the open tabs. Built-in ones (with optional made-up data) and own ones in IndexedDB meta "workspaceTemplates".
const Workspaces = (() => {
  const { mk, button } = PowerUi, META = "workspaceTemplates";
  const env = () => ({ layouts: Layouts.LIST.map(l => l.id), langs: LangDetect.ids });
  const L = (h, m, lv, s) => `2026-11-20 09:${h}:${m}.000 ${lv} ${s}\n`;
  const LOG = L("30", "01", "INFO ", "order 1001 accepted") + L("30", "02", "ERROR", "order 1002 rejected: price out of range") + L("30", "03", "WARN ", "slow query took 950ms");
  const CSV = "order_id,symbol,qty,price\n1001,ACME,100,25400\n1002,GLOBX,50,61200\n";
  const tab = (view, name, lang, op, sample, opts) => ({ view, name, lang, op, opts, sample });
  const BUILT_IN = [
    { name: "Log", layout: "2c", tabs: [tab(0, "app.log", "Log", "filter", LOG, { q: "ERROR|WARN", regex: true })] },
    { name: "Điều tra lỗi: mẫu log + SQL từ log", layout: "2c", tabs: [tab(0, "today.log", "Log", "log-patterns", LOG, { base: "yesterday.log" }), tab(0, "yesterday.log", "Log", "", L("30", "01", "INFO ", "order 900 accepted")),
      tab(0, "sql.log", "Log", "sql-inline-params", "2026-11-20 09:30:01.120 DEBUG exec sp_executesql N'SELECT id FROM dbo.orders WHERE symbol = @p1',N'@p1 nvarchar(20)',@p1=N'ACME'\n")] },
    { name: "CSV: so 2 bảng", layout: "2c", tabs: [tab(0, "left.csv", "CSV", "table-compare", CSV, { right: "right.csv" }), tab(0, "right.csv", "CSV", "", CSV.replace("50,61200", "60,61200"))] },
    { name: "API", layout: "2c", tabs: [tab(0, "request.http", "Plain Text", "curl-convert", "GET https://api.example.com/orders?symbol=ACME\nAccept: application/json\n"), tab(0, "response.json", "JSON", "json-pretty", '{"orders":[{"id":1001,"symbol":"ACME"}]}'), tab(0, "openapi.yaml", "YAML", "openapi-doc", "openapi: 3.0.3\ninfo: { title: Demo, version: 1.0.0 }\npaths:\n  /orders:\n    get:\n      responses: { '200': { description: OK } }\n")] },
    { name: "Tạo văn bản từ bảng", layout: "2c", tabs: [tab(0, "template.txt", "Plain Text", "template-fill", "Order {{order_id}}: {{qty}} x {{symbol}}\n", { data: "rows.csv" }), tab(0, "rows.csv", "CSV", "", CSV)] },
  ];
  let own = [], other = [], dlg = null;

  async function load() { const r = WsTemplate.read(await NotesDb.getMeta(META), env()); own = r.list; other = r.other; }
  // Unreadable entries (a newer version) go back untouched. A failed write keeps the list as it was.
  async function store(next) {
    if (next.length > WsTemplate.MAX) throw new Error(T("Đã đủ {n} mẫu — xoá bớt trước.", { n: WsTemplate.MAX }));
    try { if (!await NotesDb.putMeta(META, [...next, ...other.map(o => o.raw)])) throw new Error(NotesDb.error || T("trình duyệt chặn IndexedDB")); }
    catch (e) { throw new Error(e.name === "QuotaExceededError" ? T("Hết dung lượng lưu của trình duyệt — chưa lưu mẫu.") : T("Không lưu được mẫu: {msg}", { msg: e.message })); }
    own = next;
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const names = () => own.map(t => t.name);

  // Adds the template's tabs; nothing open is closed, moved or run.
  function apply(t, sample = false) {
    const notes = [], n = Layouts.get(t.layout)?.n || 2, hidden = Views.groups.slice(n, Views.count).some(g => g.tabs.length);
    if (hidden) notes.push(T("giữ bố cục hiện tại vì bố cục của mẫu ít view hơn (tab sẽ bị dồn)")); else if (Views.layout !== t.layout) Actions.setLayout(t.layout);
    let first = null;
    const missing = [];
    for (const x of WsTemplate.place(t.tabs, Docs.list().map(d => d.name))) {
      const d = Docs.create({ kind: "temp", name: x.name, lang: x.lang, text: sample ? x.sample || "" : "" });
      Views.add(d, x.view);
      first ||= d;
      if (!x.op) continue;
      if (!OutputOps.get(x.op)) { missing.push(x.op); continue; }
      RunOp.pick(d, x.op);
      const o = WsTemplate.options(x.opts);
      if (x.op === "filter") { const s = LineFilter.state(d.id); for (const k of Object.keys(s)) if (typeof o[k] === typeof s[k]) s[k] = o[k]; } else if (Object.keys(o).length) PowerTools.state(d.id, x.op).link = o;
    }
    if (missing.length) notes.push(T("bỏ qua công cụ không có trong bản này: {list}", { list: missing.join(", ") }));
    Views.groups.slice(0, Views.count).forEach(g => { if (g.tabs.length && !g.tabs.includes(g.active)) Views.activate(g.i, g.tabs[0], false); });
    Views.renderAll();
    Views.open(first);
    Toolbar.sync();
    PhoneLayout.show(Views.where(first.id) + 1);
    StatusBar.msg(T("✔ Đã mở mẫu “{name}”: {n} tab — chưa chạy gì, bấm ▶ khi có dữ liệu.", { name: T(t.name), n: t.tabs.length }) + (notes.length ? " " + notes.join(" · ") + "." : ""), notes.length ? "warn" : "good");
  }

  // Command Palette: every template as an item, plus the manager.
  async function pick() {
    await load();
    QuickPick.pick([...own, ...BUILT_IN].map(t => ({ label: "🧩 " + (own.includes(t) ? t.name : T(t.name)), detail: t.tabs.map(x => x.name).join(" · ").slice(0, 120), run: () => apply(t) }))
      .concat({ label: "⚙ " + T("Quản lý mẫu / lưu mẫu từ các tab đang mở…"), detail: "", run: () => manage() }), T("Chọn mẫu không gian làm việc (thêm tab trống, tab đang mở giữ nguyên)"));
  }

  // Role names by language, not the real tab names (they may say too much); the user can type over them.
  function draft() {
    const seen = {}, all = Views.groups.slice(0, Views.count).flatMap(g => g.tabs.map(id => ({ d: Docs.get(id), view: g.i }))).filter(x => x.d && !Docs.isList(x.d) && !["output", "clone"].includes(x.d.kind));
    const rows = all.map(({ d, view }) => {
      const lang = Docs.effectiveLang(d), ext = LangDetect.extOf(lang), out = Docs.list().find(x => x.kind === "output" && x.link?.src === d.id && !PreviewPane.isPreview(x)), op = out ? out.link.op : RunOp.of(d);
      seen[ext] = (seen[ext] || 0) + 1;
      return { d, real: d.name, view, name: ext + "-" + seen[ext] + "." + ext, lang, op, opts: op === "filter" ? { ...LineFilter.state(d.id) } : { ...(out?.link.opts || PowerTools.state(d.id, op).v) } };
    });
    // An option naming another tab of the set keeps that row (its role name is only known when saving); other tab names are left out.
    const every = new Set(Docs.list().map(d => d.name));
    for (const r of rows) r.opts = Object.fromEntries(Object.entries(WsTemplate.options(r.opts)).map(([k, v]) => [k, rows.find(x => x !== r && x.real === v) || v]).filter(([k, v]) => !every.has(v)));
    return rows;
  }

  async function manage() {
    try { await load(); } catch (e) { StatusBar.msg(e.message, "bad"); }
    dlg?.close();
    dlg = mk("dialog", "qp wst-dlg", null, { "aria-label": T("Mẫu không gian làm việc") });
    const me = dlg, msg = mk("p", "rpv-status", "", { role: "status" }), body = mk("div", "wst-body"), foot = mk("div", "rpv-foot");
    const say = (t, bad) => { msg.textContent = t; msg.classList.toggle("bad", !!bad); };
    const act = (fn, done) => async () => { try { if (await fn() === false) return; list(); say(done); } catch (e) { say(e.message, true); } };
    foot.append(button(T("+ Lưu mẫu từ các tab đang mở…"), () => form()), mk("span", "rpv-hint", T("Mẫu chỉ giữ bố cục, tên vai trò, ngôn ngữ và công cụ — không giữ nội dung, đường dẫn hay quyền mở file.")), button(T("Đóng"), () => me.close()));

    function row(t, mine) {
      const r = mk("div", "wst-row"), title = mine ? t.name : T(t.name), acts = mk("div", "wst-acts");
      acts.append(button(T("Mở"), () => { me.close(); apply(t); }));
      if (!mine) acts.append(button(T("Mở kèm dữ liệu giả"), () => { me.close(); apply(t, true); }));
      if (mine) acts.append(button("✎", act(() => { const v = (prompt(T("Tên mẫu:"), t.name) || "").trim(); if (!v || v === t.name) return false; const c = WsTemplate.clean({ ...t, name: v }, env()); c.name = WsTemplate.freeName(c.name, names().filter(x => x !== t.name)); return store(own.map(x => x === t ? c : x)); }, T("✔ Đã đổi tên.")), T("Đổi tên")));
      acts.append(button("⧉", act(() => store([...own, { ...WsTemplate.clean({ v: 1, ...t, name: title }, env()), id: newId(), name: WsTemplate.freeName(title, names()) }]), T("✔ Đã nhân bản.")), T("Nhân bản")));
      if (mine) acts.append(button("🗑", act(() => confirm(T("Xoá mẫu “{name}”?", { name: t.name })) ? store(own.filter(x => x !== t)) : false, T("✔ Đã xoá mẫu.")), T("Xoá")));
      const info = mk("div", "wst-info");
      info.append(mk("b", "", title), mk("small", "", T(Layouts.get(t.layout).label) + " · " + t.tabs.map(x => x.name + (x.op ? " ▶ " + (OutputOps.get(x.op) ? T(OutputOps.get(x.op).label) : x.op) : "")).join(" · ")));
      r.append(info, acts);
      return r;
    }
    function list() {
      foot.hidden = false;
      body.replaceChildren(mk("h4", "", T("Mẫu của tôi")), ...(own.length ? own.map(t => row(t, true)) : [mk("p", "muted", T("Chưa có mẫu nào."))]),
        ...other.map(o => mk("p", "rpv-warn", o.why === "version" ? T("“{name}”: lưu bằng phiên bản khác — giữ nguyên, không mở được ở đây.", { name: o.name }) : T("“{name}”: dữ liệu hỏng — bỏ qua.", { name: o.name }))),
        mk("h4", "", T("Mẫu có sẵn")), ...BUILT_IN.map(t => row(t, false)));
    }

    function form() {
      const rows = draft();
      if (!rows.length) { say(T("Chưa có tab văn bản nào để lưu thành mẫu."), true); return; }
      foot.hidden = true;
      say("");
      const nameNow = new Map(), name = mk("input", "", null, { type: "text", value: WsTemplate.freeName(T("Mẫu của tôi"), names()), maxLength: 80, "aria-label": T("Tên mẫu:") }), items = rows.map(r => {
        const box = mk("div", "wst-tab"), use = mk("input", "", null, { type: "checkbox", checked: true, "aria-label": T("Đưa tab này vào mẫu") }), role = mk("input", "wst-name", null, { type: "text", value: r.name, maxLength: 120, "aria-label": T("Tên vai trò của tab") });
        const op = mk("label", "chk"), opOn = mk("input", "", null, { type: "checkbox", checked: true }), opts = mk("div", "wst-opts");
        op.append(opOn, " ▶ " + T(OutputOps.get(r.op)?.label || r.op));
        const picks = Object.entries(r.opts).map(([k, v]) => { const l = mk("label", "chk"), c = mk("input", "", null, { type: "checkbox" }); l.append(c, k + " = " + (v?.real ? v.name : String(v))); opts.append(l); return [k, v, c]; });
        box.append(use, mk("span", "wst-real", r.real + " · " + r.lang + " · View " + (r.view + 1)), role, op, opts);
        nameNow.set(r, () => use.checked ? WsTemplate.nameOf(role.value) : "");
        return { box, get: () => use.checked && { view: r.view, name: role.value, lang: r.lang, ...(opOn.checked ? { op: r.op, opts: Object.fromEntries(picks.filter(p => p[2].checked).map(([k, v]) => [k, v?.real ? nameNow.get(v)() : v]).filter(([, v]) => v !== "")) } : {}) } };
      });
      const save = button(T("💾 Lưu mẫu"), async () => {
        try {
          const t = WsTemplate.clean({ v: 1, id: newId(), name: name.value, layout: Views.layout, tabs: items.map(x => x.get()).filter(Boolean) }, env());
          t.name = WsTemplate.freeName(t.name, names());
          await store([...own, t]);
          list();
          say(T("✔ Đã lưu mẫu “{name}”.", { name: t.name }));
        } catch (e) { say(e.code === "format" ? T("Cần tên mẫu và ít nhất 1 tab.") : e.message, true); }
      }), acts = mk("div", "wst-acts"), top = mk("label", "wst-top", T("Tên mẫu:") + " ");
      save.className = "main";
      top.append(name);
      acts.append(save, button(T("Huỷ"), () => { list(); say(""); }));
      body.replaceChildren(top, mk("p", "muted", T("Tích tuỳ chọn / bộ lọc muốn giữ — mặc định không giữ. Nội dung tab không được lưu.")), ...items.map(x => x.box), acts);
      name.select();
    }

    me.append(mk("b", "", T("Mẫu không gian làm việc")), msg, body, foot);
    me.addEventListener("close", () => { me.remove(); if (dlg === me) dlg = null; });
    document.body.append(me);
    list();
    me.showModal();
  }

  return { pick, manage, apply, load, BUILT_IN };
})();
