// App shell & tab registry: registerTab({ id, icon, label, summary, calcs, demos, mount, unmount }), tab router, live calculation, VI/EN & theme wiring.
const SecApp = (() => {
  const tabs = new Map(), calcById = new Map(), demoByKey = new Map();
  const state = { tab: null, calc: {}, vals: {} };
  let started = false, mountedTab = null, lastRes = null, lastTitle = "";

  const say = (cls, vi, params) => { const el = $("status"); if (!el) return; el.className = cls || ""; el.textContent = vi ? T(vi, params) : ""; };
  const tabList = () => [...tabs.values()];
  const activeTab = () => tabs.get(state.tab) || tabList()[0] || null;
  const activeSpec = tab => {
    if (!tab || !tab.calcs.length) return null;
    const picked = calcById.get(state.calc[tab.id]);
    return picked && picked.tab === tab.id ? picked : tab.calcs[0];
  };
  const ctxFor = tab => ({ tab, profile: SecProfile.get(), app: SecApp });
  const defaultsFor = spec => (typeof spec.defaults === "function" ? spec.defaults(ctxFor(tabs.get(spec.tab))) : Calc.defaults(spec));
  const valsFor = spec => (state.vals[spec.id] ||= defaultsFor(spec));
  const normalizeDemos = (tabId, raw) => (raw || []).map(d => Array.isArray(d) ? { key: d[0], label: d[1], ...(d[2] || {}), tab: tabId } : { ...d, tab: tabId });

  // Idempotent registration: calling registerTab with an existing id upgrades it in place while preserving tab order.
  function registerTab(def) {
    if (!def || typeof def.id !== "string" || !def.id.trim()) throw new Error("registerTab requires a non-empty id");
    const id = def.id.trim(), prev = tabs.get(id);
    if (prev) { prev.calcs.forEach(c => calcById.delete(c.id)); prev.demos.forEach(d => demoByKey.delete(d.key)); }
    const calcs = (def.calcs || []).map(c => ({ ...c, tab: id })), demos = normalizeDemos(id, def.demos);
    const entry = {
      id, icon: def.icon ?? (prev ? prev.icon : ""), label: def.label || (prev ? prev.label : id),
      summary: def.summary ?? (prev ? prev.summary : ""), calcs, demos,
      mount: typeof def.mount === "function" ? def.mount : null,
      unmount: typeof def.unmount === "function" ? def.unmount : null,
    };
    tabs.set(id, entry);
    calcs.forEach(c => calcById.set(c.id, c));
    demos.forEach(d => demoByKey.set(d.key, d));
    if (!state.tab) state.tab = id;
    if (started && !SecLink.resolvePending(linkApi)) { if (id === state.tab) render(); else renderNavAndDemos(); }
    return entry;
  }

  function renderNavAndDemos() {
    const nav = $("tabs");
    if (nav) {
      nav.innerHTML = "";
      for (const t of tabList()) {
        const b = document.createElement("button");
        b.type = "button"; b.dataset.tab = t.id;
        b.textContent = (t.icon ? t.icon + " " : "") + T(t.label);
        b.classList.toggle("on", t.id === state.tab);
        b.onclick = () => setTab(t.id);
        nav.append(b);
      }
    }
    const sel = $("demo"), tab = activeTab();
    if (!sel) return;
    sel.innerHTML = "";
    sel.add(new Option("Samples", ""));
    const list = tab ? tab.demos : [];
    if (!list.length) { const o = new Option(T("Chưa có mẫu cho tab này"), ""); o.disabled = true; sel.add(o); return; }
    for (const d of list) sel.add(new Option(T(d.label), d.key));
  }

  function setTab(id) {
    if (!tabs.has(id)) return false;
    state.tab = id;
    if ($("find")) $("find").value = "";
    render();
    return true;
  }

  function pick(spec) { state.tab = spec.tab; state.calc[spec.tab] = spec.id; if ($("find")) $("find").value = ""; render(); }

  function solveNow() {
    const tab = activeTab(), spec = activeSpec(tab);
    if (!tab || !spec) { lastRes = null; lastTitle = ""; if ($("copySol")) $("copySol").hidden = true; return; }
    const ctx = ctxFor(tab);
    try {
      const res = typeof spec.run === "function"
        ? spec.run(valsFor(spec), ctx)
        : Calc.run({ ...spec, solve: (v, S) => spec.solve(v, S, ctx) }, valsFor(spec));
      SecView.solution($("outBody"), res, spec, ctx);
      lastRes = res; lastTitle = spec.title; $("copySol").hidden = false;
      say(res.errors.length ? "bad" : "good", res.errors.length ? "Kiểm tra lại dữ liệu đầu vào." : "✔ Đã tính — {n} bước.", { n: (res.steps || []).length });
    } catch (e) {
      console.error(e); $("outBody").textContent = ""; lastRes = null; $("copySol").hidden = true;
      say("bad", "Lỗi khi tính: {m}", { m: e.message });
    }
  }

  function render() {
    const tab = activeTab();
    if (!tab) return;
    if (mountedTab && mountedTab !== tab.id) { const prev = tabs.get(mountedTab); if (prev && prev.unmount) prev.unmount(); mountedTab = null; }
    state.tab = tab.id;
    renderNavAndDemos();
    if ($("tabTools")) $("tabTools").innerHTML = "";
    if ($("outActions")) $("outActions").innerHTML = "";
    if ($("inMeta")) $("inMeta").textContent = "";
    const q = ($("find")?.value || "").trim(), inBox = $("inBody"), outBox = $("outBody");
    if (q) {
      const hits = SecView.search(q, [...calcById.values()]);
      inBox.innerHTML = `<div class="find-head"></div><div class="calc-list"></div>`;
      inBox.firstChild.textContent = hits.length ? T("{n} phép tính khớp \"{q}\"", { n: hits.length, q }) : T("Không có phép tính nào khớp \"{q}\".", { q });
      SecView.chips(inBox.lastChild, hits, null, pick, id => tabs.get(id));
      return;
    }
    const spec = activeSpec(tab), ctx = ctxFor(tab);
    if (!spec) {
      SecView.emptyTab(inBox, outBox, tab);
      $("copySol").hidden = true; lastRes = null; lastTitle = "";
      if (tab.mount && mountedTab !== tab.id) { tab.mount(ctx); mountedTab = tab.id; }
      say("muted", "Tab {tab} — chưa có phép tính.", { tab: T(tab.label) });
      return;
    }
    inBox.innerHTML = `<div class="calc-list"></div><div class="calc-form"></div>`;
    SecView.chips(inBox.firstChild, tab.calcs, spec.id, pick);
    SecView.form(inBox.lastChild, spec, valsFor(spec), Dom.debounce(solveNow, 120), ctx);
    if (typeof spec.toolbar === "function" && $("tabTools")) spec.toolbar($("tabTools"), ctx);
    if (tab.mount && mountedTab !== tab.id) { tab.mount(ctx); mountedTab = tab.id; }
    solveNow();
  }

  function snapshot() {
    const tab = activeTab(), spec = activeSpec(tab), cfg = SecProfile.exportCfg();
    const out = { v: 1, tab: tab ? tab.id : "bond", calc: spec ? spec.id : null, inputs: spec ? structuredClone(valsFor(spec)) : {} };
    if (cfg) out.cfg = cfg;
    return out;
  }

  function applyShare(p, { defer = false } = {}) {
    if (!p || typeof p !== "object" || p.v !== 1 || typeof p.tab !== "string") return false;
    if (!tabs.has(p.tab)) return defer ? "defer" : false;
    if (p.calc != null && (typeof p.calc !== "string" || !calcById.has(p.calc))) return defer && typeof p.calc === "string" ? "defer" : false;
    SecLink.keepBackup(snapshot());
    state.tab = p.tab;
    if (p.calc) {
      const spec = calcById.get(p.calc);
      state.tab = spec.tab; state.calc[spec.tab] = spec.id;
      state.vals[spec.id] = SecLink.sanitizeInputs(spec, p.inputs, defaultsFor(spec));
    }
    if (p.cfg !== undefined) SecProfile.setOverride(p.cfg); else SecProfile.clearOverride();
    return true;
  }

  function loadDemo(key, { defer = false } = {}) {
    const d = demoByKey.get(key);
    if (!d) return defer ? "defer" : false;
    SecLink.keepBackup(snapshot());
    state.tab = d.tab;
    if (d.calc && calcById.has(d.calc)) {
      const spec = calcById.get(d.calc);
      state.calc[spec.tab] = spec.id;
      state.vals[spec.id] = SecLink.sanitizeInputs(spec, d.inputs, defaultsFor(spec));
    }
    if (d.cfg) SecProfile.setOverride(d.cfg); else SecProfile.clearOverride();
    return d;
  }

  function restoreBackup() {
    const b = SecLink.popBackup();
    if (!b) return;
    if (tabs.has(b.tab)) state.tab = b.tab;
    if (b.calc && b.inputs && calcById.has(b.calc)) { state.calc[b.tab] = b.calc; state.vals[b.calc] = b.inputs; }
    if (b.cfg) SecProfile.setOverride(b.cfg); else SecProfile.clearOverride();
    render();
    say("good", "✔ Đã khôi phục bản trước.");
  }

  const linkApi = {
    applyShare, loadDemo, render,
    selectTab: id => { if (!tabs.has(id)) return false; state.tab = id; return true; },
    selectCalc: id => { const s = calcById.get(id); if (!s) return false; state.tab = s.tab; state.calc[s.tab] = s.id; return true; },
    afterLoad: (cls, vi, params, showLast) => { render(); say(cls, vi, params); if (showLast) PhoneLayout.showLast(); },
  };

  function start() {
    I18n.init();
    ThemePicker.bind($("theme"), SecProfile.themeStore);
    $("share").onclick = () => SecLink.copyShare(snapshot(), say);
    $("cfgBtn").onclick = () => SecProfile.openDialog(act => {
      render(); say("good", act === "reset" ? "✔ Đã đặt lại tham số mặc định ví dụ." : "✔ Đã lưu tham số Công ty chứng khoán.");
    });
    $("undo").onclick = () => restoreBackup();
    $("calcBtn").onclick = () => solveNow();
    $("resetBtn").onclick = () => {
      const tab = activeTab(), spec = activeSpec(tab);
      if (spec) { delete state.vals[spec.id]; SecProfile.clearOverride(); render(); say("good", "✔ Đã trả về số liệu mặc định."); }
      else say("muted", "Tab {tab} — chưa có phép tính.", { tab: tab ? T(tab.label) : "" });
    };
    $("find").addEventListener("input", Dom.debounce(render, 150));
    $("copySol").onclick = async () => {
      if (!lastRes) return;
      const ok = await Dom.copy(SecView.asText(lastTitle, lastRes));
      say(ok ? "good" : "bad", ok ? "✔ Đã chép kết quả." : "Trình duyệt chặn clipboard — chưa chép được.");
    };
    $("demo").onchange = e => {
      const k = e.target.value; e.target.value = "";
      if (!k) return;
      const d = loadDemo(k);
      if (d) { render(); PhoneLayout.showLast(); say("good", "✔ Đã nạp mẫu: {name}", { name: T(d.label) }); }
      else say("bad", "✖ Không có mẫu “{key}”.", { key: k });
    };
    I18n.onChange(() => render());
    started = true;
    const intake = () => SecLink.readIncoming(linkApi).then(status => {
      if (SecLink.wasResolved()) return;
      render();
      if (status) { say(status.cls, status.vi, status.params); if (status.showLast) PhoneLayout.showLast(); }
    });
    addEventListener("hashchange", intake);
    addEventListener("load", () => SecLink.flushMissing(say));
    intake();
  }

  return {
    registerTab, setTab, start, say, snapshot, applyShare, loadDemo,
    profile: () => SecProfile.get(),
    tabs: tabList,
    state: () => ({ tab: state.tab, calc: activeSpec(activeTab())?.id || null, tabCount: tabs.size, calcCount: calcById.size, demoCount: demoByKey.size }),
  };
})();
