// PNG goes through a data: URL (not blob:) so the canvas stays untainted even with <foreignObject> labels.
const Exporter = (() => {
  const size = svg => { const vb = svg.viewBox.baseVal; return vb && vb.width ? [vb.width, vb.height] : [svg.clientWidth, svg.clientHeight]; };

  function stripCanvasBg(clone, w, h) {
    clone.style.removeProperty("background-color");
    clone.style.removeProperty("background");
    // Graphviz draws an opaque white backdrop polygon as the first polygon inside g.graph.
    const gvBg = clone.querySelector("g.graph > polygon");
    if (gvBg && /^(?:white|#fff(?:fff)?|transparent)$/i.test(gvBg.getAttribute("fill") || "") && gvBg.getAttribute("stroke") === "none") {
      gvBg.setAttribute("fill", "none");
    }
    // D2 / PlantUML sometimes draw a full-canvas backdrop <rect>.
    for (const r of clone.querySelectorAll(":scope > rect, :scope > g > rect:first-child")) {
      const rw = parseFloat(r.getAttribute("width")), rh = parseFloat(r.getAttribute("height"));
      const full = r.getAttribute("width") === "100%" || (Number.isFinite(rw) && Number.isFinite(rh) && rw >= w - 2 && rh >= h - 2);
      if (full && /^(?:white|#fff(?:fff)?|#1e1e1e|#1e1e2e|#333333)$/i.test(r.getAttribute("fill") || "")) r.setAttribute("fill", "none");
    }
  }

  function svgText(svg, bg, { transparent = false, meta = null, plainText = false } = {}) {
    const c = svg.cloneNode(true), [w, h] = size(svg);
    if (plainText) SvgPlainText.apply(svg, c);
    c.setAttribute("xmlns", "http://www.w3.org/2000/svg"); c.setAttribute("width", w); c.setAttribute("height", h);
    if (transparent) stripCanvasBg(c, w, h); else c.style.backgroundColor = bg;
    let text = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(c);
    if (meta && typeof DiagramMeta !== "undefined") text = DiagramMeta.embedInSvg(text, meta);
    return text;
  }

  async function png(svg, bg, scale, { transparent = false, meta = null } = {}) {
    const [w, h] = size(svg), img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText(svg, bg, { transparent }));
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(w * scale); cv.height = Math.ceil(h * scale);
    const g = cv.getContext("2d");
    if (!transparent) { g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); }
    g.drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error(T("ảnh quá lớn, hãy giảm độ phân giải"))), "image/png"));
    if (!meta || typeof DiagramMeta === "undefined") return blob;
    const raw = new Uint8Array(await blob.arrayBuffer());
    return new Blob([DiagramMeta.embedInPng(raw, meta)], { type: "image/png" });
  }

  return { svgText, png };
})();
