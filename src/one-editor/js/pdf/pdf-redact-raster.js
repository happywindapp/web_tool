// 📕 PDF ⬛ redact (18g): drag boxes on the one-page view (many boxes, many pages) → those pages drawn as pictures at a chosen dpi with the boxes black, other pages untouched → a new PDF tab.
// t.redact = { on, dpi, boxes: Map(page key → [box in the page's frame before crop / extra rotation, like signatures]) }; not part of undo / hot exit.
const PdfRedact = (() => {
  const { mk, button } = PowerUi, G = PdfGeom, S = PdfSecPure;
  const DPIS = [100, 150, 200, 300];
  const shown = (p, b) => G.turn(G.relative(p.c, b), p.r);
  const back = (p, b) => G.compose(p.c, G.unturn(b, p.r));
  const list = (t, p) => (p && t.redact?.boxes.get(p.k)) || [];
  const marked = t => t.pages.map((p, at) => ({ p, at })).filter(x => list(t, x.p).length);

  function start(t) {
    if (!PdfSecure.ready(t)) return;
    t.redact ??= { boxes: new Map(), dpi: Prefs.get("pdfRedactDpi", 150) };
    t.redact.on = true;
    if (!t.pages.some(p => p.k === t.cur)) t.cur = t.pages.find(p => t.sel.has(p.k))?.k ?? t.pages[0]?.k ?? null;
    PdfView.setMode(t, "page");
    StatusBar.msg(T("Kéo chuột trên trang để vẽ khung che (nhiều khung, nhiều trang) rồi bấm ✔ Áp dụng."), "good");
  }

  // Bar above the page while drawing: count, dpi, apply, clear this page, leave.
  function bar(t) {
    const r = t.redact, m = marked(t), n = m.reduce((a, x) => a + list(t, x.p).length, 0), cur = t.pages.find(p => p.k === t.cur), dpi = mk("select"), at = PdfRange.format(m.map(x => x.at));
    for (const v of DPIS) dpi.append(new Option(v + " dpi", v));
    dpi.value = DPIS.includes(r.dpi) ? r.dpi : 150;
    dpi.title = T("Độ phân giải của các trang bị che");
    dpi.onchange = () => { r.dpi = +dpi.value; Prefs.set("pdfRedactDpi", r.dpi); };
    const ok = button(T("✔ Áp dụng → file mới"), () => apply(t), T("Vẽ các trang có khung thành ảnh, tô đen khung, ghi ra file mới")), clear = button(T("🗑 Khung trang này"), () => { r.boxes.delete(t.cur); PdfView.paint(t); }, T("Xoá các khung trên trang đang xem"));
    const exit = button(T("✕ Thoát"), () => { r.on = false; PdfView.paint(t); }, T("Thôi vẽ khung (khung đã vẽ còn giữ tới khi lưu / đóng tab)"));
    ok.disabled = !n || !!t.busy;
    clear.disabled = !list(t, cur).length;
    const b = mk("div", "pdt-rbar");
    b.append(mk("b", "", "⬛ " + T("Che thông tin")), mk("span", "", n ? T("{n} khung · trang {list}", { n, list: at }) : T("Kéo chuột trên trang để vẽ khung đen.")), dpi, ok, clear, exit);
    if (n) b.append(mk("span", "pdt-rwarn", T("Trang {list} sẽ thành ảnh: mất chữ chọn / tìm được, link, form, chú thích trên trang đó.", { list: at })));
    return b;
  }

  // One-page view: the page's boxes (✕ while drawing) + drag to add.
  function layer(t, p, sheet) {
    sheet.querySelectorAll(".pdt-rd").forEach(x => x.remove());
    const on = !!t.redact?.on;
    sheet.classList.toggle("rd-on", on);
    list(t, p).forEach((b, n) => {
      const s = shown(p, b), box = mk("div", "pdt-rd");
      Object.assign(box.style, { left: s[0] * 100 + "%", top: (1 - s[3]) * 100 + "%", width: (s[2] - s[0]) * 100 + "%", height: (s[3] - s[1]) * 100 + "%" });
      if (on) {
        const x = button("✕", () => { t.redact.boxes.set(p.k, list(t, p).filter((_, j) => j !== n)); PdfView.paint(t); }, T("Bỏ khung này"));
        x.className = "pdt-rd-x";
        x.onpointerdown = e => e.stopPropagation();
        box.append(x);
      }
      sheet.append(box);
    });
    if (on) sheet.onpointerdown = e => draw(t, p, sheet, e);
  }
  function draw(t, p, sheet, e) {
    if (e.button || t.busy || e.target.closest(".pdt-rd-x, .pdt-mk")) return;
    e.preventDefault();
    const R = sheet.getBoundingClientRect(), fx = x => (x - R.left) / R.width, fy = y => (y - R.top) / R.height, x0 = fx(e.clientX), y0 = fy(e.clientY), d = mk("div", "pdt-rd draft");
    let b = null;
    sheet.append(d);
    sheet.setPointerCapture(e.pointerId);
    sheet.onpointermove = ev => {
      b = S.dragBox(x0, y0, fx(ev.clientX), fy(ev.clientY));
      if (b) Object.assign(d.style, { left: b[0] * 100 + "%", top: (1 - b[3]) * 100 + "%", width: (b[2] - b[0]) * 100 + "%", height: (b[3] - b[1]) * 100 + "%" });
    };
    sheet.onpointerup = sheet.onpointercancel = () => {
      sheet.onpointermove = sheet.onpointerup = sheet.onpointercancel = null;
      d.remove();
      if (!b || !t.redact) return;
      t.redact.boxes.set(p.k, [...list(t, p), back(p, b)]);
      PdfView.paint(t);
    };
  }

  // Pages with boxes → JPEG at dpi with the boxes filled black (page as written: edits, form values, signatures) → replace those pages in a fresh build.
  async function apply(t) {
    const m = marked(t);
    if (!m.length || t.busy) return;
    const dpi = t.redact.dpi, at = PdfRange.format(m.map(x => x.at)), n = m.reduce((a, x) => a + list(t, x.p).length, 0);
    const name = await PdfEdit.busy(t, T("Đang che {n} trang…", { n: m.length }), async () => {
      PdfBuild.check(PdfEdit.srcList(t), t.pages);
      const src = await PdfRender.source(t, m.map(x => x.p)), imgs = [], out = t.pages.slice();
      const paint = (c, k) => {
        const g = c.getContext("2d");
        g.fillStyle = "#000";
        for (const b of list(t, m[k].p)) { const r = S.pxRect(shown(m[k].p, b), c.width, c.height); g.fillRect(r.x, r.y, r.w, r.h); }
      };
      try {
        await PdfRender.each(src, { dpi, type: "image/jpeg", q: 0.9, paint }, async (k, blob, s) => {
          imgs.push({ id: "rd" + k, blob });
          out[m[k].at] = { k: m[k].p.k, s: -1, i: 0, r: 0, w: s.w, h: s.h, img: "rd" + k };
        });
      } finally { await src.done(); }
      await PdfDocState.ready(t);
      const ex = PdfDocState.extra(t, out, { outline: true }) || {};
      const bytes = await PdfBuild.build(PdfEdit.srcList(t), out, PdfEdit.encryptOf(t), { ...ex, imgs: [...(ex.imgs || []), ...imgs] }, PdfEdit.noted(t, true)), nm = PdfSplitPlan.base(t.doc.name) + "-redacted.pdf";
      await PdfEdit.toTab(t, bytes, nm);
      return nm;
    });
    if (!name) return;
    t.redact = null;
    PdfView.paint(t);
    PdfEdit.report(t, T("⬛ “{name}” (chưa lưu): đã che {n} khung — trang {list} giờ là ảnh, không còn chữ chọn / tìm được.", { name, n, list: at }));
  }

  return { start, bar, layer, apply };
})();
