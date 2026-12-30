// Home page choices in localStorage["web_tool.home"]; read again before every write so two open tabs do not undo each other.
const HomeState = (() => {
  const KEY = "web_tool.home", MAX_PIN_OPS = 8, MAX_RECENT_OPS = 6, MAX_OP_KEY = 240;

  const validOpKey = k => typeof k === "string" && k.length > 2 && k.length <= MAX_OP_KEY && k.split("|").length >= 3;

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
    if (Array.isArray(o.pinOps)) {
      const pinOps = [...new Set(o.pinOps.filter(validOpKey))].slice(0, MAX_PIN_OPS);
      if (pinOps.length) out.pinOps = pinOps;
    }
    if (Array.isArray(o.recentOps)) {
      const seenOp = new Set(), recentOps = [];
      for (const item of o.recentOps) {
        if (!Array.isArray(item) || !validOpKey(item[0]) || !Number.isFinite(item[1]) || seenOp.has(item[0])) continue;
        seenOp.add(item[0]);
        recentOps.push([item[0], item[1]]);
      }
      recentOps.sort((a, b) => b[1] - a[1]);
      if (recentOps.length) out.recentOps = recentOps.slice(0, MAX_RECENT_OPS);
    }
    if (Number.isFinite(o.backupAt) && o.backupAt > 0) out.backupAt = o.backupAt;
    if (Number.isFinite(o.backupSnooze) && o.backupSnooze > 0) out.backupSnooze = o.backupSnooze;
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
      const next = clean(s, ids);
      memory = next;
      try { store().setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: the choice lasts until reload */ }
      return next;
    };
    return { read, update };
  }

  return { KEY, MAX_PIN_OPS, MAX_RECENT_OPS, clean, create };
})();
