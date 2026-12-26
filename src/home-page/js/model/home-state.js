// Home page choices in localStorage["web_tool.home"]; read again before every write so two open tabs do not undo each other.
const HomeState = (() => {
  const KEY = "web_tool.home";

  function clean(raw, ids) {
    const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}, known = new Set(ids);
    const seen = o.seen && typeof o.seen === "object" ? o.seen : {};
    const out = {
      pins: Array.isArray(o.pins) ? [...new Set(o.pins)].filter(id => known.has(id)) : [],
      seen: Object.fromEntries(Object.entries(seen).filter(([id, t]) => known.has(id) && Number.isFinite(t))),
    };
    if (o.view === "compact" || o.view === "full") out.view = o.view;
    if (typeof o.facts === "boolean") out.facts = o.facts;
    if (o.today === false) out.today = false;
    return out;
  }

  function create(ids, store = () => localStorage) {
    let memory = null;
    const read = () => {
      try { return clean(JSON.parse(store().getItem(KEY) || "{}"), ids); } catch { return clean(memory, ids); }
    };
    const update = fn => {
      const s = read();
      fn(s);
      memory = s;
      try { store().setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked: the choice lasts until reload */ }
      return s;
    };
    return { read, update };
  }

  return { KEY, clean, create };
})();
