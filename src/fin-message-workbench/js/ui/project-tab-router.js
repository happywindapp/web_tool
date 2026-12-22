// Tool-prefixed localStorage + project tabs Bond | Carbon | CCP (?tab=), each tab keeping its own draft.
const FinStore = (() => {
  const P = "web_tool.fin-message-workbench.";
  const get = (k, d) => { try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };
  return { get, set };
})();

const FinTabs = (() => {
  const IDS = ["bond", "carbon", "ccp"], LABEL = { bond: "Bond", carbon: "Carbon", ccp: "CCP" };
  let cur = IDS[0], nav = null, onChange = () => {};

  const valid = id => IDS.includes(id);
  const label = id => LABEL[id] || id;
  const longName = id => { const p = FinCatalog.profile(id); return p ? p.name[I18n.lang === "en" ? 1 : 0] : ""; };

  function render() {
    nav.innerHTML = IDS.map(id => `<button data-tab="${id}" class="${id === cur ? "on" : ""}" aria-pressed="${id === cur}" title="${Dom.esc(longName(id))}">${label(id)}</button>`).join("");
  }

  function syncUrl() {
    try {
      const u = new URL(location.href);
      u.searchParams.set("tab", cur);
      history.replaceState(null, "", u);
    } catch { /* some browsers refuse replaceState on file:// */ }
  }

  // silent: the caller loads the tab content itself (sample, file, banner move).
  function go(id, silent = false) {
    if (!valid(id)) return false;
    cur = id;
    FinStore.set("tab", id);
    render();
    syncUrl();
    if (!silent) onChange(id);
    return true;
  }

  // null = never edited (the app shows the tab's sample); "" = cleared on purpose.
  const draft = id => { const v = FinStore.get("draft." + id, null); return typeof v === "string" ? v : null; };
  const saveDraft = (id, text) => FinStore.set("draft." + id, text);

  function init(deps) {
    nav = $("tabs");
    onChange = deps.onChange;
    const q = new URLSearchParams(location.search).get("tab"), saved = FinStore.get("tab", "");
    cur = valid(q) ? q : valid(saved) ? saved : IDS[0];
    render();
    syncUrl();
    nav.addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b && b.dataset.tab !== cur) go(b.dataset.tab); });
    return cur;
  }

  return { init, go, render, draft, saveDraft, label };
})();
