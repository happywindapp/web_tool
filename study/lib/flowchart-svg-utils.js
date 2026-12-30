// Hàm dựng DOM, SVG, zoom/pan và inspector dùng chung cho 11 trang Study Flowchart.
const FlowchartSvg = (() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const PALETTE = [
    { stroke: "var(--c1)", fill: "var(--c1-bg)" },
    { stroke: "var(--c2)", fill: "var(--c2-bg)" },
    { stroke: "var(--c3)", fill: "var(--c3-bg)" },
    { stroke: "var(--c4)", fill: "var(--c4-bg)" },
    { stroke: "var(--c5)", fill: "var(--c5-bg)" },
    { stroke: "var(--c6)", fill: "var(--c6-bg)" },
    { stroke: "var(--c7)", fill: "var(--c7-bg)" },
    { stroke: "var(--c8)", fill: "var(--c8-bg)" }
  ];

  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const svgEl = (tag, attrs = {}, text) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text != null) e.textContent = text;
    return e;
  };
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

  function wrapSvgLines(str, maxChars) {
    const out = [];
    for (const para of String(str || "").split("\n")) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      let line = words[0];
      for (let i = 1; i < words.length; i++) {
        if ((line + " " + words[i]).length <= maxChars) line += " " + words[i];
        else { out.push(line); line = words[i]; }
      }
      out.push(line);
    }
    return out.join("\n");
  }

  function addSvgText(parent, x, y, lines, attrs = {}) {
    const arr = Array.isArray(lines) ? lines : String(lines).split("\n");
    const lh = attrs.lh || 15;
    const t = svgEl("text", {
      x, y: y - ((arr.length - 1) * lh) / 2,
      "text-anchor": attrs.anchor || "middle",
      "dominant-baseline": "central",
      fill: attrs.fill || "var(--ink)",
      "font-size": attrs.size || 12.5,
      "font-weight": attrs.weight || 600,
      "font-family": '"Segoe UI", Arial, sans-serif'
    });
    arr.forEach((line, i) => t.append(svgEl("tspan", { x, dy: i === 0 ? 0 : lh }, line)));
    parent.append(t);
    return t;
  }

  function renderInspector(boxId, item, extra) {
    const box = $(boxId);
    box.replaceChildren();
    const title = (item.title || item.label || item.text || "").replace(/\n/g, " · ");
    if (item.badge) {
      const top = el("div", null);
      top.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px";
      const h = el("h3", null, title);
      h.style.margin = "0";
      top.append(h, el("span", "chip", item.badge));
      box.append(top);
    } else {
      box.append(el("h3", null, title));
    }
    if (item.formula) box.append(el("div", "formula-pill", item.formula));
    if (item.desc) box.append(el("p", null, item.desc));
    if (item.points?.length) {
      const ul = el("ul");
      item.points.forEach(pt => ul.append(el("li", null, pt)));
      box.append(ul);
    }
    if (item.trap) {
      const tb = el("div", "trap-box");
      tb.append(el("b", null, "⚠ Bẫy phòng thi cần tránh"), document.createTextNode(item.trap));
      box.append(tb);
    }
    if (extra) box.append(extra);
  }

  function applyZoom(state, key) {
    const stage = $("stage-" + key);
    const svg = stage?.querySelector("svg");
    if (!svg) return;
    const baseW = Number(svg.dataset.w) || 1200;
    const z = state.zoom[key];
    const lbl = $("z-" + key);
    if (z === "fit") {
      svg.style.width = "100%";
      if (lbl) lbl.textContent = "Vừa";
    } else {
      svg.style.width = Math.round(baseW * z) + "px";
      if (lbl) lbl.textContent = Math.round(z * 100) + "%";
    }
  }

  function enableDragPan(stage) {
    if (!stage || stage.dataset.pan) return;
    stage.dataset.pan = "1";
    let down = false, sx = 0, sy = 0, sl = 0, st = 0;
    stage.addEventListener("mousedown", e => {
      if (e.button !== 0 || e.target.closest(".s-node, .venn-zone, button, a")) return;
      down = true; sx = e.clientX; sy = e.clientY; sl = stage.scrollLeft; st = stage.scrollTop;
      stage.classList.add("dragging");
    });
    window.addEventListener("mousemove", e => {
      if (!down) return;
      stage.scrollLeft = sl - (e.clientX - sx);
      stage.scrollTop = st - (e.clientY - sy);
    });
    window.addEventListener("mouseup", () => { if (down) { down = false; stage.classList.remove("dragging"); } });
  }

  function anchorPoint(a, b) {
    const acx = a.x + a.w / 2, acy = a.y + a.h / 2;
    const bcx = b.x + b.w / 2, bcy = b.y + b.h / 2;
    const dx = bcx - acx, dy = bcy - acy;
    const sx = Math.abs(dx) / (a.w / 2 || 1), sy = Math.abs(dy) / (a.h / 2 || 1);
    const t = 1 / Math.max(sx, sy, 0.001);
    return { x: acx + dx * t, y: acy + dy * t };
  }

  return { SVG_NS, PALETTE, $, el, svgEl, norm, wrapSvgLines, addSvgText, renderInspector, applyZoom, enableDragPan, anchorPoint };
})();
