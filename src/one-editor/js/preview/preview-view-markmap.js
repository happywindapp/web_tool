// Interactive offline Markmap preview pane: collapsible horizontal mindmap SVG with pan/zoom, click-to-jump to source line, and SVG/PNG export.
const PvMarkmap = (() => {
  const el = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });

  function run(text, ctx) {
    const src = String(text || "");
    if (!src.trim()) return { text: "", view: { kind: "markmap", empty: true } };
    return { text: "", view: { kind: "markmap", tree: MarkmapTree.parse(src, OutputOps.baseName(ctx.name)) } };
  }

  function create(p) {
    const v = { el: el("div", "pv-view"), stage: el("div", "pv-stage"), svg: null, bg: "#ffffff", fitted: false, tree: null, folded: new Set(), srcId: Docs.get(p.doc)?.link?.src };
    const root = v.stage.attachShadow({ mode: "open" });
    const b = (fn, cls = "") => Object.assign(el("button", cls), { onclick: fn });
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

    v.b = {
      out: b(() => v.pz.zoom(0.8)), pct: b(() => v.pz.center(1), "pv-pct"), in: b(() => v.pz.zoom(1.25)), fit: b(() => v.fit()),
      expand: b(() => { v.folded.clear(); redraw(); v.fit(); }),
      collapse: b(() => { if (!v.tree) return; v.folded = MarkmapTree.foldIds(v.tree, 1); redraw(); v.fit(); }),
      svg: b(() => PreviewPane.exportSvgOf(p)), png: b(() => PreviewPane.exportPngOf(p)), copy: b(() => PreviewPane.copySvgOf(p)),
    };
    v.el.append(v.stage);
    v.el.style.backgroundColor = v.bg;
    v.tools = Object.values(v.b);
    v.pz = PanZoomCtl.attach(v.el, v.stage, s => { v.b.pct.textContent = Math.round(s * 100) + "%"; });
    v.b.pct.textContent = "100%";

    v.el.addEventListener("click", e => {
      for (const node of e.composedPath()) {
        if (!node || !node.getAttribute) continue;
        const toggle = node.getAttribute("data-mm-toggle");
        if (toggle) {
          e.preventDefault();
          e.stopPropagation();
          if (v.folded.has(toggle)) v.folded.delete(toggle); else v.folded.add(toggle);
          redraw();
          return;
        }
        const line = +node.getAttribute("data-mm-line");
        if (line > 0) {
          const src = v.srcId && Docs.get(v.srcId);
          if (src) Views.revealLine(src, line);
          return;
        }
      }
    });

    v.fit = () => { v.fitted = v.pz.center(); };
    v.mounted = () => { if (!v.fitted) requestAnimationFrame(v.fit); };
    v.labels = () => {
      const set = (k, text, tip) => { v.b[k].textContent = text; v.b[k].title = tip; };
      set("out", "−", T("Thu nhỏ")); set("in", "+", T("Phóng to")); v.b.pct.title = T("Về 100%");
      set("fit", T("⤢ Vừa khung"), T("Thu / phóng cho vừa khung"));
      set("expand", T("⊞ Mở hết"), T("Mở rộng mọi nhánh Markmap"));
      set("collapse", T("⊟ Thu gọn"), T("Thu gọn các nhánh từ cấp 2 trở đi"));
      set("svg", "⬇ SVG", T("Tải hình dạng SVG")); set("png", "⬇ PNG", T("Tải hình dạng PNG (độ nét gấp đôi)"));
      set("copy", T("⧉ Chép SVG"), T("Chép mã SVG vào clipboard"));
      v.el.title = T("Bấm chấm tròn để gập / mở nhánh · bấm chữ để nhảy về dòng nguồn · kéo / lăn chuột để phóng to");
      if (v.tree) redraw();
    };

    v.show = d => {
      v.tree = d.empty ? null : d.tree;
      if (!v.tree) { root.replaceChildren(); v.svg = null; p.type.textContent = "Markmap"; return false; }
      redraw();
      if (!v.fitted) v.fit();
      return true;
    };
    return v;
  }

  return { run, create };
})();
