// The text a file tab last shared with its file on disk (opened, re-read, saved): the Base of a 3-way merge when both sides change. RAM only, per original tab; the reason is kept when there is none.
const DiskBase = (() => {
  const LIMITS = { file: 5 * 1024 * 1024, total: 25 * 1024 * 1024 }, kept = new Map(), missing = new Map();
  let used = 0;
  // V8 keeps 1 byte per character for Latin-1 text, 2 as soon as one character is outside it.
  const bytesOf = s => /[^\x00-\xff]/.test(s) ? s.length * 2 : s.length;

  function drop(id, why = "") {
    const b = kept.get(id);
    if (b) { used -= b.bytes; kept.delete(id); }
    if (why) missing.set(id, why); else missing.delete(id);
  }

  // Over the total: oldest baselines go first, tabs without unsaved work before the others.
  function room(bytes) {
    for (const dirtyToo of [false, true]) for (const id of [...kept.keys()]) {
      if (used + bytes <= LIMITS.total) return;
      if (dirtyToo || !Docs.get(id)?.dirty) drop(id, "total");
    }
  }

  function set(doc, text) {
    const id = Docs.root(doc).id;
    drop(id);
    if (typeof text !== "string") return;
    const bytes = bytesOf(text);
    if (bytes > LIMITS.file) { missing.set(id, "file"); return; }
    room(bytes);
    kept.set(id, { text, bytes });
    used += bytes;
  }

  const get = doc => kept.get(Docs.root(doc).id)?.text;
  const limited = doc => ["file", "total"].includes(missing.get(Docs.root(doc).id));
  const has = doc => kept.has(Docs.root(doc).id);
  // Why there is no Base: over a limit, or the tab was restored after F5 / reopened with its unsaved text.
  function why(doc) {
    const w = missing.get(Docs.root(doc).id), mb = n => I18n.num(n / 1048576);
    return w === "file" ? T("bản gốc lớn hơn {mb} MB nên không giữ trong bộ nhớ", { mb: mb(LIMITS.file) })
      : w === "total" ? T("các bản gốc vượt {mb} MB nên bản gốc của tab này đã được bỏ", { mb: mb(LIMITS.total) }) : T("không còn bản gốc (tab được khôi phục sau khi tải lại trang)");
  }

  return { set, get, has, limited, why, drop, LIMITS, get used() { return used; } };
})();
