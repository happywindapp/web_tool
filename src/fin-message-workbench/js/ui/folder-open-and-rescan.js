// Read-only folder open: File System Access (showDirectoryPicker, rescan diff by lastModified+size, up to 5 recent handles in IndexedDB) with <input webkitdirectory> fallback; delegates reading to FinFolderReader.
const FinFolder = (() => {
  const DB_NAME = "web_tool.fin-message-workbench.folders", STORE = "recent", MAX_RECENT = 5;
  const perTab = new Map();
  let app = null, pop = null, busy = false, hasFsa = false, hasWebkit = false;
  const esc = s => Dom.esc(s);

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
    if (btn) {
      btn.hidden = !(hasFsa && st && st.handle);
      if (st && st.handle) btn.title = T("Quét lại thư mục “{name}” — chỉ đọc file mới hoặc thay đổi", { name: st.name });
    }
    if (typeof FinFolderWatch !== "undefined") FinFolderWatch.syncUi();
  }

  const getTabState = tab => perTab.get(tab) || null;
  const buildFileTimes = files => {
    const m = new Map();
    for (const f of files) m.set(f.name.replace(/[{}\r\n]/g, "_"), f.lastModified || 0);
    return m;
  };

  const failedNote = failed => (failed.length ? " · " + T("✖ Không đọc được: {names}", { names: failed.slice(0, 3).join(", ") }) : "");

  function finishNote(name, res, isRescan, saved, split) {
    const finCount = split ? split.finEntries.length : res.files.length;
    let msg = isRescan
      ? T("Quét lại “{name}”: +{a} mới · {c} đổi · {r} mất ({total} file)", { name, a: I18n.num(res.added), c: I18n.num(res.changed), r: I18n.num(res.removed), total: I18n.num(finCount) })
      : T("Đã mở thư mục “{name}”: {n} file", { name, n: I18n.num(finCount) });
    if (split && split.csvItems.length) msg += " · " + T("Đã nạp {n} file CSV ký quỹ (chỉ ở RAM).", { n: I18n.num(split.csvItems.length) });
    if (split && split.ignoredCsv) msg += " · " + T("Bỏ qua {n} file CSV không nhận ra header.", { n: I18n.num(split.ignoredCsv) });
    if (split && split.oversizedCsv.length) msg += " · " + T("File CSV vượt trần 5 MB: {names}", { names: split.oversizedCsv.slice(0, 3).join(", ") });
    msg += failedNote(res.failed);
    const hasWarn = split && (split.ignoredCsv || split.oversizedCsv.length);
    app.note(saved ? msg : msg + " " + T(app.tooBig), res.failed.length || !saved ? "bad" : hasWarn ? "warn" : "good");
  }

  async function openHandle(dirHandle, opts = {}) {
    if (busy || !dirHandle) return null;
    busy = true;
    const tab = app.tab(), name = dirHandle.name || "folder", isRescan = !!opts.rescan, quiet = !!opts.quiet;
    const prevSt = perTab.get(tab);
    const prevCache = isRescan && prevSt ? prevSt.cache : null;
    // Auto-watch reuses either answer; a manual rescan asks again after "Huỷ" so the user can change their mind.
    const cap = isRescan && prevSt && (quiet || prevSt.cap) ? prevSt.cap : undefined;
    const guard = FinFolderReader.makeGuard({ ...opts, allow: cap });
    try {
      if (!quiet) app.note(T("Đang quét thư mục “{name}”…", { name }));
      const list = [];
      await FinFolderReader.walkHandle(dirHandle, "", list, guard, tab);
      // "Huỷ" at the soft cap means "use what was found", so the capped list is still read.
      guard.stopped = false;
      list.sort((a, b) => a.rel.localeCompare(b.rel));
      const res = await FinFolderReader.readBatched(list, name, guard, prevCache, quiet ? {} : { onProgress: msg => app.note(msg) });
      if (opts.canApply && !opts.canApply()) return { aborted: true };
      const fileTimes = buildFileTimes(res.files);
      if (isRescan && !opts.forceReload && !res.added && !res.changed && !res.removed) {
        perTab.set(tab, { handle: dirHandle, name, cache: res.nextCache, lastText: prevSt ? prevSt.lastText : null, fileTimes, cap: guard.allow });
        syncUi();
        if (!quiet) app.note(T("Thư mục “{name}”: không có file mới hay thay đổi.", { name }) + failedNote(res.failed), res.failed.length ? "bad" : undefined);
        return { added: 0, changed: 0, removed: 0, failed: res.failed.length, failedNames: res.failed, total: res.files.length, fileTimes, joinedText: prevSt ? prevSt.lastText : null };
      }
      if (!res.files.length && !isRescan) {
        perTab.set(tab, { handle: dirHandle, name, cache: res.nextCache, lastText: "", fileTimes, cap: guard.allow });
        if (!opts.skipRecent) await saveRecent(dirHandle);
        syncUi();
        if (!quiet) app.note(T("Không thấy file *.fin* nào trong thư mục “{name}”.", { name }), "warn");
        return { added: 0, changed: 0, removed: 0, failed: res.failed.length, total: 0, fileTimes, joinedText: "" };
      }
      const split = typeof FinAttach !== "undefined" ? FinAttach.splitEntries(res.files, tab) : { finEntries: res.files, csvItems: [], ignoredCsv: 0, oversizedCsv: [] };
      const joinedText = split.finEntries.length ? FinInput.join(split.finEntries) : "";
      perTab.set(tab, { handle: dirHandle, name, cache: res.nextCache, lastText: joinedText, fileTimes, cap: guard.allow });
      if (!opts.skipRecent) await saveRecent(dirHandle);
      const saved = app.onFolder(joinedText, { isRescan, quiet, tab, csvItems: split.csvItems, keep: !quiet || !!opts.forceReload });
      if (typeof FinFolderWatch !== "undefined") FinFolderWatch.onFolderOpened(tab, joinedText, fileTimes, isRescan);
      syncUi();
      if (!quiet) finishNote(name, res, isRescan, saved, split);
      return { added: res.added, changed: res.changed, removed: res.removed, failed: res.failed.length, failedNames: res.failed, total: split.finEntries.length, csv: split.csvItems.length, fileTimes, joinedText };
    } finally { busy = false; }
  }

  async function readWebkit(fileList, opts = {}) {
    if (busy) return;
    const tab = app.tab();
    const all = [...fileList].filter(f => FinFolderReader.matchFile(f.name, tab));
    if (!all.length) return app.note(T("Không thấy file *.fin* nào trong thư mục đã chọn."), "warn");
    busy = true;
    const firstRel = all[0].webkitRelativePath || "";
    const name = firstRel.includes("/") ? firstRel.split("/")[0] : T("thư mục");
    const relOf = f => { const p = f.webkitRelativePath || f.name, k = p.indexOf("/"); return k >= 0 ? p.slice(k + 1) : p; };
    const items = all.map(f => ({ rel: relOf(f), getFile: () => Promise.resolve(f) })).sort((a, b) => a.rel.localeCompare(b.rel));
    const guard = FinFolderReader.makeGuard(opts);
    try {
      const res = await FinFolderReader.readBatched(items, name, guard, null, { onProgress: msg => app.note(msg) });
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

  async function rescan(opts = {}) {
    const st = perTab.get(app.tab());
    if (!st || !st.handle) return null;
    if (!(await FinFolderReader.ensureReadPerm(st.handle))) { if (!opts.quiet) app.note(T("✖ Trình duyệt từ chối quyền đọc lại thư mục."), "bad"); return null; }
    try { return await openHandle(st.handle, { rescan: true, skipRecent: true, quiet: !!opts.quiet }); }
    catch (e) { if (!opts.quiet) app.note(T("✖ Không mở lại được thư mục “{name}”: {msg}", { name: st.name, msg: e ? e.message : "" }), "bad"); return null; }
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
          if (!(await FinFolderReader.ensureReadPerm(rec.handle))) return app.note(T("✖ Chưa được cấp quyền đọc thư mục “{name}”.", { name: rec.name }), "bad");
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

  return { init, syncUi, openHandle, rescan, recent: listRecent, forgetRecent, readWebkit, getTabState };
})();
