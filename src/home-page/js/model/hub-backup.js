// Pure: one backup file for every tool. Values stay the exact strings found in localStorage; they are never parsed here.
// { app: "web_tool.hub", version: 1, exportedAt, origin, tools: { <group>: { <key>: "<string>" } }, oneEditor? }
const HubBackup = (() => {
  const APP = "web_tool.hub", VERSION = 1, STUDY = "web_tool.study", MAX_BYTES = 200 * 1024 * 1024, MAX_KEY = 300;
  const fail = code => Object.assign(new Error(code), { code });
  const isBackup = head => /^\ufeff?\s*\{\s*"app"\s*:\s*"(?:web_tool\.(?:hub|study)|one-editor-(?:profile|library))"/.test(head);
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const PREFIXES = STORAGE_GROUPS.flatMap(g => g.prefixes.map(p => [p, g])).sort((a, b) => b[0].length - a[0].length);

  // → the group a key belongs to, or null for a key of something else (or a cache).
  function groupOf(key) {
    const g = PREFIXES.find(([p]) => key.startsWith(p))?.[1];
    return !g || g.skip?.test(key) ? null : g;
  }

  // Storage-like → { group: { key: string } }; One Editor's own keys go through its profile file instead.
  function collect(store) {
    const out = {};
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i), g = groupOf(k), v = g && !g.idb ? store.getItem(k) : null;
      if (v !== null) (out[g.id] ??= {})[k] = v;
    }
    return out;
  }

  const build = ({ tools, oneEditor, origin = "", now = new Date() }) => ({ app: APP, version: VERSION, exportedAt: now.toISOString(), origin, tools, ...(oneEditor ? { oneEditor } : {}) });
  const size = items => Object.entries(items).reduce((n, [k, v]) => n + k.length + v.length, 0);

  // Untrusted text → { exportedAt, tools, oneEditor, ignored }; keys are grouped again here, the file's own grouping is not trusted. Throws .code "big" | "json" | "format" | "newer" | "profile" | "empty".
  function parse(text) {
    if (text.length > MAX_BYTES) throw fail("big");
    let o;
    try { o = JSON.parse(TextUtil.stripBom(text)); } catch { throw fail("json"); }
    if (o?.app === "one-editor-profile" || o?.app === "one-editor-library") throw fail("profile");
    if (o?.app !== APP && o?.app !== STUDY) throw fail("format");
    if (!Number.isInteger(o.version) || o.version < 1) throw fail("format");
    if (o.version > VERSION) throw fail("newer");
    const sources = o.app === STUDY ? [o.data] : isObj(o.tools) ? Object.values(o.tools) : [];
    const tools = {};
    let ignored = 0;
    for (const [k, v] of sources.filter(isObj).flatMap(Object.entries)) {
      const g = groupOf(k);
      if (!g || g.idb || typeof v !== "string" || k.length > MAX_KEY || (o.app === STUDY && g.id !== "study")) { ignored++; continue; }
      (tools[g.id] ??= {})[k] = v;
    }
    const oneEditor = isObj(o.oneEditor) && o.oneEditor.app === "one-editor-profile" ? o.oneEditor : null;
    if (!Object.keys(tools).length && !oneEditor) throw fail("empty");
    return { exportedAt: typeof o.exportedAt === "string" ? o.exportedAt.slice(0, 40) : "", tools, oneEditor, ignored };
  }

  // Items of one group against this browser → { fresh, same, diff } counts.
  function compare(items, store) {
    const out = { fresh: 0, same: 0, diff: 0 };
    for (const [k, v] of Object.entries(items)) { const now = store.getItem(k); out[now === null ? "fresh" : now === v ? "same" : "diff"]++; }
    return out;
  }

  // Frees every key before writing any, else an old large value may not fit beside a new large one. Values another tab left no room for come with .code "partial" in .lost.
  function putBack(changes, store) {
    const lost = {};
    for (const c of changes) store.removeItem(c.key);
    for (const c of changes) if (c.old !== null) try { store.setItem(c.key, c.old); } catch { lost[c.key] = c.old; }
    if (Object.keys(lost).length) throw Object.assign(fail("partial"), { lost });
  }

  // Writes all or nothing → [{ key, old, now }] for undo; a full storage puts everything back and throws .code "full".
  function apply(items, overwrite, store) {
    const done = [];
    for (const [key, now] of Object.entries(items)) {
      const old = store.getItem(key);
      if (old === now || (old !== null && !overwrite)) continue;
      try { store.setItem(key, now); done.push({ key, old, now }); }
      catch (e) { putBack(done, store); throw Object.assign(fail("full"), { cause: e }); }
    }
    return done;
  }

  // Keys changed by a tool since the import keep their newer value → number of keys left alone.
  function undo(changes, store) {
    const mine = changes.filter(c => store.getItem(c.key) === c.now);
    putBack(mine, store);
    return changes.length - mine.length;
  }

  // Values that could not be put back → a backup file the user can import again.
  const rescue = (lost, origin) => build({ tools: Object.entries(lost).reduce((o, [k, v]) => { (o[groupOf(k).id] ??= {})[k] = v; return o; }, {}), origin });

  return { APP, VERSION, MAX_BYTES, isBackup, rescue, groupOf, collect, build, size, parse, compare, apply, undo };
})();
