// Passes a file or folder handle to One Editor (contract: docs/api-contracts/README.md). One Editor owns the database: it is never created or upgraded here.
const FileHandoff = (() => {
  const DB = "web_tool.one-editor", STORE = "meta", KEY = "handoff", MAX_AGE = 120000;
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("blocked")); });

  // → "?open=<id>", or "" when One Editor has never run here or the browser keeps no handles.
  async function send(handle, idb = indexedDB) {
    if (!handle || typeof idb.databases !== "function" || !(await idb.databases()).some(d => d.name === DB)) return "";
    const opening = idb.open(DB);
    // The database vanished after the check: cancel instead of leaving an empty one behind.
    opening.onupgradeneeded = () => opening.transaction.abort();
    const db = await req(opening);
    try {
      if (!db.objectStoreNames.contains(STORE)) return "";
      const t = db.transaction(STORE, "readwrite"), store = t.objectStore(STORE), id = crypto.randomUUID(), now = Date.now();
      const end = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error || new Error("abort")); });
      const old = await req(store.get(KEY));
      store.put([...(Array.isArray(old) ? old.filter(x => x && now - x.at < MAX_AGE) : []), { id, handle, dir: handle.kind === "directory", at: now }], KEY);
      await end;
      return "?open=" + id;
    } finally { db.close(); }
  }

  return { send, DB, STORE, KEY, MAX_AGE };
})();
