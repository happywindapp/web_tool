// 📕 PDF 🔍 find (Ctrl+F): a bar under the toolbar; page text from pdf.js (read once per file page), hits highlighted on the one-page view (turned / cropped like the page),
// Enter / F3 next, Shift+Enter / Shift+F3 previous, "ă≈a" ignores accents, Esc closes. Scanned pages have no text: 🔎 makes a searchable copy first.
const PdfFind = (() => {
  const { mk } = PowerUi;
  const cache = new WeakMap();
  const keyOf = p => p.s + ":" + p.i;
  // Part of a hit on page p (turned / cropped like the view) → box in fractions of the shown sheet.
  const rect = (pg, p, part) => {
    const b = PdfTextPure.box(pg.mats[part.j], pg.widths[part.j], pg.ix.len[part.j], part.from, part.to);
    return PdfTextPure.crop(PdfTextPure.turn({ x: b.x / pg.W, y: b.y / pg.H, w: b.w / pg.W, h: b.h / pg.H }, p.r), p.c ? PdfGeom.turn(p.c, p.r) : null);
  };
  const inside = b => b.x < 1 && b.y < 1 && b.x + b.w > 0 && b.y + b.h > 0;
  const btn = (text, tip, run) => { const b = mk("button", "fi-nav", text, { type: "button" }); b.dataset.tip = tip; b.onclick = run; return b; };

  // Page i of an open pdf.js doc → { ix, mats (item transforms in viewport px), widths, W, H } (viewport at scale 1, own rotation).
  function pageOf(pdf, i) {
    let m = cache.get(pdf);
    if (!m) cache.set(pdf, (m = new Map()));
    if (!m.has(i)) m.set(i, (async () => {
      const page = await pdf.getPage(i + 1), vp = page.getViewport({ scale: 1 }), list = (await page.getTextContent()).items.filter(x => typeof x.str === "string");
      return { ix: PdfTextPure.index(list), mats: list.map(x => pdfjsLib.Util.transform(vp.transform, x.transform)), widths: list.map(x => x.width), W: vp.width, H: vp.height };
    })().catch(e => { m.delete(i); throw e; }));
    return m.get(i);
  }

  function bar(t) {
    if (t.find) return t.find;
    const f = (t.find = { open: false, hits: new Map(), data: new Map(), order: [], at: -1, gen: 0, marks: Prefs.get("pdfFindMarks", true), timer: 0 });
    f.root = mk("div", "pdt-find");
    f.inp = mk("input", "pdt-find-q", null, { type: "search", spellcheck: false });
    f.cnt = mk("span", "fi-count");
    f.acc = btn("ă≈a", "Không phân biệt dấu (a khớp á, à, ă…)", () => { f.marks = !f.marks; Prefs.set("pdfFindMarks", f.marks); labels(t); run(t); });
    f.up = btn("▲", "Kết quả trước (Shift+Enter / Shift+F3)", () => go(t, -1));
    f.down = btn("▼", "Kết quả sau (Enter / F3)", () => go(t, 1));
    f.close = btn("✕", "Đóng (Esc)", () => close(t));
    f.root.append(f.inp, f.cnt, f.acc, f.up, f.down, f.close);
    f.inp.addEventListener("input", () => { clearTimeout(f.timer); f.timer = setTimeout(() => run(t), 250); });
    f.inp.addEventListener("keydown", e => {
      const k = e.key === "Enter" || e.key === "F3" ? (e.shiftKey ? -1 : 1) : 0;
      if (k) { e.preventDefault(); clearTimeout(f.timer); if (f.q !== f.inp.value) run(t); else if (!f.busy) go(t, k); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(t); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); f.inp.select(); }
    });
    t.ui.bar.after(f.root);
    return f;
  }
  function labels(t) {
    const f = t.find;
    f.inp.placeholder = T("Tìm trong PDF…");
    for (const b of [f.acc, f.up, f.down, f.close]) b.title = T(b.dataset.tip);
    f.acc.classList.toggle("on", f.marks);
    f.acc.setAttribute("aria-pressed", f.marks);
    f.up.disabled = f.down.disabled = !f.order.length;
    f.cnt.textContent = f.busy || (!f.q?.trim() ? "" : f.order.length ? (f.at + 1) + " / " + f.order.length : T("Không thấy"));
  }

  function open(t) {
    if (!t?.srcs.length || t.need) return;
    const f = bar(t), was = f.open;
    f.open = true;
    f.root.hidden = false;
    labels(t);
    f.inp.focus();
    f.inp.select();
    if (!was && f.inp.value.trim()) run(t);
  }
  function close(t) {
    const f = t.find;
    if (!f) return;
    clearTimeout(f.timer);
    Object.assign(f, { open: false, gen: f.gen + 1, busy: "", hits: new Map(), order: [], at: -1 });
    f.data.clear();
    for (const s of t.srcs) if (s?.pdf) cache.delete(s.pdf);
    f.root.hidden = true;
    PdfView.paint(t);
    t.ui.root.querySelector(".pdt-body")?.focus({ preventScroll: true });
  }

  // Hits in the tab's page order (a page shown twice is searched once, listed twice).
  const order = t => { const f = t.find; f.order = t.pages.flatMap(p => (f.hits.get(keyOf(p)) || []).map((_, n) => ({ k: p.k, key: keyOf(p), n }))); };
  async function run(t) {
    const f = t.find, my = ++f.gen, q = (f.q = f.inp.value), seen = new Set();
    if (!f.open) return;
    Object.assign(f, { hits: new Map(), at: -1, order: [] });
    let failed = 0;
    if (!q.trim()) { f.busy = ""; labels(t); PdfView.paint(t); return; }
    const list = t.pages.filter(p => p.s >= 0 && t.srcs[p.s] && !seen.has(keyOf(p)) && seen.add(keyOf(p)));
    for (const [k, p] of list.entries()) {
      if (my !== f.gen) return;
      if (k % 8 === 0) { f.busy = T("Đang đọc text {k} / {n} trang…", { k: k + 1, n: list.length }); labels(t); }
      try {
        const pg = await pageOf(t.srcs[p.s].pdf, p.i), h = PdfTextPure.find(pg.ix, q, f.marks).filter(parts => !p.c || parts.some(part => inside(rect(pg, p, part))));
        f.data.set(keyOf(p), pg);
        if (h.length) f.hits.set(keyOf(p), h);
      } catch (e) { console.warn("One Editor PDF find:", e); failed++; }
    }
    if (my !== f.gen) return;
    f.busy = "";
    order(t);
    if (failed) StatusBar.msg(T("Không đọc được text của {n} / {m} trang — kết quả tìm có thể thiếu.", { n: failed, m: list.length }), failed === list.length ? "bad" : "warn");
    if (f.order.length) go(t, 1);
    else { labels(t); PdfView.paint(t); if (list.length > failed && ![...f.data.values()].some(pg => PdfTextPure.visible(pg.ix.text))) StatusBar.msg(T("PDF này không có lớp chữ (trang scan) — dùng 🔤 ▾ → 🔎 Tạo PDF tìm kiếm được (OCR) trước."), "warn"); }
  }
  // d: +1 / −1 from the current hit; shows its page large.
  function go(t, d) {
    const f = t.find;
    order(t);
    if (!f.order.length) return;
    f.at = (((f.at < 0 && d < 0 ? 0 : f.at) + d) % f.order.length + f.order.length) % f.order.length;
    const h = f.order[f.at];
    labels(t);
    t.sel = new Set([h.k]);
    t.anchor = h.k;
    PdfView.setMode(t, "page", h.k);
  }

  // Called after the one-page view drew page p into sheet: boxes for the hits of that page.
  function layer(t, p, sheet) {
    sheet.querySelectorAll(".pdt-hit").forEach(x => x.remove());
    const f = t.find, hs = f?.open && p.s >= 0 ? f.hits.get(keyOf(p)) : null, pg = hs && f.data.get(keyOf(p));
    if (!pg) return;
    const cur = f.order[f.at];
    hs.forEach((parts, n) => {
      for (const part of parts) {
        const b = rect(pg, p, part);
        if (!inside(b)) continue;
        const x = Math.max(0, b.x), y = Math.max(0, b.y), d = mk("div", "pdt-hit" + (cur?.k === p.k && cur.n === n ? " cur" : ""));
        Object.assign(d.style, { left: x * 100 + "%", top: y * 100 + "%", width: (Math.min(1, b.x + b.w) - x) * 100 + "%", height: (Math.min(1, b.y + b.h) - y) * 100 + "%" });
        sheet.append(d);
      }
    });
    // Scroll the page area (not scrollIntoView: it would drag the phone carousel).
    const c = sheet.querySelector(".pdt-hit.cur"), box = t.ui.body;
    if (!c) return;
    const r = c.getBoundingClientRect(), br = box.getBoundingClientRect();
    if (r.top < br.top || r.bottom > br.bottom) box.scrollTop += r.top - br.top - box.clientHeight / 3;
    if (r.left < br.left || r.right > br.right) box.scrollLeft += r.left - br.left - box.clientWidth / 3;
  }

  // Keys from the PDF tab (Ctrl+F opens; F3 moves while the bar is open) → handled?
  function key(t, e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") { open(t); return true; }
    if (e.key === "F3" && t.find?.open) { if (!t.find.busy) go(t, e.shiftKey ? -1 : 1); return true; }
    return false;
  }
  // The tab's pages now come from other files (after Save): search again.
  const refresh = t => { if (t.find?.open && t.find.q?.trim()) run(t); };

  return { open, close, layer, key, refresh, labels, pageOf };
})();
