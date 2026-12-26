// Read-only folder open: File System Access (showDirectoryPicker, rescan diff by lastModified+size, up to 5 recent handles in IndexedDB) with <input webkitdirectory> fallback; batched via setTimeout with soft limits.
const FinFolder = (() => {
  const DB_NAME = "web_tool.fin-message-workbench.folders", STORE = "recent", MAX_RECENT = 5;
  const BATCH = 30, SOFT_FILES = 5000, SOFT_BYTES = 50 * 1024 * 1024, IS_FIN = /\.fin/i, IS_CSV = /\.csv$/i;
  const matchFile = (name, tab) => IS_FIN.test(name) || (tab === "ccp" && IS_CSV.test(name));
  const perTab = new Map();
  let app = null, pop = null, busy = false, hasFsa = false, hasWebkit = false;
  const esc = s => Dom.esc(s), tick = () => new Promise(r => setTimeout(r, 0));

  function idbRun(fn, fallback) {
    if (typeof indexedDB === "undefined") return Promise.resolve(fallback);
    return new Promise(res => {
      try {
        const rq = indexedDB.open(DB_NAME, 1);
        rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(STORE)) rq.result.createObjectStore(STORE, { keyPath: "id" }); };
        rq.onerror = () => res(fallback);
        rq.onsuccess = () => { const db = rq.result; try { fn(db, v => { db.close(); res(v); }); } catch { db.close(); res(fallback); } };
      } catch { res(fallback); }
    });
  }

  const listRecent = () => idbRun((db, done) => {
    const rq = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    rq.onsuccess = () => done((rq.result || []).sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0)).slice(0, MAX_RECENT));
    rq.onerror = () => done([]);
  }, []);

  async function saveRecent(handle) {
    if (!handle) return;
    const prev = await listRecent(), kept = [];
    for (const it of prev) {
      let same = false;
      try { same = it.handle && typeof handle.isSameEntry === "function" ? await handle.isSameEntry(it.handle) : it.name === handle.name; } catch { same = it.name === handle.name; }
      if (!same) kept.push(it);
    }
    const next = [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: handle.name || "folder", handle, openedAt: Date.now() }, ...kept].slice(0, MAX_RECENT);
    await idbRun((db, done) => {
      const tx = db.transaction(STORE, "readwrite"), st = tx.objectStore(STORE);
      st.clear(); next.forEach(it => st.put(it));
      tx.oncomplete = tx.onerror = () => done();
    });
  }

  const forgetRecent = () => idbRun((db, done) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = tx.onerror = () => done();
  });

  function syncUi() {
    const st = perTab.get(app.tab()), btn = $("folderRescanBtn");
    if (!btn) return;
    btn.hidden = !(hasFsa && st && st.handle);
    if (st && st.handle) btn.title = T("Quét lại thư mục “{name}” — chỉ đọc file mới hoặc thay đổi", { name: st.name });
  }

  const askSoft = g => {
    if (g.asked) return !g.stopped;
    g.asked = true;
    const ok = confirm(T("Thư mục vượt ngưỡng {files} file hoặc {mb} MB — tiếp tục đọc? (Huỷ để dùng phần đã đọc.)", { files: I18n.num(g.maxFiles), mb: I18n.num(Math.round(g.maxBytes / 1048576)) }));
    if (!ok) g.stopped = true;
    return ok;
  };

  async function ensureReadPerm(handle) {
    if (typeof handle.queryPermission !== "function") return true;
    try {
      let p = await handle.queryPermission({ mode: "read" });
      if (p !== "granted" && typeof handle.requestPermission === "function") p = await handle.requestPermission({ mode: "read" });
      return p === "granted";
    } catch { return true; }
  }

  async function walkHandle(dir, prefix, out, guard, tab) {
    for await (const [name, entry] of dir.entries()) {
      if (guard.stopped) return;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === "directory") await walkHandle(entry, rel, out, guard, tab);
      else if (entry.kind === "file" && matchFile(name, tab)) {
        out.push({ rel, getFile: () => entry.getFile() });
        if (out.length >= guard.maxFiles && !askSoft(guard)) return;
      }
    }
  }

  // Batched reader shared by FSA handles and <input webkitdirectory>, keeping UI responsive via setTimeout.
  async function readBatched(items, name, guard, prevCache) {
    const nextCache = new Map(), files = [], failed = [];
    let totalBytes = 0, added = 0, changed = 0;
    for (let i = 0; i < items.length && !guard.stopped; i += BATCH) {
      const slice = items.slice(i, i + BATCH);
      for (const it of slice) {
        if (!prevCache && files.length >= guard.maxFiles && !askSoft(guard)) break;
        try {
          const f = await it.getFile();
          totalBytes += f.size || 0;
          if (totalBytes > guard.maxBytes && !askSoft(guard)) break;
          const hit = prevCache ? prevCache.get(it.rel) : null;
          const same = hit && hit.lastModified === f.lastModified && hit.size === f.size;
          const text = same ? hit.text : FinInput.decodeUtf8(await f.arrayBuffer());
          if (prevCache && !same) { if (hit) changed++; else added++; }
          nextCache.set(it.rel, { lastModified: f.lastModified, size: f.size, text });
          files.push({ name: it.rel, text });
        } catch { failed.push(it.rel); }
      }
      app.note(T("Đang đọc thư mục “{name}”… ({done}/{total} file)", { name, done: I18n.num(Math.min(i + slice.length, items.length)), total: I18n.num(items.length) }));
      await tick();
    }
    const removed = prevCache ? [...prevCache.keys()].filter(k => !nextCache.has(k)).length : 0;
    return { files, failed, nextCache, added, changed, removed };
  }

  function finishNote(name, res, isRescan, saved, split) {
    const finCount = split ? split.finEntries.length : res.files.length;
    let msg = isRescan
      ? T("Quét lại “{name}”: +{a} mới · {c} đổi · {r} mất ({total} file)", { name, a: I18n.num(res.added), c: I18n.num(res.changed), r: I18n.num(res.removed), total: I18n.num(finCount) })
      : T("Đã mở thư mục “{name}”: {n} file", { name, n: I18n.num(finCount) });
    if (split && split.csvItems.length) msg += " · " + T("Đã nạp {n} file CSV ký quỹ (chỉ ở RAM).", { n: I18n.num(split.csvItems.length) });
    if (split && split.ignoredCsv) msg += " · " + T("Bỏ qua {n} file CSV không nhận ra header.", { n: I18n.num(split.ignoredCsv) });
    if (split && split.oversizedCsv.length) msg += " · " + T("File CSV vượt trần 5 MB: {names}", { names: split.oversizedCsv.slice(0, 3).join(", ") });
    if (res.failed.length) msg += " · " + T("✖ Không đọc được: {names}", { names: res.failed.slice(0, 3).join(", ") });
    const hasWarn = split && (split.ignoredCsv || split.oversizedCsv.length);
    app.note(saved ? msg : msg + " " + T(app.tooBig), res.failed.length || !saved ? "bad" : hasWarn ? "warn" : "good");
  }

  async function openHandle(dirHandle, opts = {}) {
    if (busy || !dirHandle) return null;
    busy = true;
    const tab = app.tab(), name = dirHandle.name || "folder", isRescan = !!opts.rescan;
    const prevCache = isRescan && perTab.get(tab) ? perTab.get(tab).cache : null;
    const guard = { maxFiles: opts.maxFiles || SOFT_FILES, maxBytes: opts.maxBytes || SOFT_BYTES, asked: false, stopped: false };
    try {
      app.note(T("Đang quét thư mục “{name}”…", { name }));
      const list = [];
      await walkHandle(dirHandle, "", list, guard, tab);
      // "Huỷ" at the soft cap means "use what was found", so the capped list is still read.
      guard.stopped = false;
      list.sort((a, b) => a.rel.localeCompare(b.rel));
      const res = await readBatched(list, name, guard, prevCache);
      perTab.set(tab, { handle: dirHandle, name, cache: res.nextCache });
      if (!opts.skipRecent) await saveRecent(dirHandle);
      syncUi();
      if (isRescan && !res.added && !res.changed && !res.removed && !res.failed.length) {
        app.note(T("Thư mục “{name}”: không có file mới hay thay đổi.", { name }));
        return { added: 0, changed: 0, removed: 0, total: res.files.length };
      }
      if (!res.files.length && !isRescan) { app.note(T("Không thấy file *.fin* nào trong thư mục “{name}”.", { name }), "warn"); return { added: 0, changed: 0, removed: 0, total: 0 }; }
      const split = typeof FinAttach !== "undefined" ? FinAttach.splitEntries(res.files, tab) : { finEntries: res.files, csvItems: [], ignoredCsv: 0, oversizedCsv: [] };
      const saved = app.onFolder(split.finEntries.length ? FinInput.join(split.finEntries) : "", { isRescan, tab, csvItems: split.csvItems });
      finishNote(name, res, isRescan, saved, split);
      return { added: res.added, changed: res.changed, removed: res.removed, total: split.finEntries.length, csv: split.csvItems.length };
    } finally { busy = false; }
  }

  async function readWebkit(fileList, opts = {}) {
    if (busy) return;
    const tab = app.tab();
    const all = [...fileList].filter(f => matchFile(f.name, tab));
    if (!all.length) return app.note(T("Không thấy file *.fin* nào trong thư mục đã chọn."), "warn");
    busy = true;
    const firstRel = all[0].webkitRelativePath || "";
    const name = firstRel.includes("/") ? firstRel.split("/")[0] : T("thư mục");
    const relOf = f => { const p = f.webkitRelativePath || f.name, k = p.indexOf("/"); return k >= 0 ? p.slice(k + 1) : p; };
    const items = all.map(f => ({ rel: relOf(f), getFile: () => Promise.resolve(f) })).sort((a, b) => a.rel.localeCompare(b.rel));
    const guard = { maxFiles: opts.maxFiles || SOFT_FILES, maxBytes: opts.maxBytes || SOFT_BYTES, asked: false, stopped: false };
    try {
      const res = await readBatched(items, name, guard, null);
      const split = typeof FinAttach !== "undefined" ? FinAttach.splitEntries(res.files, tab) : { finEntries: res.files, csvItems: [], ignoredCsv: 0, oversizedCsv: [] };
      finishNote(name, res, false, app.onFolder(split.finEntries.length ? FinInput.join(split.finEntries) : "", { isRescan: false, tab, csvItems: split.csvItems }), split);
    } finally { busy = false; }
  }

  async function pickFolder() {
    if (busy) return;
    if (!hasFsa) { if (hasWebkit && $("folderInput")) $("folderInput").click(); return; }
    try { await openHandle(await window.showDirectoryPicker({ mode: "read" })); }
    catch (e) {
      if (e && e.name === "AbortError") return;
      if (e && e.name === "SecurityError" && hasWebkit && $("folderInput")) { $("folderInput").click(); return; }
      app.note(T("✖ Không mở được thư mục: {msg}", { msg: e ? e.message : "" }), "bad");
    }
  }

  async function rescan() {
    const st = perTab.get(app.tab());
    if (!st || !st.handle) return null;
    if (!(await ensureReadPerm(st.handle))) { app.note(T("✖ Trình duyệt từ chối quyền đọc lại thư mục."), "bad"); return null; }
    try { return await openHandle(st.handle, { rescan: true, skipRecent: true }); }
    catch (e) { app.note(T("✖ Không mở lại được thư mục “{name}”: {msg}", { name: st.name, msg: e ? e.message : "" }), "bad"); return null; }
  }

  const closePop = () => { if (pop) pop.hidden = true; };
  async function toggleRecent() {
    if (!pop) {
      pop = Object.assign(document.body.appendChild(document.createElement("div")), { className: "pop folder-pop", hidden: true });
      document.addEventListener("mousedown", e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== $("folderRecentBtn")) closePop(); });
      document.addEventListener("keydown", e => { if (e.key === "Escape") closePop(); });
    }
    if (!pop.hidden) return closePop();
    const list = await listRecent();
    pop.innerHTML = `<b>${esc(T("Thư mục gần đây"))}</b>`
      + (list.length ? list.map((it, k) => `<button type="button" class="fp-item" data-k="${k}">📁 ${esc(it.name)}</button>`).join("") : `<div class="muted">${esc(T("Chưa có thư mục gần đây."))}</div>`)
      + `<div class="row">${list.length ? `<button type="button" data-a="forget">${esc(T("Quên thư mục gần đây"))}</button>` : ""}<button type="button" data-a="x">${esc(T("Đóng"))}</button></div>`;
    pop.onclick = async e => {
      const item = e.target.closest("button[data-k]");
      if (item) {
        const rec = list[+item.dataset.k];
        closePop();
        if (!rec || !rec.handle) return;
        try {
          if (!(await ensureReadPerm(rec.handle))) return app.note(T("✖ Chưa được cấp quyền đọc thư mục “{name}”.", { name: rec.name }), "bad");
          await openHandle(rec.handle);
        } catch (err) { app.note(T("✖ Không mở lại được thư mục “{name}”: {msg}", { name: rec.name, msg: err ? err.message : "" }), "bad"); }
        return;
      }
      if (e.target.dataset.a === "forget") { await forgetRecent(); closePop(); app.note(T("Đã xoá danh sách thư mục gần đây.")); }
      else if (e.target.dataset.a === "x") closePop();
    };
    pop.hidden = false;
    const r = $("folderRecentBtn").getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
    pop.style.top = Math.max(4, Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8)) + "px";
  }

  function init(deps) {
    app = deps;
    hasFsa = typeof window.showDirectoryPicker === "function";
    hasWebkit = "webkitdirectory" in document.createElement("input");
    const btn = $("folderBtn"), recentBtn = $("folderRecentBtn"), rescanBtn = $("folderRescanBtn"), inp = $("folderInput");
    if (!hasFsa && !hasWebkit) { [btn, recentBtn, rescanBtn].forEach(b => { if (b) b.hidden = true; }); return; }
    if (btn) btn.onclick = pickFolder;
    if (recentBtn) { recentBtn.hidden = !(hasFsa && typeof indexedDB !== "undefined"); recentBtn.onclick = toggleRecent; }
    if (rescanBtn) rescanBtn.onclick = rescan;
    if (inp) inp.onchange = e => { const fs = [...e.target.files]; e.target.value = ""; if (fs.length) readWebkit(fs); };
    syncUi();
  }

  return { init, syncUi, openHandle, rescan, recent: listRecent, forgetRecent, readWebkit };
})();
