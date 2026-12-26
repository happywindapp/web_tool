// Read only: One Editor's saved notes, library and settings → the profile object its own "Import profile" accepts.
const OneEditorReader = (() => {
  const DB = "web_tool.one-editor", PREFIX = "web_tool.one-editor.";
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  function prefs(store) {
    const out = {};
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k.startsWith(PREFIX)) try { out[k.slice(PREFIX.length)] = JSON.parse(store.getItem(k)); } catch { /* not JSON: not a One Editor setting */ }
    }
    return out;
  }

  async function open(idb) {
    if (typeof idb.databases === "function" && !(await idb.databases()).some(d => d.name === DB)) return null;
    const r = idb.open(DB);
    let made = false;
    r.onupgradeneeded = () => { made = true; r.transaction.abort(); };
    try {
      const db = await req(r);
      // Never hold up One Editor when it upgrades its database.
      db.onversionchange = () => db.close();
      return db;
    } catch (e) { if (made) return null; throw e; }
  }

  // → { profile, skipped, counts, left, unsaved, lost } or null when One Editor holds nothing here. left: closing saves One Editor settles at its next start; unsaved: open files with changes not on disk; lost: history without its text.
  // One Editor's "unload:" keys (notes-indexeddb-provider.js). A failing read throws, so it is never taken for "empty".
  async function read({ history = false, store = localStorage, idb = indexedDB } = {}) {
    const p = prefs(store), db = await open(idb);
    let notes = [], hist = null, left = 0, unsaved = 0, lost = 0;
    const meta = {};
    if (db) {
      try {
        const get = (name, how) => req(how(db.transaction(name, "readonly").objectStore(name)));
        const docs = await get("docs", s => s.getAll());
        notes = docs.filter(d => d?.kind === "note");
        unsaved = docs.filter(d => d && d.kind !== "note" && d.dirty).length;
        left = await get("meta", s => s.count(IDBKeyRange.bound("unload:", "unload:\uffff")));
        for (const k of [...ProfileFile.META_KEYS, "bookmarks"]) meta[k] = await get("meta", s => s.get(k));
        if (history) {
          hist = [];
          for (const rec of await get("history", s => s.getAll())) { const text = await get("historyText", s => s.get(rec.id)); if (typeof text === "string") hist.push({ rec, text }); else lost++; }
        }
      } finally { db.close(); }
    }
    const { profile, skipped } = ProfileFile.build({ prefs: p, meta, notes, history: hist }), counts = ProfileFile.counts(profile);
    return Object.values(counts).some(Boolean) || left || unsaved ? { profile, skipped, counts, left, unsaved, lost } : null;
  }

  return { read };
})();
