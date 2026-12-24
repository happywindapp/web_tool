// 📕 PDF ⚖ compare 2 PDFs: text (page text with — Page n — marks into View 1 / View 2, then the Compare of two views) or visual (pages drawn at one dpi,
// ink only in A red, only in B green, same ink faded ⇒ a new PDF tab with the pages that differ). From the tab (another file) or the Explorer (2 PDFs).
const PdfCompare = (() => {
  const { mk } = PowerUi;
  const lab = (...x) => { const l = mk("label", "sj-opt"); l.append(...x); return l; };
  // An open file as the stand-in of a tab (what PdfRender / PdfBuild read).
  const standIn = (name, file, x) => ({ doc: { name }, srcs: [{ name, blob: file, pdf: x.pdf, n: x.n, password: x.password }], pages: PdfModel.init(x.n), form: {}, imgs: new Map(), flatten: false, sel: new Set() });
  const pct = s => new Intl.NumberFormat(I18n.lang === "en" ? "en" : "vi", { maximumFractionDigits: s < 0.01 ? 2 : 1 }).format(s * 100) + "%";

  async function pick(t) {
    if (!t?.srcs.length || t.busy || t.need) return;
    let list, f;
    try { list = await LocalFs.pickFiles(); f = list.find(x => PdfTab.isPdf(x.file.name))?.file; } catch (e) { StatusBar.msg(e.message, "bad"); return; }
    if (!f) { if (list?.length) StatusBar.msg(T("Chọn 1 file .pdf để so sánh."), "warn"); return; }
    try {
      const x = await PdfEdit.openFile(f);
      if (x) dialog(t, standIn(f.name, f, x), () => PdfEngine.close(x.pdf));
    } catch (e) { StatusBar.msg(T("Không đọc được PDF “{name}”: {msg}", { name: f.name, msg: e.message }), "bad"); }
  }
  // Explorer: 2 PDFs selected (tree order = A, B).
  async function fromNodes(nodes) {
    const open = [];
    try {
      for (const n of nodes.slice(0, 2)) {
        let file, x;
        try { ({ file } = await n.read()); x = await PdfEdit.openFile(file); } catch (e) { throw new Error(T("Không đọc được PDF “{name}”: {msg}", { name: n.name, msg: e.message })); }
        if (!x) { open.forEach(o => PdfEngine.close(o.x.pdf)); return; }
        open.push({ x, s: standIn(n.name, file, x) });
      }
    } catch (e) { open.forEach(o => PdfEngine.close(o.x.pdf)); StatusBar.msg(e.message, "bad"); return; }
    dialog(open[0].s, open[1].s, () => open.forEach(o => PdfEngine.close(o.x.pdf)));
  }

  // Page texts of a tab / stand-in → { text: "--- Page n ---\n…", empty: pages without text }.
  async function texts(x, ui, tag) {
    const src = await PdfRender.source(x, x.pages), out = [];
    let empty = 0;
    try {
      for (const [k, i] of src.at.entries()) {
        if (ui.stopped) throw PdfText.stopped();
        ui.progress(k, src.at.length, T("Đang đọc text {tag}: trang {k} / {n}…", { tag, k: k + 1, n: src.at.length }));
        const s = PdfTextPure.pageText(await PdfText.items(src.pdf, i));
        if (!PdfTextPure.visible(s)) empty++;
        out.push("--- " + T("Trang {n}", { n: k + 1 }) + " ---\n" + (s || T("(không có chữ)")));
      }
    } finally { await src.done(); }
    return { text: out.join("\n\n") + "\n", empty, n: src.at.length };
  }
  // ≤ 16 MP a page: about 6 copies of its pixels are alive at once (iOS canvases stop at 16.7 MP).
  const scale = async (src, k, dpi) => { const v = (await src.pdf.getPage(src.at[k] + 1)).getViewport({ scale: 1 }); return Math.min(PdfImgPure.rasterScale(v.width, v.height, dpi), Math.sqrt(16e6 / (v.width * v.height))); };
  const toBlob = c => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("canvas"))), "image/jpeg", 0.85));
  // Pages k of A and B at dpi (B stretched to A's picture) → { items (diff pages for PdfBuild.images), diffs: [{ page, share }], n, more: [extra pages of A, of B] }.
  async function visual(a, b, dpi, ui) {
    const sa = await PdfRender.source(a, a.pages), sb = await PdfRender.source(b, b.pages).catch(async e => { await sa.done(); throw e; }), ca = document.createElement("canvas"), cb = document.createElement("canvas"), mix = document.createElement("canvas");
    try {
      const n = Math.min(sa.at.length, sb.at.length), items = [], diffs = [];
      for (let k = 0; k < n; k++) {
        if (ui.stopped) throw PdfText.stopped();
        ui.progress(k, n, T("Đang so trang {k} / {n}…", { k: k + 1, n }));
        const size = await PdfEngine.raster(sa.pdf, sa.at[k], await scale(sa, k, dpi), ca);
        await PdfEngine.raster(sb.pdf, sb.at[k], await scale(sb, k, dpi), cb);
        const W = ca.width, H = ca.height, ga = ca.getContext("2d");
        Object.assign(mix, { width: W, height: H });
        const gm = mix.getContext("2d");
        gm.fillStyle = "#fff";
        gm.fillRect(0, 0, W, H);
        gm.drawImage(cb, 0, 0, W, H);
        const r = PdfTextPure.pixelDiff(ga.getImageData(0, 0, W, H).data, gm.getImageData(0, 0, W, H).data);
        if (!r.changed) continue;
        diffs.push({ page: k + 1, share: r.changed / (W * H) });
        ga.putImageData(new ImageData(r.out, W, H), 0, 0);
        items.push({ bytes: await (await toBlob(ca)).arrayBuffer(), png: false, W: size.w, H: size.h, x: 0, y: 0, w: size.w, h: size.h });
      }
      return { items, diffs, n, more: [sa.at.length - n, sb.at.length - n] };
    } finally { await sa.done(); await sb.done(); for (const c of [ca, cb, mix]) c.width = c.height = 0; }
  }

  function dialog(a, b, done = () => {}) {
    const p0 = Prefs.get("pdfCompare", {}), modes = ["text", "visual"].map(v => mk("input", "", null, { type: "radio", name: "pdf-cmp", value: v, checked: v === (p0.mode || "text") }));
    const dpi = mk("select"), dpiRow = lab(T("DPI:"), " ", dpi), mode = () => modes.find(r => r.checked).value, sync = () => { dpiRow.hidden = mode() !== "visual"; };
    for (const v of [72, 100, 150]) dpi.append(new Option(v + " dpi", v));
    dpi.value = p0.dpi || 100;
    modes.forEach(r => r.addEventListener("change", sync));
    sync();
    const who = (x, tag) => tag + ": " + x.doc.name + " · " + T("{n} trang", { n: x.pages.length });
    const ui = SplitJoin.dialog(T("⚖ So sánh 2 PDF"), [mk("div", "sj-plan", who(a, "A")), mk("div", "sj-plan", who(b, "B")),
      lab(modes[0], " " + T("Text — mở text 2 file ở View 1 / View 2 rồi bật So sánh (dòng thêm / bớt / sửa)")), lab(modes[1], " " + T("Trực quan — vẽ từng cặp trang, tô đỏ phần chỉ có ở A, xanh phần chỉ có ở B ⇒ tab PDF mới")), dpiRow], T("So sánh"), async ui => {
      const o = { mode: mode(), dpi: +dpi.value };
      Prefs.set("pdfCompare", o);
      const off = PdfText.watch(ui);
      try {
        if (o.mode === "text") {
          const ta = await texts(a, ui, "A"), tb = await texts(b, ui, "B");
          if (ta.empty === ta.n && tb.empty === tb.n) return PdfText.bad(ui, T("Cả 2 file không có lớp chữ (trang scan) — chọn Trực quan, hoặc 🔎 Tạo PDF tìm kiếm được (OCR) trước."));
          if (Views.count < 2) Views.setLayout("2c");
          Views.open(PdfEdit.temp(a, { name: PdfSplitPlan.base(a.doc.name) + " (A text).txt", text: ta.text }), 0);
          Views.open(PdfEdit.temp(b, { name: PdfSplitPlan.base(b.doc.name) + " (B text).txt", text: tb.text }), 1);
          Compare.start(0, 1);
          const gap = [[ta, "A"], [tb, "B"]].filter(([x]) => x.empty).map(([x, tag]) => T("{tag}: {n} trang không có chữ", { tag, n: x.empty }));
          if (gap.length) StatusBar.msg(T("So sánh text bỏ sót phần scan ({list}) — chọn Trực quan để so cả hình.", { list: gap.join(", ") }), "warn");
          return true;
        }
        return await visualRun(a, b, o, ui);
      } finally { off(); }
    });
    ui.dlg.classList.add("pdt-dlg");
    ui.dlg.addEventListener("close", done);
  }

  // Visual mode: diff pages ⇒ a new PDF tab; → true, or false (dialog stays) when nothing differs.
  async function visualRun(a, b, o, ui) {
    const r = await visual(a, b, o.dpi, ui), more = r.more.map((m, k) => (m > 0 ? T("{n} trang cuối chỉ có ở {tag}.", { n: m, tag: k ? "B" : "A" }) : "")).filter(Boolean).join(" ");
    if (!r.items.length) return PdfText.bad(ui, T("Không thấy khác biệt khi vẽ {n} cặp trang ở {dpi} dpi.", { n: r.n, dpi: o.dpi }) + (more ? " " + more : ""));
    ui.progress(0, 1, T("Đang tạo PDF kết quả…"));
    const name = PdfSplitPlan.base(a.doc.name) + "-vs-" + PdfSplitPlan.base(b.doc.name) + ".pdf", list = r.diffs.slice(0, 12).map(d => d.page + " (" + pct(d.share) + ")").join(", ") + (r.diffs.length > 12 ? "…" : "");
    const bytes = await PdfBuild.images(r.items);
    if (ui.stopped) throw PdfText.stopped();
    await PdfEdit.toTab(a.doc.id ? a : null, bytes, name);
    PdfEdit.report(a, T("⚖ Khác ở {n} / {m} trang: {list} → “{name}” (đỏ = chỉ có ở A, xanh = chỉ có ở B).", { n: r.diffs.length, m: r.n, list, name }) + (more ? " " + more : ""));
    return true;
  }

  return { pick, fromNodes, dialog, standIn };
})();
