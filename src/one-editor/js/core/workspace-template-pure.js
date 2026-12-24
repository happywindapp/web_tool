// Workspace templates, pure (node test): { v:1, id, name, layout, tabs:[{ view, name, lang, op?, opts? }] }. Built from allowed fields only — never the text, path, handle or a value whose name looks secret.
const WsTemplate = (() => {
  const VERSION = 1, MAX = 100, MAX_TABS = 30, SECRET = /pass|secret|token|key|auth|cookie|credential|pwd|salt/i;
  const text = (s, n) => typeof s === "string" ? s.replace(/[\p{Cc}\\/:*?"<>|\s]+/gu, " ").trim().slice(0, n) : "";

  // Options a template may carry: short plain values, nothing that sounds like a secret, no lists or objects.
  function options(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    return Object.fromEntries(Object.entries(o).filter(([k, v]) => /^[\w-]{1,40}$/.test(k) && !SECRET.test(k) && (typeof v === "boolean" || Number.isFinite(v) || (typeof v === "string" && v.length <= 200))).slice(0, 30));
  }

  // env: { layouts: ids, langs: ids }. → a clean template; throws .code "version" | "format".
  function clean(t, env) {
    const fail = code => Object.assign(new Error(code), { code });
    if (!t || typeof t !== "object" || !Array.isArray(t.tabs)) throw fail("format");
    if (t.v !== VERSION) throw fail("version");
    const name = text(t.name, 80), layout = env.layouts.includes(t.layout) ? t.layout : "2c";
    const tabs = t.tabs.filter(x => x && typeof x === "object").slice(0, MAX_TABS).map((x, i) => {
      const op = typeof x.op === "string" && /^[a-z0-9-]{1,40}$/.test(x.op) ? x.op : "", opts = op ? options(x.opts) : {};
      return { view: Number.isInteger(x.view) && x.view >= 0 && x.view < 4 ? x.view : 0, name: text(x.name, 120) || "tab-" + (i + 1), lang: env.langs.includes(x.lang) ? x.lang : "", ...(op ? { op } : {}), ...(Object.keys(opts).length ? { opts } : {}) };
    });
    if (!name || !tabs.length) throw fail("format");
    return { v: VERSION, id: typeof t.id === "string" && /^[\w-]{1,40}$/.test(t.id) ? t.id : "", name, layout, tabs };
  }

  // Stored list → { list: usable ones, other: entries kept as they are (newer version, damaged) with a reason }.
  function read(stored, env) {
    const list = [], other = [];
    for (const raw of Array.isArray(stored) ? stored.slice(0, MAX * 2) : []) {
      try { list.push(clean(raw, env)); } catch (e) { other.push({ raw, name: text(raw?.name, 80) || "?", why: e.code || "format" }); }
    }
    return { list, other };
  }

  // "Log" → "Log (2)" when taken (case does not matter).
  function freeName(name, taken) {
    const has = new Set(taken.map(n => n.toLowerCase()));
    if (!has.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!has.has((name + " (" + i + ")").toLowerCase())) return name + " (" + i + ")";
  }

  const nameOf = s => text(s, 120);
  // Tab names for opening: a taken one gets " (2)" before its extension, and options that point at a tab of the set follow it.
  function place(tabs, taken) {
    const used = [...taken], to = new Map(), names = tabs.map(x => {
      const dot = x.name.lastIndexOf("."), stem = dot > 0 ? x.name.slice(0, dot) : x.name, ext = dot > 0 ? x.name.slice(dot) : "";
      let name = x.name;
      for (let i = 2; used.some(n => n.toLowerCase() === name.toLowerCase()); i++) name = stem + " (" + i + ")" + ext;
      used.push(name);
      if (!to.has(x.name)) to.set(x.name, name);
      return name;
    });
    return tabs.map((x, i) => ({ ...x, name: names[i], ...(x.opts && { opts: Object.fromEntries(Object.entries(x.opts).map(([k, v]) => [k, to.get(v) ?? v])) }) }));
  }

  return { nameOf, place, VERSION, MAX, clean, read, options, freeName };
})();
