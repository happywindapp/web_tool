// 📕 PDF tab "one page" mode: the current page fit to width × zoom, ◀ ▶ / PageUp PageDown to move, Esc back to the grid.
const PdfPage = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const btn = (text, run) => { const b = el("button", "fi-nav", text); b.type = "button"; b.onclick = run; return b; };
  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

  const at = t => Math.max(0, t.pages.findIndex(p => p.k === t.cur));
  const layers = (t, p, sheet) => { PdfMarks.layer(t, p, sheet); PdfFind.layer(t, p, sheet); PdfRedact.layer(t, p, sheet); };
  function go(t, d) {
    const k = Math.min(t.pages.length - 1, Math.max(0, at(t) + d));
    t.cur = t.pages[k]?.k ?? null;
    if (t.cur) { t.sel = new Set([t.cur]); t.anchor = t.cur; }
    PdfView.paint(t);
  }
  function zoom(t, d) {
    const z = t.zoom || 1, k = ZOOMS.findIndex(x => x >= z - 1e-6);
    t.zoom = d ? ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, k + d))] : 1;
    PdfView.paint(t);
  }

  async function render(t) {
    const body = t.ui.body;
    if (!t.pages.some(p => p.k === t.cur)) t.cur = t.pages[0]?.k ?? null;
    const p = t.pages[at(t)], n = t.pages.length;
    const nav = el("div", "pdt-pnav");
    const prev = btn("◀", () => go(t, -1)), next = btn("▶", () => go(t, 1)), pos = el("span", "pdt-pos", T("Trang {i} / {n}", { i: at(t) + 1, n }));
    const zOut = btn("−", () => zoom(t, -1)), zFit = btn(Math.round((t.zoom || 1) * 100) + "%", () => zoom(t, 0)), zIn = btn("+", () => zoom(t, 1));
    prev.title = T("Trang trước (PageUp / ←)");
    next.title = T("Trang sau (PageDown / →)");
    zOut.title = T("Thu nhỏ (−)");
    zIn.title = T("Phóng to (+)");
    zFit.title = T("Vừa bề ngang (0)");
    prev.disabled = !p || at(t) === 0;
    next.disabled = !p || at(t) >= n - 1;
    nav.append(prev, pos, next, zOut, zFit, zIn);
    const stage = el("div", "pdt-stage");
    body.replaceChildren(nav, ...(t.redact?.on ? [PdfRedact.bar(t)] : []), stage);
    t.drawn = null;
    if (!p) return;
    const width = Math.max(120, (body.clientWidth - 32) * (t.zoom || 1)), key = [p.s, p.i, p.r, String(p.c), Math.round(width), t.formTick || 0].join("|");
    // Same picture as last time (only the marks / selection changed): reuse it instead of redrawing.
    if (t.sheet?.key === key && t.sheet.done) { stage.append(t.sheet.el); layers(t, p, t.sheet.el); return; }
    const sheet = el("div", "pdt-sheet");
    t.sheet = { key, el: sheet, done: false };
    stage.append(sheet);
    if (p.s < 0) {
      const b = el("div", "pdt-blank big"), sw = p.r % 180 ? p.h : p.w, sh = p.r % 180 ? p.w : p.h;
      Object.assign(b.style, { width: width + "px", aspectRatio: sw + " / " + sh });
      sheet.append(b);
      t.sheet.done = true;
      layers(t, p, sheet);
      return;
    }
    const cv = el("canvas", "pdt-canvas"), job = t.pageJob = {};
    t.pageTask?.render?.cancel();
    t.pageTask = job;
    sheet.append(cv);
    // A cropped page is drawn whole at a larger width, then cut to the seen crop.
    const vc = p.c ? PdfGeom.turn(p.c, p.r) : null;
    try {
      await PdfEngine.draw(t.srcs[p.s].pdf, p.i, cv, Math.min(width / (vc ? vc[2] - vc[0] : 1), 6000), p.r, job);
      if (vc) {
        const W = cv.width, H = cv.height, part = document.createElement("canvas");
        part.width = Math.max(1, Math.round((vc[2] - vc[0]) * W));
        part.height = Math.max(1, Math.round((vc[3] - vc[1]) * H));
        part.getContext("2d").drawImage(cv, vc[0] * W, (1 - vc[3]) * H, part.width, part.height, 0, 0, part.width, part.height);
        cv.replaceWith(part);
        part.className = cv.className;
        part.style.width = width + "px";
      } else cv.style.width = width + "px";
      if (t.sheet?.el === sheet) { t.sheet.done = true; layers(t, p, sheet); }
    } catch (e) {
      if (t.sheet?.el === sheet) t.sheet = null;
      if (e?.name !== "RenderingCancelledException" && t.pageJob === job) stage.replaceChildren(el("p", "bad", T("Không vẽ được trang này: {msg}", { msg: e.message })));
    }
  }

  // Keys of the one-page mode (called by PdfEdit's key listener) → handled?
  function key(t, e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = { PageUp: -1, ArrowLeft: -1, ArrowUp: -1, PageDown: 1, ArrowRight: 1, ArrowDown: 1, Home: -1e9, End: 1e9 }[e.key];
    if (k) go(t, k);
    else if (e.key === "+" || e.key === "=") zoom(t, 1);
    else if (e.key === "-") zoom(t, -1);
    else if (e.key === "0") zoom(t, 0);
    else if (e.key === "Delete" && t.mkSel?.k === t.cur) PdfMarks.remove(t);
    else if (e.key === "Escape") PdfView.setMode(t, "grid");
    else return false;
    return true;
  }

  function wire(t) {
    let last = 0;
    new ResizeObserver(() => { const w = t.ui.body.clientWidth; if (t.mode === "page" && Math.abs(w - last) > 24) { last = w; PdfView.paint(t); } }).observe(t.ui.body);
  }

  return { render, wire, key };
})();
