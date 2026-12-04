// Preview body for drawings (diagram engines, SVG files): sanitized SVG in a shadow root with pan/zoom, fit, SVG/PNG, copy, and double-click or ✎ Edit mode to edit SVG/diagram text labels synced back to View 1.
const PvDiagram = {
  create(p) {
    const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text !== undefined ? { textContent: text } : {});
    const v = { el: el("div", "pv-view"), stage: el("div", "pv-stage"), sel: el("select", "pv-pick"), svg: null, bg: "#ffffff", fitted: false, pick: null, editing: true, pending: null };
    const root = v.stage.attachShadow({ mode: "open" });
    const b = (fn, cls = "") => Object.assign(el("button", cls), { type: "button", onclick: fn });

    const pop = el("div", "pv-node-pop");
    pop.hidden = true;
    pop.addEventListener("pointerdown", e => e.stopPropagation());
    pop.addEventListener("wheel", e => e.stopPropagation());
    const popIn = el("input", "pv-node-in");
    popIn.type = "text";
    const popSave = b(commitLabel), popClose = b(() => { pop.hidden = true; });
    pop.append(popIn, popSave, popClose);

    let downPos = null;
    v.el.addEventListener("pointerdown", e => { downPos = { x: e.clientX, y: e.clientY }; }, true);
    const wasDrag = e => !!downPos && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6;
    function textNodeFromEvent(e) {
      const nodes = [...(e.composedPath ? e.composedPath() : []), ...(root.elementsFromPoint ? root.elementsFromPoint(e.clientX, e.clientY) : [])];
      for (const n of nodes) {
        if (!n || !n.localName) continue;
        if (n.localName === "tspan" || n.localName === "text") {
          const host = n.localName === "tspan" && n.parentElement?.localName === "text" ? n.parentElement : n;
          const txt = (host.textContent || "").trim();
          if (txt) return { node: host, text: txt };
        }
      }
      return null;
    }

    function openLabelEditor(hit) {
      const out = Docs.get(p.doc), src = TwoWaySync.sourceOf(out);
      if (!TwoWaySync.editableSource(src)) { StatusBar.msg(T("Tab nguồn đang chỉ đọc — không sửa ở View 2 được."), "warn"); return; }
      const all = v.svg ? [...v.svg.querySelectorAll("text")].filter(t => (t.textContent || "").trim() === hit.text) : [];
      const nth = Math.max(0, all.indexOf(hit.node));
      v.pending = { oldText: hit.text, nth };
      popIn.value = hit.text;
      pop.hidden = false;
      popIn.focus();
      popIn.select();
    }

    function commitLabel() {
      const out = Docs.get(p.doc), src = TwoWaySync.sourceOf(out);
      if (!out || !src || !v.pending) return;
      const nextLabel = popIn.value.trim();
      pop.hidden = true;
      if (!nextLabel || nextLabel === v.pending.oldText) return;
      const res = TwoWayEdit.replaceDiagramLabel(Docs.text(src), Docs.effectiveLang(src), v.pending.oldText, nextLabel, v.pending.nth);
      if (!res.matched) {
        StatusBar.msg(T("Không tìm thấy nhãn “{label}” trong mã nguồn để thay tự động.", { label: v.pending.oldText }), "warn");
        return;
      }
      if (TwoWaySync.pushFromOutput(out, res.text, { skipSelf: true })) OutputLink.run(src, out.link.op, true);
    }

    popIn.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); commitLabel(); }
      else if (e.key === "Escape") { e.preventDefault(); pop.hidden = true; }
    });

    v.b = {
      edit: b(() => { v.editing = !v.editing; v.labels(); }, "pv-edit-btn"),
      out: b(() => v.pz.zoom(0.8)), pct: b(() => v.pz.center(1), "pv-pct"), in: b(() => v.pz.zoom(1.25)), fit: b(() => v.fit()),
      svg: b(() => PreviewPane.exportSvgOf(p)), png: b(() => PreviewPane.exportPngOf(p)), copy: b(() => PreviewPane.copySvgOf(p)),
    };
    v.sel.hidden = true;
    v.sel.onchange = () => { v.pick = v.sel.value; PreviewPane.rerun(p); };
    v.el.append(v.stage, pop);
    // Links inside a drawing never navigate this page (a #pako: href would load another share link).
    v.el.addEventListener("click", e => {
      if (pop.contains(e.target) || wasDrag(e)) return;
      if (e.composedPath().some(n => n.localName === "a")) e.preventDefault();
      if (v.editing) {
        const hit = textNodeFromEvent(e);
        if (hit) { e.preventDefault(); openLabelEditor(hit); }
      }
    });
    v.el.addEventListener("dblclick", e => {
      if (pop.contains(e.target) || wasDrag(e)) return;
      const hit = textNodeFromEvent(e);
      if (hit) { e.preventDefault(); e.stopPropagation(); openLabelEditor(hit); }
    });
    v.tools = [v.sel, ...Object.values(v.b)];
    v.pz = PanZoomCtl.attach(v.el, v.stage, s => { v.b.pct.textContent = Math.round(s * 100) + "%"; });
    v.b.pct.textContent = "100%";

    v.fit = () => { v.fitted = v.pz.center(); };
    v.mounted = () => { if (!v.fitted) requestAnimationFrame(v.fit); };
    v.labels = () => {
      const set = (k, text, tip) => { v.b[k].textContent = text; v.b[k].title = tip; };
      v.b.edit.classList.toggle("on", v.editing); v.b.edit.setAttribute("aria-pressed", String(v.editing));
      set("edit", v.editing ? T("✎ Đang sửa") : T("✎ Sửa nhãn"), T("Bật để bấm 1 lần sửa nhãn chữ trên hình (hoặc nhấp đúp trực tiếp lên chữ để sửa và đồng bộ về View 1)"));
      set("out", "−", T("Thu nhỏ")); set("in", "+", T("Phóng to")); v.b.pct.title = T("Về 100%");
      set("fit", T("⤢ Vừa khung"), T("Thu / phóng cho vừa khung"));
      set("svg", "⬇ SVG", T("Tải hình dạng SVG")); set("png", "⬇ PNG", T("Tải hình dạng PNG (độ nét gấp đôi)"));
      set("copy", T("⧉ Chép SVG"), T("Chép mã SVG vào clipboard"));
      popSave.textContent = T("✔ Lưu"); popSave.title = T("Cập nhật nhãn này về nguồn (Enter)");
      popClose.textContent = "✕"; popClose.title = T("Đóng (Esc)");
      v.sel.title = T("Chọn view cần vẽ");
      v.el.title = T("Kéo để di chuyển, lăn chuột hoặc chụm 2 ngón để phóng to / thu nhỏ · nhấp đúp lên chữ để sửa nhãn");
    };

    // d: { svg, bg, type, pick } | { empty }; returns whether a drawing is shown.
    v.show = d => {
      const svg = d.empty ? null : SvgSanitizer.clean(d.svg);
      root.replaceChildren(...(svg ? [svg] : []));
      v.svg = svg;
      if (!svg) { pop.hidden = true; return false; }
      const vb = svg.viewBox.baseVal;
      svg.style.maxWidth = "none"; svg.style.display = "block";
      if (vb && vb.width) { svg.setAttribute("width", vb.width); svg.setAttribute("height", vb.height); }
      v.el.style.backgroundColor = v.bg = d.bg;
      p.type.textContent = d.type;
      v.sel.hidden = !d.pick;
      if (d.pick) { v.sel.replaceChildren(...d.pick.options.map(([val, label]) => new Option(label, val))); v.sel.value = v.pick = d.pick.value; }
      if (!v.fitted) v.fit();
      return true;
    };
    return v;
  },
};
