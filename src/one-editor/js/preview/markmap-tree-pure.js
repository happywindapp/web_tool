// Pure Markdown / indented text → interactive Markmap tree & standalone SVG (zero dependencies, 100% offline).
const MarkmapTree = (() => {
  const PALETTE = ["#0e7490", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#16a34a", "#ca8a04", "#4f46e5"];
  const FONT = 13, ROW_H = 28, PAD_X = 14, GAP_X = 46, MAX_LABEL = 44, MAX_NODES = 500;

  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const cleanLabel = s => String(s || "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, a) => a || "image")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<\/?(?:span|mark|u|sub|sup)(?:\s+[^>]*)?>/gi, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/\s+/g, " ").trim();
  const trimLabel = s => s.length > MAX_LABEL ? s.slice(0, MAX_LABEL - 1).trimEnd() + "…" : s;

  // Approximate pixel width (Latin ~7.6px, wide/CJK/emoji ~13px) so SVG stays deterministic without DOM measurement.
  function labelWidth(s, root) {
    let w = 0;
    for (const ch of s) w += ch.codePointAt(0) > 0x2e00 ? 13 : /[A-ZMW@#%&]/.test(ch) ? 8.8 : 7.3;
    return Math.max(root ? 72 : 44, Math.ceil(w) + (root ? 28 : 16));
  }

  function parse(text, title = "Document") {
    const rawLines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const root = { id: "n0", label: cleanLabel(title) || "Document", full: title || "Document", line: 1, level: 0, task: null, children: [] };
    let nextId = 1, inFence = "";
    const mk = (label, line, level, task = null) => ({ id: "n" + nextId++, label: trimLabel(label), full: label, line, level, task, children: [] });

    const headStack = [{ level: 0, node: root }];
    let listStack = [];
    let structured = 0;

    for (let i = 0; i < rawLines.length && nextId < MAX_NODES; i++) {
      const s = rawLines[i], ln = i + 1;
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(s);
      if (fm) {
        if (!inFence) inFence = fm[1][0];
        else if (s.trim().startsWith(inFence.repeat(3))) inFence = "";
        continue;
      }
      if (inFence || !s.trim()) continue;

      const hm = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(s);
      if (hm) {
        structured++;
        const level = hm[1].length, textVal = cleanLabel(hm[2]);
        if (!textVal) continue;
        while (headStack.length > 1 && headStack[headStack.length - 1].level >= level) headStack.pop();
        const node = mk(textVal, ln, level);
        headStack[headStack.length - 1].node.children.push(node);
        headStack.push({ level, node });
        listStack = [];
        continue;
      }

      const lm = /^([ \t]*)(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.+)$/.exec(s);
      if (lm) {
        structured++;
        const ind = lm[1].replace(/\t/g, "  ").length;
        const task = lm[4] ? (lm[4] === " " ? "todo" : "done") : null;
        const textVal = cleanLabel(lm[5]);
        if (!textVal) continue;
        const anchor = headStack[headStack.length - 1].node;
        while (listStack.length && listStack[listStack.length - 1].ind >= ind) listStack.pop();
        const parent = listStack.length ? listStack[listStack.length - 1].node : anchor;
        const node = mk(textVal, ln, parent.level + 1, task);
        parent.children.push(node);
        listStack.push({ ind, node });
      }
    }

    // Single H1 with no sibling headings becomes the mindmap root so the tree stays balanced.
    if (root.children.length === 1 && root.children[0].level === 1) {
      const only = root.children[0];
      only.level = 0;
      return only;
    }

    // Plain .txt fallback: indented / non-empty lines become nodes when there is no Markdown structure.
    if (structured === 0) {
      const stack = [{ ind: -1, node: root }];
      for (let i = 0; i < rawLines.length && nextId < 200; i++) {
        const s = rawLines[i];
        if (!s.trim()) continue;
        const ind = s.match(/^[ \t]*/)[0].replace(/\t/g, "  ").length;
        const textVal = cleanLabel(s);
        if (!textVal) continue;
        while (stack.length > 1 && stack[stack.length - 1].ind >= ind) stack.pop();
        const node = mk(textVal, i + 1, stack.length);
        stack[stack.length - 1].node.children.push(node);
        stack.push({ ind, node });
      }
    }

    return root;
  }

  function countDescendants(node) {
    let total = 0;
    for (const c of node.children) total += 1 + countDescendants(c);
    return total;
  }

  function layout(root, folded = new Set()) {
    const nodes = [], edges = [];
    let nextY = 24;

    function place(node, depth, x, color) {
      const isRoot = depth === 0;
      const prefix = node.task === "done" ? "☑ " : node.task === "todo" ? "☐ " : "";
      const display = prefix + node.label;
      const w = labelWidth(display, isRoot);
      const isFolded = node.children.length > 0 && folded.has(node.id);
      const visible = isFolded ? [] : node.children;
      const rec = { id: node.id, label: display, full: node.full, line: node.line, depth, x, y: 0, w, color, hasKids: node.children.length > 0, folded: isFolded, hidden: isFolded ? countDescendants(node) : 0 };
      nodes.push(rec);

      if (!visible.length) {
        rec.y = nextY;
        nextY += ROW_H;
      } else {
        const childX = x + w + GAP_X;
        const childRecs = visible.map((c, idx) => place(c, depth + 1, childX, isRoot ? PALETTE[idx % PALETTE.length] : color));
        rec.y = (childRecs[0].y + childRecs[childRecs.length - 1].y) / 2;
        for (const cr of childRecs) edges.push({ x1: x + w, y1: rec.y, x2: cr.x, y2: cr.y, color: cr.color });
      }
      return rec;
    }

    place(root, 0, 24, PALETTE[0]);
    const maxX = nodes.reduce((m, n) => Math.max(m, n.x + n.w + 36), 320);
    const maxY = Math.max(120, nextY + 12);
    return { nodes, edges, width: Math.ceil(maxX), height: Math.ceil(maxY) };
  }

  function toSvg(root, opts = {}) {
    const folded = opts.folded instanceof Set ? opts.folded : new Set();
    const { nodes, edges, width, height } = layout(root, folded);
    const parts = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:${FONT}px;background:#ffffff">`,
      `<style>.mm-t{cursor:pointer;fill:#0f172a}.mm-t:hover{text-decoration:underline}.mm-dot{cursor:pointer}.mm-root{fill:#0f172a;font-weight:700}</style>`,
    ];
    for (const e of edges) {
      const mx = (e.x1 + e.x2) / 2;
      parts.push(`<path d="M ${e.x1} ${e.y1} C ${mx} ${e.y1}, ${mx} ${e.y2}, ${e.x2} ${e.y2}" fill="none" stroke="${e.color}" stroke-width="2" stroke-opacity="0.82"/>`);
    }
    for (const n of nodes) {
      const tip = `<title>${esc(n.full)} (line ${n.line})</title>`;
      if (n.depth === 0) {
        parts.push(`<g data-mm-line="${n.line}">${tip}<rect x="${n.x}" y="${n.y - 15}" width="${n.w}" height="30" rx="8" fill="#ecfeff" stroke="${n.color}" stroke-width="2"/><text class="mm-t mm-root" x="${n.x + n.w / 2}" y="${n.y + 4}" text-anchor="middle">${esc(n.label)}</text></g>`);
      } else {
        const uy = n.y + 7;
        parts.push(`<g data-mm-line="${n.line}">${tip}<line x1="${n.x}" y1="${uy}" x2="${n.x + n.w}" y2="${uy}" stroke="${n.color}" stroke-width="2" stroke-opacity="0.85"/><text class="mm-t" x="${n.x + 6}" y="${n.y + 2}">${esc(n.label)}</text></g>`);
      }
      if (n.hasKids) {
        const cx = n.x + n.w + (n.depth === 0 ? 4 : 2), cy = n.depth === 0 ? n.y : n.y + 7;
        parts.push(`<g class="mm-dot" data-mm-toggle="${esc(n.id)}"><circle cx="${cx}" cy="${cy}" r="${n.folded ? 8 : 5}" fill="${n.folded ? n.color : "#ffffff"}" stroke="${n.color}" stroke-width="2"/>${n.folded ? `<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" fill="#ffffff" font-size="9" font-weight="700">${n.hidden}</text>` : ""}</g>`);
      }
    }
    parts.push("</svg>");
    return { svg: parts.join(""), width, height, nodeCount: nodes.length };
  }

  // Collects ids of nodes at depth >= maxDepth that have children (for "Collapse to level 2").
  function foldIds(root, maxDepth = 1) {
    const out = new Set();
    const walk = (n, d) => {
      if (d >= maxDepth && n.children.length) out.add(n.id);
      for (const c of n.children) walk(c, d + 1);
    };
    walk(root, 0);
    return out;
  }

  return { parse, layout, toSvg, foldIds, PALETTE };
})();
