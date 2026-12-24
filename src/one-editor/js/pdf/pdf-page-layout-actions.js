// 📕 PDF tab "▦ Bố cục" menu: halves / crop (mm, auto white margins) / uncrop / duplex interleave are page-list edits (undo); N-up and one page size write a new PDF tab.
const PdfLayout = (() => {
  const { mk } = PowerUi, E = (label, run) => TabMenu.entry(label, "", run);
  const SHEETS = { a4: [595.28, 841.89], letter: [612, 792] };
  // The selection, or every page when nothing is selected.
  const targets = t => (t.sel.size ? new Set(t.sel) : new Set(t.pages.map(p => p.k)));
  const base = t => PdfSplitPlan.base(t.doc.name);
  // Dialog ■ Dừng while a worker job runs ⇒ stop the worker (the call rejects "Đã dừng."); → unwatch.
  const watch = ui => { const s = PdfBuild.begin(), id = setInterval(() => { if (ui.stopped) s.stop(); }, 200); return () => { clearInterval(id); s.end(); }; };

  function expand(t, fn) {
    const keys = targets(t), r = PdfModel.expand(t.pages, keys, p => (p.s < 0 ? [{}] : fn(p)));
    PdfEdit.apply(t, r.pages, [...keys, ...r.added]);
  }
  const halves = (t, dir) => expand(t, p => PdfGeom.halves(p.c, p.r, dir).map(c => ({ c })));

  // Seen size (pt) of each target page, read through pdf.js (own rotation applied) → Map key → { w, h }.
  async function sizes(t, keys) {
    const out = new Map();
    for (const p of t.pages) if (keys.has(p.k) && p.s >= 0) { const s = await PdfEngine.size(t.srcs[p.s].pdf, p.i); out.set(p.k, PdfGeom.seen(s.w, s.h, p.c, p.r)); }
    return out;
  }

  function margins(t) {
    const keys = targets(t), mm = { t: 10, r: 10, b: 10, l: 10, ...Prefs.get("pdfCropMm", {}) }, inputs = {};
    const row = mk("div", "pdt-mm");
    for (const [k, label] of [["t", "Trên"], ["r", "Phải"], ["b", "Dưới"], ["l", "Trái"]]) {
      inputs[k] = mk("input", "sj-num", null, { type: "number", min: 0, max: 500, step: 0.5, value: mm[k] });
      const l = mk("label", "sj-opt");
      l.append(T(label) + " ", inputs[k], " mm");
      row.append(l);
    }
    const scope = mk("div", "sj-plan", T("Áp cho {n} trang (đang chọn, hoặc cả file khi chưa chọn) — cắt thêm trên phần đang thấy; ↶ để hoàn tác.", { n: keys.size }));
    SplitJoin.dialog(T("Cắt lề trang"), [row, scope], T("Cắt lề"), async ui => {
      const v = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, Math.max(0, +i.value || 0)]));
      Prefs.set("pdfCropMm", v);
      const sz = await sizes(t, keys);
      let skipped = 0;
      const r = PdfModel.expand(t.pages, keys, p => { if (p.s < 0) return [{}]; const c = PdfGeom.margins(p.c, p.r, sz.get(p.k), v); if (!c) skipped++; return [{ c: c || p.c || null }]; });
      PdfEdit.apply(t, r.pages, [...keys]);
      if (skipped) StatusBar.msg(T("{n} trang nhỏ hơn lề đã nhập — giữ nguyên.", { n: skipped }), "warn");
      return true;
    });
    inputs.t.focus();
  }

  // White margins found on a small render of each page (pdf.js, no extra rotation) → crop kept inside any crop already there.
  async function autoCrop(t) {
    const keys = targets(t), list = t.pages.filter(p => keys.has(p.k) && p.s >= 0), found = new Map(), cv = document.createElement("canvas");
    const done = await PdfEdit.busy(t, T("Đang dò viền trắng…"), async () => {
      for (const [k, p] of list.entries()) {
        t.busy = T("Đang dò viền trắng {k} / {n}…", { k: k + 1, n: list.length });
        PdfView.paint(t);
        await PdfEngine.draw(t.srcs[p.s].pdf, p.i, cv, 200);
        const box = PdfGeom.inkBox(cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
        const c = box && (p.c ? PdfGeom.intersect(p.c, box) : box);
        if (c && !PdfGeom.isFull(c)) found.set(p.k, c);
      }
      return true;
    }, "Không dò được viền trắng: {msg}");
    if (!done) return;
    if (!found.size) { StatusBar.msg(T("Không tìm thấy viền trắng để cắt."), "warn"); return; }
    const r = PdfModel.expand(t.pages, new Set(found.keys()), p => [{ c: found.get(p.k) }]);
    PdfEdit.apply(t, r.pages, [...keys]);
    StatusBar.msg(T("Đã cắt viền trắng {n} trang (↶ để hoàn tác).", { n: found.size }), "good");
  }

  // N-up / one size → a new PDF tab beside this one.
  function sheetDialog(t, mode) {
    const keys = targets(t), p = Prefs.get("pdfSheet", {}), sel = (opts, v) => { const s = mk("select"); for (const [k, l] of opts) s.append(new Option(T(l), k)); s.value = v; return s; };
    const n = sel([["2", "2 trang / tờ"], ["4", "4 trang / tờ"], ["6", "6 trang / tờ"], ["9", "9 trang / tờ"]], String(p.n || 4));
    const order = sel([["z", "Theo hàng (Z)"], ["n", "Theo cột (N)"]], p.order || "z");
    const sheet = sel([["a4", "A4"], ["letter", "Letter"], ...(mode === "fit" ? [["first", "Như trang đầu"]] : [])], p.sheet || "a4");
    const keep = mk("input", "", null, { type: "checkbox", checked: p.keep !== false });
    const lab = (text, ...x) => { const l = mk("label", "sj-opt"); l.append(T(text) + " ", ...x); return l; }, keepL = mk("label", "sj-opt");
    keepL.append(keep, " " + T("Xoay khổ giấy theo hướng từng trang (dọc / ngang)"));
    const body = mode === "nup" ? [lab("Số trang:", n), lab("Thứ tự:", order), lab("Khổ giấy:", sheet)] : [lab("Khổ giấy:", sheet), keepL];
    body.push(mk("div", "sj-plan", T("{n} trang (đang chọn, hoặc cả file) → file PDF mới ở view bên cạnh; file này giữ nguyên.", { n: keys.size })));
    body.push(mk("div", "sj-plan warn", T("Chỉ nội dung trang đi vào file này — giá trị form đã lưu được in phẳng vào trang; ghi chú / annotation, link không theo sang.")));
    if (t.pages.some(p => keys.has(p.k) && p.o?.length) || Object.keys(t.form).length) body.push(mk("div", "sj-plan bad", T("Chữ ký đã đặt và giá trị form chưa lưu không đi vào file này — 💾 Lưu trước nếu cần.")));
    SplitJoin.dialog(mode === "nup" ? T("Ghép nhiều trang vào 1 tờ (N-up)") : T("Đưa mọi trang về cùng 1 khổ giấy"), body, T("Tạo file"), async ui => {
      const o = { n: +n.value, order: order.value, sheet: sheet.value, keep: keep.checked };
      Prefs.set("pdfSheet", o);
      const pages = PdfModel.pick(t.pages, keys), opts = mode === "nup" ? { mode, n: o.n, order: o.order, sheet: SHEETS[o.sheet] || SHEETS.a4 } : { mode, sheet: SHEETS[o.sheet] || null, keep: o.keep };
      const off = watch(ui);
      const notes = [], bytes = await PdfBuild.layout(PdfEdit.srcList(t), pages, PdfEdit.encryptOf(t), opts, k => ui.progress(k, pages.length, T("Đang đọc trang {k} / {n}…", { k, n: pages.length })), n => { console.warn("One Editor PDF layout:", n); notes.push(n); }).finally(off);
      const name = base(t) + (mode === "nup" ? "-" + o.n + "up" : "-" + (o.sheet === "first" ? "same-size" : o.sheet)) + ".pdf";
      await PdfEdit.toTab(t, bytes, name);
      const msg = T("Đã tạo “{name}” (chưa lưu).", { name });
      StatusBar.msg(notes.length ? msg + " " + T("Lưu ý: {msg}", { msg: notes.join(" · ") }) : msg, notes.length ? "warn" : "good");
      return true;
    });
  }

  function menu(t, at) {
    const r = at.getBoundingClientRect(), sep = () => mk("hr", "menu-sep");
    TabMenu.show([mk("div", "menu-head", T("Bố cục trang")),
      E(T("◫ Chia đôi dọc (trái | phải)"), () => halves(t, "v")), E(T("⊟ Chia đôi ngang (trên / dưới)"), () => halves(t, "h")),
      E(T("✂ Cắt lề (mm)…"), () => margins(t)), E(T("⬚ Tự cắt viền trắng"), () => autoCrop(t)), E(T("↺ Bỏ cắt"), () => expand(t, () => [{ c: null }])),
      E(T("⇄ Xen kẽ mặt trước / mặt sau (scan 2 mặt)"), () => PdfEdit.apply(t, PdfModel.interleave(t.pages, t.sel))), sep(),
      E(T("▦ Ghép nhiều trang / tờ (N-up)…"), () => sheetDialog(t, "nup")), E(T("⬜ Đưa về cùng 1 khổ giấy…"), () => sheetDialog(t, "fit"))], r.left, r.bottom);
  }

  return { menu, halves, margins, autoCrop, sheetDialog, watch };
})();
