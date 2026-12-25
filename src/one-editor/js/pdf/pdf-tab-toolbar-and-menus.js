// 📕 PDF tab actions: page-list edits with undo, range select, keys, password form, extract / insert, Save (overwrite keeps the old bytes for one-click undo).
const PdfEdit = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const WARN = 100 << 20;
  const pristine = t => t.srcs.length === 1 && t.pages.length === t.srcs[0].n && t.pages.every((p, k) => p.s === 0 && p.i === k && !p.r && !p.c && !p.o) && !PdfDocState.edited(t);

  // Hot exit form of the edits: page list + inserted files while they fit + bookmarks / form / signatures.
  function remember(t) {
    const clean = pristine(t), extra = t.srcs.slice(1).map(s => (s ? { name: s.name, blob: s.blob } : null));
    const fits = extra.reduce((a, x) => a + (x?.blob.size || 0), 0) <= PdfTab.KEEP;
    t.rec.state = clean ? null : { pages: PdfModel.plain(t.pages), extra: fits ? extra : [], ...PdfDocState.save(t) };
    HotExit.touch(t.doc);
    if (t.doc.dirty !== !clean) Docs.update(t.doc, { dirty: !clean });
    else Docs.update(t.doc, {});
  }

  // pages: new page list (old one goes to undo with the bookmarks); sel: keys to select (default: what is left of the selection).
  function apply(t, pages, sel, outline = t.outline) {
    if (t.busy) return;
    if (outline === t.outline && (pages === t.pages || PdfModel.same(pages, t.pages))) return;
    t.hist.push({ pages: t.pages, outline: t.outline });
    t.pages = pages;
    t.outline = outline;
    const keys = new Set(pages.map(p => p.k));
    t.sel = new Set(sel || [...t.sel].filter(k => keys.has(k)));
    remember(t);
    PdfView.paint(t);
  }
  const step = (t, back) => {
    const s = back ? t.hist.undo({ pages: t.pages, outline: t.outline }) : t.hist.redo({ pages: t.pages, outline: t.outline });
    if (!s) return;
    t.pages = s.pages;
    // undefined = taken before the bookmarks were read ⇒ the file's own.
    t.outline = s.outline === undefined ? t.outline0 : s.outline;
    t.mkSel = null;
    const keys = new Set(s.pages.map(x => x.k));
    t.sel = new Set([...t.sel].filter(k => keys.has(k)));
    remember(t);
    PdfView.paint(t);
  };

  const neighbour = t => { const k = t.pages.findLastIndex(p => t.sel.has(p.k)); return t.pages[k >= 0 ? k : t.pages.length - 1]; };
  async function blank(t) {
    const p = neighbour(t);
    let size = { w: 595, h: 842 };
    if (p?.s < 0) size = { w: p.w, h: p.h };
    else if (p) size = await PdfEngine.size(t.srcs[p.s].pdf, p.i).catch(e => { console.warn("One Editor PDF blank page size:", e); return size; });
    // Same shape as the neighbour looks after its ⟳ turn.
    if (p?.r % 180) size = { w: size.h, h: size.w };
    const r = PdfModel.blank(t.pages, t.sel, size);
    apply(t, r.pages, r.added);
  }

  function selectRange(t) {
    const inp = t.ui.range, r = PdfRange.parse(inp.value, t.pages.length);
    inp.classList.toggle("bad", !!r.err);
    if (r.err) { StatusBar.msg(T("Khoảng trang không hiểu được: “{part}”", { part: r.err }), "bad"); return; }
    t.sel = new Set(r.pages.map(k => t.pages[k].k));
    t.anchor = t.cur = t.pages[r.pages[0]]?.k ?? null;
    PdfView.paint(t);
  }

  // A tab of the other view gets the selected pages as a new, unsaved PDF.
  async function extract(t) {
    const picked = PdfModel.pick(t.pages, t.sel);
    if (!picked.length) return;
    const idx = t.pages.map((p, k) => (t.sel.has(p.k) ? k : -1)).filter(k => k >= 0);
    const name = t.doc.name.replace(/\.pdf$/i, "") + "-p" + PdfRange.format(idx).replace(/\s/g, "").replace(/,/g, "_") + ".pdf";
    const bytes = await busy(t, T("Đang tạo file PDF…"), async () => { await PdfDocState.ready(t); return PdfBuild.build(srcList(t), picked, encryptOf(t), PdfDocState.extra(t, picked, { outline: true }), noted(t)); });
    if (!bytes) return;
    bareNote(t, picked);
    await toTab(t, bytes, name);
    report(t, T("Đã trích {n} trang ra “{name}” (chưa lưu).", { n: picked.length, name }));
  }
  // Made from a protected file, or holding a signature not "remembered" ⇒ what it produces is not written to IndexedDB by hot exit.
  const secret = t => !!t && (t.srcs.some(s => s?.password != null) || t.pages.some(p => (p.o || []).some(x => !t.imgs?.get(x.id)?.kept)));
  const temp = (t, init) => { const d = Docs.create({ kind: "temp", ...init }); if (secret(t)) d.noKeep = true; return d; };
  // New, unsaved PDF tab in the view beside t (or the focused view when t is null).
  async function toTab(t, bytes, name, hide = secret(t)) {
    const at = t ? Views.where(t.doc.id) : -1, gi = t && Views.count > 1 ? Views.other(at >= 0 ? at : Views.focused) : Views.focused;
    const doc = await PdfTab.open(new File([bytes], name, { type: "application/pdf" }), { name, gi, secret: hide });
    Docs.update(doc, { dirty: true });
    return doc;
  }

  // Masked password box (prompt() shows the text to anyone watching the screen) → string, or null when cancelled.
  const askPassword = (name, wrong) => new Promise(done => {
    const inp = el("input");
    let val = null;
    Object.assign(inp, { type: "password", autocomplete: "off", placeholder: T("Mật khẩu") });
    const ui = SplitJoin.dialog(wrong ? T("Sai mật khẩu — nhập lại mật khẩu của “{name}”:", { name }) : T("“{name}” có mật khẩu — nhập mật khẩu:", { name }), [inp], T("Mở"), async () => { if (!inp.value) return false; val = inp.value; return true; });
    ui.dlg.addEventListener("close", () => done(val));
    requestAnimationFrame(() => inp.focus());
  });
  // → { pdf, n, password } or null when the user gives up on the password; throws on a broken file.
  async function openFile(file) {
    if (file.size > PdfTab.VIEW_MAX) throw new Error(T("“{name}” lớn hơn {mb} MB — tab PDF không mở file cỡ này.", { name: file.name, mb: PdfTab.VIEW_MAX >> 20 }));
    let o = await PdfEngine.open(file), pw;
    while (o.need) {
      pw = await askPassword(file.name, o.wrong);
      if (pw == null) return null;
      o = await PdfEngine.open(file, pw);
    }
    return { pdf: o.doc, n: o.doc.numPages, password: o.encrypted ? pw || "" : null, flags: o.flags };
  }

  // ＋📄: pages of other PDFs after (or before) the selection (each file once; a protected one asks for its password).
  async function insertFile(t, before = false) {
    let picked;
    try { picked = await LocalFs.pickFiles(); } catch (e) { StatusBar.msg(e.message, "bad"); return; }
    const other = picked.filter(x => !PdfTab.isPdf(x.file.name)).map(x => x.file.name);
    if (other.length) StatusBar.msg(T("Bỏ qua file không phải PDF: {list}", { list: other.join(", ") }), "warn");
    picked = picked.filter(x => PdfTab.isPdf(x.file.name));
    for (const { file } of picked) {
      try {
        const o = await openFile(file);
        if (!o) continue;
        t.srcs.push({ name: file.name, blob: file, pdf: o.pdf, n: o.n, password: o.password });
        const r = PdfModel.insertSource(t.pages, t.sel, t.srcs.length - 1, o.n, before);
        apply(t, r.pages, r.added);
      } catch (e) { StatusBar.msg(T("Không đọc được PDF “{name}”: {msg}", { name: file.name, msg: e.message }), "bad"); }
    }
  }

  const srcList = t => t.srcs.map(s => (s ? { blob: s.blob, password: s.password } : null));
  // Opened with a password ⇒ written with the same one; restricted permissions kept (owner password random); an empty password without restrictions ⇒ written open, with a note.
  function encryptOf(t) {
    const s = t.srcs[0], perms = PdfSecPure.fromFlags(s?.flags);
    if (s?.password == null || (!s.password && !perms)) return null;
    return perms ? { password: s.password, owner: PdfSecPure.randomKey(), perms: PdfSecPure.perms(perms) } : { password: s.password };
  }
  // Things the writer could not keep (a form field…) → gathered and added to the final message (a status shown on its own would be replaced by it).
  const noted = (t, keep) => { const list = keep && t.notes ? t.notes : (t.notes = []); return note => { console.warn("One Editor PDF write:", note); list.push(note); }; };
  // Pages of an inserted protected file written into a file without a password ⇒ said, as Merge does.
  const bareNote = (t, pages) => { if (!encryptOf(t) && PdfModel.used(pages).some(s => s > 0 && t.srcs[s]?.password != null)) t.notes?.push(T("Có trang lấy từ file có mật khẩu — bản ghi ra không khoá (🛡 để đặt mật khẩu).")); };
  const report = (t, text, ...rest) => StatusBar.msg(t.notes?.length ? text + " " + T("Lưu ý: {msg}", { msg: [...new Set(t.notes)].join(" · ") }) : text, t.notes?.length ? "warn" : "good", ...rest);
  async function busy(t, text, run, fail = "Không ghi được PDF: {msg}") {
    t.busy = text;
    PdfView.paint(t);
    try { return await run(); } catch (e) { console.warn("One Editor PDF:", e); StatusBar.msg(T(fail, { msg: e.message }), "bad"); return null; }
    finally { t.busy = ""; PdfView.paint(t); }
  }

  async function save(t, asNew) {
    if (t.busy || !t.srcs.length || t.need) return;
    const { doc } = t;
    if (!t.pages.length) { StatusBar.msg(T("Không còn trang nào để lưu."), "warn"); return; }
    const total = PdfModel.used(t.pages).reduce((a, s) => a + t.srcs[s].blob.size, 0);
    if (total > PdfTab.WRITE_MAX) { StatusBar.msg(T("Các file nguồn cộng lại lớn hơn {mb} MB — chưa ghi được cỡ này.", { mb: PdfTab.WRITE_MAX >> 20 }), "bad"); return; }
    if (total > WARN && !confirm(T("Ghi file lớn ({size}) có thể mất vài chục giây và tốn nhiều RAM. Tiếp tục?", { size: FolderFmt.size(total) }))) return;
    const overwrite = !asNew && !!doc.handle;
    if (overwrite && !confirm(T("Ghi đè “{name}” bằng bản đã sửa ({n} trang)?", { name: doc.name, n: t.pages.length }) + "\n\n" + T("Ngay sau khi lưu có thể bấm dòng trạng thái để hoàn tác."))) return;
    let target = null;
    try { if (!overwrite && !(target = await LocalFs.saveTarget(doc.name))) return; } catch (e) { StatusBar.msg(T("Không lưu được: {msg}", { msg: e.message }), "bad"); return; }
    // Nothing changed ⇒ the file's own bytes (a password / permissions set by 🛡 stay as they are).
    // Copied: a File backed by the disk turns unreadable once overwritten.
    // After ready: a flatten restored by hot exit only counts as an edit once the fields are read.
    let same = false;
    const bytes = await busy(t, T("Đang ghi PDF…"), async () => { await PdfDocState.ready(t); same = pristine(t); return same ? t.srcs[0].blob.arrayBuffer() : PdfBuild.build(srcList(t), t.pages, encryptOf(t), PdfDocState.extra(t, t.pages, { outline: true }), noted(t)); });
    if (!bytes) return;
    if (same) t.notes = [];
    else bareNote(t, t.pages);
    const out = new File([bytes], doc.name, { type: "application/pdf" }), note = !same && !encryptOf(t) && t.srcs[0].password === "" ? " " + T("(file gốc khoá bằng mật khẩu rỗng — bản lưu không còn khoá)") : "";
    // Busy until written: an edit made meanwhile would be wiped by the reset that follows.
    t.busy = T("Đang ghi PDF…");
    PdfView.paint(t);
    try {
      if (overwrite) {
        // A File read from disk turns unreadable once the file changes: keep the old bytes in memory for undo.
        const old = new Blob([await t.rec.blob.arrayBuffer()], { type: "application/pdf" });
        await LocalFs.writeHandle(doc.handle, out);
        await done(t, out);
        report(t, T("✔ Đã lưu “{name}” — bấm đây để hoàn tác (ghi lại bản cũ).", { name: doc.name }) + note, () => undoOverwrite(t, old), T("Ghi lại bản trước khi lưu"));
        return;
      }
      const r = await LocalFs.writeTarget(target, out);
      if (r.handle) { Docs.update(doc, { handle: r.handle }); Docs.rename(doc, r.name); RecentFiles.add(r.handle); }
      await done(t, out);
      report(t, (r.downloaded ? T("Đã tải “{name}” xuống.", { name: r.name }) : T("✔ Đã lưu “{name}”.", { name: r.name })) + note);
    } catch (e) { StatusBar.msg(T("Không lưu được: {msg}", { msg: e.message }), "bad"); }
    finally { t.busy = ""; if (!t.dead) PdfView.paint(t); }
  }
  async function done(t, blob) {
    if (t.dead) return;
    Docs.update(t.doc, { dirty: false });
    await PdfView.reset(t, blob);
  }
  async function undoOverwrite(t, old) {
    if (!t.doc.handle || !old || t.busy) return;
    if (t.doc.dirty && !confirm(T("Ghi lại bản cũ sẽ bỏ các thay đổi làm sau khi lưu. Tiếp tục?"))) return;
    try {
      await LocalFs.writeHandle(t.doc.handle, old);
      await done(t, old);
      StatusBar.msg(T("↶ Đã ghi lại bản cũ của “{name}”.", { name: t.doc.name }), "good");
    } catch (e) { StatusBar.msg(T("Không hoàn tác được: {msg}", { msg: e.message }), "bad"); }
  }

  function passwordForm(t, open) {
    const f = el("form", "pdt-pw"), inp = el("input"), go = el("button", "fi-nav", T("Mở"));
    inp.type = "password";
    inp.autocomplete = "off";
    inp.placeholder = T("Mật khẩu");
    go.type = "submit";
    f.append(el("p", t.need.wrong ? "bad" : "", t.need.wrong ? T("Sai mật khẩu — thử lại.") : T("🔒 “{name}” có mật khẩu — nhập để mở.", { name: t.doc.name })), inp, go);
    f.onsubmit = e => { e.preventDefault(); if (inp.value) open(inp.value); };
    requestAnimationFrame(() => inp.focus());
    return f;
  }

  // Keys while focus is inside a PDF tab (window capture: before the editor's own shortcuts).
  function cols(t) { const c = [...t.ui.body.children]; const top = c[0]?.offsetTop; const k = c.findIndex(x => x.offsetTop !== top); return k > 0 ? k : Math.max(1, c.length); }
  function moveCur(t, d, extend) {
    const n = t.pages.length, at = Math.max(0, t.pages.findIndex(p => p.k === t.cur)), k = Math.min(n - 1, Math.max(0, at + d)), key = t.pages[k]?.k;
    if (!key) return;
    t.cur = key;
    if (extend && t.anchor) { const a = t.pages.findIndex(p => p.k === t.anchor); t.sel = new Set(t.pages.slice(Math.min(a, k), Math.max(a, k) + 1).map(p => p.k)); }
    else { t.sel = new Set([key]); t.anchor = key; }
    PdfView.paint(t);
    t.ui.body.querySelector(`[data-k="${key}"]`)?.scrollIntoView({ block: "nearest" });
  }
  window.addEventListener("keydown", e => {
    // Focus on <body> (a rebuilt grid / a button that turned disabled) still counts when the focused view shows this PDF.
    const t = PdfView.active(), a = document.activeElement;
    if (!t || !(t.ui.root.contains(a) || !a || a === document.body) || t.ui.root.hidden || t.busy || !t.srcs.length || t.need) return;
    if (e.target.closest?.("input, textarea, select") || (!(e.ctrlKey || e.metaKey) && e.target.closest?.(".pdt-side"))) return;
    if (PdfFind.key(t, e) || (t.mode === "page" && PdfPage.key(t, e))) { e.preventDefault(); e.stopPropagation(); return; }
    const c =e.ctrlKey || e.metaKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key, grid = t.mode === "grid", sel = t.sel.size > 0;
    let run = null;
    if (c && !e.altKey) run = { a: grid && (() => { t.sel = new Set(t.pages.map(p => p.k)); PdfView.paint(t); }), z: () => step(t, !e.shiftKey), y: () => step(t, false), d: sel && (() => duplicate(t)) }[k];
    else if (e.altKey && grid && sel) run = { ArrowLeft: () => shift(t, -1), ArrowRight: () => shift(t, 1) }[k];
    else if (!e.altKey) run = { Delete: sel && (() => remove(t)), "[": sel && (() => rotate(t, -90)), "]": sel && (() => rotate(t, 90)) }[k]
      || (grid && { ArrowLeft: () => moveCur(t, -1, e.shiftKey), ArrowRight: () => moveCur(t, 1, e.shiftKey), ArrowUp: () => moveCur(t, -cols(t), e.shiftKey), ArrowDown: () => moveCur(t, cols(t), e.shiftKey),
        Home: () => moveCur(t, -1e9, e.shiftKey), End: () => moveCur(t, 1e9, e.shiftKey), Enter: t.cur && (() => PdfView.setMode(t, "page")), Escape: sel && (() => { t.sel.clear(); PdfView.paint(t); }) }[k]);
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }, true);

  const rotate = (t, d) => apply(t, PdfModel.rotate(t.pages, t.sel, d));
  const remove = t => apply(t, PdfModel.remove(t.pages, t.sel), []);
  const duplicate = t => { const r = PdfModel.duplicate(t.pages, t.sel); apply(t, r.pages, r.added); };
  const shift = (t, d) => apply(t, PdfModel.shift(t.pages, t.sel, d));
  return { apply, remember, rotate, remove, duplicate, blank, shift, reverse: t => apply(t, PdfModel.reverse(t.pages, t.sel)), extract, insertFile, undo: t => step(t, true), redo: t => step(t, false), selectRange, save, passwordForm, busy, toTab, openFile, askPassword, srcList, encryptOf, noted, report, pristine, secret, temp };
})();
