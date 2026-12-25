// Locked notes: with a password the note is stored only encrypted (hot exit writes { salt, iv, ct }); after F5 it opens locked until the password is typed again — the key is never stored.
const Locks = (() => {
  const PLACEHOLDER = () => T("🔒 Ghi chú đã khoá — Command Palette → “Ghi chú: mở khoá…” để nhập mật khẩu.");

  // Hot exit calls this for every unlocked note with a password, just before writing it.
  const sealDoc = async d => ({ salt: d.crypt.salt, it: d.crypt.it, ...(await Crypt.seal(Docs.text(d), d.crypt.key)) });
  // Clones and result tabs (format, preview, translate…) of a note would show its text: closed when it locks.
  const copies = doc => Docs.list().filter(d => d !== doc && HotExit.fromSecret(d, x => x === doc));
  function closeCopies(doc) {
    const list = copies(doc);
    // "edited" would keep a result as a plain note.
    list.forEach(d => { d.edited = false; Views.close(d.id, true); if (Docs.get(d.id)) Docs.remove(d.id); });
    Views.forget(new Set([doc.id, ...list.map(d => d.id)]));
  }

  const editedCopies = doc => copies(doc).some(d => d.edited);

  // Plain copies made before the password: local history snapshots and the text inside saved sessions.
  async function dropPlainCopies(doc) {
    try {
      const recs = await NotesDb.histList(), ids = recs.filter(r => r.key === "note:" + doc.id).map(r => r.id);
      if (ids.length) await NotesDb.histWrite(null, "", ids);
      const ss = await NotesDb.getMeta("sessions");
      if (Array.isArray(ss)) await NotesDb.putMeta("sessions", ss.map(a => ({ ...a, payload: { ...a.payload, groups: (a.payload?.groups || []).map(g => ({ ...g, tabs: (g.tabs || []).map(t => t && t.id === doc.id ? { ...t, text: undefined } : t) })) } })));
    } catch (e) { StatusBar.msg(T("Không xoá được bản thường cũ của ghi chú (lịch sử / phiên): {msg}", { msg: e.message }), "warn"); }
  }

  // Shows new text in the tab (read-only while locked), like a file re-read from disk.
  function show(doc, text, readOnly) {
    Object.assign(doc, { text, state: null, marks: Bookmarks.linesOf(doc), readOnly, langApplied: null });
    const gi = Views.where(doc.id);
    if (gi >= 0 && Views.groups[gi].active === doc.id) Views.activate(gi, doc.id, false);
    Docs.update(doc, {});
  }

  async function lock(doc) {
    if (doc.kind !== "note" || doc.sealed) return;
    const pw = await Crypt.ask({ title: T("Đặt mật khẩu cho “{name}”", { name: doc.name }), confirm: true });
    if (!pw) return;
    const salt = Crypt.b64u(Crypt.salt());
    doc.crypt = { key: await Crypt.key(pw, Crypt.unb64u(salt)), salt, it: Crypt.ITER };
    HotExit.touch(doc);
    Docs.update(doc, {});
    // Their stored records still hold the plain text.
    copies(doc).forEach(d => { d.pending = true; });
    if (!await HotExit.flush()) { StatusBar.msg(T("Đã đặt mật khẩu nhưng chưa lưu được — bản cũ chưa mã hoá vẫn còn trong trình duyệt."), "bad"); return; }
    // The save found a newer text from another window: the locked text went to a copy, WindowSync said so.
    if (!doc.crypt) return;
    await dropPlainCopies(doc);
    StatusBar.msg(T("🔒 “{name}” giờ chỉ lưu dạng mã hoá. Quên mật khẩu là không mở lại được.", { name: doc.name }), "good");
  }

  async function relock(doc) {
    if (!doc.crypt) { StatusBar.msg(T("Ghi chú này chưa có mật khẩu."), "warn"); return; }
    const typed = copies(doc).filter(d => d.edited).length;
    if (typed && !confirm(T("{n} tab kết quả của ghi chú này đã sửa tay sẽ bị đóng và bỏ. Khoá lại?", { n: typed }))) return;
    doc.sealed = await sealDoc(doc);
    doc.crypt = null;
    closeCopies(doc);
    show(doc, PLACEHOLDER(), true);
    await HotExit.flush();
    StatusBar.msg(T("🔒 Đã khoá “{name}”.", { name: doc.name }), "good");
  }

  async function unlock(doc) {
    if (!doc.sealed) { StatusBar.msg(T("Ghi chú này không bị khoá."), "warn"); return; }
    const pw = await Crypt.ask({ title: T("Mật khẩu của “{name}”", { name: doc.name }) });
    if (!pw) return;
    try {
      const it = doc.sealed.it || 310000, k = await Crypt.key(pw, Crypt.unb64u(doc.sealed.salt), it), text = await Crypt.unseal(doc.sealed, k);
      doc.crypt = { key: k, salt: doc.sealed.salt, it };
      doc.sealed = null;
      show(doc, text, false);
      StatusBar.msg(T("🔓 Đã mở khoá “{name}” — vẫn lưu dạng mã hoá; F5 / đóng trang là khoá lại.", { name: doc.name }), "good");
    } catch { StatusBar.msg(Crypt.bad().message, "bad"); }
  }

  async function removePassword(doc) {
    if (doc.sealed) { StatusBar.msg(T("Mở khoá ghi chú trước."), "warn"); return; }
    if (!doc.crypt || !confirm(T("Bỏ mật khẩu — “{name}” sẽ lưu dạng thường trong trình duyệt?", { name: doc.name }))) return;
    doc.crypt = null;
    HotExit.touch(doc);
    Docs.update(doc, {});
    StatusBar.msg(T("Đã bỏ mật khẩu của “{name}”.", { name: doc.name }), "good");
  }

  // Untrusted stored { salt, iv, ct, it }.
  const clean = s => s && typeof s.salt === "string" && typeof s.iv === "string" && typeof s.ct === "string" ? { salt: s.salt, iv: s.iv, ct: s.ct, it: Number.isInteger(s.it) ? s.it : 310000 } : null;

  // Another window saved this note encrypted: its new text when the key typed here still opens it, else null.
  async function peek(doc, sealed) {
    if (!doc.crypt || doc.crypt.salt !== sealed.salt) return null;
    return Crypt.unseal(sealed, doc.crypt.key).catch(() => null);
  }
  function adoptLocked(doc, sealed) {
    Object.assign(doc, { sealed, crypt: null });
    closeCopies(doc);
    show(doc, PLACEHOLDER(), true);
  }

  return { sealDoc, clean, peek, closeCopies, editedCopies, adoptLocked, lock, relock, unlock, removePassword, PLACEHOLDER };
})();
