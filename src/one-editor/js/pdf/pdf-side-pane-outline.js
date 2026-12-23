// 📕 PDF tab ☰ side pane: 🔖 bookmarks (click = go to the page; ＋ ✎ 🗑 ↑ ↓ ← → edit with undo, written on Save) and 📝 form (PdfFormPane).
const PdfSide = (() => {
  const { mk, button } = PowerUi, T2 = PdfOutlineTree;

  // tab: switch to it; none (☰ / ✕): open the last one or close.
  function toggle(t, tab) {
    t.side = tab || (t.side ? null : t.lastSide || "bm");
    if (t.side) t.lastSide = t.side;
    PdfView.paint(t);
  }
  const load = t => PdfDocState.ready(t).then(() => PdfView.paint(t, true), e => StatusBar.msg(T("Không đọc được bookmark / form: {msg}", { msg: e.message }), "bad"));

  // Page position of a bookmark in the tab now (-1 = its page is gone).
  function where(t) {
    const keys = new Map(), pos = new Map();
    t.pages.forEach((p, k) => { keys.set(p.k, k); const id = p.s + ":" + p.i; if (p.s >= 0 && !pos.has(id)) pos.set(id, k); });
    return n => keys.get(n.k) ?? pos.get(n.s + ":" + n.i) ?? -1;
  }
  function go(t, at) {
    const key = t.pages[at]?.k;
    if (!key) return;
    t.sel = new Set([key]);
    t.anchor = key;
    PdfView.setMode(t, t.mode, key);
    if (t.mode === "grid") t.ui.body.querySelector(`[data-k="${key}"]`)?.scrollIntoView({ block: "nearest" });
  }
  const set = (t, tree, sel = t.bmSel) => { t.bmSel = sel; PdfEdit.apply(t, t.pages, null, tree); PdfView.paint(t); };

  async function add(t) {
    await PdfDocState.ready(t);
    const p = t.pages.find(x => x.k === t.cur) || t.pages.find(x => t.sel.has(x.k)) || t.pages[0];
    if (!p) return;
    const node = { id: PdfDocState.nid(), title: T("Trang {n}", { n: t.pages.indexOf(p) + 1 }), s: p.s, i: p.i, k: p.k, kids: [] };
    set(t, T2.add(t.outline || [], t.bmSel, node), node.id);
    rename(t, node.id);
  }
  // Inline title editor on the selected row: Enter / blur keeps, Esc drops.
  function rename(t, id = t.bmSel) {
    const row = t.ui.side.querySelector(`.pdt-bm[data-id="${id}"] > span`), f = id && T2.find(t.outline || [], id);
    if (!row || !f) return;
    const inp = mk("input", "pdt-bm-in", null, { type: "text", value: f.list[f.at].title, spellcheck: false });
    let done = false;
    const end = keep => { if (done) return; done = true; const v = inp.value.trim(); if (keep && v) set(t, T2.rename(t.outline, id, v)); else PdfView.paint(t, true); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); };
    inp.onblur = () => end(true);
    row.replaceWith(inp);
    inp.select();
    inp.focus();
  }
  const op = (t, fn) => { if (!t.bmSel) return; const tree = fn(t.outline || [], t.bmSel); if (tree !== t.outline) set(t, tree); };
  function remove(t) {
    const rows = T2.rows(t.outline || []), k = rows.findIndex(r => r.node.id === t.bmSel);
    if (k < 0) return;
    const tree = T2.remove(t.outline, t.bmSel), left = T2.rows(tree);
    set(t, tree, left[Math.min(k, left.length - 1)]?.node.id ?? null);
  }

  function outline(t, box) {
    const at = where(t), rows = T2.rows(t.outline || []), tools = mk("div", "pdt-side-tools"), list = mk("div", "pdt-bms");
    const b = (text, tip, run, needSel = true) => { const x = button(text, run, T(tip)); x.className = "fi-nav"; x.disabled = needSel && !t.bmSel; return x; };
    tools.append(b("＋", "Thêm bookmark cho trang đang chọn", () => add(t).catch(e => StatusBar.msg(e.message, "bad")), false), b("✎", "Đổi tên (F2)", () => rename(t)), b("🗑", "Xoá bookmark (Delete)", () => remove(t)),
      b("↑", "Lên trên", () => op(t, (x, id) => T2.move(x, id, -1))), b("↓", "Xuống dưới", () => op(t, (x, id) => T2.move(x, id, 1))),
      b("←", "Ra 1 cấp", () => op(t, T2.outdent)), b("→", "Vào 1 cấp (thành mục con của mục trên)", () => op(t, T2.indent)));
    if (!rows.length) list.append(mk("p", "pdt-side-empty", t.outline === undefined ? T("Đang đọc bookmark…") : T("Chưa có bookmark — bấm ＋ để thêm cho trang đang chọn.")));
    for (const { node, depth } of rows) {
      const k = at(node), row = mk("div", "pdt-bm" + (node.id === t.bmSel ? " on" : "") + (k < 0 ? " gone" : ""));
      row.dataset.id = node.id;
      row.style.paddingLeft = 4 + depth * 14 + "px";
      row.tabIndex = -1;
      row.append(mk("span", "", node.title), mk("i", "pdt-mn", k < 0 ? "—" : String(k + 1)));
      row.title = k < 0 ? T("Trang của bookmark này đã bị xoá — khi lưu sẽ bỏ (hoặc trỏ tới mục con).") : T("Trang {n}", { n: k + 1 });
      row.onclick = () => { t.bmSel = node.id; if (k >= 0) go(t, k); else PdfView.paint(t, true); };
      row.ondblclick = () => rename(t, node.id);
      list.append(row);
    }
    list.tabIndex = -1;
    box.append(tools, list);
  }

  // Called by PdfView.paint; rebuilt only when what it shows changed (keeps focus while typing in the form).
  function render(t, force) {
    const pane = t.ui.side;
    pane.hidden = !t.side;
    if (!t.side) return;
    if (!t.docP) load(t);
    const key = [t.side, I18n.lang, t.outline === undefined ? "?" : "", t.fields?.length ?? "?", t.bmSel].join("|");
    if (!force && pane.dataset.key === key && t.sideOutline === t.outline && t.sidePages === t.pages) return;
    Object.assign(t, { sideOutline: t.outline, sidePages: t.pages });
    pane.dataset.key = key;
    const head = mk("div", "pdt-side-head"), body = mk("div", "pdt-side-body");
    const tab = (id, text) => { const x = button(text, () => toggle(t, id)); x.className = "fi-nav" + (t.side === id ? " on" : ""); x.setAttribute("aria-pressed", String(t.side === id)); return x; };
    const close = button("✕", () => toggle(t), T("Đóng khung"));
    close.className = "fi-nav";
    head.append(tab("bm", "🔖 " + T("Bookmark")), tab("form", "📝 " + T("Form") + (t.fields?.length ? " (" + t.fields.length + ")" : "")), close);
    if (t.side === "bm") outline(t, body); else PdfFormPane.render(t, body);
    const had = pane.contains(document.activeElement);
    pane.replaceChildren(head, body);
    if (had) (body.querySelector(".pdt-bm.on") || body.querySelector(".pdt-bms"))?.focus({ preventScroll: true });
  }
  // F2 / Delete on the bookmark list (window capture: the editor's own shortcuts listen on document capture).
  window.addEventListener("keydown", e => {
    const t = PdfView.active(), a = document.activeElement;
    if (!t || t.side !== "bm" || !a?.closest?.(".pdt-bms") || !t.ui.side.contains(a) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "F2") rename(t);
    else if (e.key === "Delete") remove(t);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  return { toggle, render, rename, go, where };
})();
