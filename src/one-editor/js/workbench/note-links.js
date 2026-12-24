// Links between notes: [[Name]] finds a note by name / alias; once a name changes hands (rename, second note with that name, delete) the notes linking to it remember the ID, so the link still opens the same note. Locked notes: remembered in RAM only.
const NoteLinks = (() => {
  const names = new Map(), heard = [], K = NoteRefs.key;
  const isNote = d => !!d && d.kind === "note";
  const text = d => d.sealed ? "" : Docs.text(d);
  const byName = k => [...names].filter(([, x]) => x === k).map(([id]) => id);
  const byAlias = k => Docs.notes().filter(d => { const t = text(d); return t.startsWith("---") && NoteRefs.front(t).aliases.some(a => K(a) === k); }).map(d => d.id);
  const rootOf = d => d ? Docs.root(d) : null;

  const changed = Dom.debounce(() => { heard.forEach(f => f()); redraw(); }, 120);
  function setRef(note, k, id) { note.refs = { ...note.refs, [k]: id }; note.pending = true; HotExit.schedule(); changed(); }
  // The name k is about to stop meaning only this note: write its ID down where it is used.
  function bind(k, id) { for (const n of Docs.notes()) if (!n.sealed && !NoteRefs.own(n.refs, k)) { const t = text(n); if (t.includes("[[") && NoteRefs.names(t).has(k)) setRef(n, k, id); } }

  function sync(d) {
    const now = isNote(d) && Docs.get(d.id) === d ? K(d.name) : null, was = names.get(d.id) ?? null;
    if (now === was) return;
    for (const k of [was, now]) if (k !== null) { const o = byName(k); if (o.length === 1) bind(k, o[0]); }
    // A name nobody had: until now the links reached the one note with that alias.
    if (now !== null && !byName(now).length) { const o = byAlias(now).filter(id => id !== d.id); if (o.length === 1) bind(now, o[0]); }
    if (now === null) names.delete(d.id); else names.set(d.id, now);
    changed();
  }

  function init() {
    Docs.notes().forEach(d => names.set(d.id, K(d.name)));
    Docs.on((type, d) => { if (type !== "edit") sync(d); });
  }

  const resolve = (src, k) => NoteRefs.resolve(src?.refs, k, id => isNote(Docs.get(id)), byName, byAlias);

  // raw = what stands between the brackets: name[#heading][|label].
  function parts(raw) { const m = /^([^#|\\]*)(?:#([^|\\]*))?/.exec(raw); return { name: m[1].trim(), head: (m[2] || "").trim() }; }
  const slugOf = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");

  function open(note, { head = "", line = 0, from = null } = {}) {
    const at = Views.where(note.id), gi = at >= 0 ? at : from && Views.where(from.id) >= 0 ? Views.where(from.id) : Views.focused;
    Views.open(note, gi);
    if (head && !note.sealed) { const i = text(note).split("\n").findIndex(s => /^ {0,3}#{1,6}[ \t]/.test(s) && slugOf(s.replace(/^[ #\t]+/, "")) === slugOf(head)); line = i + 1; if (!line) StatusBar.msg(T("Ghi chú “{name}” không có tiêu đề “{head}”.", { name: note.name, head }), "warn"); }
    if (line) Views.revealLine(note, line);
    PhoneLayout.show(Views.where(note.id) + 1);
  }

  function create(name, src) {
    const k = K(name), old = NoteRefs.own(src?.refs, k), doc = Docs.create({ kind: "note", name, lang: "Markdown", text: "# " + name + "\n\n" });
    if (old) setRef(src, k, doc.id);
    open(doc, { from: src });
  }

  const item = (d, run) => ({ label: "📝 " + d.name, detail: (d.sealed || d.crypt ? "🔒 " : text(d).replace(/\s+/g, " ").trim().slice(0, 60) + " · ") + new Date(d.updated).toLocaleString(I18n.lang === "vi" ? "vi-VN" : "en-GB"), run });
  // Chooses the target of this name in this note; the ID is kept from then on.
  function choose(src, name, ids = null, then = open) {
    const k = K(name), list = (ids || Docs.notes().filter(d => d !== src).map(d => d.id)).map(Docs.get).filter(Boolean);
    QuickPick.pick([...list.map(d => item(d, () => { setRef(src, k, d.id); then(d, { from: src }); })), ...(ids ? [] : [{ label: "＋ " + T("Tạo ghi chú “{name}”", { name }), detail: "", run: () => create(name, src) }])], T("“{name}” trỏ tới ghi chú nào?", { name }));
  }

  function follow(srcId, raw) {
    const src = rootOf(Docs.get(srcId)), { name, head } = parts(raw);
    if (!name) return;
    const r = resolve(src, K(name));
    if (r.id) open(Docs.get(r.id), { head, from: src });
    else if (r.many) choose(src, name, r.many);
    else if (r.gone) { StatusBar.msg(T("Ghi chú “{name}” đã bị xoá — chọn đích khác hoặc tạo mới.", { name }), "warn"); choose(src, name); }
    else if (confirm(T("Chưa có ghi chú “{name}”. Tạo mới?", { name }))) create(name, src);
  }

  // The link under the cursor of a note, or null (Alt+F12 asks this first).
  function atCursor() {
    const d = rootOf(Views.activeDoc());
    if (!isNote(d) || !Views.activeView()) return null;
    const { state } = Views.activeView(), head = state.selection.main.head, line = state.doc.lineAt(head), at = head - line.from;
    for (const m of line.text.matchAll(/\[\[([^[\]\n]{1,700})\]\]/g)) if (m.index <= at && at <= m.index + m[0].length) return { id: d.id, raw: m[1] };
    return null;
  }

  // Preview: colour and tooltip of each link from what it resolves to now.
  function decorate(root, srcId) {
    const src = rootOf(Docs.get(srcId));
    for (const a of root.matches?.("a[data-wiki]") ? [root] : root.querySelectorAll?.("a[data-wiki]") || []) {
      const { name } = parts(a.dataset.wiki), r = resolve(src, K(name)), cls = r.id ? "" : r.many ? " many" : r.gone ? " gone" : " none";
      a.className = "md-wiki" + cls;
      a.title = (r.id ? "→ " + Docs.get(r.id).name : r.many ? T("{n} ghi chú cùng tên — bấm để chọn", { n: r.many.length }) : r.gone ? T("Ghi chú đã bị xoá — bấm để chọn đích khác") : T("Chưa có ghi chú này — bấm để tạo")) + " (Ctrl+Click)";
    }
  }
  // Open previews of notes with links follow a name change; one being edited is left alone.
  function redraw() {
    for (const d of Docs.list()) if (d.kind === "output" && d.link?.op === "preview" && Views.where(d.id) >= 0) {
      const src = Docs.get(d.link.src), gi = Views.where(d.id);
      if (isNote(rootOf(src)) && !src.sealed && Docs.text(src).includes("[[") && !Views.groups[gi].el.querySelector(".pv-md:focus-within")) OutputLink.run(src, "preview", true);
    }
  }

  // Command: insert a link to a chosen note at the cursor.
  function insert() {
    const src = rootOf(Views.activeDoc());
    if (Views.activeView()?.state.readOnly && isNote(src) && !src.sealed) { StatusBar.msg(T("Tab chỉ đọc — không đổi được."), "warn"); return; }
    if (!isNote(src) || src.sealed) { StatusBar.msg(T("Mở một ghi chú trước — liên kết [[…]] chỉ dùng trong ghi chú."), "warn"); return; }
    QuickPick.pick(Docs.notes().filter(d => d !== src).sort((a, b) => b.updated - a.updated).map(d => item(d, () => put(src, d))), T("Chèn liên kết tới ghi chú nào?"));
  }
  const shown = d => d.name.replace(/[[\]|#\\\n]+/g, " ").trim();
  function put(src, d) {
    const v = Views.activeView(), name = shown(d);
    v.dispatch(v.state.replaceSelection("[[" + name + "]]"), { userEvent: "input.complete" });
    if (resolve(src, K(name)).id !== d.id) setRef(src, K(name), d.id);
    v.focus();
  }

  // Autocomplete after "[[" in a note.
  function complete(c) {
    const m = c.matchBefore(/\[\[[^[\]|#\n]{0,80}$/), src = m && rootOf(Views.activeDoc());
    if (!m || !isNote(src)) return null;
    return { from: m.from + 2, validFor: /^[^[\]|#\n]*$/, options: Docs.notes().filter(d => d !== src).map(d => ({ label: shown(d), type: "text", apply: (v, _c, from, to) => {
      const name = shown(d), end = v.state.sliceDoc(to, to + 2) === "]]" ? to + 2 : to;
      v.dispatch({ changes: { from, to: end, insert: name + "]]" }, selection: { anchor: from + name.length + 2 }, userEvent: "input.complete" });
      if (resolve(src, K(name)).id !== d.id) setRef(src, K(name), d.id);
    } })) };
  }

  // Deleting keeps a copy in RAM: a click on the status line or the command brings the note back under its ID, so links to it work again.
  const deleted = [];
  function bring(x) {
    const i = deleted.indexOf(x), { keep, sealed, crypt } = x;
    if (i < 0) return;
    deleted.splice(i, 1);
    if (Docs.get(keep.id)) return;
    const back = Docs.create(keep);
    Object.assign(back, { sealed, crypt });
    Docs.update(back, {});
    StatusBar.msg(T("✔ Đã khôi phục ghi chú “{name}”.", { name: keep.name }), "good");
    return back;
  }
  function restore() {
    if (!deleted.length) { StatusBar.msg(T("Chưa xoá ghi chú nào từ lúc mở trang."), "warn"); return; }
    QuickPick.pick(deleted.slice().reverse().map(x => item({ ...x.keep, sealed: x.sealed, crypt: x.crypt }, () => { const d = bring(x); if (d) open(d); })), T("Khôi phục ghi chú"));
  }
  function remove(d) {
    const x = { sealed: d.sealed, crypt: d.crypt, keep: { id: d.id, kind: "note", name: d.name, lang: d.lang, text: Docs.text(d), updated: d.updated, marks: Bookmarks.linesOf(d), eol: d.eol, eolMixed: d.eolMixed, bom: d.bom, enc: d.enc, spell: d.spell, refs: d.refs, daily: d.daily, readOnly: d.readOnly } };
    deleted.push(x);
    if (deleted.length > 50) deleted.shift();
    Views.close(d.id, true);
    Views.forget(new Set([d.id]));
    Docs.remove(d.id);
    StatusBar.msg(T("Đã xoá ghi chú “{name}”. Bấm vào đây để khôi phục (tới khi tải lại trang).", { name: d.name }), "good", () => { bring(x); }, T("Khôi phục ghi chú"));
  }

  return { init, resolve, parts, follow, choose, create, open, atCursor, decorate, insert, complete, remove, restore, setRef, onChange: f => heard.push(f) };
})();
