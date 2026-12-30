// API Test Studio pane: import preview, or environments · request list · request form (ApiForm) · responses, results and the difference between two environments. Response values are always shown masked.
const PvApi = {
  create(p) {
    const { mk, button } = PowerUi, S = ApiStudio, n = I18n.num, v = { el: mk("div", "pv-api"), tools: [], last: null };
    const id = () => v.last.srcId, sel = () => v.last.coll.requests.find(r => r.id === v.last.o.sel);
    const edit = f => S.edit(id(), c => { const r = c.requests.find(x => x.id === v.last.o.sel); if (r) f(r, c); });
    const guard = f => (...a) => { try { const r = f(...a); if (r?.catch) r.catch(e => StatusBar.msg(e.message, "bad")); } catch (e) { StatusBar.msg(e.message, "bad"); if (!st.raw) draw(); } };
    const st = { raw: false, shut: new Set(["env"]), paste: "", srcId: id, redraw: () => draw() }, F = ApiForm.create({ edit: guard(edit), state: st });

    function importView(d) {
      const im = d.imp, box = mk("div", "api-pad"), KIND = { curl: "cURL", http: ".http", har: "HAR", openapi: "OpenAPI / Swagger", postman: "Postman Collection v2.1" };
      p.type.textContent = "API Test Studio · " + KIND[im.kind];
      const go = button(T("Tạo bộ kiểm thử"), () => S.create(id(), Math.max(0, Views.where(id())))); go.className = "main";
      box.append(mk("div", "sql-info", T("{n} request từ {kind}. Bộ kiểm thử mở thành tab .api.json mới, tab này giữ nguyên.", { n: n(im.coll.requests.length), kind: KIND[im.kind] })), go);
      if (d.secrets) box.append(mk("div", "api-note", T("{n} thông tin xác thực được thay bằng biến; giá trị chỉ giữ trong RAM.", { n: n(d.secrets) }) + " " + im.coll.secrets.map(x => "{{" + x + "}}").join(" ")));
      box.append(...d.notes.map(t => mk("div", "api-warn", "⚠ " + t)));
      const tb = mk("table", "rx-tab"), h = mk("tr"); h.append(...["Method", "URL", T("Tên"), T("Thư mục")].map(x => mk("th", "", x))); tb.append(h);
      PowerUi.appendSliced(tb, im.coll.requests, r => { const tr = mk("tr"); tr.append(mk("td", "", r.method), mk("td", "api-url", ApiModel.fullUrl(r)), mk("td", "", r.name), mk("td", "", r.folder)); return tr; });
      const wrap = mk("div", "dg-scroll"); wrap.append(tb); box.append(wrap);
      v.el.replaceChildren(box);
    }

    function top(d) {
      const el = mk("div", "tpl-opts"), envs = d.coll.environments.map(e => [e.name, e.name]), lab = (t, e) => { const l = mk("label"); l.append(t + " ", e); return l; };
      const hars = S.tabs(id()).filter(S.isHarTab), har = F.pick([["", T("Ghép response từ HAR…")], ...hars.flatMap(x => [d.o.a, d.o.b].filter(Boolean).map(e => [x.id + " " + e, x.name + " → " + e]))], "", T("Ghép response cho mọi request theo method + đường dẫn"), guard(x => { const k = x.indexOf(" "), doc = hars.find(y => String(y.id) === x.slice(0, k)); if (doc) return S.attachHar(id(), x.slice(k + 1), doc.id); }));
      har.disabled = !hars.length;
      el.append(lab(T("Môi trường"), F.pick(envs, d.o.a, T("Môi trường"), x => S.choose(id(), { a: x }))), lab(T("So với"), F.pick([["", T("(không so)")], ...envs.filter(([k]) => k !== d.o.a)], d.o.b, T("So với"), x => S.choose(id(), { b: x }))), har,
        button(T("↻ Đọc lại"), () => S.choose(id(), {}), T("Đọc lại response từ các tab đã ghép")), button(T("⬇ Kết quả"), () => Dom.download(d.text, "api-test-report.md", "text/markdown"), T(DataMasking.on() ? "Tải báo cáo Markdown đã che giá trị bí mật" : "Tải báo cáo Markdown")), button(T("🔗 Link"), () => S.share(id()), T("Chép link: bộ kiểm thử, không kèm giá trị bí mật và response")));
      return el;
    }

    function envs(d) {
      const c = d.coll, names = [...new Set([...c.environments.flatMap(e => Object.keys(e.vars)), ...c.secrets, ...ApiModel.used(c.requests)])], show = [d.o.a, d.o.b].filter(Boolean), tb = mk("table", "rx-tab api-env"), h = mk("tr");
      h.append(mk("th", "", T("Biến")), ...show.map(e => { const th = mk("th"); th.append(F.input(e, T("Tên môi trường"), guard(x => { const to = x.trim(); if (to && to !== e && !c.environments.some(y => y.name === to)) return S.renameEnv(id(), e, to); draw(); }))); return th; }), mk("th", "", T("Bí mật")), mk("th"));
      tb.append(h, ...names.map(k => {
        const tr = mk("tr"), hid = c.secrets.includes(k), lock = mk("input", "", null, { type: "checkbox", checked: hid, "aria-label": T("{name} là bí mật: chỉ giữ trong RAM", { name: k }), title: T("{name} là bí mật: chỉ giữ trong RAM", { name: k }) });
        lock.onchange = guard(() => { if (!lock.checked && ApiModel.isSecret(k)) throw new Error(T("Tên “{name}” là tên của giá trị bí mật nên luôn chỉ giữ trong RAM — đổi tên biến nếu muốn lưu.", { name: k })); return S.edit(id(), x => { if (lock.checked) { x.secrets.push(k); return; } x.secrets = x.secrets.filter(y => y !== k); for (const e of x.environments) e.vars[k] ||= S.secret(id(), e.name, k); S.forget(id(), [k]); }); });
        tr.append(mk("td", "api-var", k), ...show.map(e => {
          const td = mk("td"), val = hid ? S.secret(id(), e, k) : c.environments.find(y => y.name === e).vars[k] || "";
          td.append(F.input(val, hid ? T("chưa nhập — chỉ giữ trong RAM") : T("chưa có giá trị"), guard(x => hid ? S.secret(id(), e, k, x) : S.edit(id(), y => { y.environments.find(z => z.name === e).vars[k] = x; })), "", { "aria-label": k + " · " + e, ...(hid ? { type: "password", autocomplete: "new-password" } : {}) }));
          return td;
        }), mk("td"), mk("td"));
        tr.children[show.length + 1].append(lock);
        tr.lastChild.append(F.cross(T("Bỏ biến này"), guard(() => S.edit(id(), x => { x.secrets = x.secrets.filter(y => y !== k); x.environments.forEach(e => delete e.vars[k]); S.forget(id(), [k]); }))));
        return tr;
      }));
      const acts = mk("div", "sql-actions"), wrap = mk("div", "dg-scroll"); wrap.append(tb);
      acts.append(button(T("+ Biến"), guard(() => { const k = (prompt(T("Tên biến (trong request viết giữa {{ và }}):")) || "").trim(); if (!k) return; if (!/^[^{}\s"\\]{1,100}$/.test(k)) throw new Error(T("Tên biến không được có dấu cách, ngoặc nhọn hoặc nháy.")); return S.edit(id(), x => { if (ApiModel.isSecret(k)) x.secrets.push(k); else x.environments.forEach(e => { e.vars[k] ??= ""; }); }); })),
        button(T("+ Môi trường"), guard(() => { const name = (prompt(T("Tên môi trường mới (chép biến thường của “{name}”):", { name: d.o.a })) || "").trim(); if (!name) return; if (c.environments.some(e => e.name === name)) throw new Error(T("Đã có môi trường “{name}”.", { name })); S.edit(id(), x => x.environments.push({ name, vars: { ...x.environments.find(e => e.name === d.o.a).vars } })); return S.choose(id(), { b: name }); })),
        ...(c.environments.length > 1 ? [button(T("Xoá môi trường “{name}”", { name: d.o.b || d.o.a }), guard(() => { const name = d.o.b || d.o.a; if (confirm(T("Xoá môi trường “{name}”?", { name }))) return S.edit(id(), x => { x.environments = x.environments.filter(e => e.name !== name); }); }))] : []));
      const missing = [...new Set([d.res[d.o.sel]?.a, d.res[d.o.sel]?.b].flatMap(x => x?.missing.map(k => k + " (" + x.env + ")") || []))];
      return F.sec("env", T("Biến và môi trường") + " (" + names.length + ")" + (missing.length ? " · ⚠ " + T("thiếu: {list}", { list: missing.join(", ") }) : ""), wrap, acts);
    }

    const chips = x => { const m = { pass: 0, fail: 0, skip: 0 }, box = mk("span", "api-chips"); [x.a, x.b].forEach(s => s?.list.forEach(r => m[r.state]++)); for (const k of ["fail", "skip", "pass"]) if (m[k]) box.append(mk("span", "api-" + k, S.MARK[k] + " " + m[k])); if (x.cmp?.body?.diffs?.length || x.cmp?.status && !x.cmp.status.same || x.cmp?.body?.same === false) box.append(mk("span", "api-fail", "≠")); return box; };
    function list(d) {
      const nav = mk("div", "api-list", null, { role: "group", "aria-label": T("Danh sách request") });
      let folder = null;
      PowerUi.appendSliced(nav, d.coll.requests, r => {
        const b = button("", () => S.choose(id(), { sel: r.id })), row = mk("div");
        b.className = "api-item" + (r.id === d.o.sel ? " on" : ""); if (r.id === d.o.sel) b.setAttribute("aria-current", "true");
        b.append(mk("b", "api-m", r.method), mk("span", "api-name", r.name || r.url), chips(d.res[r.id]));
        if (r.folder !== folder) { folder = r.folder; if (folder) row.append(mk("div", "api-folder", folder)); }
        row.append(b);
        return row;
      });
      const acts = mk("div", "sql-actions"), i = d.coll.requests.findIndex(r => r.id === d.o.sel);
      const fresh = q => { const nid = "r" + Date.now().toString(36); return S.edit(id(), c => { c.requests.splice(i + 1, 0, { ...structuredClone(q), id: nid }); }) && S.choose(id(), { sel: nid }); };
      acts.append(button(T("+ Request"), guard(() => fresh({ name: T("Request mới"), folder: sel()?.folder || "", method: "GET", url: "{{baseUrl}}/", query: [], headers: [], body: { kind: "" }, expect: [] }))));
      if (sel()) acts.append(button(T("Nhân bản"), guard(() => fresh({ ...sel(), name: sel().name + " (2)" }))), button(T("Xoá request"), guard(() => S.edit(id(), c => c.requests.splice(i, 1)))));
      const box = mk("div", "api-side"); box.append(nav, acts);
      return box;
    }

    function openCode(target, env) { const c = S.codeOf(id(), sel().id, target, env); Views.open(Docs.create({ kind: "temp", name: c.name, lang: c.lang, text: c.text }), Views.other(Views.where(p.doc)), true); StatusBar.msg(T("Đã sinh code — giá trị bí mật vẫn là biến trong ngoặc nhọn, tự điền khi chạy."), "good"); }

    // ▶ Send / ■ Stop, the destination after variables, and how the last try ended.
    function sender(r, env, bar, had) {
      const now = ApiSender.state(id(), r.id, env), plan = ApiSender.preview(id(), r.id, env), out = [];
      if (now?.busy) { bar.append(button(T("■ Dừng"), () => ApiSender.stop(id(), r.id, env))); out.push(mk("div", "api-note", T("Đang gửi: {to}", { to: now.to }))); return out; }
      const go = button(T("▶ Gửi"), guard(() => ApiSender.send(id(), r.id, env)), plan.bad || T("Gửi request thật tới địa chỉ bên dưới"));
      go.className = "main api-send"; go.disabled = !!plan.bad; go.setAttribute("aria-label", T("Gửi tới {env}", { env })); bar.append(go);
      out.push(mk("div", plan.bad ? "api-warn" : "api-note api-url", plan.bad || (plan.write ? "⚠ " : "") + plan.to), ...(plan.notes || []).map(t => mk("div", "api-note", "• " + t)));
      if (now?.err) { const w = mk("div", "api-warn", now.err + (had ? " " + T("Kết quả đang hiện là của response trước.") : "") + " "); w.setAttribute("role", "status"); w.append(button(T("Mở cURL đã che"), guard(() => openCode("curl", env)))); out.push(w); }
      return out;
    }

    function response(d, r, x) {
      const box = mk("section", "api-resp"), who = x.env, vals = S.typed(id()), q = x.resp, bar = mk("div", "sql-actions"), key = r.id + " " + who;
      const facts = q ? [q.status === null ? T("status: không có") : "HTTP " + q.status + " " + q.statusText, q.time === null ? T("thời gian: không có") : n(Math.round(q.time * 10) / 10) + " ms", q.body === null ? T("body: không có") : n(q.body.length) + " " + T("ký tự")].join(" · ") : x.gone ? T("Không thấy tab “{name}” — mở lại hoặc ghép tab khác.", { name: x.ref.tab }) : x.none ? T("“{name}” không có mục nào cùng method + đường dẫn.", { name: x.ref.tab }) : x.bad || T("Chưa có response.");
      box.append(mk("h4", "", who), mk("div", q ? "api-note" : "api-warn", facts + (x.ref && q ? " · " + x.ref.tab : "")));
      box.append(...sender(r, who, bar, !!q));
      bar.append(F.pick([["", T("Ghép từ tab…")], ...S.tabs(id()).map(t => [String(t.id), t.name])], "", T("Ghép từ tab…"), guard(t => { const doc = S.tabs(id()).find(y => String(y.id) === t); if (doc) return S.attach(id(), r.id, who, { tab: doc.name, id: doc.id }); })), button(T("Dán response"), () => { st.paste = st.paste === key ? "" : key; draw(); }), ...(q || x.ref ? [button(T("Bỏ response"), guard(() => { ApiSender.clear(id(), r.id, who); return S.attach(id(), r.id, who, null); }))] : []));
      if (x.hits?.length > 1) bar.append(F.pick(x.hits.map(y => [String(y.i), y.label]), String(x.entry), T("Mục HAR khớp"), guard(i => S.attach(id(), r.id, who, { ...x.ref, entry: +i }))));
      box.append(bar);
      if (q?.sent) box.append(mk("div", "api-note", T("Đã gửi: {to}", { to: ApiEval.hideHeader("url", q.sent, vals) })), ...q.notes.map(t => mk("div", "api-note", "• " + t)));
      if (st.paste === key) box.append(F.area("", T("Dán body, hoặc cả status + header như kết quả curl -i. Chỉ giữ trong RAM."), guard(t => { if (!t.trim()) return; st.paste = ""; return S.attach(id(), r.id, who, { text: t }); }), 5));
      r.expect.forEach((e, i) => box.append(mk("div", "api-res api-" + x.list[i].state, S.MARK[x.list[i].state] + " " + S.ruleText(e) + " — " + S.resultText(x.list[i]))));
      if (q?.headers || q?.body) {
        const pre = mk("pre", "api-pre", (q.headers || []).map(([k, val]) => k + ": " + ApiEval.hideHeader(k, val, vals)).join("\n") + (q.headers?.length && q.body ? "\n\n" : "") + (q.body ? ApiEval.hideBody(q.body.slice(0, 30000), vals).slice(0, 20000) + (q.body.length > 20000 ? "\n…" : "") : ""));
        box.append(F.sec("pre" + (who === d.o.b), T(DataMasking.on() ? "Nội dung (đã che bí mật)" : "Nội dung"), pre));
      }
      return box;
    }

    function diff(d, x) {
      const c = x.cmp, vals = S.typed(id()), box = mk("section", "api-cmp"), un = T("chưa đánh giá"), ms = t => n(Math.round(t * 10) / 10) + " ms", tb = mk("table", "rx-tab"), h = mk("tr");
      const row = (k, a, b, cls = "") => { const tr = mk("tr", cls); tr.append(mk("td", "", k), mk("td", "", a), mk("td", "", b)); tb.append(tr); };
      h.append(mk("th", "", T("Chỗ khác")), mk("th", "", d.o.a), mk("th", "", d.o.b)); tb.append(h);
      row("status", c.status ? String(c.status.a) : un, c.status ? String(c.status.b) : un, c.status && !c.status.same ? "api-diff" : "");
      row(T("thời gian"), c.time ? ms(c.time.a) : un, c.time ? ms(c.time.b) : un);
      if (!c.headers) row("header", un, un); else for (const y of c.headers) row("header " + y.k + (y.noisy ? " " + T("(thường đổi)") : ""), y.a === null ? "∅" : ApiEval.hideHeader(y.k, y.a, vals), y.b === null ? "∅" : ApiEval.hideHeader(y.k, y.b, vals), y.noisy ? "api-noisy" : "api-diff");
      if (!c.body) row("body", un, un); else if (c.body.kind === "text") row("body", c.body.same ? T("giống nhau") : T("khác nội dung (không phải JSON)"), ""); else if (!c.body.diffs.length) row("body", T("giống nhau"), "");
      else for (const y of c.body.diffs) row(y.path, S.valText(y.a, y.path, vals), S.valText(y.b, y.path, vals), "api-diff");
      const wrap = mk("div", "dg-scroll"); wrap.append(tb);
      box.append(mk("h4", "", T("So sánh {a} ⇄ {b}", { a: d.o.a, b: d.o.b })), wrap, ...(c.body?.more ? [mk("div", "api-note", T("Chỉ hiện {n} chỗ khác đầu.", { n: n(300) }))] : []));
      return box;
    }

    function code(r) {
      const t = mk("select", "", null, { "aria-label": T("Ngôn ngữ / thư viện của code sinh ra") }), bar = mk("div", "sql-actions");
      t.append(...CurlConv.TARGETS.map(k => new Option(CurlOp.NAMES[k], k))); t.value = Prefs.get("apiCode", "curl"); if (!t.value) t.value = "curl"; t.onchange = () => Prefs.set("apiCode", t.value);
      bar.append(t, button(T("⇢ Sinh code"), guard(() => openCode(t.value))));
      return F.sec("code", T("Sinh code"), bar);
    }

    // A click that also commits a typed field must not lose its button: wait for the pointer to come up before redrawing.
    let down = false, late = false, typing = false;
    const up = () => setTimeout(() => { down = false; if (late) draw(); });
    v.el.addEventListener("pointerdown", () => { down = true; });
    // An answer can arrive while a field is half typed: redraw only after that field is committed or left.
    v.el.addEventListener("input", e => { if (e.target.matches("textarea, input:not([type=checkbox])")) typing = true; });
    v.el.addEventListener("change", () => { typing = false; }, true);
    v.el.addEventListener("focusout", () => { if (typing) { typing = false; up(); } });
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    v.destroy = () => { removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };

    function draw() {
      const d = v.last;
      if (!d) return;
      if (down || typing && v.el.contains(document.activeElement)) { late = true; return; }
      late = false;
      if (d.mode === "import") { importView(d); return; }
      const all = () => [...v.el.querySelectorAll("select, input, button, textarea, summary")], at = all().indexOf(document.activeElement), scroll = [".api-list"].map(s => v.el.querySelector(s)?.scrollTop || 0), y = v.el.scrollTop, r = sel(), x = d.res[d.o.sel];
      p.type.textContent = "API Test Studio" + (d.coll.name ? " · " + d.coll.name : "");
      const main = mk("div", "api-main"), grid = mk("div", "api-grid"), two = mk("div", "api-two");
      if (r) { two.append(...[x.a, x.b].filter(Boolean).map(s => response(d, r, s))); main.append(F.draw(r), F.sec("r", "Response", two, ...(x.cmp ? [diff(d, x)] : [])), code(r)); } else main.append(mk("div", "rp-none", T("Chưa có request nào.")));
      grid.append(list(d), main);
      const info = mk("div", "sql-info", T("{n} request · {p} đạt · {f} không đạt · {s} chưa đánh giá.", { n: n(d.coll.requests.length), p: n(d.sum.pass), f: n(d.sum.fail), s: n(d.sum.skip) }) + " " + T("Chỉ gửi khi bạn bấm “▶ Gửi”."));
      const leak = d.literal ? [Object.assign(mk("div", "api-warn"), {})] : [];
      if (leak.length) leak[0].append(T("Tab đang chứa {n} giá trị bí mật.", { n: n(d.literal) }) + " ", button(T("Chuyển thành biến"), guard(() => S.edit(id(), () => {}))));
      v.el.replaceChildren(top(d), info, ...leak, ...(d.lost.length ? [mk("div", "api-warn", "⚠ " + T("Trường lạ sẽ bị bỏ khi sửa bằng form: {list}.", { list: d.lost.slice(0, 5).join(", ") }))] : []), envs(d), grid);
      v.el.scrollTop = y; const l = v.el.querySelector(".api-list"); if (l) l.scrollTop = scroll[0];
      if (at >= 0) all()[at]?.focus({ preventScroll: true });
    }
    v.labels = draw;
    v.show = d => { if (v.last?.srcId !== d.srcId) { st.raw = false; st.paste = ""; } v.last = d; draw(); return true; };
    return v;
  },
};
