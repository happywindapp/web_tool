// 📕 PDF tab view (phase 18b): page grid (PdfGrid) or one page (PdfPage); edits are page-list ops (PdfModel) with undo, the file is only rebuilt on Save (PdfEdit → PdfBuild).
// t.srcs[0] = the tab's file, later ones = PDFs inserted with ＋; pages refer to them by index.
const PdfView = (() => {
  const tabs = new Map();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (text, tip, run, cls = "fi-nav") => { const b = el("button", cls, text); b.type = "button"; b.dataset.tip = tip; b.onclick = run; return b; };

  function build(rec) {
    const t = { rec, doc: rec.doc, srcs: [], pages: [], hist: PdfModel.history(), sel: new Set(), anchor: null, mode: "grid", cur: null, busy: "", err: null, need: null, ask: false, loading: null, thumbs: new Map(), form: {}, imgs: new Map(), side: null };
    const ui = t.ui = { root: el("div", "fi pdt"), bar: el("div", "fi-bar"), title: el("b", "tr-title"), info: el("span", "fi-count"), range: el("input", "pdt-range"), main: el("div", "pdt-main"), body: el("div", "pdt-body"), side: el("div", "pdt-side"), note: el("div", "pdt-note") };
    const E = PdfEdit;
    ui.range.type = "text";
    ui.range.spellcheck = false;
    ui.range.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); E.selectRange(t); } else if (e.key === "Escape") { ui.range.value = ""; ui.range.classList.remove("bad"); } };
    ui.mode = btn("", "", () => setMode(t, t.mode === "grid" ? "page" : "grid"));
    ui.b = {
      rotL: btn("⟲", "Xoay trái 90° các trang đã chọn ([)", () => E.rotate(t, -90)),
      rotR: btn("⟳", "Xoay phải 90° các trang đã chọn (])", () => E.rotate(t, 90)),
      del: btn("🗑", "Xoá các trang đã chọn (Delete)", () => E.remove(t)),
      dup: btn("⧉", "Nhân bản các trang đã chọn (Ctrl+D)", () => E.duplicate(t)),
      blank: btn("＋▢", "Chèn trang trắng sau trang đã chọn", () => E.blank(t)),
      rev: btn("⇅", "Đảo ngược thứ tự (các trang đã chọn, hoặc cả file)", () => E.reverse(t)),
      left: btn("◀", "Dời các trang đã chọn lên trước (Alt+←)", () => E.shift(t, -1)),
      right: btn("▶", "Dời các trang đã chọn ra sau (Alt+→)", () => E.shift(t, 1)),
      extract: btn("⇥", "Trích các trang đã chọn ra file PDF mới (tab ở view bên cạnh)", () => E.extract(t)),
      insert: btn("＋📄 ▾", "Chèn trang từ file PDF khác (sau / trước trang đã chọn)…", () => insertMenu(t)),
      layout: btn("▦ ▾", "Bố cục: chia đôi, cắt lề, xen kẽ, N-up, cùng khổ giấy", () => PdfLayout.menu(t, ui.b.layout)),
      split: btn("✂", "Tách thành nhiều file PDF (ZIP / folder)…", () => PdfSplitMerge.split(t, {})),
      img: btn("🗜 ▾", "Nén PDF, trích ảnh gốc, xuất trang thành ảnh…", () => PdfImgOut.menu(t, ui.b.img)),
      text: btn("🔤 ▾", "Text: tìm (Ctrl+F), lấy text / OCR, PDF tìm kiếm được, so sánh, thông tin PDF…", () => PdfText.menu(t, ui.b.text)),
      sign: btn("✍", "Ký: vẽ hoặc chọn ảnh chữ ký rồi đặt lên trang đang chọn…", () => PdfMarks.start(t)),
      stamp: btn("🏷", "Đóng dấu: số trang, Bates, header / footer, watermark chữ / ảnh → file PDF mới…", () => PdfStamp.dialog(t)),
      sec: btn("🛡 ▾", "Bảo mật & làm sạch: mật khẩu, metadata, gỡ script / link, che thông tin, xoá trang trắng, sửa file hỏng…", () => PdfSecure.menu(t, ui.b.sec)),
      side: btn("☰", "Bookmark và form (khung bên phải)", () => PdfSide.toggle(t)),
      undo: btn("↶", "Hoàn tác (Ctrl+Z)", () => E.undo(t)),
      redo: btn("↷", "Làm lại (Ctrl+Y)", () => E.redo(t)),
      save: btn("💾", "Lưu (Ctrl+S)", () => E.save(t, false)),
      saveAs: btn("⬇", "Lưu thành file khác / tải xuống… (Ctrl+Shift+S)", () => E.save(t, true)),
    };
    ui.bar.append(ui.title, ui.info, ui.mode, ui.range, ...Object.values(ui.b));
    ui.root.dataset.i18nSkip = "";
    ui.root.hidden = true;
    ui.side.hidden = true;
    ui.main.append(ui.body, ui.side);
    ui.root.append(ui.bar, ui.note, ui.main);
    PdfGrid.wire(t);
    PdfPage.wire(t);
    tabs.set(t.doc.id, t);
    return t;
  }

  function insertMenu(t) {
    const r = t.ui.b.insert.getBoundingClientRect();
    TabMenu.show([TabMenu.entry(T("Chèn file PDF sau trang đã chọn…"), "", () => PdfEdit.insertFile(t, false)), TabMenu.entry(T("Chèn file PDF trước trang đã chọn…"), "", () => PdfEdit.insertFile(t, true))], r.left, r.bottom);
  }
  const visible = t => Views.groups.some(g => g.i < Views.count && g.active === t.doc.id);
  const get = id => tabs.get(id) || (PdfTab.rec(id) ? build(PdfTab.rec(id)) : null);

  // Read the tab's file (handle needs permission after F5), open it with pdf.js, restore unsaved page edits.
  async function load(t, password) {
    const { rec, doc } = t;
    t.err = null;
    try {
      if (!rec.blob && doc.handle) {
        let perm = doc.handle.queryPermission ? await doc.handle.queryPermission({ mode: "read" }) : "granted";
        if (perm !== "granted" && t.ask === "go" && doc.handle.requestPermission) perm = await doc.handle.requestPermission({ mode: "read" });
        if (perm !== "granted") { t.ask = true; return; }
        rec.blob = await doc.handle.getFile();
      }
      if (!rec.blob) { t.err = rec.secret ? T("Tab này lấy từ PDF có mật khẩu / chữ ký chưa “Nhớ” — nội dung không giữ qua tải lại trang.") : T("File này không còn sau khi tải lại trang (lớn hơn 20 MB) — mở lại file."); return; }
      const o = await PdfEngine.open(rec.blob, password);
      // Closed while opening ⇒ nobody else will close what was opened.
      if (t.dead) { if (o.doc) PdfEngine.close(o.doc); return; }
      if (o.need) { t.need = { wrong: o.wrong }; return; }
      t.need = null;
      t.srcs = [{ name: doc.name, blob: rec.blob, pdf: o.doc, n: o.doc.numPages, password: o.encrypted ? password || "" : null, flags: o.flags }];
      const st = rec.state, warn = [];
      if (o.flags === "?") warn.push(T("Không đọc được quyền của “{name}” — bản ghi lại sẽ tắt hết quyền (in, chép, sửa…).", { name: doc.name }));
      // A slot stays (even empty) so pages keep their source index; passwords are never kept ⇒ a protected insert cannot come back.
      for (const x of st?.extra || []) {
        const e = x?.blob instanceof Blob ? await PdfEngine.open(x.blob).catch(err => { console.warn("One Editor PDF restore insert:", err); return null; }) : null;
        if (t.dead) { if (e?.doc) PdfEngine.close(e.doc); return; }
        if (x && !e?.doc) warn.push(T("Không mở lại được file chèn “{name}”{why} — các trang của nó bị bỏ.", { name: x.name, why: e?.need ? " (" + T("có mật khẩu") + ")" : "" }));
        t.srcs.push(e?.doc ? { name: x.name, blob: x.blob, pdf: e.doc, n: e.doc.numPages, password: e.encrypted ? "" : null } : null);
      }
      // Bookmarks were saved by position in the full list ⇒ restored on it before pages that no longer open are dropped.
      const all = PdfModel.revive(st?.pages);
      t.pages = all;
      const lost = PdfDocState.restore(t, st), back = t.pages.filter(p => p.s < 0 || (t.srcs[p.s] && p.i < t.srcs[p.s].n));
      t.pages = back.length ? back : PdfModel.init(t.srcs[0].n);
      if (lost) warn.push(T("{n} chữ ký chưa lưu không khôi phục được (chỉ giữ chữ ký đã tick “Nhớ”, tổng ≤ 20 MB).", { n: lost }));
      if (back.length < all.length) warn.push(T("Không khôi phục được thay đổi chưa lưu của “{name}”.", { name: doc.name }));
      if (warn.length) StatusBar.msg(warn.join(" · "), "warn");
    } catch (e) {
      console.warn("One Editor PDF open:", e);
      t.err = T("Không đọc được PDF “{name}”: {msg}", { name: doc.name, msg: e.message });
    }
  }
  async function ensure(t, password) {
    if (t.srcs.length && !t.need) return;
    t.loading ??= load(t, password).finally(() => { t.loading = null; if (visible(t)) paint(t); });
    paint(t);
    return t.loading;
  }
  // After Save: the tab now shows the written file (history reset, thumbnails redrawn).
  async function reset(t, blob) {
    for (const s of t.srcs) if (s) PdfEngine.close(s.pdf);
    PdfGrid.clear(t);
    const pw = t.srcs[0]?.password ?? null;
    for (const x of t.imgs.values()) if (x.url) URL.revokeObjectURL(x.url);
    Object.assign(t, { srcs: [], pages: [], hist: PdfModel.history(), sel: new Set(), anchor: null, cur: null, docP: null, outline: undefined, outline0: undefined, fields: undefined, form: {}, flatten: false, imgs: new Map(), mkSel: null, bmSel: null, sheet: null, redact: null });
    t.rec.blob = blob;
    t.rec.state = null;
    await ensure(t, pw || undefined);
    PdfFind.refresh(t);
  }

  function setMode(t, mode, key) {
    t.mode = mode;
    if (key) t.cur = key;
    paint(t);
  }

  // force: rebuild the ☰ pane too.
  function paint(t, force) {
    const { ui, doc } = t, n = t.pages.length, ready = !!t.srcs.length && !t.need && !t.err;
    ui.title.textContent = "📕 " + doc.name;
    ui.title.title = doc.name;
    ui.info.textContent = ready ? [T("{n} trang", { n }), FolderFmt.size(t.srcs[0].blob.size), t.sel.size ? T("{n} đã chọn", { n: t.sel.size }) : ""].filter(Boolean).join(" · ") : "";
    ui.mode.textContent = t.mode === "grid" ? "📄 " + T("Xem trang") : "▦ " + T("Lưới trang");
    ui.mode.title = t.mode === "grid" ? T("Xem từng trang cỡ lớn (Enter / nhấp đúp vào trang)") : T("Về lưới trang (Esc)");
    ui.range.placeholder = T("Chọn trang: 1-3, 5, odd…");
    ui.range.title = T("Gõ khoảng trang rồi Enter để chọn: 1-3, 5, 8- · -4 · odd / even (lẻ / chẵn) · last (cuối) · all");
    for (const b of Object.values(ui.b)) b.title = T(b.dataset.tip);
    const sel = t.sel.size > 0, idle = ready && !t.busy;
    for (const k of ["rotL", "rotR", "del", "dup", "left", "right", "extract"]) ui.b[k].disabled = !idle || !sel;
    for (const k of ["blank", "rev", "insert", "layout", "split", "img", "text", "saveAs", "sign", "stamp", "sec", "side"]) ui.b[k].disabled = !idle;
    if (t.find) { t.find.root.hidden = !t.find.open || !ready; if (t.find.open) PdfFind.labels(t); }
    ui.b.side.classList.toggle("on", !!t.side);
    ui.b.undo.disabled = !idle || !t.hist.canUndo;
    ui.b.redo.disabled = !idle || !t.hist.canRedo;
    ui.b.save.disabled = !idle;
    ui.mode.disabled = ui.range.disabled = !ready;
    ui.note.replaceChildren();
    if (t.busy) ui.note.append(el("p", "", t.busy));
    else if (t.err) ui.note.append(el("p", "bad", t.err), ...(t.rec.blob ? [btn("🛠 " + T("Thử sửa file → file mới"), "", () => PdfRepair.repair(t), "imt-ask")] : []));
    else if (t.ask) ui.note.append(btn(T("Bấm để đọc lại “{name}” từ đĩa (trình duyệt cần bạn cho phép).", { name: doc.name }), "", () => { t.ask = "go"; ensure(t); }, "imt-ask"));
    else if (t.need) ui.note.append(PdfEdit.passwordForm(t, pw => ensure(t, pw)));
    else if (t.loading) ui.note.append(el("p", "", T("Đang mở PDF…")));
    else if (ready && !doc.handle && t.rec.blob?.size > PdfTab.KEEP && !t.rec.secret) ui.note.append(el("p", "warn", T("File lớn hơn 20 MB, chưa gắn với file trên đĩa — tải lại trang sẽ mất; 💾 Lưu để giữ.")));
    ui.note.hidden = !ui.note.childNodes.length;
    ui.body.hidden = ui.main.hidden = !ready;
    ui.body.inert = ui.side.inert = !!t.busy;
    if (ready) (t.mode === "grid" ? PdfGrid : PdfPage).render(t);
    ui.body.classList.toggle("page", t.mode === "page");
    if (ready) PdfSide.render(t, force); else ui.side.hidden = true;
  }

  // Views.refresh: the active PDF tab replaces the editor of that view.
  function mount(g) {
    if (g.pdfPh) g.pdfPh.hidden = true;
    const t = PdfTab.rec(g.active) ? get(g.active) : null;
    for (const x of tabs.values()) if (x !== t && x.ui.root.parentNode === g.el) x.ui.root.hidden = true;
    if (!t) return;
    g.el.classList.add("is-folder");
    if (t.ui.root.parentNode !== g.el) g.el.append(t.ui.root);
    t.ui.root.hidden = false;
    paint(t);
    if (!t.srcs.length && !t.ask && !t.need && !t.err) ensure(t);
  }

  Docs.on((type, doc) => {
    const t = tabs.get(doc.id);
    if (!t) return;
    if (type === "remove") { t.dead = true; for (const s of t.srcs) if (s) PdfEngine.close(s.pdf); for (const x of t.imgs.values()) if (x.url) URL.revokeObjectURL(x.url); PdfGrid.clear(t); t.io?.disconnect(); t.ui.root.remove(); tabs.delete(doc.id); }
    else if (type === "rename" && visible(t)) paint(t);
  });
  const repaint = () => tabs.forEach(t => { if (visible(t)) paint(t, true); });
  I18n.onChange(repaint);
  // Tab built and its file open (no password / permission pending) → t, else null.
  async function ready(id) { const t = get(id); if (!t) return null; await ensure(t); return t.srcs.length && !t.need && !t.err ? t : null; }
  return { mount, paint, setMode, reset, ensure, ready, save: (doc, asNew) => { const t = get(doc.id); if (t) PdfEdit.save(t, asNew); }, tab: id => tabs.get(id), active: () => tabs.get(Views.activeDoc()?.id) || null };
})();
