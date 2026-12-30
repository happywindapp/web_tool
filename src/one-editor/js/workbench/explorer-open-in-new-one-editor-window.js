// Explorer "Open in a new One Editor window": the handle travels through IndexedDB (shared by every One Editor page), and that page opens only it without touching the main window's saved session.
const NewWindow = (() => {
  const KEY = "handoff", MAX_AGE = 120000;
  const id = new URLSearchParams(location.search).get("open") || "";
  const active = /^[\w-]{8,64}$/.test(id);
  const fresh = x => x && typeof x.id === "string" && Date.now() - x.at < MAX_AGE;
  const listOf = async () => { const v = await NotesDb.getMeta(KEY); return Array.isArray(v) ? v.filter(fresh) : []; };

  async function open(node) {
    if (!node.handle) return;
    if (!NotesDb.ok) { StatusBar.msg(T("Cần IndexedDB để chuyển folder / file sang cửa sổ mới — trình duyệt đang chặn lưu trữ."), "bad"); return; }
    const key = crypto.randomUUID(), url = new URL(location.href);
    url.search = "?open=" + key;
    url.hash = "";
    try { await NotesDb.putMeta(KEY, [...await listOf(), { id: key, handle: node.handle, dir: !!node.dir, at: Date.now() }]); }
    catch (e) { StatusBar.msg(T("Không mở được “{name}”: {msg}", { name: node.name, msg: e.message }), "bad"); return; }
    if (!window.open(url.href, "_blank")) StatusBar.msg(T("Trình duyệt chặn cửa sổ mới — cho phép pop-up cho trang này rồi thử lại."), "bad");
  }

  // Asking for permission needs a click, so a refusal leaves a clickable status message.
  async function adopt(h, dir, ask = false) {
    const opts = { mode: "read" };
    let perm = await h.queryPermission(opts).catch(() => "denied");
    if (perm !== "granted" && ask) perm = await h.requestPermission(opts).catch(() => "denied");
    if (perm !== "granted") { StatusBar.msg(T("Bấm vào đây để mở “{name}” (trình duyệt cần bạn cho phép).", { name: h.name }), "warn", () => adopt(h, dir, true), T("Bấm để cho phép đọc")); return; }
    try {
      if (dir) { Explorer.setRoot(LocalFs.fromHandle(h)); StatusBar.msg(T("Đã mở folder “{name}”.", { name: h.name }), "good"); }
      else await FileOpen.openMany([{ file: await h.getFile(), handle: h }], 0);
    } catch (e) { StatusBar.msg(T("Không mở được “{name}”: {msg}", { name: h.name, msg: e.message }), "bad"); }
  }

  async function adoptMany(items, ask = false) {
    const opts = { mode: "read" }, ok = [], need = [];
    for (const it of items) {
      let perm = await it.handle.queryPermission(opts).catch(() => "denied");
      if (perm !== "granted" && ask) perm = await it.handle.requestPermission(opts).catch(() => "denied");
      (perm === "granted" ? ok : need).push(it);
    }
    const dirs = ok.filter(x => x.dir), dir = dirs[0], extraDirs = dirs.slice(1), files = [];
    for (const x of ok.filter(x => !x.dir)) try { files.push({ file: await x.handle.getFile(), handle: x.handle }); } catch (e) { StatusBar.msg(T("Không mở được “{name}”: {msg}", { name: x.handle.name, msg: e.message }), "bad"); }
    if (dir) Explorer.setRoot(LocalFs.fromHandle(dir.handle));
    if (files.length) await FileOpen.openMany(files, 0);
    // Keep permission and extra-folder notices visible after openMany overwrites the status bar.
    const extraNames = extraDirs.length ? extraDirs.slice(0, 3).map(x => x.handle.name).join(", ") + (extraDirs.length > 3 ? ` (+${extraDirs.length - 3})` : "") : "";
    const extraNote = extraDirs.length ? T("Chỉ mở 1 folder gốc “{name}” — không mở: {rest}.", { name: dir.handle.name, rest: extraNames }) : "";
    if (need.length) {
      const msg = need.length === 1 ? T("Bấm vào đây để mở “{name}” (trình duyệt cần bạn cho phép).", { name: need[0].handle.name }) : T("Bấm vào đây để mở {n} mục (trình duyệt cần bạn cho phép).", { n: need.length });
      StatusBar.msg(extraNote ? msg + " " + extraNote : msg, "warn", () => adoptMany(need, true), T("Bấm để cho phép đọc"));
    } else if (extraNote) {
      StatusBar.msg(extraNote, "warn");
    } else if (dir && !files.length) {
      StatusBar.msg(T("Đã mở folder “{name}”.", { name: dir.handle.name }), "good");
    }
  }

  async function take() {
    history.replaceState(null, "", location.pathname + location.hash);
    let all = [];
    try { all = await listOf(); await NotesDb.putMeta(KEY, all.filter(x => x.id !== id)); } catch { /* storage blocked: nothing to take */ }
    const e = all.find(x => x.id === id);
    if (e && Array.isArray(e.handles) && e.handles.length) {
      const valid = e.handles.filter(x => typeof x?.handle?.queryPermission === "function");
      if (valid.length) return adoptMany(valid);
    }
    if (!e || typeof e.handle?.queryPermission !== "function") { StatusBar.msg(T("Link cửa sổ mới đã hết hạn — mở lại từ menu Explorer của cửa sổ chính."), "warn"); return; }
    await adopt(e.handle, e.dir);
  }

  return { open, take, get active() { return active; } };
})();
