// Every command once — id, Vietnamese label (shown through T), shortcuts, run, optional when() — shared by the keyboard, Command Palette and the ⌘ button on touch.
const Commands = (() => {
  const list = [], byKey = new Map(), ran = [], prefixes = new Set(), changed = [];
  let chord = "", chordAt = 0, over = {};

  const index = c => c.keys.forEach(k => { byKey.set(k, c); if (k.includes(" ")) prefixes.add(k.split(" ")[0]); });
  // User shortcuts (KeyBindings overrides) on top of each command's defaults.
  function reindex() {
    const eff = KeyBindings.effective(defaults(), over);
    byKey.clear();
    prefixes.clear();
    list.forEach(c => { c.keys = eff[c.id] || []; index(c); });
    changed.forEach(f => f());
  }

  function add(id, label, keys, run, when) {
    const def = keys ? [].concat(keys) : [];
    const cmd = { id, label, def, keys: def, run, when };
    list.push(cmd);
    if (Object.keys(over).length) reindex(); else index(cmd);
  }

  function remove(id) { const at = list.findIndex(c => c.id === id); if (at >= 0) { list.splice(at, 1); reindex(); } }

  const defaults = () => Object.fromEntries(list.map(c => [c.id, c.def]));
  const setOverrides = o => { over = o; reindex(); };

  const usable = c => !c.when || c.when();
  const all = () => list.filter(usable);
  const exec = c => { ran.forEach(f => f(c.id)); c.run(); };
  const run = id => { const c = list.find(x => x.id === id); if (c && usable(c)) exec(c); };

  // "Ctrl+Alt+Shift+<key>": letters and digits by physical key (layout / Shift independent), other keys by e.key (" " ⇒ Space).
  function keyOf(e) {
    const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key === " " ? "Space" : e.key;
    return (e.ctrlKey || e.metaKey ? "Ctrl+" : "") + (e.altKey ? "Alt+" : "") + (e.shiftKey ? "Shift+" : "") + k;
  }

  // AltGr arrives as Ctrl+Alt: a letter / digit key that types another character (German AltGr+Q = "@") is left to the editor; a letter of another script (Cyrillic) still runs the command unless AltGraph is reported.
  const altGrChar = e => e.ctrlKey && e.altKey && !e.metaKey && e.key.length === 1 && /^(?:Key[A-Z]|Digit\d)$/.test(e.code)
    && e.key.toLowerCase() !== e.code.slice(-1).toLowerCase() && (e.getModifierState?.("AltGraph") === true || (!e.shiftKey && !/\p{L}/u.test(e.key)));

  // A chord ("Ctrl+k v"): the first key is swallowed and waits 1.5 s for the next; a second key that is no chord acts on its own.
  function onKey(e) {
    if (/^(?:Control|Shift|Alt|Meta)$/.test(e.key)) return;
    if (altGrChar(e)) return;
    const k = keyOf(e), first = Date.now() - chordAt < 1500 ? chord : "", inDialog = e.target.closest && e.target.closest("dialog");
    if (e.target.closest?.(".pv-md[contenteditable='true']") && (k === "Ctrl+b" || k === "Ctrl+i" || k === "Ctrl+u")) return;
    chord = "";
    if (!first && prefixes.has(k) && !inDialog) { chord = k; chordAt = Date.now(); e.preventDefault(); e.stopPropagation(); return; }
    const c = (first && byKey.get(first + " " + k)) || byKey.get(k);
    if (!c || !usable(c) || (inDialog && c.id !== "palette")) return;
    e.preventDefault();
    e.stopPropagation();
    exec(c);
  }

  const ARROWS = { Up: "↑", Down: "↓", Left: "←", Right: "→" };
  const pretty = k => k.replace(/(^|[+ ])([a-z])(?= |$)/g, (m, p, l) => p + l.toUpperCase()).replace(/Arrow(Up|Down|Left|Right)/g, (m, d) => ARROWS[d]);
  const keyLabel = c => c.keys[0] ? pretty(c.keys[0]) : "";
  const find = id => list.find(x => x.id === id);
  const keysOf = id => find(id)?.keys.map(pretty) || [];
  const bound = e => byKey.has(keyOf(e)) || prefixes.has(keyOf(e));
  return { add, remove, all, run, onKey, keyOf, keyLabel, keysOf, find, bound, pretty, list: () => [...list], defaults, overrides: () => over, setOverrides,
    onRun: f => ran.push(f), onKeysChange: f => changed.push(f) };
})();
