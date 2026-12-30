// Passes one or more file/folder handles to One Editor or Data Workbench (contract: docs/api-contracts/README.md).
// One Editor owns its database: it is never created or upgraded here. Data Workbench's tiny handoff DB is created on demand.
const FileHandoff = (() => {
  const DB = "web_tool.one-editor", DW_DB = "web_tool.dw-handoff", STORE = "meta", KEY = "handoff", MAX_AGE = 120000;
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("blocked")); });

  async function writeEntry(db, record) {
    if (!db.objectStoreNames.contains(STORE)) return "";
    const t = db.transaction(STORE, "readwrite"), store = t.objectStore(STORE), now = Date.now();
    const end = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error || new Error("abort")); });
    const old = await req(store.get(KEY));
    store.put([...(Array.isArray(old) ? old.filter(x => x && now - x.at < MAX_AGE) : []), { ...record, at: now }], KEY);
    await end;
    return "?open=" + record.id;
  }

  async function openExisting(name, idb) {
    if (typeof idb.databases !== "function" || !(await idb.databases()).some(d => d.name === name)) return null;
    const opening = idb.open(name);
    // The database vanished after the check: cancel instead of leaving an empty one behind.
    opening.onupgradeneeded = () => opening.transaction.abort();
    return req(opening);
  }

  // → "?open=<id>", or "" when One Editor has never run here or the browser keeps no handles.
  async function send(handle, idb = indexedDB) {
    if (!handle) return "";
    const db = await openExisting(DB, idb);
    if (!db) return "";
    try { return await writeEntry(db, { id: crypto.randomUUID(), handle, dir: handle.kind === "directory" }); }
    finally { db.close(); }
  }

  // Multiple handles to One Editor → "?open=<id>", or "".
  async function sendMany(handles, idb = indexedDB) {
    const list = (handles || []).filter(Boolean).map(h => ({ handle: h, dir: h.kind === "directory" }));
    if (!list.length) return "";
    if (list.length === 1) return send(list[0].handle, idb);
    const db = await openExisting(DB, idb);
    if (!db) return "";
    try { return await writeEntry(db, { id: crypto.randomUUID(), handles: list }); }
    finally { db.close(); }
  }

  // One Excel handle to Data Workbench (?tab=csv&open=<id>) → "&open=<id>", or "".
  async function sendToDw(handle, idb = indexedDB) {
    if (!handle || typeof idb === "undefined") return "";
    const opening = idb.open(DW_DB, 1);
    opening.onupgradeneeded = () => { if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE); };
    const db = await req(opening);
    try { const s = await writeEntry(db, { id: crypto.randomUUID(), handle, dir: false }); return s ? "&" + s.slice(1) : ""; }
    finally { db.close(); }
  }

  return { send, sendMany, sendToDw, DB, DW_DB, STORE, KEY, MAX_AGE };
})();
