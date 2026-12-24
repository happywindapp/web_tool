// ✍ Placed signatures on the pages: drawn over the one-page view (drag to move, ◢ to resize, ✕ / Delete to remove, ⧉ copy to other pages — each one undo step) and on the thumbnails.
// A mark { id, b, a } lives in the page's frame before crop / extra rotation (PdfModel), so it follows later rotate / crop edits.
const PdfMarks = (() => {
  const { mk, button } = PowerUi, G = PdfGeom;
  const round = c => c.map(v => Math.round(v * 1e4) / 1e4);
  // Shown rect (fractions, y up) + picture rotation (clockwise): page view = crop + extra rotation, thumbnail = crop only (the cell turns by CSS).
  const shown = (p, o, withR) => ({ b: withR ? G.turn(G.relative(p.c, o.b), p.r) : G.relative(p.c, o.b), rot: ((o.a + (withR ? p.r : 0)) % 360) });
  const back = (p, b) => round(G.compose(p.c, G.unturn(b, p.r)));
  function place(box, b, rot, W, H) {
    Object.assign(box.style, { left: b[0] * 100 + "%", top: (1 - b[3]) * 100 + "%", width: (b[2] - b[0]) * 100 + "%", height: (b[3] - b[1]) * 100 + "%" });
    const img = box.firstChild, w = (b[2] - b[0]) * W, h = (b[3] - b[1]) * H;
    Object.assign(img.style, rot % 180 ? { width: h + "px", height: w + "px" } : { width: w + "px", height: h + "px" });
    img.style.transform = "translate(-50%, -50%) rotate(" + rot + "deg)";
  }
  function mark(t, o) {
    const box = mk("div", "pdt-mk"), img = mk("img");
    img.alt = "";
    img.draggable = false;
    const x = t.imgs.get(o.id);
    if (x) img.src = x.url ??= URL.createObjectURL(x.blob);
    box.append(img);
    return box;
  }

  // Thumbnail: marks over the page picture once its size is known.
  function thumb(t, p, img) {
    const wrap = mk("span", "pdt-pg");
    const lay = () => { for (const o of p.o) { const s = shown(p, o, false), m = mark(t, o); wrap.append(m); place(m, s.b, s.rot, img.clientWidth, img.clientHeight); } };
    img.addEventListener("load", lay, { once: true });
    img.replaceWith(wrap);
    wrap.append(img);
    return wrap;
  }

  const sel = (t, p) => (t.mkSel?.k === p.k ? t.mkSel.n : -1);
  const commit = (t, p, list) => PdfEdit.apply(t, PdfModel.place(t.pages, p.k, list), [p.k]);
  function remove(t) {
    const p = t.pages.find(x => x.k === t.mkSel?.k);
    if (!p?.o?.[t.mkSel.n]) return false;
    const n = t.mkSel.n;
    t.mkSel = null;
    commit(t, p, p.o.filter((_, j) => j !== n));
    return true;
  }
  // ⧉ The selected mark, at the same place as seen, onto the pages typed (1-3, odd, all…).
  function copyTo(t, p, n) {
    const inp = mk("input", "pdt-range", null, { type: "text", value: "all", spellcheck: false }), o = p.o[n], s = shown(p, o, true);
    SplitJoin.dialog(T("Chép chữ ký sang trang khác"), [inp, mk("div", "sj-plan", T("Khoảng trang: 1-3, 5, odd / even, all — cùng vị trí như đang thấy (ký nháy)."))], T("Chép"), async ui => {
      const r = PdfRange.parse(inp.value, t.pages.length);
      if (r.err || !r.pages.length) { ui.note.className = "sj-note bad"; ui.note.textContent = T("Khoảng trang không hiểu được: “{part}”", { part: r.err || inp.value }); return false; }
      const want = new Set(r.pages.map(k => t.pages[k].k).filter(k => k !== p.k));
      PdfEdit.apply(t, t.pages.map(q => (want.has(q.k) ? { ...q, o: [...(q.o || []), { id: o.id, b: back(q, s.b), a: (((s.rot - q.r) % 360) + 360) % 360 }] } : q)));
      StatusBar.msg(T("Đã chép chữ ký sang {n} trang (↶ để hoàn tác).", { n: want.size }), "good");
      return true;
    });
    inp.select();
  }

  // One-page view: sheet = the page box (position: relative) the marks go over.
  function layer(t, p, sheet) {
    sheet.querySelectorAll(".pdt-mk").forEach(x => x.remove());
    const W = sheet.clientWidth, H = sheet.clientHeight;
    (p.o || []).forEach((o, n) => {
      const s = shown(p, o, true), box = mark(t, o), on = sel(t, p) === n;
      box.classList.toggle("on", on);
      place(box, s.b, s.rot, W, H);
      if (on) {
        const h = mk("span", "pdt-mk-h", "◢"), x = button("✕", () => remove(t), T("Xoá chữ ký này (Delete)")), c = button("⧉", () => copyTo(t, p, n), T("Chép sang trang khác (ký nháy)…"));
        x.className = c.className = "pdt-mk-b";
        h.title = T("Kéo để đổi cỡ");
        box.append(h, x, c);
      }
      box.onpointerdown = e => drag(t, p, n, box, s, e, W, H);
      sheet.append(box);
    });
    sheet.onpointerdown = e => { if (e.target === sheet || e.target.tagName === "CANVAS") { if (t.mkSel) { t.mkSel = null; layer(t, p, sheet); } } };
  }
  function drag(t, p, n, box, s, e, W, H) {
    if (e.button || e.target.closest(".pdt-mk-b") || t.redact?.on) return;
    e.preventDefault();
    e.stopPropagation();
    if (sel(t, p) !== n) { t.mkSel = { k: p.k, n }; layer(t, p, box.parentNode); return; }
    const size = e.target.classList.contains("pdt-mk-h"), x0 = e.clientX, y0 = e.clientY, b0 = s.b.slice(), ratio = ((b0[3] - b0[1]) * H) / ((b0[2] - b0[0]) * W);
    let b = b0;
    box.setPointerCapture(e.pointerId);
    box.onpointermove = ev => {
      const dx = (ev.clientX - x0) / W, dy = -(ev.clientY - y0) / H;
      if (size) { const w = Math.max(0.03, b0[2] - b0[0] + dx), h = (w * W * ratio) / H; b = [b0[0], b0[3] - h, b0[0] + w, b0[3]]; }
      else b = [b0[0] + dx, b0[1] + dy, b0[2] + dx, b0[3] + dy];
      place(box, b, s.rot, W, H);
    };
    box.onpointerup = box.onpointercancel = () => {
      box.onpointermove = box.onpointerup = box.onpointercancel = null;
      if (b === b0) return;
      commit(t, p, p.o.map((o, j) => (j === n ? { ...o, b: back(p, b) } : o)));
    };
  }

  async function seenSize(t, p) {
    const s = p.s < 0 ? { w: p.w, h: p.h } : await PdfEngine.size(t.srcs[p.s].pdf, p.i);
    return G.seen(s.w, s.h, p.c, p.r);
  }
  // ✍: pad → the signature on the current page (lower right), then the one-page view to move it.
  async function start(t) {
    const first = t.pages.find(x => x.k === t.cur) || t.pages.find(x => t.sel.has(x.k)) || t.pages[0];
    if (!first || t.busy) return;
    const sig = await PdfSignPad.ask();
    const p = sig && t.pages.find(x => x.k === first.k);
    if (!p) return;
    let size;
    try { size = await seenSize(t, p); } catch (e) { StatusBar.msg(T("Không đặt được chữ ký: {msg}", { msg: e.message }), "bad"); return; }
    const id = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    t.imgs.set(id, sig);
    let w = 0.3, h = (w * size.w * sig.h) / sig.w / size.h;
    if (h > 0.25) { w *= 0.25 / h; h = 0.25; }
    t.mkSel = { k: p.k, n: (p.o || []).length };
    PdfEdit.apply(t, PdfModel.place(t.pages, p.k, [...(p.o || []), { id, b: back(p, [0.94 - w, 0.06, 0.94, 0.06 + h]), a: (360 - p.r) % 360 }]), [p.k]);
    PdfView.setMode(t, "page", p.k);
    StatusBar.msg(T("Kéo chữ ký tới chỗ cần ký, kéo góc ◢ để đổi cỡ — 💾 Lưu để ghi vào file.") + " " + (sig.unkept ? T("(Không nhớ được chữ ký — bộ nhớ trình duyệt bị chặn?)") : sig.kept ? "" : T("Chữ ký chưa tick “Nhớ” không được giữ nếu tải lại trang trước khi Lưu.")), sig.unkept ? "warn" : "good");
  }
  return { start, layer, thumb, remove };
})();
