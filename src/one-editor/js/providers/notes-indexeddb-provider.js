// IndexedDB (ADR #20): "docs" holds notes + every open tab (hot exit), "meta" holds the layout, "history" + "historyText" the local history, "trash" + "trashData" the Explorer recycle bin (v3, ADR #27). Blocked or failing storage ⇒ ok=false and the tool runs without saving.
const NotesDb = (() => {
  const NAME = "web_tool.one-editor", VERSION = 3, STORES = ["docs", "meta", "history", "historyText", "trash", "trashData"];
  let db = null, ok = false, error = "";

  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const UNLOAD = "unload:", unloadKeys = () => IDBKeyRange.bound(UNLOAD, UNLOAD + "\uffff");
  const done = t => new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("abort")); });
  const fail = e => { ok = false; error = e?.message || String(e); console.warn("One Editor storage:", e); };

  async function open() {
    try {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result, has = n => d.objectStoreNames.contains(n);
        if (!has("docs")) d.createObjectStore("docs", { keyPath: "id" });
        if (!has("meta")) d.createObjectStore("meta");
        if (!has("history")) d.createObjectStore("history", { keyPath: "id" });
        if (!has("historyText")) d.createObjectStore("historyText");
        if (!has("trash")) d.createObjectStore("trash", { keyPath: "id" });
        if (!has("trashData")) d.createObjectStore("trashData");
      };
      db = await req(r);
      db.onversionchange = () => { db.close(); fail(new Error(T("Một tab mới hơn của One Editor đã nâng cấp dữ liệu — tải lại trang này (F5) để lưu tiếp."))); StatusBar.msg(error, "warn"); };
      ok = true;
    } catch (e) { fail(e); }
    return ok;
  }

  async function loadAll() {
    if (!ok) return { docs: [], session: null };
    try {
      const t = db.transaction(["docs", "meta"], "readonly"), meta = t.objectStore("meta");
      const [docs, session, left] = await Promise.all([req(t.objectStore("docs").getAll()), req(meta.get("session")), req(meta.count(unloadKeys()))]);
      return { docs, session: session || null, left };
    } catch (e) { fail(e); return { docs: [], session: null }; }
  }

  // Reads and writes "docs" + "meta" in one transaction (IndexedDB queues them across windows, so compare-then-write is safe); a throwing step writes nothing.
  async function atomic(work) {
    const t = db.transaction(["docs", "meta"], "readwrite"), end = done(t);
    end.catch(() => {});
    let out;
    try { out = await work(t.objectStore("docs"), t.objectStore("meta")); }
    catch (e) { try { t.abort(); } catch { /* already finished */ } throw e; }
    await end;
    return out;
  }

  // sync.put(record, stored) → { put?, copy?, … } and sync.drop(id, stored) → boolean decide against what is stored now (NoteSync). → { results, dropped, kept (stored records not deleted) }.
  async function apply(docs, records, ids, sync) {
    const out = { results: [], dropped: [], kept: [] };
    for (const r of records) {
      const res = sync.put(r, await req(docs.get(r.id)));
      if (res.put) docs.put(res.put);
      if (res.copy) docs.put(res.copy);
      out.results.push({ id: r.id, ...res });
    }
    for (const id of ids) {
      const cur = await req(docs.get(id));
      if (cur && !sync.drop(id, cur)) { out.kept.push(cur); continue; }
      if (cur) docs.delete(id);
      out.dropped.push(id);
    }
    return out;
  }

  // One transaction: changed docs, closed ones, the layout.
  async function save(records, removedIds, session, sync) {
    if (!ok) return null;
    return atomic((docs, meta) => { if (session) meta.put(session, "session"); return apply(docs, records, removedIds, sync); });
  }

  // The page is going away: reads would never be answered, so the entry { items, gone, … } is stored as is and settled by the next start (takeLeft).
  async function leave(key, entry, session) {
    if (!ok) return;
    const t = db.transaction("meta", "readwrite"), meta = t.objectStore("meta"), end = done(t);
    if (entry) meta.put(entry, UNLOAD + key);
    if (session) meta.put(session, "session");
    t.commit?.();
    await end;
  }

  // syncOf(entry) → the rules for that entry's items ({ rec, … }) and gone ids.
  async function takeLeft(syncOf) {
    if (!ok) return [];
    return atomic(async (docs, meta) => {
      const out = [], [keys, entries] = await Promise.all([req(meta.getAllKeys(unloadKeys())), req(meta.getAll(unloadKeys()))]);
      for (let i = 0; i < keys.length; i++) {
        const e = entries[i];
        if (Array.isArray(e?.items) && Array.isArray(e.gone)) out.push(await apply(docs, e.items.map(x => x.rec), e.gone.map(x => x.id), syncOf(e)));
        meta.delete(keys[i]);
      }
      return out;
    });
  }

  async function docsOf(ids) {
    if (!ok || !ids.length) return [];
    const s = db.transaction("docs", "readonly").objectStore("docs");
    return (await Promise.all(ids.map(id => req(s.get(id))))).filter(Boolean);
  }

  // Saved notes only (profile backup); open file / temp tabs are not part of a profile.
  const notesAll = async () => ok ? (await req(db.transaction("docs", "readonly").objectStore("docs").getAll())).filter(r => r?.kind === "note") : [];

  async function getMeta(key) {
    if (!ok) return undefined;
    try { return await req(db.transaction("meta", "readonly").objectStore("meta").get(key)); } catch (e) { fail(e); return undefined; }
  }

  async function putMeta(key, value) {
    if (!ok) return false;
    const t = db.transaction("meta", "readwrite");
    t.objectStore("meta").put(value, key);
    await done(t);
    return true;
  }

  // fn(stored value) → next value in one transaction, so a write of another window in between is never lost; → what was stored, undefined when blocked.
  async function updateMeta(key, fn) {
    if (!ok) return undefined;
    return atomic(async (docs, meta) => { const next = fn(await req(meta.get(key))); meta.put(next, key); return next; });
  }

  async function delMeta(key) {
    if (!ok) return false;
    const t = db.transaction("meta", "readwrite");
    t.objectStore("meta").delete(key);
    await done(t);
    return true;
  }

  async function clear() {
    if (!ok) return;
    const t = db.transaction(STORES, "readwrite");
    STORES.forEach(n => t.objectStore(n).clear());
    await done(t);
  }

  // Local history: "history" keeps { id, key, name, t, size, sum, handle? } (cheap to list), "historyText" the text under the same id.
  const histList = async () => ok ? req(db.transaction("history", "readonly").objectStore("history").getAll()) : [];
  const histText = async id => ok ? req(db.transaction("historyText", "readonly").objectStore("historyText").get(id)) : undefined;
  async function histWrite(rec, text, dropIds) {
    if (!ok) return false;
    const t = db.transaction(["history", "historyText"], "readwrite"), h = t.objectStore("history"), x = t.objectStore("historyText");
    for (const id of dropIds) { h.delete(id); x.delete(id); }
    if (rec) { h.put(rec); x.put(text, rec.id); }
    await done(t);
    return true;
  }

  // Recycle bin: "trash" keeps { id, name, dir, from, parent, at, size, files } (cheap to list), "trashData" the entries [{ rel, dir, blob, mod }] under the same id.
  const trashList = async () => ok ? req(db.transaction("trash", "readonly").objectStore("trash").getAll()) : [];
  const trashData = async id => ok ? req(db.transaction("trashData", "readonly").objectStore("trashData").get(id)) : undefined;
  // Resolves only once the transaction is complete (the files are stored) — callers delete from disk after that.
  async function trashWrite(adds, dropIds) {
    if (!ok) throw new Error(error || T("Trình duyệt chặn IndexedDB."));
    const t = db.transaction(["trash", "trashData"], "readwrite"), m = t.objectStore("trash"), x = t.objectStore("trashData");
    for (const id of dropIds) { m.delete(id); x.delete(id); }
    for (const [rec, entries] of adds) { m.put(rec); x.put(entries, rec.id); }
    await done(t);
  }

  return { open, loadAll, save, leave, takeLeft, docsOf, notesAll, getMeta, putMeta, updateMeta, delMeta, clear, histList, histText, histWrite, trashList, trashData, trashWrite, get ok() { return ok; }, get error() { return error; } };
})();
