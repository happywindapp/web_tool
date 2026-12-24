// [[Note name]] links, pure (node test): name → key, names used in a text, front matter (aliases / tags), key → note ID kept per note ("refs"), and the ID remap of a profile import.
const NoteRefs = (() => {
  const MAX = 500, BAD = new Set(["__proto__", "constructor", "prototype"]);
  const LINK = /\[\[([^[\]|#\\\n]{1,200})(?:#[^[\]|\n]{0,200})?(?:\\?\|[^[\]\n]{0,300})?\]\]/g;
  const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);
  const key = name => String(name ?? "").normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ").replace(/\.(?:md|markdown|txt)$/, "");
  // Links inside code count too: an extra remembered ID is harmless, a missed one would break a link.
  function names(text) { const out = new Set(); for (const m of String(text).matchAll(LINK)) { const k = key(m[1]); if (k && !BAD.has(k)) out.add(k); } return out; }

  // refs from storage / a profile file → { key: id }.
  function clean(o) {
    const out = {};
    if (o && typeof o === "object" && !Array.isArray(o)) for (const [k, v] of Object.entries(o).slice(0, MAX)) if (k && k.length <= 200 && !BAD.has(k) && typeof v === "string" && v) out[k] = v.slice(0, 80);
    return Object.keys(out).length ? out : null;
  }

  // Leading "---" block with aliases / tags ("a, b", "[a, b]" or "- a" lines); lines = its height, 0 = none.
  function front(text) {
    const none = { lines: 0, aliases: [], tags: [] }, t = String(text).slice(0, 8000);
    if (!/^---[ \t]*\r?\n/.test(t)) return none;
    const L = t.split(/\r?\n/), end = L.findIndex((s, i) => i > 0 && /^---[ \t]*$/.test(s));
    if (end < 2 || end > 60 || !L.slice(1, end).some(s => /^[\w-]+[ \t]*:/.test(s))) return none;
    const out = { lines: end + 1, aliases: [], tags: [] }, trim = s => s.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
    let into = null;
    for (const s of L.slice(1, end)) {
      const m = /^([\w-]+)[ \t]*:(.*)$/.exec(s), li = /^[ \t]*-[ \t]+(.+)$/.exec(s);
      if (m) {
        into = { alias: out.aliases, aliases: out.aliases, tag: out.tags, tags: out.tags }[m[1].toLowerCase()] || null;
        if (into) into.push(...m[2].trim().replace(/^\[(.*)\]$/, "$1").split(",").map(trim).filter(Boolean));
      } else if (li && into) into.push(trim(li[1]));
    }
    out.aliases = out.aliases.slice(0, 50); out.tags = out.tags.map(x => x.replace(/^#/, "").toLowerCase()).filter(x => /^[\p{L}\p{N}_/-]+$/u.test(x)).slice(0, 50);
    return out;
  }

  // → { id } | { gone: id } (it was linked, the note was deleted) | { many: ids } | { none: true }. byName / byAlias: key → ids; a name wins over an alias.
  function resolve(refs, k, has, byName, byAlias) {
    const id = own(refs, k);
    if (id) return has(id) ? { id } : { gone: id };
    const a = byName(k), list = a.length ? a : byAlias(k);
    return list.length === 1 ? { id: list[0] } : list.length ? { many: list } : { none: true };
  }

  // Profile merge: links of the imported notes keep pointing at the notes they came with (ids: old → new ID), links of the current notes at the ones they reached before. → { notes, changed: current notes to write again }.
  function imported(inc, out, cur, ids) {
    const at = id => ids.get(id) || id, group = list => { const m = new Map(); for (const n of list) { const k = key(n.name); m.set(k, [...(m.get(k) || []), n.id]); } return m; };
    // The one note a name reaches: by name, else by alias.
    const ownerIn = list => { const by = group(list), al = new Map(); for (const n of list) if (!n.sealed) for (const a of front(n.text).aliases) { const k = key(a); al.set(k, [...new Set([...(al.get(k) || []), n.id])]); } return k => { const l = by.get(k) || al.get(k) || []; return l.length === 1 ? l[0] : undefined; }; };
    const incOne = ownerIn(inc), curOne = ownerIn(cur), incIds = new Set(inc.map(n => n.id)), fresh = new Set(out.map(n => key(n.name))), written = new Set(out.map(n => n.id));
    const notes = out.map(n => {
      const src = inc.find(x => at(x.id) === n.id) || n, refs = { ...n.refs };
      if (!n.sealed) for (const k of names(n.text)) { const id = own(src.refs, k), one = incOne(k); if (id) refs[k] = incIds.has(id) ? at(id) : id; else if (one) refs[k] = at(one); }
      return { ...n, refs: clean(refs) || undefined };
    });
    const changed = cur.filter(n => !n.sealed && !written.has(n.id)).map(n => {
      const refs = { ...n.refs };
      let hit = false;
      for (const k of names(n.text)) { const one = own(refs, k) ? undefined : curOne(k); if (one && (fresh.has(k) || written.has(one))) { refs[k] = one; hit = true; } }
      return hit ? { ...n, refs: clean(refs) } : null;
    }).filter(Boolean);
    return { notes, changed };
  }

  return { key, names, clean, front, resolve, imported, own };
})();
