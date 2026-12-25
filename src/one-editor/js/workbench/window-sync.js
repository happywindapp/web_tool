// Several One Editor windows on the same notes: puts the outcome of a save (NoteSync) into the tabs and tells the other windows, whose untouched tabs then load the newer text.
const WindowSync = (() => {
  let channel = null;
  const activeIn = doc => Views.groups.find(g => g.active === doc.id && g.i < Views.count);
  const say = (text, cls, onClick, tip) => StatusBar.msg(text, cls, onClick || null, tip);

  // One undo step; cursor, folds and bookmarks outside the change stay.
  function edit(doc, changes) {
    const spec = { changes, annotations: CM.commands.isolateHistory.of("full") }, g = Views.groups.find(x => x.active === doc.id);
    if (g) { g.view.dispatch(spec); return; }
    const tr = doc.state.update(spec);
    doc.state = tr.state;
    CloneSync.forward(doc, tr.changes, false);
    Docs.edited(doc, false);
  }

  function setText(doc, text) {
    if (!doc.state && Docs.family(doc).length > 1) Docs.ensureState(doc);
    if (!doc.state) { doc.text = text; doc.marksLive = false; Docs.edited(doc, false); return; }
    const old = doc.state.doc.toString();
    if (old !== text) edit(doc, FormatActions.minimalChange(old, text));
  }

  // Shows a plain (or re-read from disk) record in a tab that has no edits of its own.
  function show(doc, rec) {
    if (rec.stale) {
      if (!rec.handle) return;
      Object.assign(doc, { handle: rec.handle, stale: true, dirty: false });
      FileOpen.reload(doc);
      return;
    }
    const wasStale = doc.stale || !!doc.sealed;
    if (wasStale) Object.assign(doc, { stale: false, sealed: null, crypt: null, readOnly: !!rec.readOnly, state: null, text: rec.text, langApplied: null });
    else setText(doc, rec.text);
    Object.assign(doc, { crypt: null, eol: rec.eol || "\n", bom: !!rec.bom, enc: rec.enc || "utf-8", eolMixed: !!rec.eolMixed, eolList: rec.eolList || null, edited: !!rec.edited });
    const g = Views.groups.find(x => x.active === doc.id);
    if (g && wasStale) Views.activate(g.i, doc.id, false);
    if (doc.eolMixed && doc.eolList && doc.state) Views.applyEffect(doc, MixedEol.effect(doc.state.doc, doc.eolList));
  }

  // A PDF tab is built again from the stored record, as after F5. → the new tabs, the first one shown when the old one was.
  function replacePdf(doc, recs) {
    const at = Views.where(doc.id), shown = !!activeIn(doc);
    return HotExit.quiet(() => {
      if (at >= 0) Views.close(doc.id, true);
      if (Docs.get(doc.id)) Docs.remove(doc.id);
      const tabs = recs.map(HotExit.load);
      if (at >= 0) { tabs.forEach(d => Views.add(d, at)); if (shown) Views.activate(at, tabs[0].id, false); }
      return tabs;
    });
  }

  // → false when the tab was edited meanwhile or its password result tabs hold typed text: the next save compares again. saving: called by the save that owns the tab.
  async function adopt(doc, rec, saving = true) {
    if (doc.kind === "pdf" || rec.kind === "pdf") { replacePdf(doc, [rec]); return true; }
    const sealed = Locks.clean(rec.sealed), text = sealed ? await Locks.peek(doc, sealed) : null;
    if (Docs.get(doc.id) !== doc || HotExit.touched.has(doc.id) || (!saving && (doc.pending || HotExit.busy(doc.id)))) return false;
    if (sealed && text === null && Locks.editedCopies(doc)) return false;
    HotExit.quiet(() => {
      if (doc.kind !== rec.kind) Object.assign(doc, { kind: rec.kind, link: rec.link || null });
      if (sealed && text === null) Locks.adoptLocked(doc, sealed);
      else if (sealed) setText(doc, text);
      else show(doc, rec);
      if (rec.name && rec.name !== doc.name) Docs.rename(doc, rec.name);
      doc.refs = NoteRefs.clean(rec.refs);
      Docs.update(doc, { dirty: !!rec.dirty }, "dirty");
      if ((rec.lang || "") !== doc.lang) Docs.update(doc, { lang: rec.lang || "" }, "lang");
    });
    doc.pending = false;
    HotExit.touched.delete(doc.id);
    HotExit.known.set(doc.id, NoteSync.known(rec));
    return true;
  }

  function merge(doc, res, item) {
    // Typed during the save: the next save merges again, from the text just stored for this window.
    if (HotExit.touched.has(doc.id)) { HotExit.known.set(doc.id, { ...NoteSync.known(item.rec), rev: item.known.rev, at: item.known.at }); return; }
    HotExit.quiet(() => {
      Docs.ensureState(doc);
      edit(doc, ThreeWayPure.changes(res.hunks, item.rec.text));
      if (res.rec.name !== doc.name) Docs.rename(doc, res.rec.name);
      doc.refs = NoteRefs.clean(res.rec.refs);
    });
    doc.pending = false;
    HotExit.touched.delete(doc.id);
    HotExit.known.set(doc.id, NoteSync.known(res.rec));
    say(T("Đã gộp phần sửa của cửa sổ khác vào “{name}” — Ctrl+Z để bỏ phần gộp.", { name: doc.name }), "good");
  }

  const compare = (copy, name, cur) => () => {
    if (!Docs.get(copy.id)) return;
    if (copy.sealed || cur.sealed || copy.kind === "pdf") Views.open(copy); else ReadOnlyCompare.open(copy, name, cur.text);
  };
  function tellCopy(copy, cur) {
    const plain = !!cur.sealed && !copy.crypt && !copy.sealed;
    say(T("“{name}” bị sửa trùng chỗ ở cửa sổ khác — giữ cả hai bản, bản của bạn là ghi chú “{copy}”.", { name: cur.name, copy: copy.name }) + " " + (plain ? T("Bản này chưa có mật khẩu.") : cur.sealed || copy.kind === "pdf" ? T("Bấm để mở.") : T("Bấm để so sánh.")), "warn", compare(copy, cur.name, cur), cur.sealed ? T("Mở ghi chú") : T("So sánh hai bản"));
  }

  // The text typed here moves to a new note that takes the tab's place (undo history and cursor included); the tab itself shows the other window's text.
  async function split(doc, res) {
    if (doc.kind === "pdf") { const late = HotExit.touched.delete(doc.id), [copy] = replacePdf(doc, [{ ...res.copy, pdf: PdfTab.saved(doc) }, res.rec]); if (late) { HotExit.touch(copy); HotExit.schedule(); } tellCopy(copy, res.rec); return; }
    const at = Views.where(doc.id), g = activeIn(doc), focus = !!g && Views.focused === g.i && g.view.hasFocus, late = HotExit.touched.has(doc.id);
    const copy = HotExit.quiet(() => {
      if (g) doc.scrollTop = g.view.scrollDOM.scrollTop;
      const c = Docs.create({ ...res.copy, text: Docs.text(doc), pending: false });
      Object.assign(c, { crypt: doc.crypt, sealed: doc.sealed, readOnly: doc.readOnly, scrollTop: doc.scrollTop });
      if (doc.state) Object.assign(c, { state: doc.state, text: "", marksLive: doc.marksLive });
      if (at >= 0) { Views.add(c, at); if (g) Views.activate(at, c.id, focus); }
      return c;
    });
    HotExit.known.set(copy.id, NoteSync.known(res.copy));
    HotExit.touched.delete(doc.id);
    await adopt(doc, res.rec);
    if (late) { HotExit.touch(copy); HotExit.schedule(); }
    tellCopy(copy, res.rec);
  }

  // After a save: items = id → what was sent.
  async function saved(out, items) {
    for (const res of out.results) {
      const doc = Docs.get(res.id);
      if (res.act === "put") HotExit.known.set(res.id, NoteSync.known(res.put));
      else if (!doc) { if (res.copy) HotExit.quiet(() => HotExit.load(res.copy)); }
      else if (res.act === "merge") merge(doc, res, items.get(res.id));
      else if (res.act === "copy") await split(doc, res);
      else await adopt(doc, res.rec);
    }
    out.kept.forEach(keep);
    tell(out);
  }

  function keep(cur) {
    if (cur.kind === "note" && !Docs.get(cur.id)) {
      HotExit.quiet(() => HotExit.load(cur));
      say(T("Không xoá “{name}”: cửa sổ khác vừa sửa ghi chú này.", { name: cur.name }), "warn");
    } else if (cur.kind !== "note") say(T("Đã đóng “{name}” ở đây; bản chưa lưu của cửa sổ khác vẫn được giữ.", { name: cur.name }), "warn");
  }

  // Start of a page: what the last page left behind when it closed.
  let first = [];
  function settled(outs) {
    for (const out of outs) {
      tell(out);
      for (const res of out.results) if (res.act === "copy") {
        const copy = Docs.get(res.copy.id) || HotExit.quiet(() => HotExit.load(res.copy));
        HotExit.quiet(() => Views.add(copy, Math.max(0, Views.where(res.id))));
        first.push(() => tellCopy(copy, res.rec));
      } else if (res.act === "merge") first.push(() => say(T("Đã gộp phần sửa của cửa sổ khác vào “{name}”.", { name: res.rec.name }), "good"));
      for (const cur of out.kept) if (cur.kind === "note") first.push(() => say(T("Không xoá “{name}”: cửa sổ khác vừa sửa ghi chú này.", { name: cur.name }), "warn"));
    }
  }
  const later = fn => first.push(fn);
  // Called once the page is ready, so the start messages do not cover it.
  const report = () => { first.splice(0).forEach(f => f()); };

  function tell(out) {
    const ids = out.results.filter(r => NoteSync.own(r.put || r.rec)).map(r => r.id);
    if (channel && (ids.length || out.dropped.length)) channel.postMessage({ saved: ids, gone: out.dropped });
  }

  // Tabs of these ids without edits of their own load the stored record when another window wrote it; edited ones are compared by their next save.
  const waiting = new Set();
  const idle = () => { if (waiting.size) { const ids = [...waiting]; waiting.clear(); check(ids).catch(e => console.warn("One Editor window sync:", e)); } };
  async function check(ids) {
    ids.filter(HotExit.busy).forEach(id => waiting.add(id));
    const mine = ids.filter(id => Docs.get(id) && HotExit.known.has(id) && !HotExit.touched.has(id) && !Docs.get(id).pending && !HotExit.busy(id) && Docs.get(id).kind !== "pdf");
    for (const rec of await NotesDb.docsOf(mine)) {
      const doc = Docs.get(rec.id);
      if (!doc || doc.pending || NoteSync.same(rec, HotExit.known.get(rec.id), HotExit.me)) continue;
      if (!NoteSync.own(rec) && !NoteSync.own(doc)) continue;
      const before = Docs.text(doc);
      if (await adopt(doc, rec, false) && activeIn(doc) && Docs.text(doc) !== before) say(T("“{name}” vừa cập nhật từ cửa sổ khác.", { name: doc.name }));
    }
  }

  function gone(id) {
    const doc = Docs.get(id);
    if (!doc || doc.kind !== "note" || doc.pending || HotExit.touched.has(id) || HotExit.busy(id)) return;
    // Result tabs of a password note would be stored as plain text once their source is gone.
    if (HotExit.secret(doc)) { if (Locks.editedCopies(doc)) return; HotExit.quiet(() => Locks.closeCopies(doc)); }
    const shown = !!activeIn(doc);
    HotExit.quiet(() => { Views.close(id, true); Views.forget(new Set([id])); Docs.remove(id); });
    if (shown) say(T("“{name}” đã bị xoá ở cửa sổ khác.", { name: doc.name }), "warn");
  }

  function init() {
    const quietly = p => p.catch(e => console.warn("One Editor window sync:", e));
    try {
      channel = new BroadcastChannel("web_tool.one-editor");
      channel.onmessage = e => { if (Array.isArray(e.data?.gone)) e.data.gone.forEach(gone); if (Array.isArray(e.data?.saved)) quietly(check(e.data.saved)); };
    } catch { /* no channel: the check on return is enough */ }
    // Messages do not reach a frozen page, and some browsers have no channel for file://.
    const open = () => Views.groups.flatMap(g => g.tabs);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) quietly(check(open())); });
    addEventListener("pageshow", e => { if (e.persisted) quietly(HotExit.takeLeft().then(outs => { settled(outs); return check(open()); }).then(report)); });
  }

  return { init, saved, settled, report, check, idle, later };
})();
