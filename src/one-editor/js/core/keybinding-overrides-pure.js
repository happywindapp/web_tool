// Shortcut overrides (pure, node test): { commandId: ["Ctrl+k v", …] } replace a command's default keys; the Command Palette keys can never be lost; a clash counts chord prefixes too.
const KeyBindings = (() => {
  const LOCKED = { palette: ["Ctrl+Shift+p", "F1"] };
  const LOCKED_KEYS = Object.values(LOCKED).flat();
  const BAD = new Set(["__proto__", "constructor", "prototype"]);
  const STEP = /^((?:ctrl\+)?(?:alt\+)?(?:shift\+)?)([^\s+]{1,24}|\+)$/i;
  const MODS = m => (/ctrl/i.test(m) ? "Ctrl+" : "") + (/alt/i.test(m) ? "Alt+" : "") + (/shift/i.test(m) ? "Shift+" : "");
  const MAX_IDS = 2000, MAX_KEYS = 8;

  // One or two steps in Commands.keyOf form ("Ctrl+Shift+p", "Ctrl+k Shift+Enter"); a lone letter is lower case; anything else ⇒ null.
  function norm(k) {
    if (typeof k !== "string" || k.length > 60) return null;
    const steps = k.trim().split(/\s+/);
    if (!steps[0] || steps.length > 2) return null;
    const out = steps.map(s => { const m = STEP.exec(s); return m ? MODS(m[1]) + (/^[A-Za-z]$/.test(m[2]) ? m[2].toLowerCase() : m[2]) : null; });
    return out.includes(null) ? null : out.join(" ");
  }

  const isChord = k => k.includes(" ");
  // A first step must not be a typing key (it would fire on every keystroke): Ctrl / Alt, or a function key.
  const goodStart = k => /^(?:Ctrl\+|Alt\+)/.test(k) || /^(?:Shift\+)?F\d{1,2}$/.test(k);
  const head = k => k.split(" ")[0];
  // Same key, or one is the first step of the other's chord (the prefix would swallow the single key).
  const clash = (a, b) => a === b || (isChord(a) && !isChord(b) && head(a) === b) || (isChord(b) && !isChord(a) && head(b) === a);
  const uniq = list => [...new Set(list)];
  const sameKeys = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);

  // Overrides from IndexedDB / a profile file: ids kept as is, keys normalised; an entry whose keys are all invalid is dropped (an empty list stays: "no key").
  function clean(o) {
    const out = {};
    if (!o || typeof o !== "object" || Array.isArray(o)) return out;
    for (const [id, v] of Object.entries(o).slice(0, MAX_IDS)) {
      if (!id || BAD.has(id) || id.length > 80) continue;
      const raw = [].concat(v).filter(x => typeof x === "string"), keys = uniq(raw.map(norm).filter(k => k && goodStart(head(k)))).slice(0, MAX_KEYS);
      if (keys.length || !raw.length) out[id] = keys;
    }
    return out;
  }

  // defs: { id: keys } → { id: keys }: an override replaces the defaults; a key set by the user leaves the default of another command; locked keys stay with their command only.
  // Overrides that clash with each other (an imported profile, a hand-edited store): the first keeps the key, so the table always shows what really runs.
  function effective(defs, over) {
    const ids = Object.keys(defs), mine = id => Object.hasOwn(over, id), claimed = [], out = {};
    const free = (id, k) => !LOCKED_KEYS.some(l => clash(k, l) && !LOCKED[id]?.includes(k)) && !claimed.some(c => clash(c, k));
    for (const id of ids.filter(mine)) {
      const keys = uniq(over[id]).filter(k => LOCKED[id]?.includes(k) || free(id, k));
      claimed.push(...keys);
      out[id] = keys;
    }
    for (const id of ids) {
      const keys = mine(id) ? out[id] : defs[id].filter(k => free(id, k) || LOCKED[id]?.includes(k));
      out[id] = LOCKED[id] ? uniq([...LOCKED[id], ...keys]) : uniq(keys);
    }
    return out;
  }

  // Where key would clash in the effective map: [{ id, key }] of other commands (and of id itself for a prefix clash).
  const conflicts = (map, id, key) => Object.entries(map).flatMap(([other, keys]) => keys.filter(k => clash(k, key) && !(other === id && k === key)).map(k => ({ id: other, key: k })));
  const lockedClash = (id, key) => LOCKED_KEYS.some(l => clash(key, l) && !LOCKED[id]?.includes(l));

  // A command's keys back to the defaults ⇒ no override entry.
  function put(over, defs, id, keys) {
    const out = { ...over };
    if (sameKeys(keys, defs[id] || [])) delete out[id]; else out[id] = keys;
    return out;
  }

  // Bind key to id ("replace" all its keys or "add" one more); clashing keys are taken off the other commands. → { over, removed } or { error: "locked" | "bad" }.
  function bind(defs, over, id, key, mode = "replace") {
    key = norm(key);
    if (!key || !goodStart(head(key)) || !Object.hasOwn(defs, id)) return { error: "bad" };
    if (lockedClash(id, key)) return { error: "locked" };
    const map = effective(defs, over), removed = conflicts(map, id, key);
    let out = over;
    for (const [other, keys] of Object.entries(map)) {
      const gone = removed.filter(r => r.id === other).map(r => r.key);
      if (gone.length && other !== id) out = put(out, defs, other, keys.filter(k => !gone.includes(k)));
    }
    const mine = (mode === "add" ? map[id].filter(k => !removed.some(r => r.id === id && r.key === k)) : []).filter(k => !LOCKED[id]?.includes(k));
    out = put(out, defs, id, uniq([...mine, key].filter(k => !LOCKED[id]?.includes(k) || k === key)).slice(-MAX_KEYS));
    return { over: out, removed };
  }

  // Take one key off a command (locked keys cannot be taken off).
  function unbind(defs, over, id, key) {
    if (LOCKED[id]?.includes(key) || !Object.hasOwn(defs, id)) return over;
    return put(over, defs, id, effective(defs, over)[id].filter(k => k !== key && !LOCKED[id]?.includes(k)));
  }

  const reset = (over, id) => { const out = { ...over }; delete out[id]; return out; };

  return { LOCKED, norm, goodStart, clash, clean, effective, conflicts, lockedClash, bind, unbind, reset };
})();
