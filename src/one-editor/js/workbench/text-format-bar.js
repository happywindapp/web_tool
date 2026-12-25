// Contextual formatting bar per view for editable text / Markdown / note tabs: typography, colors, lists, tables, Markmap, preview, upload image/file, read aloud & export.
const TextFormatBar = (() => {
  const PROSE = new Set(["Markdown", "Plain Text"]), PREF = "textBarMode";
  let lastFg = "#dc2626", lastBg = "#fef08a";
  const bars = new Map();
  const mk = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });

  const mode = () => { const v = Prefs.get(PREF, "auto"); return v === "all" || v === "off" ? v : "auto"; };
  const setMode = v => { Prefs.set(PREF, v === "all" || v === "off" ? v : "auto"); syncAll(); };
  const isEditable = doc => !!doc && !Docs.isList(doc) && !PreviewPane.isPane(doc) && !doc.readOnly && !doc.stale && !doc.hex && !doc.big && !doc.sealed;

  function shouldShow(doc) {
    if (!isEditable(doc)) return false;
    const r = Docs.root(doc);
    if (typeof r._tfb === "boolean") return r._tfb;
    const m = mode();
    if (m === "off") return false;
    if (m === "all") return true;
    return r.kind === "note" || PROSE.has(Docs.effectiveLang(r));
  }

  function applyEdit(g, fn) {
    Views.focus(g.i);
    const v = g.view, doc = Docs.get(g.active);
    if (!isEditable(doc)) return;
    const sel = v.state.selection.main, r = fn(v.state.doc.toString(), sel.from, sel.to);
    if (!r) return;
    v.dispatch({ changes: { from: r.from, to: r.to, insert: r.insert }, selection: { anchor: r.selFrom, head: r.selTo }, scrollIntoView: true, userEvent: "input.format" });
    v.focus();
  }

  function speakDoc(g, selectionOnly) {
    Views.focus(g.i);
    const doc = Docs.get(g.active);
    if (!doc || !Speech.ok()) { StatusBar.msg(T("Trình duyệt không hỗ trợ đọc to (Web Speech API)."), "warn"); return; }
    const st = g.view.state, sel = st.selection.main;
    if (selectionOnly && sel.empty) { StatusBar.msg(T("Chưa tô đen đoạn chữ nào — chọn chữ trước hoặc bấm “Đọc cả file”."), "warn"); return; }
    const raw = selectionOnly ? st.sliceDoc(sel.from, sel.to) : st.doc.toString();
    const clean = TextFmt.plainForSpeech(raw);
    if (!clean) { StatusBar.msg(T("Không có nội dung chữ để đọc."), "warn"); return; }
    const lang = TrLang.guess(clean), rate = +Prefs.get("tr.rate", 1) || 1;
    if (!Speech.speak(clean, lang, rate)) {
      StatusBar.msg(T("Không đọc được — không có giọng đọc {lang} trên máy này.", { lang: Translate.name(lang) }), "warn");
      return;
    }
    StatusBar.msg(T(selectionOnly ? "🔊 Đang đọc vùng chọn ({lang}, {rate}×) — bấm ■ để dừng." : "🔊 Đang đọc cả file ({lang}, {rate}×) — bấm ■ để dừng.", { lang: Translate.name(lang), rate }));
  }

  function openPreview(g) {
    Views.focus(g.i);
    const doc = Docs.get(g.active);
    if (doc) OutputLink.run(doc, PreviewPane.kindOf(doc) ? "preview" : "md-preview");
  }

  function openMarkmap(g) {
    Views.focus(g.i);
    const doc = Docs.get(g.active);
    if (doc) OutputLink.run(doc, "markmap");
  }

  function buildBar(g) {
    const bar = mk("div", "tfb"), items = [], M = TextFormatMenus;
    bar.setAttribute("role", "toolbar");
    bar.dataset.i18nSkip = "";
    const sep = () => bar.append(mk("span", "tfb-sep"));
    const btn = spec => {
      const b = mk("button", "tfb-btn " + (spec.cls || ""), spec.label || "");
      b.type = "button";
      if (spec.cmd) b.dataset.cmd = spec.cmd;
      if (spec.html) b.innerHTML = spec.html;
      if (spec.menu) b.setAttribute("aria-haspopup", "menu");
      b.addEventListener("mousedown", e => e.preventDefault());
      b.addEventListener("click", e => { e.stopPropagation(); spec.on(b); });
      bar.append(b);
      items.push([b, spec]);
      return b;
    };

    btn({ label: "H▾", tip: "Tiêu đề (H1–H6) / Đoạn thường", menu: true, on: b => M.heading(g, b, applyEdit) });
    btn({ html: "<b>B</b>", tip: "Tô đậm (**chữ**)", cmd: "fmtBold", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "**", "**", T("chữ đậm"))) });
    btn({ html: "<i>I</i>", tip: "In nghiêng (*chữ*)", cmd: "fmtItalic", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "*", "*", T("chữ nghiêng"))) });
    btn({ html: "<u>U</u>", tip: "Gạch chân (<u>chữ</u>)", cmd: "fmtUnderline", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "<u>", "</u>", T("chữ gạch chân"))) });
    btn({ html: "<s>S</s>", tip: "Gạch ngang (~~chữ~~)", cmd: "fmtStrike", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "~~", "~~", T("chữ gạch ngang"))) });
    btn({ label: "\u0060", cls: "tfb-mono", tip: "Code nội dòng (\u0060code\u0060)", cmd: "fmtCode", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "\u0060", "\u0060", "code")) });
    btn({ html: "x<sup>2</sup>", tip: "Chỉ số trên (<sup>chữ</sup>)", cmd: "fmtSup", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "<sup>", "</sup>", "2")) });
    btn({ html: "x<sub>2</sub>", tip: "Chỉ số dưới (<sub>chữ</sub>)", cmd: "fmtSub", on: () => applyEdit(g, (d, f, t) => TextFmt.wrap(d, f, t, "<sub>", "</sub>", "2")) });
    btn({ label: "Aa▾", tip: "Đổi kiểu chữ (Sentence · HOA · thường · Title · Slug…)", menu: true, on: b => TextExtraMenus.changeCase(g, b, applyEdit) });
    sep();
    const fgBtn = btn({ html: '<span class="tfb-fg">A</span>▾', tip: 'Màu chữ (<span style="color:…">)', menu: true, on: b => M.color(g, b, "color", lastFg, hex => { lastFg = hex; updateChips(); }, applyEdit) });
    const bgBtn = btn({ html: '<span class="tfb-bg">A</span>▾', tip: "Màu nền / highlight (<mark>)", menu: true, on: b => M.color(g, b, "bg", lastBg, hex => { lastBg = hex; updateChips(); }, applyEdit) });
    sep();
    btn({ label: "•", tip: "Danh sách chấm (- )", cmd: "fmtUl", on: () => applyEdit(g, (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "ul")) });
    btn({ label: "1.", tip: "Danh sách đánh số (1. )", cmd: "fmtOl", on: () => applyEdit(g, (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "ol")) });
    btn({ label: "☑", tip: "Danh sách việc làm (- [ ] )", cmd: "fmtTask", on: () => applyEdit(g, (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "task")) });
    btn({ label: "❝", tip: "Trích dẫn (> )", cmd: "fmtQuote", on: () => applyEdit(g, (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "quote")) });
    btn({ label: "</>", cls: "tfb-mono", tip: "Khối code (\u0060\u0060\u0060lang)", menu: true, on: b => M.codeBlock(g, b, applyEdit) });
    btn({ label: "⊞", tip: "Bảng Markdown (chèn 6×6 · thêm/xoá/dời hàng cột · căn lề · sort · chuyển vị · Tab nhảy ô)", menu: true, on: b => M.table(g, b, applyEdit) });
    btn({ label: "🔗", tip: "Chèn liên kết ([tên](url))", cmd: "fmtLink", on: () => applyEdit(g, (d, f, t) => TextFmt.insertLink(d, f, t, T("tên liên kết"))) });
    sep();
    btn({ label: "🖼", tip: "Tải lên / chèn ảnh (nhúng base64 hoặc URL)", menu: true, on: b => M.image(g, b) });
    btn({ label: "📎", tip: "Tải lên / chèn nội dung file vào con trỏ", menu: true, on: b => M.file(g, b) });
    btn({ label: "Ω", tip: "Chèn ký tự đặc biệt (mũi tên, toán học, ký hiệu, tiền tệ)", menu: true, on: b => TextExtraMenus.symbols(g, b, applyEdit) });
    btn({ label: "＋▾", tip: "Chèn thêm & tiện ích (Footnote, ẩn chú thích, Toggle, căn đoạn, dọn text PDF, thống kê…)", menu: true, on: b => M.more(g, b, applyEdit) });
    sep();
    btn({ label: "👁", tip: "Xem trước bản render Markdown ở view bên cạnh", cmd: "fmtPreview", on: () => openPreview(g) });
    btn({ label: "🗺", tip: "Markmap — bản đồ tư duy tương tác từ tiêu đề và danh sách", cmd: "fmtMarkmap", on: () => openMarkmap(g) });
    const readFileBtn = btn({ label: "🔊", tip: "Đọc to cả file (Text-to-Speech offline)", cmd: "fmtReadFile", on: () => speakDoc(g, false) });
    const readSelBtn = btn({ label: "🗣", tip: "Đọc to vùng chữ đang tô đen", cmd: "fmtReadSel", on: () => speakDoc(g, true) });
    const stopBtn = btn({ label: "■", cls: "tfb-stop", tip: "Dừng đọc to (hoặc chọn tốc độ đọc)", on: () => Speech.stop() });
    stopBtn.hidden = true;
    const rateBtn = btn({ label: "▾", cls: "tfb-mini", tip: "Tuỳ chọn đọc to & tốc độ đọc", menu: true, on: b => M.speech(g, b, speakDoc) });
    sep();
    const expBtn = btn({ label: "⬇", tip: "Xuất tài liệu (HTML · Word .docx · Markdown · Text · In / PDF · Chép HTML)", menu: true, on: b => M.exportDoc(g, b) });

    const labels = () => {
      bar.setAttribute("aria-label", T("Thanh định dạng văn bản"));
      for (const [el, s] of items) { delete el.dataset.tipTitle; el.title = T(s.tip); }
      expBtn.textContent = "⬇ " + T("Xuất") + " ▾";
      const hasSpeech = Speech.ok();
      readFileBtn.hidden = readSelBtn.hidden = rateBtn.hidden = !hasSpeech;
    };
    const syncSpeech = speaking => { stopBtn.hidden = !speaking; stopBtn.classList.toggle("on", speaking); };
    const syncChips = () => {
      fgBtn.querySelector(".tfb-fg").style.borderBottomColor = lastFg;
      bgBtn.querySelector(".tfb-bg").style.backgroundColor = lastBg;
    };
    labels();
    syncChips();
    g.host.prepend(bar);
    const rec = { bar, labels, syncSpeech, syncChips };
    bars.set(g.i, rec);
    return rec;
  }

  const updateChips = () => bars.forEach(r => r.syncChips());
  function mount(g) {
    const rec = bars.get(g.i) || (g.host ? buildBar(g) : null);
    if (rec) rec.bar.hidden = !shouldShow(Docs.get(g.active));
  }
  const syncAll = () => Views.groups.forEach(mount);
  const activeGroup = () => Views.groups[Views.focused];

  function toggleCurrentTab() {
    const doc = Views.activeDoc();
    if (!isEditable(doc)) { StatusBar.msg(T("Tab hiện tại chỉ đọc hoặc không phải văn bản."), "warn"); return; }
    const r = Docs.root(doc), next = !shouldShow(r);
    r._tfb = next;
    syncAll();
    StatusBar.msg(next ? T("Đã hiện thanh định dạng cho tab này.") : T("Đã ẩn thanh định dạng cho tab này."));
  }

  // Tab / Shift+Tab inside a Markdown table formats pipes and jumps to the next / previous cell (appending a row on the last cell).
  function tableTab(view, shift) {
    if (!view || view.state.readOnly || view.state.selection.ranges.length !== 1) return false;
    const g = Views.groups.find(x => x.view === view), doc = g && Docs.get(g.active);
    if (!shouldShow(doc)) return false;
    const r = MdTableOps.tabNav(view.state.doc.toString(), view.state.selection.main.head, shift);
    if (!r) return false;
    view.dispatch({ changes: { from: r.from, to: r.to, insert: r.insert }, selection: { anchor: r.selFrom, head: r.selTo }, userEvent: "input.format" });
    return true;
  }

  function init() {
    Speech.onState(on => bars.forEach(r => r.syncSpeech(on)));
    Docs.on(type => { if (type === "lang" || type === "rename" || type === "meta") syncAll(); });
    I18n.onChange(() => { HoverTips.hide(); bars.forEach(r => r.labels()); });
    Settings.add({
      id: PREF, group: "editor", type: "choice",
      label: "Thanh định dạng văn bản (.md / .txt)",
      hint: "Hiện thanh nút tô đậm, tiêu đề, màu chữ, danh sách, bảng, Markmap, chèn ảnh, đọc to, xuất ngay đầu mỗi View",
      choices: () => [["auto", T("Tự động (.md, .txt, Ghi chú)")], ["all", T("Mọi tab văn bản sửa được")], ["off", T("Ẩn thanh định dạng")]],
      get: mode, set: setMode, def: "auto",
    });
    const C = Commands.add, canEdit = () => isEditable(Views.activeDoc()), hasDoc = () => !!Views.activeDoc();
    const editCmd = (id, label, fn) => C(id, label, null, () => applyEdit(activeGroup(), fn), canEdit);
    editCmd("fmtBold", "Định dạng: tô đậm (**chữ**)", (d, f, t) => TextFmt.wrap(d, f, t, "**", "**", T("chữ đậm")));
    editCmd("fmtItalic", "Định dạng: in nghiêng (*chữ*)", (d, f, t) => TextFmt.wrap(d, f, t, "*", "*", T("chữ nghiêng")));
    editCmd("fmtUnderline", "Định dạng: gạch chân (<u>)", (d, f, t) => TextFmt.wrap(d, f, t, "<u>", "</u>", T("chữ gạch chân")));
    editCmd("fmtStrike", "Định dạng: gạch ngang (~~chữ~~)", (d, f, t) => TextFmt.wrap(d, f, t, "~~", "~~", T("chữ gạch ngang")));
    editCmd("fmtCode", "Định dạng: code nội dòng (\u0060code\u0060)", (d, f, t) => TextFmt.wrap(d, f, t, "\u0060", "\u0060", "code"));
    editCmd("fmtSup", "Định dạng: chỉ số trên (<sup>)", (d, f, t) => TextFmt.wrap(d, f, t, "<sup>", "</sup>", "2"));
    editCmd("fmtSub", "Định dạng: chỉ số dưới (<sub>)", (d, f, t) => TextFmt.wrap(d, f, t, "<sub>", "</sub>", "2"));
    editCmd("fmtFootnote", "Chèn chú thích cuối trang (Footnote [^1])", (d, f, t) => TextAdv.insertFootnote(d, f, t, T("Nội dung chú thích")));
    editCmd("fmtComment", "Bọc / gỡ chú thích ẩn (<!-- -->)", (d, f, t) => TextFmt.wrap(d, f, t, "<!-- ", " -->", T("ghi chú ẩn")));
    editCmd("fmtToggle", "Chèn khối gập / mở (<details>)", (d, f, t) => TextAdv.insertToggle(d, f, t, T("Bấm để mở rộng"), T("Nội dung chi tiết")));
    C("fmtStats", "Thống kê tài liệu chi tiết (từ, ký tự, đoạn, câu, thời gian đọc)", null, () => TextExtraMenus.showStats(activeGroup()), () => hasDoc() && !PreviewPane.isPane(Views.activeDoc()));
    editCmd("fmtUl", "Định dạng: danh sách chấm (- )", (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "ul"));
    editCmd("fmtOl", "Định dạng: danh sách số (1. )", (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "ol"));
    editCmd("fmtTask", "Định dạng: danh sách việc làm (- [ ] )", (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "task"));
    editCmd("fmtTaskToggle", "Định dạng: đánh dấu / bỏ chọn việc làm ([ ] ⇄ [x])", (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "taskToggle"));
    editCmd("fmtQuote", "Định dạng: trích dẫn (> )", (d, f, t) => TextFmt.toggleLinePrefix(d, f, t, "quote"));
    editCmd("fmtLink", "Định dạng: chèn liên kết ([tên](url))", (d, f, t) => TextFmt.insertLink(d, f, t, T("tên liên kết")));
    C("fmtPreview", "Xem trước bản render Markdown ở view bên cạnh", null, () => openPreview(activeGroup()), hasDoc);
    C("fmtMarkmap", "Markmap: mở bản đồ tư duy tương tác ở view bên cạnh", null, () => openMarkmap(activeGroup()), hasDoc);
    C("fmtReadFile", "🔊 Đọc to cả file (bỏ ký hiệu Markdown)", null, () => speakDoc(activeGroup(), false), () => hasDoc() && Speech.ok() && !PreviewPane.isPane(Views.activeDoc()));
    C("fmtReadSel", "🗣 Đọc to vùng chọn (bỏ ký hiệu Markdown)", null, () => speakDoc(activeGroup(), true), () => hasDoc() && Speech.ok() && !PreviewPane.isPane(Views.activeDoc()));
    C("fmtUploadImage", "Chèn ảnh từ máy (nhúng base64)…", null, () => TextUpload.pickImage(activeGroup().view), canEdit);
    C("fmtUploadFile", "Chèn nội dung file text vào con trỏ…", null, () => TextUpload.pickFile(activeGroup().view, false), canEdit);
    C("fmtExportHtml", "Xuất: HTML độc lập (.html — render Markdown)", null, () => TextExport.downloadHtml(), hasDoc);
    C("fmtExportWord", "Xuất: tài liệu Word (.docx — render Markdown, chọn font / khổ giấy / mục lục)", null, () => PowerTools.use(() => DocxExport.open()), hasDoc);
    C("fmtCopyRichMd", "Xuất: chép HTML đã định dạng (Markdown → Word / Email)", null, () => TextExport.copyRichMarkdown(), hasDoc);
    C("textBarToggle", "Thanh định dạng văn bản: bật / tắt cho tab này", null, toggleCurrentTab, canEdit);
    syncAll();
  }

  return { init, mount, syncAll, shouldShow, mode, setMode, toggleCurrentTab, tableTab };
})();
