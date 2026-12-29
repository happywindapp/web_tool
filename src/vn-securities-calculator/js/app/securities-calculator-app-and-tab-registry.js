// App shell & tab registry: registerTab({ id, icon, label, summary, calcs, demos, mount, unmount }), tab router, live calculation, VI/EN & theme wiring.
const SecApp = (() => {
  const tabs = new Map(), calcById = new Map(), demoByKey = new Map();
  const state = { tab: null, calc: {}, vals: {} };
  let started = false, mountedTab = null, lastRes = null, lastTitle = "", loadedFromUrl = false;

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

  function openCalc(id) {
    const spec = calcById.get(id);
    if (!spec) return false;
    pick(spec);
    return true;
  }

  const setOutBtnsHidden = hide => {
    for (const id of ["copySol", "pinCmp", "exportBtn"]) {
      const b = $(id);
      if (b) b.hidden = hide;
    }
    if (hide && typeof SecExport !== "undefined") SecExport.closeMenu();
  };

  function applyInput(key, value) {
    const tab = activeTab(), spec = activeSpec(tab);
    if (!spec || typeof key !== "string" || typeof value !== "number" || !Number.isFinite(value)) return false;
    SecLink.keepBackup(snapshot());
    valsFor(spec)[key] = value;
    render();
    const field = (spec.fields || []).find(f => f.k === key);
    const valStr = typeof CalcRunner !== "undefined" ? CalcRunner.fmtInput(field, value) : Num.fmt(value, 6);
    say("good", "✔ Đã áp dụng {k} = {v}.", { k: T(field ? field.label : key), v: valStr });
    return true;
  }

  function solveNow({ saveDraft = false } = {}) {
    const tab = activeTab(), spec = activeSpec(tab);
    if (!tab || !spec) {
      lastRes = null; lastTitle = ""; setOutBtnsHidden(true);
      if (typeof ResultModes !== "undefined") ResultModes.refresh(null);
      return;
    }
    const ctx = ctxFor(tab), vals = valsFor(spec);
    const res = typeof CalcRunner !== "undefined"
      ? CalcRunner.run(spec, vals, ctx)
      : (() => {
        try {
          return typeof spec.run === "function"
            ? spec.run(vals, ctx)
            : Calc.run({ ...spec, solve: (v, S) => spec.solve(v, S, ctx) }, vals);
        } catch (e) { return { results: [], steps: [], formula: [], errors: [e.message], thrown: true }; }
      })();
    if (res.thrown) {
      console.error(res.errors[0]); $("outBody").textContent = ""; lastRes = null; setOutBtnsHidden(true);
      if (typeof ResultModes !== "undefined") ResultModes.refresh(null);
      say("bad", "Lỗi khi tính: {m}", { m: res.errors[0] });
      return;
    }
    try {
      SecView.solution($("outBody"), res, spec, ctx);
      if (typeof SecTools !== "undefined" && SecTools.getPin()) {
        SecTools.renderCompare(
          $("outBody"), snapshot(), spec.title, res,
          pinSnap => { if (applyShare(pinSnap)) { render(); say("good", "✔ Đã nạp lại kịch bản A."); } },
          () => solveNow(), spec.fields
        );
      }
      lastRes = res; lastTitle = spec.title; setOutBtnsHidden(false);
      if (typeof ResultModes !== "undefined") {
        ResultModes.refresh({ ...ctx, spec, vals, res, say, applyInput, refresh: () => solveNow() });
      }
      if (saveDraft && typeof SecTools !== "undefined" && !spec.noDraft) SecTools.saveDraft(snapshot());
      say(res.errors.length ? "bad" : "good", res.errors.length ? "Kiểm tra lại dữ liệu đầu vào." : "✔ Đã tính — {n} bước.", { n: (res.steps || []).length });
    } catch (e) {
      console.error(e); $("outBody").textContent = ""; lastRes = null; setOutBtnsHidden(true);
      if (typeof ResultModes !== "undefined") ResultModes.refresh(null);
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
      setOutBtnsHidden(true); lastRes = null; lastTitle = "";
      if (typeof ResultModes !== "undefined") ResultModes.refresh(null);
      if (tab.mount && mountedTab !== tab.id) { tab.mount(ctx); mountedTab = tab.id; }
      say("muted", "Tab {tab} — chưa có phép tính.", { tab: T(tab.label) });
      return;
    }
    inBox.innerHTML = `<div class="calc-list"></div><div class="calc-form"></div>`;
    SecView.chips(inBox.firstChild, tab.calcs, spec.id, pick);
    SecView.form(inBox.lastChild, spec, valsFor(spec), Dom.debounce(() => solveNow({ saveDraft: true }), 120), ctx);
    if (typeof spec.toolbar === "function" && $("tabTools")) spec.toolbar($("tabTools"), ctx);
    if (tab.mount && mountedTab !== tab.id) { tab.mount(ctx); mountedTab = tab.id; }
    solveNow();
  }

  function snapshot() {
    const tab = activeTab(), spec = activeSpec(tab), cfg = SecProfile.exportCfg();
    const out = { v: 1, tab: tab ? tab.id : "bond", calc: spec ? spec.id : null, inputs: spec ? structuredClone(valsFor(spec)) : {} };
    if (cfg) out.cfg = cfg;
    if (typeof ResultModes !== "undefined" && spec) {
      const tool = ResultModes.getShare({ ...ctxFor(tab), spec, vals: valsFor(spec), res: lastRes });
      if (tool) out.tool = tool;
    }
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
    if (typeof ResultModes !== "undefined") ResultModes.applyShare(p.tool);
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
    if (typeof ResultModes !== "undefined") ResultModes.applyShare(null);
    return d;
  }

  function restoreBackup() {
    const b = SecLink.popBackup();
    if (!b) return;
    if (tabs.has(b.tab)) state.tab = b.tab;
    if (b.calc && b.inputs && calcById.has(b.calc)) { state.calc[b.tab] = b.calc; state.vals[b.calc] = b.inputs; }
    if (b.cfg) SecProfile.setOverride(b.cfg); else SecProfile.clearOverride();
    if (typeof ResultModes !== "undefined") ResultModes.applyShare(b.tool);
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
    $("share").onclick = () => {
      const spec = activeSpec(activeTab());
      if (spec && spec.shareWarn && !confirm(T(spec.shareWarn))) return;
      SecLink.copyShare(snapshot(), say);
    };
    $("cfgBtn").onclick = () => SecProfile.openDialog(act => {
      render();
      if (act === "session") say("bad", "Không lưu được vào trình duyệt (bộ nhớ đầy hoặc bị chặn). Tham số chỉ áp dụng trong phiên này.");
      else say("good", act === "reset" ? "✔ Đã đặt lại tham số mặc định ví dụ." : "✔ Đã lưu tham số Công ty chứng khoán.");
    });
    $("undo").onclick = () => restoreBackup();
    $("calcBtn").onclick = () => solveNow();
    $("resetBtn").onclick = () => {
      const tab = activeTab(), spec = activeSpec(tab);
      if (spec) {
        delete state.vals[spec.id]; SecProfile.clearOverride();
        if (typeof SecTools !== "undefined") SecTools.clearDraft();
        render(); say("good", "✔ Đã trả về số liệu mặc định.");
      } else say("muted", "Tab {tab} — chưa có phép tính.", { tab: tab ? T(tab.label) : "" });
    };
    if ($("calBtn") && typeof SecUtil !== "undefined") $("calBtn").onclick = () => SecUtil.openCalendarDialog();
    if ($("batchBtn") && typeof SecUtil !== "undefined") $("batchBtn").onclick = () => SecUtil.openBatchDialog(SecProfile.get(), say);
    if ($("savedBtn") && typeof SecTools !== "undefined") {
      $("savedBtn").onclick = () => SecTools.openSavedDialog({
        getSnapshot: snapshot,
        getTitle: () => lastTitle,
        onLoad: (snap, name) => { if (applyShare(snap)) { render(); PhoneLayout.showLast(); say("good", "✔ Đã mở kịch bản “{name}”.", { name }); } },
        say,
      });
    }
    if ($("pinCmp") && typeof SecTools !== "undefined") {
      $("pinCmp").onclick = () => {
        if (!lastRes) return;
        SecTools.pin(snapshot(), lastTitle, lastRes);
        solveNow();
        say("good", "✔ Đã ghim kịch bản A — sửa thông số để xem chênh lệch A vs B.");
      };
    }
    if ($("exportBtn") && typeof SecExport !== "undefined") {
      $("exportBtn").onclick = () => {
        const tab = activeTab(), spec = activeSpec(tab);
        if (!spec || !lastRes) return;
        const ctx = ctxFor(tab), vals = valsFor(spec);
        const actions = [];
        if (typeof SecUtil !== "undefined") {
          actions.push({
            label: "📊 Chép bảng Excel (TSV)",
            title: "Chép kết quả và bảng dưới dạng TSV để dán thẳng vào Excel",
            run: async () => {
              const ok = await Dom.copy(SecUtil.buildTsv(lastTitle, lastRes, $("outBody")));
              say(ok ? "good" : "bad", ok ? "✔ Đã chép bảng dạng Excel (TSV)." : "Trình duyệt chặn clipboard — chưa chép được.");
            },
          });
        }
        if (SecExport.excelItems(spec, vals, lastRes, ctx).length) {
          actions.push({
            label: "𝑓x Công thức Excel…",
            title: "Xem và chép công thức Excel tương đương (có ca đối chiếu chuẩn)",
            run: () => SecExport.openExcelDialog(spec, vals, lastRes, ctx),
          });
        }
        actions.push({
          label: "🧪 Chép ca kiểm thử (JSON)",
          title: "Chép dữ liệu đầu vào, tham số và kết quả chưa làm tròn dạng JSON",
          run: async () => {
            const json = JSON.stringify(SecExport.buildTestCase(spec, vals, lastRes, ctx.profile), null, 2);
            const ok = await Dom.copy(json);
            say(ok ? "good" : "bad", ok ? "✔ Đã chép ca kiểm thử JSON." : "Trình duyệt chặn clipboard — chưa chép được.");
          },
        });
        if (typeof SecIcs !== "undefined" && typeof spec.icsEvents === "function") {
          const evs = spec.icsEvents(vals, lastRes);
          if (evs && evs.length) {
            actions.push({
              label: "📅 Tải lịch .ics",
              title: "Tải sự kiện ngày ĐKCC, trả lãi và đáo hạn dạng .ics",
              run: () => SecIcs.download(`${spec.id}.ics`, evs),
            });
          }
        }
        if (typeof SecUtil !== "undefined") {
          actions.push({
            label: "🖨 In / Lưu PDF",
            title: "In hoặc lưu PDF phiếu tính hiện tại",
            run: () => SecUtil.printSheet(),
          });
        }
        SecExport.toggleMenu($("exportBtn"), actions);
      };
    }
    document.addEventListener("keydown", e => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault(); $("find")?.focus();
      } else if (e.key === "Escape" && document.activeElement === $("find") && $("find").value) {
        $("find").value = ""; render();
      }
    });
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
      if (SecLink.wasResolved()) { loadedFromUrl = true; return; }
      if (status) loadedFromUrl = true;
      if (!loadedFromUrl && typeof SecTools !== "undefined") {
        const draft = SecTools.readDraft();
        if (draft) applyShare(draft, { defer: true });
      }
      render();
      if (status) { say(status.cls, status.vi, status.params); if (status.showLast) PhoneLayout.showLast(); }
    });
    addEventListener("hashchange", intake);
    addEventListener("load", () => {
      SecLink.flushMissing(say);
      if (!loadedFromUrl && typeof SecTools !== "undefined") {
        const draft = SecTools.readDraft();
        if (draft && applyShare(draft) === true) render();
      }
    });
    intake();
  }

  return {
    registerTab, setTab, openCalc, start, say, snapshot, applyShare, loadDemo,
    profile: () => SecProfile.get(),
    tabs: tabList,
    state: () => ({ tab: state.tab, calc: activeSpec(activeTab())?.id || null, tabCount: tabs.size, calcCount: calcById.size, demoCount: demoByKey.size }),
  };
})();
