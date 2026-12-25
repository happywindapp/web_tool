// Mermaid labels are HTML inside <foreignObject>, which Inkscape, librsvg and other viewers drop: redraw them as <text>, line by line, where the browser laid them out.
const SvgPlainText = (() => {
  const NS = "http://www.w3.org/2000/svg", RICH = "img,svg,math,table,ul,ol,pre,input";
  let pen = null;
  const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const num = n => String(Math.round(n * 100) / 100);

  function ascent(cs) {
    pen ??= document.createElement("canvas").getContext("2d");
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return pen.measureText("Hg").fontBoundingBoxAscent;
  }
  // Runs of one text node that sit on the same visual line.
  function runs(node) {
    const out = [], range = document.createRange(), text = node.data;
    const add = (a, b, glued) => {
      range.setStart(node, a); range.setEnd(node, b);
      const r = range.getBoundingClientRect(), last = out.at(-1), s = text.slice(a, b);
      if (!r.width) return;
      if (last && Math.abs(last.top - r.top) < 2) { last.text += (glued ? "" : " ") + s; last.right = r.right; }
      else out.push({ text: s, left: r.left, right: r.right, top: r.top });
    };
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      if (range.getClientRects().length < 2) add(m.index, m.index + m[0].length, false);
      else { let i = m.index; for (const ch of m[0]) { add(i, i + ch.length, i > m.index); i += ch.length; } }
    }
    return out;
  }

  function redraw(fo) {
    if (fo.querySelector(RICH)) return null;
    if (!fo.textContent.trim()) return mk("g", {});
    const box = fo.getBoundingClientRect(), w = fo.width.baseVal.value, k = box.width / w;
    if (!w || !k) return null;
    const x0 = fo.x.baseVal.value, y0 = fo.y.baseVal.value, g = mk("g", {}), X = v => x0 + (v - box.left) / k, Y = v => y0 + (v - box.top) / k;
    for (const el of fo.querySelectorAll("*")) {
      const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(getComputedStyle(el).backgroundColor), r = el.getBoundingClientRect();
      if (!m || m[4] === "0" || !r.width || !el.textContent.trim()) continue;
      g.append(mk("rect", { x: num(X(r.left)), y: num(Y(r.top)), width: num(r.width / k), height: num(r.height / k), style: `fill:rgb(${m[1]},${m[2]},${m[3]});fill-opacity:${m[4] ?? 1};stroke:none` }));
    }
    const walk = document.createTreeWalker(fo, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const cs = getComputedStyle(n.parentElement), mid = cs.textAlign === "center";
      for (const r of runs(n)) {
        const t = mk("text", { x: num(X(mid ? (r.left + r.right) / 2 : r.left)), y: num(Y(r.top) + ascent(cs)) });
        Object.assign(t.style, { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, fill: cs.color, stroke: "none", textAnchor: mid ? "middle" : "start", textDecoration: cs.textDecorationLine });
        t.textContent = r.text;
        g.append(t);
      }
    }
    return g;
  }

  // live is the drawing on screen (measured), clone its copy to change.
  function apply(live, clone) {
    const to = clone.querySelectorAll("foreignObject");
    live.querySelectorAll("foreignObject").forEach((fo, i) => { const g = redraw(fo); if (g) to[i].replaceWith(g); });
  }
  return { apply };
})();
