// Hot exit (Notepad++ style): notes and every open tab go to IndexedDB shortly after each change and when the page is hidden; reopening restores tabs + layout.
const HotExit = (() => {
  let timer = 0, stopped = false, failed = false;
  const removed = new Set();
  const schedule = () => { if (stopped) return; clearTimeout(timer); timer = setTimeout(flush, 700); };

  // A clean file with a handle is re-read from disk on reopen, so only the handle is stored.
  const handleOnly = d => d.kind === "file" && !d.dirty && !!d.handle;
  // A large-file tab keeps only its handle + chunk; without a handle (dropped file) a note says to open the file again.
  const bigText = d => d.handle ? "" : T("Tab file lớn “{name}”: trình duyệt không giữ file kéo-thả qua F5 — mở lại file để xem tiếp.", { name: d.big.file.name });
  // A password note is written only encrypted; a result tab of one never keeps its text.
  const secret = d => !!(d && (d.crypt || d.sealed));
  // Also a tab made from one, marked so that it stays covered after its source is closed.
  const hidden = d => secret(d) || !!d?.noKeep && d.noKeep !== "big";
  // A result of a result too: walks back to the first source.
  function fromSecret(d, hit = hidden) { for (let i = 0, x = d; x && i < 20; i++) { x = Docs.get(x.cloneOf || x.link?.src); if (hit(x)) return true; } return false; }
  // Only a result that can be made again is dropped: once edited, saved or kept as a note it is the user's text.
  const dropped = d => d.noKeep === "big" ? !d.edited && !d.dirty && (d.kind === "temp" || d.kind === "output") : !!d.noKeep;
  const serialize = (d, sealed) => ({
    id: d.id, kind: d.kind, name: d.name, lang: d.lang, text: secret(d) || fromSecret(d) ? "" : dropped(d) ? d.noKeep === "big" ? T("Kết quả lấy từ file lớn, quá 5 MB nên không giữ qua tải lại trang — mở lại file rồi chạy lại.") : d.noKeep === "secret" ? T("Tab này lấy từ ghi chú có mật khẩu — nội dung không giữ qua tải lại trang.") : T("Tab này lấy từ PDF có mật khẩu / chữ ký chưa “Nhớ” — nội dung không giữ qua tải lại trang.") : d.big ? bigText(d) : handleOnly(d) ? "" : Docs.text(d), stale: d.big ? !!d.handle : handleOnly(d) || !!d.stale && d.bigStart != null, sealed: sealed || d.sealed || undefined,
    bigStart: !d.handle ? null : d.big ? d.big.start : d.bigStart, handle: d.handle || null, dirty: d.dirty, edited: d.edited, bare: d.bare,
    readOnly: d.readOnly, eol: d.eol, eolMixed: d.eolMixed, eolList: d.eolMixed ? (d.state ? MixedEol.codesOf(d.state) : d.eolList) : null, bom: d.bom, enc: d.enc, link: d.link && fromSecret(d) ? { src: d.link.src, op: d.link.op } : d.link, updated: d.updated, pinned: d.pinned, hex: d.hex, spell: d.spell, refs: secret(d) ? undefined : d.refs || undefined, daily: d.daily || undefined, disk: d.disk, diskGuess: d.diskGuess || undefined, remote: d.remote, marks: Bookmarks.linesOf(d),
    folder: d.kind === "folder" ? FolderItems.saved(d) : undefined,
    results: d.kind === "results" ? ResultsTab.saved(d) : undefined,
    settings: d.kind === "settings" ? SettingsTab.saved(d) : undefined,
    guide: d.kind === "guide" ? GuideTab.saved(d) : undefined,
    image: d.kind === "image" ? ImageTab.saved(d) : undefined,
    pdf: d.kind === "pdf" ? PdfTab.saved(d) : undefined,
    archive: d.kind === "archive" ? ArchiveTab.saved(d) : undefined,
    githist: d.kind === "githist" ? GitHistoryTab.saved(d) : undefined,
  });

  // Shared with WindowSync: id → what this window knows of the stored record (NoteSync.known), ids edited here since then.
  const me = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const known = new Map(), touched = new Set(), flying = new Set();
  let quietly = 0, leaves = 0;
  // Changes that come from the store itself: not an edit made here, nothing to save.
  const quiet = fn => { quietly++; try { return fn(); } finally { quietly--; } };
  const touch = doc => { touched.add(doc.id); doc.pending = true; };
  const copyName = name => T("{name} (bản của cửa sổ này)", { name });
  const free = d => !d.crypt && !d.sealed && (dropped(d) || !!d.big || fromSecret(d));
  const rules = (items, gone, by) => {
    const ctx = new Map(items.map(x => [x.rec.id, x])), left = new Map(gone.map(x => [x.id, x.known]));
    return {
      put: (rec, cur) => { const x = ctx.get(rec.id); return NoteSync.resolve(rec, cur, { known: x.known, changed: x.changed, free: x.free, me: by, copyName, diff: SeqDiff.diff }); },
      drop: (id, cur) => NoteSync.mayDelete(cur, left.get(id), by),
    };
  };
  // The merge base of a note that just got a password is still its plain text: never handed on.
  const knownOf = d => { const k = known.get(d.id); return !k ? null : secret(d) || fromSecret(d) ? { ...k, text: null } : k; };
  const itemOf = (d, changed, sealed) => ({ rec: serialize(d, sealed), known: knownOf(d), changed, free: free(d) });
  const goneOf = ids => ids.map(id => ({ id, known: known.has(id) ? { ...known.get(id), text: null } : null }));
  const layoutNow = () => NewWindow.active ? null : { v: 1, ...Views.snapshot(), wrap: CmSetup.settings.wrap };
  // Clones are views of another tab: their text lives in the original.
  const unsaved = () => Docs.list().filter(d => d.pending && d.kind !== "clone" && !d.hist);

  // One save at a time, its outcome shown in the tabs before the next one looks at them. → false when nothing could be stored.
  let queue = Promise.resolve();
  const flush = () => { clearTimeout(timer); return queue = queue.then(saveNow, saveNow); };
  const busy = id => [...flying].some(j => j.docs.some(d => d.id === id));

  async function saveNow() {
    if (stopped || !NotesDb.ok) return false;
    const docs = unsaved(), gone = [...removed].filter(id => !Docs.get(id)), job = { docs, gone, changed: new Set(docs.filter(d => touched.delete(d.id)).map(d => d.id)) };
    docs.forEach(d => { d.pending = false; });
    removed.clear();
    flying.add(job);
    let out = null, items = [];
    try {
      const sealed = new Map();
      for (const d of docs) if (d.crypt) sealed.set(d, await Locks.sealDoc(d));
      items = docs.map(d => itemOf(d, job.changed.has(d.id), sealed.get(d)));
      // A window opened by "Open in a new window" keeps its tabs but leaves the main window's layout alone.
      out = await NotesDb.save(items.map(x => x.rec), gone, layoutNow(), rules(items, goneOf(gone), me));
      failed = false;
      StatusBar.storage(true);
    } catch (e) {
      failed = true;
      docs.forEach(d => { d.pending = true; });
      job.changed.forEach(id => touched.add(id));
      gone.forEach(id => { if (!Docs.get(id)) removed.add(id); });
      console.warn("One Editor hot exit:", e);
      StatusBar.storage(false, e.message);
    }
    if (out && items.some(x => x.rec.kind === "note")) KeepData.noteSaved();
    if (out) await WindowSync.saved(out, new Map(items.map(x => [x.rec.id, x]))).catch(e => console.warn("One Editor window sync:", e));
    flying.delete(job);
    WindowSync.idle();
    return !!out;
  }

  // The page is closing: saves still running may never finish, so their tabs are written again with the ones not saved yet; the next start settles them.
  async function leave() {
    clearTimeout(timer);
    if (stopped || !NotesDb.ok) return;
    const jobs = [...flying], docs = [...new Set([...jobs.flatMap(j => j.docs), ...unsaved()])], gone = [...new Set([...jobs.flatMap(j => j.gone), ...removed])].filter(id => !Docs.get(id));
    const changed = d => touched.has(d.id) || jobs.some(j => j.changed.has(d.id)), was = new Map(docs.map(d => [d, changed(d)]));
    const put = (items, ids, layout) => NotesDb.leave(me + ":" + String(leaves++).padStart(4, "0"), items.length || ids.length ? { by: me, items, gone: goneOf(ids) } : null, layout);
    docs.forEach(d => { d.pending = false; touched.delete(d.id); });
    removed.clear();
    const locked = docs.filter(d => d.crypt), plain = docs.filter(d => !d.crypt);
    try {
      const first = put(plain.map(d => itemOf(d, was.get(d))), gone, layoutNow());
      const items = [];
      for (const d of locked) items.push(itemOf(d, was.get(d), await Locks.sealDoc(d)));
      if (items.length) await put(items, [], null);
      await first;
    } catch (e) {
      failed = true;
      docs.forEach(d => { d.pending = true; if (was.get(d)) touched.add(d.id); });
      gone.forEach(id => removed.add(id));
      console.warn("One Editor hot exit:", e);
    }
  }

  const takeLeft = () => NotesDb.takeLeft(e => rules(e.items, e.gone, e.by)).catch(e => {
    console.warn("One Editor hot exit:", e);
    WindowSync.later(() => StatusBar.msg(T("Chưa lấy lại được phần gõ ngay trước khi đóng trang: {msg} — tải lại trang (F5) để thử lại.", { msg: e.message }), "bad"));
    return [];
  });

  // Stored record → tab (not shown yet).
  function load(r) {
    const d = Docs.create({ ...r, pending: false });
    known.set(r.id, NoteSync.known(r));
    if (r.kind === "folder") FolderItems.adopt(d, r.folder);
    if (r.kind === "trash") TrashTab.adopt(d);
    if (r.kind === "results") ResultsTab.adopt(d, r.results);
    if (r.kind === "settings") SettingsTab.adopt(d, r.settings);
    if (r.kind === "guide") GuideTab.adopt(d, r.guide);
    if (r.kind === "image") ImageTab.adopt(d, r.image);
    if (r.kind === "pdf") PdfTab.adopt(d, r.pdf);
    if (r.kind === "archive") ArchiveTab.adopt(d, r.archive);
    if (r.kind === "githist") GitHistoryTab.adopt(d, r.githist);
    const sealed = Locks.clean(r.sealed);
    if (r.kind === "note" && sealed) Object.assign(d, { sealed, readOnly: true, text: Locks.PLACEHOLDER() });
    return d;
  }

  async function restore() {
    let { docs, session, left } = await NotesDb.loadAll();
    const settled = left ? await takeLeft() : [];
    if (left) ({ docs, session } = await NotesDb.loadAll());
    for (const r of docs) if (r && typeof r.id === "string" && typeof r.text === "string" && r.kind !== "clone") load(r);
    const groups = session && Array.isArray(session.groups) ? session.groups.slice(0, Layouts.MAX) : [];
    if (session) CmSetup.settings.wrap = session.wrap !== false;
    Views.setLayout(session && Layouts.get(session.layout) ? session.layout : groups.length > 2 ? Layouts.forCount(groups.length) : "2c");
    groups.forEach((g, gi) => (Array.isArray(g.tabs) ? g.tabs : []).forEach(id => { const d = Docs.get(id); if (d) Views.add(d, gi); }));
    // Tabs missing from the layout (another browser tab wrote it last, or a crash): unsaved work comes back in View 1, the rest is dropped.
    for (const d of Docs.list()) if (d.kind !== "note" && Views.where(d.id) < 0) {
      if (d.dirty || d.edited) Views.add(d, 0); else Docs.remove(d.id);
    }
    Views.groups.slice(0, Views.count).forEach((g0, gi) => {
      const tabs = Views.tabsOf(gi), id = tabs.includes(groups[gi]?.active) ? groups[gi].active : tabs[0];
      if (id) Views.activate(gi, id, false);
    });
    if (session) Views.focus(session.focused);
    WindowSync.settled(settled);
  }

  function init() {
    Docs.on((type, doc) => {
      if (quietly || (type === "lang" && !doc.pending)) return;
      if (type === "remove") removed.add(doc.id); else if (type === "create") removed.delete(doc.id);
      if (type === "edit" || type === "dirty" && doc.dirty || type === "handEdited") touched.add(doc.id);
      schedule();
    });
    Views.onChange(() => { if (!quietly) schedule(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
    addEventListener("pagehide", leave);
    WindowSync.init();
    // Without IndexedDB nothing survives a reload: warn while there is unsaved work.
    addEventListener("beforeunload", e => {
      if (!stopped && (!NotesDb.ok || failed) && Docs.list().some(d => d.dirty || d.kind === "note" || d.edited)) e.preventDefault();
    });
  }

  // Before wiping storage: no more writes from this page.
  const stop = () => { stopped = true; clearTimeout(timer); };
  // A wipe / import that failed half-way: saving (and the unsaved-work warning) comes back.
  const resume = () => { stopped = false; schedule(); };

  return { init, restore, flush, schedule, stop, resume, secret, hidden, fromSecret, me, known, touched, touch, busy, quiet, load, takeLeft };
})();
