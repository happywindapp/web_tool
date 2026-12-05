// Interactive offline Markmap preview pane: collapsible horizontal mindmap SVG with pan/zoom, click-to-jump, double-click or ✎ Edit mode to rename / add / delete branches synced back to View 1, and SVG/PNG export.
const PvMarkmap = (() => {
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});

  function run(text, ctx) {
    const src = String(text || "");
    if (!src.trim()) return { text: "", view: { kind: "markmap", empty: true } };
    return { text: "", view: { kind: "markmap", tree: MarkmapTree.parse(src, OutputOps.baseName(ctx.name)) } };
  }

  const srcLine = (src, line) => Docs.text(src).split(/\r?\n/)[line - 1] ?? "";

  function findNodeByLine(node, line) {
    if (!node) return null;
    if (node.line === line) return node;
    for (const c of node.children || []) { const hit = findNodeByLine(c, line); if (hit) return hit; }
    return null;
  }

  function create(p) {
    const v = { el: el("div", "pv-view"), stage: el("div", "pv-stage"), svg: null, bg: "#ffffff", fitted: false, tree: null, folded: new Set(), srcId: Docs.get(p.doc)?.link?.src, editing: true, activeLine: 0 };
    const root = v.stage.attachShadow({ mode: "open" });
    const b = (fn, cls = "") => Object.assign(el("button", cls), { type: "button", onclick: fn });
    const redraw = () => {
      if (!v.tree) return false;
      const out = MarkmapTree.toSvg(v.tree, { folded: v.folded });
      const svg = SvgSanitizer.clean(out.svg);
      svg.style.maxWidth = "none";
      svg.style.display = "block";
      svg.setAttribute("width", out.width);
      svg.setAttribute("height", out.height);
      root.replaceChildren(svg);
      v.svg = svg;
      p.type.textContent = T("Markmap · {n} nhánh", { n: I18n.num(out.nodeCount) });
      return true;
    };

    // Floating node editor overlay (stops pan/zoom pointer capture while interacting inside it).
    const pop = el("div", "pv-node-pop");
    pop.hidden = true;
    pop.addEventListener("pointerdown", e => e.stopPropagation());
    pop.addEventListener("wheel", e => e.stopPropagation());
    const popIn = el("input", "pv-node-in");
    popIn.type = "text";
    const popSave = b(() => applyNodeEdit("rename")), popChild = b(() => applyNodeEdit("addChild")), popSib = b(() => applyNodeEdit("addSibling")), popDel = b(() => applyNodeEdit("delete")), popClose = b(() => { pop.hidden = true; });
    pop.append(popIn, popSave, popChild, popSib, popDel, popClose);

    function openNodeEditor(line) {
      const src = v.srcId && Docs.get(v.srcId);
      if (!TwoWaySync.editableSource(src)) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn"); return; }
      const node = findNodeByLine(v.tree, line), raw = srcLine(src, line);
      v.activeLine = line;
      v.activeRaw = raw;
      popIn.value = /^ {0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/.exec(raw)?.[1] ?? /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?(.*)$/.exec(raw)?.[1] ?? (raw.trim() || node?.full || "");
      pop.hidden = false;
      popIn.focus();
      popIn.select();
    }

    function applyNodeEdit(action) {
      const out = Docs.get(p.doc), src = v.srcId && Docs.get(v.srcId);
      if (!out || !src || !v.activeLine) return;
      if (srcLine(src, v.activeLine) !== v.activeRaw) { pop.hidden = true; StatusBar.msg(T("Nguồn vừa đổi — mở lại ô sửa nhánh rồi thử lại."), "warn"); return; }
      let val = popIn.value;
      if (action === "addChild" || action === "addSibling") {
        const entered = prompt(action === "addChild" ? T("Tên nhánh con mới:") : T("Tên nhánh cùng cấp mới:"), "");
        if (entered === null || !entered.trim()) return;
        val = entered;
      }
      const next = TwoWayEdit.editMarkmapLine(Docs.text(src), v.activeLine, action, val);
      if (next == null) return;
      if (action === "delete") {
        const lines = t => t.split(/\n/).length, gone = lines(Docs.text(src)) - lines(next);
        if (gone > 1 && !confirm(T("Xoá nhánh này sẽ xoá {n} dòng ở nguồn (cả nhánh con và nội dung bên dưới). Tiếp tục?", { n: gone }))) return;
      }
      pop.hidden = true;
      if (TwoWaySync.pushFromOutput(out, next, { skipSelf: true })) OutputLink.run(src, out.link.op, true);
    }

    popIn.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); applyNodeEdit("rename"); }
      else if (e.key === "Escape") { e.preventDefault(); pop.hidden = true; }
    });

    v.b = {
      edit: b(() => { v.editing = !v.editing; v.labels(); }, "pv-edit-btn"),
      out: b(() => v.pz.zoom(0.8)), pct: b(() => v.pz.center(1), "pv-pct"), in: b(() => v.pz.zoom(1.25)), fit: b(() => v.fit()),
      expand: b(() => { v.folded.clear(); redraw(); v.fit(); }),
      collapse: b(() => { if (!v.tree) return; v.folded = MarkmapTree.foldIds(v.tree, 1); redraw(); v.fit(); }),
      svg: b(() => PreviewPane.exportSvgOf(p)), png: b(() => PreviewPane.exportPngOf(p)), copy: b(() => PreviewPane.copySvgOf(p)),
    };
    v.el.append(v.stage, pop);
    v.el.style.backgroundColor = v.bg;
    v.tools = Object.values(v.b);
    v.pz = PanZoomCtl.attach(v.el, v.stage, s => { v.b.pct.textContent = Math.round(s * 100) + "%"; });
    v.b.pct.textContent = "100%";

    // PanZoomCtl captures pointerdown on v.el (retargeting click/dblclick away from shadow children), so hit-test root via elementsFromPoint too.
    let downPos = null;
    v.el.addEventListener("pointerdown", e => { downPos = { x: e.clientX, y: e.clientY }; }, true);
    const wasDrag = e => !!downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6;
    const lineFromEvent = e => {
      const nodes = [...(e.composedPath ? e.composedPath() : []), ...(root.elementsFromPoint ? root.elementsFromPoint(e.clientX, e.clientY) : [])];
      for (const node of nodes) {
        if (!node || !node.getAttribute) continue;
        const g = node.closest ? (node.closest("[data-mm-toggle]") || node.closest("[data-mm-line]") || node) : node;
        const toggle = g.getAttribute?.("data-mm-toggle");
        if (toggle) return { toggle };
        const line = +(g.getAttribute?.("data-mm-line") || 0);
        if (line > 0) return { line };
      }
      return null;
    };

    v.el.addEventListener("click", e => {
      if (pop.contains(e.target) || wasDrag(e)) return;
      const hit = lineFromEvent(e);
      if (!hit) return;
      if (hit.toggle) {
        e.preventDefault(); e.stopPropagation();
        if (v.folded.has(hit.toggle)) v.folded.delete(hit.toggle); else v.folded.add(hit.toggle);
        redraw();
        return;
      }
      if (v.editing) { e.preventDefault(); openNodeEditor(hit.line); return; }
      const src = v.srcId && Docs.get(v.srcId);
      if (src) Views.revealLine(src, hit.line);
    });

    v.el.addEventListener("dblclick", e => {
      if (pop.contains(e.target) || wasDrag(e)) return;
      const hit = lineFromEvent(e);
      if (hit?.line) { e.preventDefault(); e.stopPropagation(); openNodeEditor(hit.line); }
    });

    v.fit = () => { v.fitted = v.pz.center(); };
    v.mounted = () => { if (!v.fitted) requestAnimationFrame(v.fit); };
    v.labels = () => {
      const set = (k, text, tip) => { v.b[k].textContent = text; v.b[k].title = tip; };
      v.b.edit.classList.toggle("on", v.editing); v.b.edit.setAttribute("aria-pressed", String(v.editing));
      set("edit", v.editing ? T("✎ Đang sửa") : T("✎ Sửa nhánh"), T("Bật để bấm 1 lần sửa nhánh (hoặc nhấp đúp bất kỳ nhánh nào để sửa / thêm / xoá nhánh và đồng bộ về View 1)"));
      set("out", "−", T("Thu nhỏ")); set("in", "+", T("Phóng to")); v.b.pct.title = T("Về 100%");
      set("fit", T("⤢ Vừa khung"), T("Thu / phóng cho vừa khung"));
      set("expand", T("⊞ Mở hết"), T("Mở rộng mọi nhánh Markmap"));
      set("collapse", T("⊟ Thu gọn"), T("Thu gọn các nhánh từ cấp 2 trở đi"));
      set("svg", "⬇ SVG", T("Tải hình dạng SVG")); set("png", "⬇ PNG", T("Tải hình dạng PNG (độ nét gấp đôi)"));
      set("copy", T("⧉ Chép SVG"), T("Chép mã SVG vào clipboard"));
      popSave.textContent = T("✔ Lưu"); popSave.title = T("Đổi tên nhánh này (Enter)");
      popChild.textContent = T("+ Con"); popChild.title = T("Thêm nhánh con dưới nhánh này");
      popSib.textContent = T("+ Cùng cấp"); popSib.title = T("Thêm nhánh cùng cấp ngay sau nhánh này");
      popDel.textContent = T("🗑 Xoá"); popDel.title = T("Xoá nhánh này cùng các nhánh con trong nguồn");
      popClose.textContent = "✕"; popClose.title = T("Đóng (Esc)");
      v.el.title = T("Bấm chấm tròn để gập / mở · bấm chữ để nhảy về dòng nguồn · nhấp đúp để sửa / thêm / xoá nhánh · kéo / lăn chuột để phóng to");
      if (v.tree) redraw();
    };

    v.show = d => {
      v.tree = d.empty ? null : d.tree;
      if (!v.tree) { root.replaceChildren(); v.svg = null; pop.hidden = true; p.type.textContent = "Markmap"; return false; }
      redraw();
      if (!v.fitted) v.fit();
      return true;
    };
    return v;
  }

  return { run, create };
})();
