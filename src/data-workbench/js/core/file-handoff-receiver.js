// Receives a file handle handed over from the home page via IndexedDB (?open=<id>, expires in 120 s). Never creates the DB unless a handoff exists.
const DwHandoff = (() => {
  const DB = "web_tool.dw-handoff", STORE = "meta", KEY = "handoff", MAX_AGE = 120000;
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const fresh = x => x && typeof x.id === "string" && Date.now() - x.at < MAX_AGE;

  async function takeHandle(id) {
    if (!/^[\w-]{8,64}$/.test(id) || typeof indexedDB === "undefined") return null;
    if (typeof indexedDB.databases === "function" && !(await indexedDB.databases()).some(d => d.name === DB)) return null;
    const opening = indexedDB.open(DB);
    opening.onupgradeneeded = () => { opening.transaction.abort(); };
    let db;
    try { db = await req(opening); } catch { return null; }
    try {
      if (!db.objectStoreNames.contains(STORE)) return null;
      const t = db.transaction(STORE, "readwrite"), s = t.objectStore(STORE);
      const end = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
      const raw = await req(s.get(KEY)), all = Array.isArray(raw) ? raw.filter(fresh) : [];
      const hit = all.find(x => x.id === id) || null;
      s.put(all.filter(x => x.id !== id), KEY);
      await end;
      return hit?.handle || null;
    } finally { db.close(); }
  }

  async function adopt(h, onFile, noteEl, ask = false) {
    const opts = { mode: "read" };
    let perm = await h.queryPermission(opts).catch(() => "denied");
    if (perm !== "granted" && ask) perm = await h.requestPermission(opts).catch(() => "denied");
    if (perm !== "granted") {
      noteEl.className = "warn";
      noteEl.textContent = "";
      const b = document.createElement("button");
      b.type = "button"; b.className = "mini";
      b.textContent = T("Bấm vào đây để mở “{name}” (trình duyệt cần bạn cho phép).", { name: h.name });
      b.onclick = () => adopt(h, onFile, noteEl, true);
      noteEl.append(b);
      return;
    }
    try { noteEl.textContent = ""; onFile(await h.getFile()); }
    catch (e) { noteEl.className = "bad"; noteEl.textContent = T("✖ Không đọc được file {name}", { name: h.name }); }
  }

  async function take(id, onFile, noteEl) {
    const h = await takeHandle(id).catch(() => null);
    if (!h || typeof h.queryPermission !== "function") {
      noteEl.className = "warn";
      noteEl.textContent = T("Link mở file đã hết hạn — hãy mở hoặc thả lại file vào trang này.");
      return;
    }
    await adopt(h, onFile, noteEl);
  }

  return { take, DB, STORE, KEY, MAX_AGE };
})();
