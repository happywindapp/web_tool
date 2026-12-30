// View of the 📖 guide tab: groups on the left (a strip when narrow), one search box over the Vietnamese and English sentences, "Thử với mẫu" and "Dùng cho …" per job, the news as the last group. Layout classes come from the ⚙ Settings tab.
const GuideView = (() => {
  const { el, btn } = FolderRows, NEWS = "news";
  let ui = null, shownFor = "";
  const rec = () => GuideTab.rec;
  const groups = () => [...DemoGroups.LIST, [NEWS, "Có gì mới"]];
  const nameOf = g => T(groups().find(x => x[0] === g)[1]);
  const kindOf = d => (!d ? "" : Docs.isList(d) ? "@" + d.kind : Docs.effectiveLang(d));
  const visible = () => !!ui && !!rec() && Views.groups.some(g => g.i < Views.count && g.active === rec().doc.id);

  function build() {
    ui = { root: el("div", "fi st gd"), title: el("b", "tr-title"), q: el("input", "fi-find st-q"), nav: el("nav", "st-nav"), main: el("div", "st-main"), live: el("span", "gd-live") };
    Object.assign(ui.q, { type: "search", spellcheck: false, autocomplete: "off" });
    ui.live.setAttribute("role", "status");
    ui.q.oninput = () => { rec().q = ui.q.value; GuideTab.save(); paint(); };
    ui.q.onkeydown = e => { if (e.key === "Escape" && ui.q.value) { e.preventDefault(); e.stopPropagation(); rec().q = ui.q.value = ""; GuideTab.save(); paint(); } };
    const bar = el("div", "fi-bar"), body = el("div", "st-body");
    bar.append(ui.title, ui.q, ui.live);
    body.append(ui.nav, ui.main);
    ui.root.dataset.i18nSkip = "";
    ui.root.append(bar, body);
  }

  // A two-view command must not take this guide as its other side: the last other tab of that view comes to the front.
  function clearOther(at) {
    const gi = Views.where(rec().doc.id);
    if (gi === at || Views.groups[gi].active !== rec().doc.id) return true;
    const next = Views.tabsOf(gi).map(Docs.get).filter(GuideTab.usable).pop();
    if (next) Views.activate(gi, next.id); else StatusBar.msg(T("Mở thêm một tab ở View {n} để so sánh, rồi bấm lại.", { n: gi + 1 }), "warn");
    return !!next;
  }

  // The job's tab becomes the active one first: ops and commands read it.
  function onTarget(fn, two = false) {
    const d = GuideTab.target();
    if (!d) return;
    const at = Views.where(d.id);
    if (two && !clearOther(at)) return;
    Views.activate(at, d.id);
    PhoneLayout.show(at + 1);
    fn(d);
  }
  const runOp = id => onTarget(d => { const src = GuideTab.source(d); RunOp.pick(src, id); Toolbar.sync(); OutputLink.run(src, id); });
  function runCmd(id) {
    const c = Commands.find(id);
    if (c && (!c.when || c.when())) Commands.run(id); else StatusBar.msg(T("Lệnh này chưa dùng được với tab đang mở."), "warn");
  }

  function button(cls, text, about, run, tip = "") {
    const b = btn(cls, text, run);
    b.setAttribute("aria-label", text + " — " + about);
    if (tip) b.title = tip;
    return b;
  }
  const tipOf = key => (/^explorer-|^log-to-code|^image-convert$/.test(key) ? "Mở mẫu “{name}”: folder mẫu thay cho folder đang mở ở Explorer" : key === "knowledge-base" ? "Mở mẫu “{name}”: thêm vài ghi chú mẫu vào kho ghi chú" : "Mở mẫu “{name}” thành tab mới, không đụng tab đang mở");
  const tryDemo = (key, about) => button("st-act gd-try", T("Thử với mẫu"), about, () => ShareLoader.loadDemo(key), T(tipOf(key), { name: T(DEMOS[key].label) }));

  function actions(t) {
    const about = T(t.vi), d = t.ops.length ? GuideTab.source(GuideTab.target()) : GuideTab.target(), kind = kindOf(d), out = [];
    if (t.demo) out.push(tryDemo(t.demo, about));
    if (t.any) out.push(...t.cmds.map(id => button("st-act", T("Mở"), about, () => runCmd(id))));
    else if (TaskGuide.fits(t, kind)) {
      const tip = T("Chạy trên tab “{name}”", { name: d.name });
      const jobs = [...t.ops.filter(id => usableOp(id) && TaskGuide.opFits(id, kind)).map(id => ["▶ " + T(OutputOps.get(id).label), () => runOp(id)]), ...t.cmds.map(id => [T(Commands.find(id).label), () => onTarget(() => runCmd(id), t.two)])];
      for (const [label, run] of jobs) out.push(button("st-act gd-use", jobs.length === 1 ? T("Dùng cho tab đang mở") : label, about, run, tip));
    }
    return out;
  }
  const usableOp = id => { const op = OutputOps.get(id); return !op.when || op.when(); };

  // Said where a row would have no button at all.
  function reason(t) {
    if (t.ops.includes("anonymize") && !DataMasking.on()) return T("Tính năng che dữ liệu đang tắt — bật “Che dữ liệu nhạy cảm” ở ⚙ Cài đặt để dùng.");
    if (t.ops.length && !t.ops.some(usableOp)) return T("Trình duyệt này chưa có AI trên máy.");
    if (t.on?.[0] === "@image") return T("Mở một tab ảnh trước.");
    if (t.on?.[0] === "@folder") return T("Mở một tab folder trước.");
    return t.on ? T("Mở một tab {lang} trước.", { lang: t.on.join(" / ") }) : T("Mở một tab văn bản trước.");
  }

  function row(text, hint, buttons) {
    const li = el("li", "st-item"), box = el("div", "st-text"), ctl = el("div", "st-ctl gd-ctl");
    box.append(el("div", "st-name", text), ...(hint ? [el("div", "st-hint", hint)] : []));
    ctl.append(...buttons);
    li.append(box, ctl);
    return li;
  }
  const keysOf = t => (t.hint ? T(t.hint) : t.cmds.length ? Commands.keysOf(t.cmds[0])[0] || "" : t.ops.length ? "▶ " + t.ops.map(id => T(OutputOps.get(id).label)).join(" · ") : "");
  const section = (title, rows) => { const ul = el("ul", "gd-list"), head = el("div", "st-head"); head.append(el("h3", "", title)); ul.setAttribute("aria-label", title); ul.append(...rows); return [head, ul]; };
  const taskRow = t => { const bs = actions(t); return row(T(t.vi), bs.length ? keysOf(t) : reason(t), bs); };
  const day = s => s.split("-").reverse().join("/");
  const news = () => [...new Set(WhatsNew.map(n => n.date))].flatMap(d => section(nameOf(NEWS) + " · " + day(d), WhatsNew.filter(n => n.date === d).map(n => row(T(n.vi), "", n.demo ? [tryDemo(n.demo, T(n.vi))] : []))));

  function paint() {
    const r = rec(), q = r.q.trim(), d = GuideTab.target();
    if (!groups().some(g => g[0] === r.group)) r.group = DemoGroups.LIST[0][0];
    shownFor = d ? d.id + " " + kindOf(d) + " " + d.name : "";
    ui.title.textContent = "📖 " + T("Tôi muốn…");
    ui.q.placeholder = T("🔍 Bạn muốn làm gì? (tiếng Việt / English)");
    ui.q.setAttribute("aria-label", T("Tìm việc cần làm"));
    if (ui.q.value !== r.q) ui.q.value = r.q;
    ui.nav.setAttribute("aria-label", T("Nhóm việc"));
    ui.nav.replaceChildren(...groups().map(([g]) => {
      const b = btn("st-tab", nameOf(g), () => { Object.assign(r, { group: g, q: "" }); GuideTab.save(); paint(); ui.main.scrollTop = 0; ui.nav.querySelector("[aria-current]").focus(); });
      if (!q && g === r.group) b.setAttribute("aria-current", "page");
      return b;
    }));
    // The strip of a narrow tab: scrollIntoView would also move the phone carousel.
    const cur = ui.nav.querySelector("[aria-current]");
    if (cur) ui.nav.scrollTo(cur.offsetLeft - ui.nav.offsetLeft - (ui.nav.clientWidth - cur.offsetWidth) / 2, cur.offsetTop - ui.nav.offsetTop - (ui.nav.clientHeight - cur.offsetHeight) / 2);
    const found = q ? TaskGuide.search(q, EnglishText) : null;
    ui.live.textContent = found ? T("{n} việc", { n: found.length }) : "";
    if (found) ui.main.replaceChildren(...(found.length ? section(T("Kết quả tìm"), found.map(taskRow)) : [el("p", "fi-empty", T("Không có việc nào khớp “{q}”. Thử từ khác, hoặc tìm trong Command Palette (Ctrl+Shift+P).", { q }))]));
    else if (r.group === NEWS) { ui.main.replaceChildren(...news()); GuideTab.seen(); }
    else ui.main.replaceChildren(...section(nameOf(r.group), TaskGuide.LIST.filter(t => t.group === r.group).map(taskRow)));
  }

  // Another tab became the target: the "Dùng cho …" buttons follow it, the scroll place stays.
  function refresh() {
    if (!visible() || ui.root.hidden) return;
    const d = GuideTab.target();
    if (shownFor === (d ? d.id + " " + kindOf(d) + " " + d.name : "")) return;
    const top = ui.main.scrollTop;
    paint();
    ui.main.scrollTop = top;
  }

  function mount(g) {
    const r = rec();
    if (!r || g.active !== r.doc.id) { if (ui?.root.parentNode === g.el) ui.root.hidden = true; return; }
    if (!ui) build();
    const same = ui.root.parentNode === g.el && !ui.root.hidden;
    g.el.classList.add("is-folder");
    if (ui.root.parentNode !== g.el) g.el.append(ui.root);
    ui.root.hidden = false;
    if (!same) show();
  }

  function show() {
    if (!visible()) return;
    if (!ui) build();
    paint();
    if (rec().focus && Views.groups[Views.focused].active === rec().doc.id && !matchMedia("(pointer:coarse)").matches) ui.q.focus();
    rec().focus = false;
  }

  I18n.onChange(() => { if (visible()) paint(); });
  return { mount, show, refresh, drop: () => { ui?.root.remove(); ui = null; } };
})();