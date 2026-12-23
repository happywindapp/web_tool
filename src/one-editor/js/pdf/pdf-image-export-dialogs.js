// 📕 PDF 🖼 menu: 🗜 compress · pictures pulled out of the file (JPEG as stored, the rest as PNG, same picture once) · pages → PNG / JPEG (1 page ⇒ a 🖼 image tab) — ZIP or folder.
const PdfImgOut = (() => {
  const { mk } = PowerUi, E = (label, run) => TabMenu.entry(label, "", run);
  const lab = (text, ...x) => { const l = mk("label", "sj-opt"); l.append(T(text), " ", ...x); return l; };
  const pad = n => String(n).padStart(3, "0");
  // Range box prefilled with the selection (empty = every page) → { box, read() → { idx } | { err } }.
  function range(t) {
    const sel = t.pages.map((p, k) => (t.sel.has(p.k) ? k : -1)).filter(k => k >= 0);
    const box = mk("input", "pdt-range", null, { type: "text", value: sel.length && sel.length < t.pages.length ? PdfRange.format(sel) : "", placeholder: T("tất cả"), spellcheck: false });
    const read = () => {
      const r = box.value.trim() ? PdfRange.parse(box.value, t.pages.length) : { pages: t.pages.map((_, k) => k) };
      return r.err ? { err: T("Khoảng trang không hiểu được: “{part}”", { part: r.err }) } : { idx: [...new Set(r.pages)].sort((a, b) => a - b) };
    };
    return { box, read };
  }
  const bad = (ui, text) => { ui.note.className = "sj-note bad"; ui.note.textContent = text; return false; };

  function extract(t, o = {}) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const r0 = range(t), outs = PdfOut.choices("pdf-io", o.dir, Prefs.get("pdfImgOut", "zip")), base = PdfSplitPlan.base(t.doc.name);
    const ui = SplitJoin.dialog(T("🖼 Trích ảnh gốc từ “{name}”", { name: t.doc.name }), [lab("Trang:", r0.box), mk("div", "sj-plan", T("Ảnh JPEG giữ nguyên byte gốc, ảnh khác ra PNG; ảnh dùng nhiều lần chỉ lấy 1 lần.")), mk("hr", "menu-sep"), ...outs.rows], T("Trích"), async ui => {
      const r = r0.read();
      if (r.err) return bad(ui, r.err);
      const idx = r.idx.filter(k => t.pages[k].s >= 0), pages = idx.map(k => t.pages[k]), out = outs.value();
      if (!pages.length) return bad(ui, T("Không có trang nào để đọc."));
      Prefs.set("pdfImgOut", out);
      PdfBuild.check(PdfEdit.srcList(t), pages);
      const to = await PdfOut.target(out, o.dir, base + "-images.zip");
      if (!to) return false;
      const off = PdfLayout.watch(ui);
      const res = await PdfBuild.extract(PdfEdit.srcList(t), pages, p => ui.progress(p.done, p.total, T("Đang đọc ảnh {k} / {n}…", { k: p.done + 1, n: p.total }))).finally(off);
      const skip = Object.keys(res.skip).length ? " " + T("Bỏ qua: {list}.", { list: PdfSqueeze.reasons(res.skip) }) : "";
      if (!res.files.length) return bad(ui, T("Không có ảnh nào trích được.") + skip);
      const per = new Map(), names = res.files.map(f => { const no = idx[f.page - 1] + 1, n = (per.get(no) || 0) + 1; per.set(no, n); return base + "-p" + pad(no) + "-" + n + "." + f.ext; });
      const w = await PdfOut.write(to, names, res.files.map(f => f.bytes), T("Trích {n} ảnh từ “{name}”", { n: names.length, name: t.doc.name }));
      const notes = PdfEdit.noted(t);
      if (Object.keys(res.warn).length) notes(PdfSqueeze.reasons(res.warn));
      if (w.warn) notes(w.warn);
      PdfEdit.report(t, T("✔ Đã trích {n} ảnh vào {where}.", { n: names.length, where: w.where }) + skip);
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
  }

  function toImages(t, o = {}) {
    if (!t?.srcs.length || t.busy || t.need) return;
    const p0 = Prefs.get("pdfToImg", {}), r0 = range(t), outs = PdfOut.choices("pdf-io", o.dir, p0.out), base = PdfSplitPlan.base(t.doc.name);
    const fmt = mk("select"), dpi = mk("input", "sj-num", null, { type: "number", min: 72, max: 300, step: 1, value: p0.dpi || 150 }), q = mk("input", "sj-num", null, { type: "number", min: 50, max: 100, step: 5, value: p0.q || 90 });
    fmt.append(new Option("PNG", "png"), new Option("JPEG", "jpg"));
    fmt.value = p0.fmt || "png";
    const qRow = lab("Chất lượng JPEG:", q), plan = mk("div", "sj-plan");
    const update = () => {
      qRow.hidden = fmt.value !== "jpg";
      const r = r0.read();
      plan.className = "sj-plan" + (r.err ? " bad" : "");
      plan.textContent = r.err || (r.idx.length === 1 ? T("1 trang → mở ảnh trong tab 🖼 ở view bên cạnh.") : T("→ {n} ảnh.", { n: r.idx.length }));
    };
    for (const x of [fmt, r0.box]) x.addEventListener("input", update);
    const ui = SplitJoin.dialog(T("📷 Xuất trang thành ảnh — “{name}”", { name: t.doc.name }), [lab("Trang:", r0.box), lab("Định dạng:", fmt, " ", T("DPI:"), " ", dpi), qRow, plan, mk("hr", "menu-sep"), ...outs.rows], T("Xuất"), async ui => {
      const r = r0.read();
      if (r.err) return bad(ui, r.err);
      const o2 = { fmt: fmt.value, dpi: Math.min(300, Math.max(72, +dpi.value || 150)), q: Math.min(100, Math.max(50, +q.value || 90)), out: outs.value() }, one = r.idx.length === 1;
      Prefs.set("pdfToImg", o2);
      const to = one ? null : await PdfOut.target(o2.out, o.dir, base + "-pages.zip");
      if (!one && !to) return false;
      const pages = r.idx.map(k => t.pages[k]), type = o2.fmt === "png" ? "image/png" : "image/jpeg", datas = [];
      const off = PdfLayout.watch(ui);
      try {
        const src = await PdfRender.source(t, pages);
        try { await PdfRender.each(src, { dpi: o2.dpi, type, q: o2.q / 100 }, async (k, blob) => { datas.push(new Uint8Array(await blob.arrayBuffer())); ui.progress(k + 1, pages.length, T("Đang vẽ trang {k} / {n}…", { k: k + 1, n: pages.length })); }, ui); }
        finally { await src.done(); }
      } finally { off(); }
      const names = r.idx.map(k => base + "-p" + pad(k + 1) + "." + o2.fmt);
      if (one) {
        await ImageTab.open(new File([datas[0]], names[0], { type }), { name: names[0], gi: Views.count > 1 ? Views.other(Math.max(0, Views.where(t.doc.id))) : Views.focused });
        PdfEdit.report(t, T("Đã mở trang {n} thành ảnh “{name}” (chưa lưu).", { n: r.idx[0] + 1, name: names[0] }));
        return true;
      }
      const w = await PdfOut.write(to, names, datas, T("Xuất {n} trang của “{name}” thành ảnh", { n: names.length, name: t.doc.name }));
      if (w.warn) t.notes.push(w.warn);
      PdfEdit.report(t, T("✔ Đã xuất {n} trang thành ảnh vào {where}.", { n: names.length, where: w.where }));
      return true;
    });
    ui.dlg.classList.add("pdt-dlg");
    update();
  }

  function menu(t, at) {
    const r = at.getBoundingClientRect();
    TabMenu.show([mk("div", "menu-head", T("Nén & ảnh")), E(T("🗜 Nén PDF…"), () => PdfSqueeze.dialog(t)), E(T("🖼 Trích ảnh gốc (ZIP / folder)…"), () => extract(t)),
      E(T("📷 Xuất trang thành ảnh PNG / JPEG…"), () => toImages(t))], r.left, r.bottom);
  }

  return { menu, extract, toImages, range };
})();
