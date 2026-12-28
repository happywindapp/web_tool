// Result-pane mode bar registry & router shared by Results, Goal Seek (Phase 04), Sensitivity (Phase 05), and Batch (Phase 06).
const ResultModes = (() => {
  const modes = new Map();
  let activeId = "results";
  let lastCtx = null;
  let pendingTool = null;

  const checkEnabled = (m, ctx) => {
    if (!m || m.id === "results" || typeof m.enabled !== "function") return { ok: true, reason: "" };
    try {
      const r = m.enabled(ctx);
      if (typeof r === "boolean") return { ok: r, reason: "" };
      if (r && typeof r === "object") return { ok: Boolean(r.ok), reason: String(r.reason || "") };
      return { ok: true, reason: "" };
    } catch (e) {
      return { ok: false, reason: String(e && e.message || e) };
    }
  };

  function register(def) {
    if (!def || typeof def.id !== "string" || !def.id.trim()) throw new Error("ResultModes.register requires an id");
    const id = def.id.trim();
    const prev = modes.get(id);
    const entry = {
      id,
      label: def.label || (prev ? prev.label : id),
      title: def.title ?? (prev ? prev.title : ""),
      enabled: typeof def.enabled === "function" ? def.enabled : (prev ? prev.enabled : null),
      render: typeof def.render === "function" ? def.render : (prev ? prev.render : null),
      getShare: typeof def.getShare === "function" ? def.getShare : (prev ? prev.getShare : null),
      applyShare: typeof def.applyShare === "function" ? def.applyShare : (prev ? prev.applyShare : null),
    };
    modes.set(id, entry);
    if (lastCtx) refresh(lastCtx);
    return entry;
  }

  register({ id: "results", label: "Kết quả", title: "Xem kết quả và lời giải từng bước" });

  const list = () => [...modes.values()];
  const active = () => activeId;
  const syncVisibility = () => {
    const outBody = $("outBody");
    const modeBody = $("outModeBody");
    const isRes = activeId === "results";
    if (outBody) outBody.hidden = !isRes;
    if (modeBody) modeBody.hidden = isRes;
    for (const id of ["copySol", "pinCmp", "exportBtn"]) {
      const b = $(id);
      if (b) b.hidden = !isRes || !lastCtx || !lastCtx.res;
    }
    if ((!isRes || !lastCtx || !lastCtx.res) && typeof SecExport !== "undefined") SecExport.closeMenu();
  };

  function renderBar(ctx) {
    const bar = $("outModes");
    if (!bar) return;
    const all = list();
    bar.hidden = all.length < 2 || !ctx || !ctx.spec;
    bar.innerHTML = "";
    if (bar.hidden) return;
    for (const m of all) {
      const st = checkEnabled(m, ctx);
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.mode = m.id;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(m.id === activeId));
      b.classList.toggle("on", m.id === activeId);
      b.textContent = T(m.label);
      b.disabled = !st.ok;
      const tip = !st.ok && st.reason ? T(st.reason) : (m.title ? T(m.title) : "");
      if (tip) b.title = tip;
      b.onclick = () => set(m.id);
      bar.append(b);
    }
  }

  function renderActiveBody(ctx) {
    syncVisibility();
    const modeBody = $("outModeBody");
    if (!modeBody) return;
    if (activeId === "results") { modeBody.innerHTML = ""; return; }
    const m = modes.get(activeId);
    if (!m || typeof m.render !== "function") { modeBody.innerHTML = ""; return; }
    m.render(modeBody, ctx);
  }

  function set(id, { silent = false } = {}) {
    const next = modes.has(id) ? id : "results";
    if (lastCtx && next !== "results") {
      const st = checkEnabled(modes.get(next), lastCtx);
      if (!st.ok) {
        activeId = "results";
        renderBar(lastCtx);
        renderActiveBody(lastCtx);
        if (!silent && lastCtx.say && st.reason) lastCtx.say("muted", st.reason);
        return false;
      }
    }
    activeId = next;
    if (lastCtx) {
      renderBar(lastCtx);
      renderActiveBody(lastCtx);
    }
    return true;
  }

  function refresh(ctx) {
    lastCtx = ctx || null;
    if (!ctx || !ctx.spec) {
      activeId = "results";
      renderBar(ctx);
      syncVisibility();
      return;
    }
    if (pendingTool) {
      const pt = pendingTool;
      pendingTool = null;
      const m = pt && typeof pt.mode === "string" ? modes.get(pt.mode) : null;
      if (m && m.id !== "results" && checkEnabled(m, ctx).ok && typeof m.applyShare === "function" && m.applyShare(pt, ctx) === true) {
        activeId = m.id;
      } else {
        activeId = "results";
      }
    }
    if (activeId !== "results") {
      const m = modes.get(activeId);
      const st = checkEnabled(m, ctx);
      if (!m || !st.ok) activeId = "results";
    }
    renderBar(ctx);
    renderActiveBody(ctx);
  }

  function getShare(ctx) {
    const c = ctx || lastCtx;
    if (!c || activeId === "results") return null;
    const m = modes.get(activeId);
    if (!m || typeof m.getShare !== "function") return null;
    const tool = m.getShare(c);
    return tool && typeof tool === "object" ? tool : null;
  }

  function applyShare(tool) {
    if (!tool || typeof tool !== "object" || typeof tool.mode !== "string") {
      pendingTool = null;
      activeId = "results";
      return false;
    }
    const m = modes.get(tool.mode);
    if (!m || m.id === "results") {
      pendingTool = null;
      activeId = "results";
      return false;
    }
    pendingTool = structuredClone(tool);
    return true;
  }

  function clearPending() { pendingTool = null; }

  return { register, list, active, set, refresh, getShare, applyShare, clearPending };
})();
