// Converts Viz.js renderJSON(dot) layout output into editable .drawio XML for DBML, Structurizr (multi-page), and Graphviz.
const DotToDrawio = (() => {
  const PT_TO_PX = 96 / 72;
  const PAD = 24;
  const DBML_HEAD_H = 28;
  const DBML_ROW_H = 24;
  const CLUSTER_PAD_TOP = 26;

  const tr = (s, args) => typeof T === "function" ? T(s, args) : String(s).replace(/\{(\w+)\}/g, (_, k) => args?.[k] ?? `{${k}}`);
  const stripCtrl = s => String(s ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
  const escHtml = s => stripCtrl(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const escXml = s => stripCtrl(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const hexColor = (c, d) => /^#[0-9a-f]{3,8}$/i.test(String(c || "").trim()) ? String(c).trim() : d;

  // Graphviz has already resolved the X11/HSV names and the HTML labels in its draw operations.
  function drawnColor(o, layer, op, dflt) {
    const d = (o?.[layer] || []).find(x => x.op === op), c = d?.color || d?.stops?.[0]?.color || "";
    if (!/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(c)) return dflt;
    return c.length === 9 && c.endsWith("00") ? "none" : c.slice(0, 7);
  }
  function drawnText(o) {
    const lines = [];
    for (const d of o?._ldraw_ || []) if (d.op === "T") {
      const [x, y] = d.pt, w = d.width || 0, from = d.align === "c" ? x - w / 2 : d.align === "r" ? x - w : x;
      let line = lines.find(l => Math.abs(l.y - y) < 0.5);
      if (!line) lines.push(line = { y, parts: [] });
      line.parts.push({ from, to: from + w, text: d.text });
    }
    return lines.sort((p, q) => q.y - p.y).map(l => l.parts.sort((p, q) => p.from - q.from)
      .reduce((out, p, i, all) => out + (i && p.from - all[i - 1].to > 1 ? " " : "") + p.text, "")).join("\n");
  }
  const isCluster = o => !!o?.bb && (/^cluster/.test(o.name || "") || o.cluster === "true");

  const GV_SHAPES = {
    box: "rounded=0;",
    rect: "rounded=0;",
    rectangle: "rounded=0;",
    square: "rounded=0;",
    ellipse: "ellipse;",
    oval: "ellipse;",
    circle: "ellipse;",
    doublecircle: "shape=doubleEllipse;",
    point: "ellipse;",
    diamond: "rhombus;",
    cylinder: "shape=cylinder3;size=10;boundedLbl=1;",
    hexagon: "shape=hexagon;perimeter=hexagonPerimeter2;",
    parallelogram: "shape=parallelogram;perimeter=parallelogramPerimeter;",
    trapezium: "shape=trapezoid;perimeter=trapezoidPerimeter;",
    invtrapezium: "shape=trapezoid;perimeter=trapezoidPerimeter;direction=west;",
    triangle: "triangle;direction=north;",
    invtriangle: "triangle;direction=south;",
    note: "shape=note;",
    folder: "shape=folder;tabWidth=36;tabHeight=12;tabPosition=left;",
    tab: "shape=folder;tabWidth=36;tabHeight=12;tabPosition=left;",
    component: "shape=component;align=center;",
    plaintext: "fillColor=none;strokeColor=none;",
    plain: "fillColor=none;strokeColor=none;",
    none: "fillColor=none;strokeColor=none;",
  };

  const C4_SHAPES = {
    person: "rounded=1;arcSize=30;",
    cylinder: "shape=cylinder3;size=12;boundedLbl=1;",
    hexagon: "shape=hexagon;perimeter=hexagonPerimeter2;",
    ellipse: "ellipse;",
    circle: "ellipse;",
    folder: "shape=folder;tabWidth=40;tabHeight=14;tabPosition=left;",
    component: "shape=component;align=center;",
  };
  const DEPLOY_NODES = { deploymentNode: ["Deployment Node", "#ffffff", "#94a3b8"], infrastructureNode: ["Infrastructure Node", "#f1f5f9", "#64748b"] };
  const C4_DEFAULTS = {
    person: ["#08427b", "#ffffff"],
    softwareSystem: ["#1168bd", "#ffffff"],
    container: ["#438dd5", "#ffffff"],
    component: ["#85bbf0", "#000000"],
  };
  const C4_KIND_LABEL = {
    person: "Person", softwareSystem: "Software System", container: "Container", component: "Component",
  };

  const FRAME_CSS = () => (typeof C4ToDrawio !== "undefined" && C4ToDrawio.parts?.FRAME)
    || "rounded=1;arcSize=2;dashed=1;fillColor=none;strokeColor=#666666;fontColor=#444444;verticalAlign=top;align=left;spacingLeft=8;html=1;container=1;collapsible=0;";
  const EDGE_CSS = () => (typeof C4ToDrawio !== "undefined" && C4ToDrawio.parts?.EDGE)
    || "rounded=1;html=1;jumpStyle=arc;fontSize=10;labelBackgroundColor=#ffffff;strokeColor=#707070;fontColor=#555555;";

  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const round = n => Math.round(n * 100) / 100;
  const parseNums = s => String(s || "").split(",").map(num);
  const cleanId = s => String(s).replace(/[^A-Za-z0-9_.-]/g, "_");

  function cellVertex(id, htmlVal, style, parent, x, y, w, h) {
    if (typeof C4ToDrawio !== "undefined" && C4ToDrawio.parts?.vertex) {
      return C4ToDrawio.parts.vertex(id, stripCtrl(htmlVal), style, parent, round(x), round(y), round(Math.max(1, w)), round(Math.max(1, h)));
    }
    return `        <mxCell id="${escXml(id)}" value="${escXml(htmlVal)}" style="${escXml(style)}" vertex="1" parent="${escXml(parent)}"><mxGeometry x="${round(x)}" y="${round(y)}" width="${round(Math.max(1, w))}" height="${round(Math.max(1, h))}" as="geometry"/></mxCell>`;
  }

  function cellEdge(id, from, to, htmlVal, style, pts) {
    const body = pts?.length
      ? `><Array as="points">${pts.map(p => `<mxPoint x="${round(p.x)}" y="${round(p.y)}"/>`).join("")}</Array></mxGeometry>`
      : "/>";
    return `        <mxCell id="${escXml(id)}" value="${escXml(htmlVal)}" style="${escXml(style)}" edge="1" parent="1" source="${escXml(from)}" target="${escXml(to)}"><mxGeometry relative="1" as="geometry"${body}</mxCell>`;
  }

  function wrapDiagram(name, id, cells, w = 1200, h = 800) {
    const dx = Math.max(800, Math.round(w));
    const dy = Math.max(600, Math.round(h));
    return [
      `  <diagram id="${escXml(id)}" name="${escXml(name)}">`,
      `    <mxGraphModel dx="${dx}" dy="${dy}" grid="1" gridSize="10" page="0" pageScale="1" math="0" shadow="0">`,
      "      <root>",
      `        <mxCell id="0"/>`,
      `        <mxCell id="1" parent="0"/>`,
      ...cells,
      "      </root>",
      "    </mxGraphModel>",
      "  </diagram>",
    ].join("\n");
  }

  function wrapFile(diagrams) {
    return ["<mxfile>", ...diagrams, "</mxfile>"].join("\n");
  }

  function parseBb(json) {
    const parts = parseNums(json?.bb);
    if (parts.length === 4 && parts[2] > parts[0] && parts[3] > parts[1]) {
      return { minX: parts[0], minY: parts[1], maxX: parts[2], maxY: parts[3] };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const o of json?.objects || []) {
      if (o.pos) {
        const [x, y] = parseNums(o.pos), hw = (num(o.width) * 72) / 2, hh = (num(o.height) * 72) / 2;
        minX = Math.min(minX, x - hw); maxX = Math.max(maxX, x + hw);
        minY = Math.min(minY, y - hh); maxY = Math.max(maxY, y + hh);
      }
    }
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
    return { minX, minY, maxX, maxY };
  }

  function makeCoords(bb, scaleX = 1, scaleY = 1) {
    const sx = PT_TO_PX * scaleX, sy = PT_TO_PX * scaleY;
    const toX = x => (x - bb.minX) * sx + PAD;
    const toY = y => (bb.maxY - y) * sy + PAD;
    const wPt = wIn => num(wIn) * 72 * sx;
    const hPt = hIn => num(hIn) * 72 * sy;
    const rectNode = o => {
      const [cx, cy] = parseNums(o.pos);
      const w = Math.max(8, wPt(o.width)), h = Math.max(8, hPt(o.height));
      return { x: toX(cx) - w / 2, y: toY(cy) - h / 2, w, h };
    };
    const rectBb = str => {
      const [x1, y1, x2, y2] = parseNums(str);
      return { x: toX(x1), y: toY(y2), w: Math.max(10, (x2 - x1) * sx), h: Math.max(10, (y2 - y1) * sy) };
    };
    return { toX, toY, rectNode, rectBb, width: (bb.maxX - bb.minX) * sx + PAD * 2, height: (bb.maxY - bb.minY) * sy + PAD * 2 };
  }

  function indexObjects(json) {
    const byGvid = new Map(), byName = new Map(), parentCluster = new Map(), clusters = [], nodes = [];
    for (const o of json?.objects || []) {
      byGvid.set(o._gvid, o);
      if (o.name) byName.set(o.name, o);
      if (o.pos) nodes.push(o);
      else if (isCluster(o)) clusters.push(o);
    }
    for (const c of clusters) {
      for (const ng of c.nodes || []) parentCluster.set(ng, c);
      for (const sg of c.subgraphs || []) {
        const sub = byGvid.get(sg);
        if (isCluster(sub)) parentCluster.set(sub._gvid, c);
      }
    }
    return { byGvid, byName, parentCluster, clusters, nodes };
  }

  function styleHas(o, word) {
    return String(o?.style || "").split(",").map(s => s.trim().toLowerCase()).includes(word);
  }

  function idAllocator(prefix = "c") {
    const used = new Set(["0", "1"]);
    let seq = 1;
    return raw => {
      const base = cleanId(raw || `${prefix}${seq++}`);
      let id = base;
      while (!id || used.has(id)) id = `${base}_${seq++}`;
      used.add(id);
      return id;
    };
  }

  function clusterDepth(c, parentCluster) {
    let d = 0, cur = parentCluster.get(c._gvid);
    while (cur && d < 20) { d++; cur = parentCluster.get(cur._gvid); }
    return d;
  }

  function resolveClusterParentRect(c, parentCluster, clusterBoxes, clusterIds) {
    const pc = parentCluster.get(c._gvid);
    if (!pc || !clusterIds.has(pc._gvid)) return { parent: "1", ox: 0, oy: 0 };
    const pr = clusterBoxes.get(pc._gvid);
    return { parent: clusterIds.get(pc._gvid), ox: pr.x, oy: pr.y };
  }

  function makeNodeParent(o, parentCluster, clusterBoxes, clusterIds) {
    const pc = parentCluster.get(o._gvid);
    if (!pc || !clusterIds.has(pc._gvid)) return { parent: "1", ox: 0, oy: 0 };
    const pr = clusterBoxes.get(pc._gvid);
    return { parent: clusterIds.get(pc._gvid), ox: pr.x, oy: pr.y };
  }

  // Ensures inner cluster rectangles stay inside outer cluster frames with room for the title bar.
  function expandClusterBoxes(clusters, nodes, nodeBoxes, parentCluster) {
    const clusterBoxes = new Map();
    for (const c of clusters) {
      const b = c._rawBox;
      clusterBoxes.set(c._gvid, { x: b.x, y: b.y, w: b.w, h: b.h });
    }
    const ordered = [...clusters].sort((a, b) => clusterDepth(b, parentCluster) - clusterDepth(a, parentCluster));
    for (const n of nodes) {
      const c = parentCluster.get(n._gvid);
      if (!c) continue;
      const nb = nodeBoxes.get(n._gvid), cb = clusterBoxes.get(c._gvid);
      if (!nb || !cb) continue;
      const x1 = Math.min(cb.x, nb.x - 10), y1 = Math.min(cb.y, nb.y - CLUSTER_PAD_TOP);
      const x2 = Math.max(cb.x + cb.w, nb.x + nb.w + 10), y2 = Math.max(cb.y + cb.h, nb.y + nb.h + 10);
      cb.x = x1; cb.y = y1; cb.w = x2 - x1; cb.h = y2 - y1;
    }
    for (const c of ordered) {
      const p = parentCluster.get(c._gvid);
      if (!p) continue;
      const cb = clusterBoxes.get(c._gvid), pb = clusterBoxes.get(p._gvid);
      if (!cb || !pb) continue;
      const x1 = Math.min(pb.x, cb.x - 10), y1 = Math.min(pb.y, cb.y - CLUSTER_PAD_TOP);
      const x2 = Math.max(pb.x + pb.w, cb.x + cb.w + 10), y2 = Math.max(pb.y + pb.h, cb.y + cb.h + 10);
      pb.x = x1; pb.y = y1; pb.w = x2 - x1; pb.h = y2 - y1;
    }
    return clusterBoxes;
  }

  function erArrow(rel) {
    const r = String(rel || "").trim();
    if (r === "*") return "ERmany";
    if (r === "1") return "ERone";
    if (r === "0") return "ERzeroToOne";
    return "ERone";
  }

  function buildDbmlPage(json, items, pageId) {
    const db = items.db || { tables: [], refs: [], enums: [], tableGroups: [] };
    const cfg = items.cfg || {};
    const fieldsMode = cfg.fields === "keys" ? "keys" : "all";
    const diff = items.diff || null;
    const keyOf = (s, n) => `${s || "public"}.${n}`;
    const titleOf = t => t.schemaName && t.schemaName !== "public" ? `${t.schemaName}.${t.name}` : t.name;
    const fks = new Map();
    const fkEnd = r => r.endpoints[0].relation === "*" || r.endpoints[1].relation !== "*" ? 0 : 1;
    for (const r of db.refs || []) {
      const end = r.endpoints[fkEnd(r)], k = keyOf(end.schemaName, end.tableName);
      if (!fks.has(k)) fks.set(k, new Set());
      end.fieldNames.forEach(f => fks.get(k).add(f));
    }

    const idx = indexObjects(json);
    const bb = parseBb(json);
    // Compute uniform Y scale so even a 30-column table fits fixed draw.io row heights without overlapping neighbours.
    let scaleY = 1;
    const tableVisibleRows = new Map();
    for (const n of idx.nodes) {
      const tm = /^t(\d+)$/.exec(n.name || "");
      const em = /^e(\d+)$/.exec(n.name || "");
      if (tm && db.tables?.[+tm[1]]) {
        const t = db.tables[+tm[1]], k = keyOf(t.schemaName, t.name), flags = fks.get(k) || new Set();
        const rows = t.fields.map((f, i) => ({ f, i })).filter(({ f }) => fieldsMode !== "keys" || f.pk || f.unique || flags.has(f.name));
        tableVisibleRows.set(n.name, rows);
        const needH = DBML_HEAD_H + Math.max(1, rows.length) * DBML_ROW_H;
        const curH = num(n.height) * 72 * PT_TO_PX;
        if (curH > 0) scaleY = Math.max(scaleY, needH / curH);
      } else if (em && db.enums?.[+em[1]]) {
        const e = db.enums[+em[1]];
        const needH = DBML_HEAD_H + Math.max(1, e.values.length) * DBML_ROW_H;
        const curH = num(n.height) * 72 * PT_TO_PX;
        if (curH > 0) scaleY = Math.max(scaleY, needH / curH);
      }
    }

    const coords = makeCoords(bb, 1, scaleY);
    const nodeBoxes = new Map();
    for (const n of idx.nodes) nodeBoxes.set(n._gvid, coords.rectNode(n));
    for (const c of idx.clusters) c._rawBox = coords.rectBb(c.bb);
    const clusterBoxes = expandClusterBoxes(idx.clusters, idx.nodes, nodeBoxes, idx.parentCluster);

    const alloc = idAllocator("db");
    const cells = [];
    const clusterIds = new Map();
    const nodeCellIds = new Map(); // node _gvid -> cell id
    const portCellIds = new Map(); // "t0:r2" / "t0:l2" -> row cell id
    const tableNodeByKey = new Map(); // schema.table -> { gvid, cellId, t }
    const enumCellByName = new Map();

    // Emit clusters (TableGroup) in parent-first order.
    const sortedClusters = [...idx.clusters].sort((a, b) => clusterDepth(a, idx.parentCluster) - clusterDepth(b, idx.parentCluster));
    for (const c of sortedClusters) {
      if (c.name === "cluster_diff_legend" && !diff) continue;
      const cid = alloc(c.name);
      clusterIds.set(c._gvid, cid);
      const gm = /^cluster_(\d+)$/.exec(c.name || "");
      const g = gm && db.tableGroups?.[+gm[1]];
      const label = g ? g.name : (c.name === "cluster_diff_legend" ? tr("Chú thích so sánh") : c.name.replace(/^cluster_/, ""));
      const stroke = hexColor(g?.color || c.color, "#64748b");
      const { parent, ox, oy } = resolveClusterParentRect(c, idx.parentCluster, clusterBoxes, clusterIds);
      const box = clusterBoxes.get(c._gvid);
      const css = `rounded=1;arcSize=4;dashed=1;fillColor=none;strokeColor=${stroke};fontColor=${stroke};verticalAlign=top;align=left;spacingLeft=8;spacingTop=2;fontStyle=1;html=1;container=1;collapsible=0;`;
      cells.push(cellVertex(cid, `<b>${escHtml(label)}</b>`, css, parent, box.x - ox, box.y - oy, box.w, box.h));
    }

    // Emit tables, enums, and diff legend box.
    for (const n of idx.nodes) {
      const box = nodeBoxes.get(n._gvid);
      const { parent, ox, oy } = makeNodeParent(n, idx.parentCluster, clusterBoxes, clusterIds);
      const tm = /^t(\d+)$/.exec(n.name || "");
      const em = /^e(\d+)$/.exec(n.name || "");
      if (tm && db.tables?.[+tm[1]]) {
        const t = db.tables[+tm[1]], k = keyOf(t.schemaName, t.name), flags = fks.get(k) || new Set();
        const rows = tableVisibleRows.get(n.name) || [];
        const tid = alloc(n.name);
        nodeCellIds.set(n._gvid, tid);
        tableNodeByKey.set(k, { gvid: n._gvid, nodeName: n.name, cellId: tid, t });
        const headBg = hexColor(t.headerColor, "#0e7490");
        const tblH = Math.max(box.h, DBML_HEAD_H + Math.max(1, rows.length) * DBML_ROW_H);
        const css = `swimlane;fontStyle=1;align=center;verticalAlign=top;childLayout=stackLayout;horizontal=1;startSize=${DBML_HEAD_H};horizontalStack=0;resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=1;marginBottom=0;fillColor=${headBg};fontColor=#ffffff;strokeColor=#94a3b8;swimlaneFillColor=#ffffff;html=1;`;
        cells.push(cellVertex(tid, `<b>${escHtml(titleOf(t))}</b>`, css, parent, box.x - ox, box.y - oy, box.w, tblH));
        const rowH = rows.length ? Math.max(DBML_ROW_H, (tblH - DBML_HEAD_H) / rows.length) : DBML_ROW_H;
        if (!rows.length) {
          cells.push(cellVertex(alloc(`${n.name}_empty`), "", "text;strokeColor=none;fillColor=none;html=1;", tid, 0, DBML_HEAD_H, box.w, rowH));
        } else {
          rows.forEach(({ f, i }, ri) => {
            const rid = alloc(`${n.name}_f${i}`);
            portCellIds.set(`${n.name}:l${i}`, rid);
            portCellIds.set(`${n.name}:r${i}`, rid);
            const tags = [f.pk && "PK", flags.has(f.name) && "FK", f.unique && !f.pk && "UQ"].filter(Boolean).join(" ");
            const tagHtml = tags ? `<font color="#b45309" style="font-size:10px">${escHtml(tags)}</font> ` : "";
            const nameHtml = f.pk ? `<b>${escHtml(f.name)}</b>` : escHtml(f.name);
            const typeText = `${f.type?.type_name ?? ""}${f.not_null ? " NN" : ""}`;
            const typeHtml = typeText ? ` <font color="#475569">${escHtml(typeText)}</font>` : "";
            const rcss = "text;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=6;spacingRight=6;overflow=hidden;rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;whiteSpace=nowrap;html=1;";
            cells.push(cellVertex(rid, `${tagHtml}${nameHtml}${typeHtml}`, rcss, tid, 0, DBML_HEAD_H + ri * rowH, box.w, rowH));
          });
        }
      } else if (em && db.enums?.[+em[1]]) {
        const e = db.enums[+em[1]], eid = alloc(n.name);
        nodeCellIds.set(n._gvid, eid);
        enumCellByName.set(e.name, eid);
        const tblH = Math.max(box.h, DBML_HEAD_H + Math.max(1, e.values.length) * DBML_ROW_H);
        const css = `swimlane;fontStyle=1;align=center;verticalAlign=top;childLayout=stackLayout;horizontal=1;startSize=${DBML_HEAD_H};horizontalStack=0;resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=1;marginBottom=0;fillColor=#7c3aed;fontColor=#ffffff;strokeColor=#94a3b8;swimlaneFillColor=#faf5ff;html=1;`;
        cells.push(cellVertex(eid, `<b>${escHtml(e.name)}</b> «enum»`, css, parent, box.x - ox, box.y - oy, box.w, tblH));
        const rowH = e.values.length ? Math.max(DBML_ROW_H, (tblH - DBML_HEAD_H) / e.values.length) : DBML_ROW_H;
        e.values.forEach((v, vi) => {
          const rcss = "text;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=8;overflow=hidden;rotatable=0;html=1;";
          cells.push(cellVertex(alloc(`${n.name}_v${vi}`), escHtml(v.name), rcss, eid, 0, DBML_HEAD_H + vi * rowH, box.w, rowH));
        });
      } else if (n.name === "diff_leg") {
        const lid = alloc("diff_leg");
        nodeCellIds.set(n._gvid, lid);
        const addLbl = escHtml(tr("Thêm")), delLbl = escHtml(tr("Xoá")), chgLbl = escHtml(tr("Đổi"));
        const legHtml = `<font color="#15803d"><b>+ ${addLbl}</b></font> · <font color="#b91c1c"><b>− ${delLbl}</b></font> · <font color="#b45309"><b>~ ${chgLbl}</b></font>`;
        cells.push(cellVertex(lid, legHtml, "rounded=1;fillColor=#ffffff;strokeColor=#cbd5e1;html=1;", parent, box.x - ox, box.y - oy, box.w, box.h));
      } else if (/^tghost\d+$/.test(n.name || "")) {
        const tid = alloc(n.name), dt = diff?.tables?.[+n.name.slice(6)], add = dt?.state === "add";
        nodeCellIds.set(n._gvid, tid);
        cells.push(cellVertex(tid, `<b>${add ? "+" : "−"} ${escHtml(dt?.name || "")}</b>`, add ? "rounded=0;fillColor=#f0fdf4;strokeColor=#15803d;html=1;" : "rounded=0;fillColor=#fff5f5;strokeColor=#b91c1c;html=1;", parent, box.x - ox, box.y - oy, box.w, box.h));
      }
    }

    // Build edges from the DBML model (matching visible tables/ports) so labels & crow's foot are exact.
    let eSeq = 0;
    for (const r of db.refs || []) {
      const from = fkEnd(r), a = r.endpoints[from], b = r.endpoints[1 - from];
      const ax = tableNodeByKey.get(keyOf(a.schemaName, a.tableName));
      const bx = tableNodeByKey.get(keyOf(b.schemaName, b.tableName));
      if (!ax || !bx) continue;
      const ai = ax.t.fields.findIndex(f => f.name === a.fieldNames[0]);
      const bi = bx.t.fields.findIndex(f => f.name === b.fieldNames[0]);
      const src = portCellIds.get(`${ax.nodeName}:r${ai}`) || ax.cellId;
      const dst = portCellIds.get(`${bx.nodeName}:l${bi}`) || bx.cellId;
      const sArrow = erArrow(a.relation), eArrow = erArrow(b.relation);
      const css = `edgeStyle=entityRelationEdgeStyle;rounded=0;html=1;strokeColor=#475569;startArrow=${sArrow};startFill=0;endArrow=${eArrow};endFill=0;fontSize=10;labelBackgroundColor=#ffffff;`;
      cells.push(cellEdge(alloc(`ref_${eSeq++}`), src, dst, "", css));
    }
    if (cfg.enums !== "hide") {
      for (const x of tableNodeByKey.values()) {
        x.t.fields.forEach((f, i) => {
          const eid = enumCellByName.get(f.type?.type_name);
          if (!eid) return;
          if (fieldsMode === "keys" && !f.pk) return;
          const src = portCellIds.get(`${x.nodeName}:r${i}`) || x.cellId;
          cells.push(cellEdge(alloc(`enum_${eSeq++}`), src, eid, "", "edgeStyle=orthogonalEdgeStyle;rounded=1;dashed=1;strokeColor=#7c3aed;endArrow=open;endFill=0;html=1;"));
        });
      }
    }

    return wrapDiagram(items.name || "DBML ERD", pageId, cells, coords.width, coords.height);
  }

  function c4StyleOf(tags, bag) {
    const out = {};
    for (const t of tags || []) if (Object.hasOwn(bag || {}, t)) Object.assign(out, bag[t]);
    return out;
  }

  const c4Text = (name, kind, el) => `<b>${escHtml(name)}</b><br><font style="font-size:10px">${escHtml(`[${kind}${el.technology ? `: ${el.technology}` : ""}]`)}</font>${el.description ? `<br><br>${escHtml(el.description)}` : ""}`;

  function buildStructurizrPage(json, items, pageId) {
    const ws = items.ws || { elements: [], relationships: [], styles: { element: {}, relationship: {} } };
    const view = items.view || { label: items.name || "View", kind: "systemLandscape", scope: null };
    const elByUid = new Map([...(ws.elements || []), ...(ws.deploymentElements || [])].map(e => [e.uid, e]));
    const titled = el => el.instances ? `${el.name} ×${el.instances}` : el.name;
    const idx = indexObjects(json);
    const bb = parseBb(json);
    const coords = makeCoords(bb, 1, 1);

    const nodeBoxes = new Map();
    for (const n of idx.nodes) nodeBoxes.set(n._gvid, coords.rectNode(n));
    for (const c of idx.clusters) c._rawBox = coords.rectBb(c.bb);
    const clusterBoxes = expandClusterBoxes(idx.clusters, idx.nodes, nodeBoxes, idx.parentCluster);

    const alloc = idAllocator("sz");
    const cells = [];
    const clusterIds = new Map();
    const nodeCellIds = new Map();

    const sortedClusters = [...idx.clusters].sort((a, b) => clusterDepth(a, idx.parentCluster) - clusterDepth(b, idx.parentCluster));
    for (const c of sortedClusters) {
      const cid = alloc(c.name);
      clusterIds.set(c._gvid, cid);
      const { parent, ox, oy } = resolveClusterParentRect(c, idx.parentCluster, clusterBoxes, clusterIds);
      const box = clusterBoxes.get(c._gvid);
      if (c.name === "cluster_legend") {
        cells.push(cellVertex(cid, `<b>${escHtml("Legend")}</b>`, "rounded=1;fillColor=#f8fafc;strokeColor=#cbd5e1;verticalAlign=top;align=left;spacingLeft=8;html=1;container=1;collapsible=0;", parent, box.x - ox, box.y - oy, box.w, box.h));
      } else {
        const box3d = elByUid.get(c.name.replace(/^cluster_/, ""));
        const scName = box3d ? `${titled(box3d)}${box3d.technology ? ` [${box3d.technology}]` : ""}` : view.scope ? `${view.scope.name} [${C4_KIND_LABEL[view.scope.kind] || view.scope.kind}]` : c.name.replace(/^cluster_/, "");
        cells.push(cellVertex(cid, `<b>${escHtml(scName)}</b>`, FRAME_CSS(), parent, box.x - ox, box.y - oy, box.w, box.h));
      }
    }

    for (const n of idx.nodes) {
      const box = nodeBoxes.get(n._gvid);
      const { parent, ox, oy } = makeNodeParent(n, idx.parentCluster, clusterBoxes, clusterIds);
      if (n.name === "sz_legend") {
        const lid = alloc("sz_legend");
        nodeCellIds.set(n._gvid, lid);
        const leg = Object.entries(C4_DEFAULTS).map(([k, [bg, fg]]) =>
          `<span style="background:${bg};color:${fg};padding:2px 4px"><b>${escHtml(C4_KIND_LABEL[k])}</b></span>`).join(" ");
        cells.push(cellVertex(lid, leg, "rounded=1;fillColor=#ffffff;strokeColor=#cbd5e1;html=1;", parent, box.x - ox, box.y - oy, box.w, box.h));
        continue;
      }
      const el = elByUid.get(n.name);
      const nid = alloc(n.name);
      nodeCellIds.set(n._gvid, nid);
      if (!el) {
        cells.push(cellVertex(nid, escHtml(n.label || n.name), "rounded=1;whiteSpace=wrap;html=1;fillColor=#1168bd;strokeColor=#1168bd;fontColor=#ffffff;", parent, box.x - ox, box.y - oy, box.w, box.h));
        continue;
      }
      const plate = DEPLOY_NODES[el.kind];
      if (plate) {
        const st = c4StyleOf(el.tags, ws.styles?.element);
        const css = `shape=cube;size=8;whiteSpace=wrap;html=1;fillColor=${hexColor(st.background, plate[1])};strokeColor=${hexColor(st.stroke, plate[2])};fontColor=${hexColor(st.color, "#0f172a")};`;
        cells.push(cellVertex(nid, c4Text(titled(el), plate[0], el), css, parent, box.x - ox, box.y - oy, box.w, box.h));
        continue;
      }
      const kind = el.instanceOf?.kind || el.kind;
      const st = c4StyleOf([...(el.instanceOf?.tags || []), ...el.tags], ws.styles?.element);
      const [defBg, defFg] = C4_DEFAULTS[kind] || ["#1168bd", "#ffffff"];
      const fill = hexColor(st.background, defBg), ink = hexColor(st.color, defFg);
      const shapeKey = (st.shape || "").toLowerCase();
      const shapeCss = C4_SHAPES[shapeKey] || (kind === "person" ? C4_SHAPES.person : "rounded=1;arcSize=8;");
      const css = `${shapeCss}whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=${fill};fontColor=${ink};`;
      cells.push(cellVertex(nid, c4Text(el.name, C4_KIND_LABEL[kind] || kind, el), css, parent, box.x - ox, box.y - oy, box.w, box.h));
    }

    // Match JSON edges to model relationships (first lifted relationship matching pair wins, mirroring StructurizrViews).
    const shownByUid = new Map();
    for (const n of idx.nodes) { const el = elByUid.get(n.name); if (el) shownByUid.set(el.uid, el); }
    const visibleAncestor = el => { for (let p = el; p; p = p.parent) if (shownByUid.has(p.uid)) return p; return null; };
    const relMap = new Map();
    for (const r of ws.relationships || []) {
      const a = visibleAncestor(r.from), b = visibleAncestor(r.to);
      if (!a || !b || a === b) continue;
      const k = `${a.uid}>${b.uid}`;
      if (!relMap.has(k)) relMap.set(k, r);
    }

    // Two edges may join the same pair in these views, so the DOT carries the index of each one.
    const ownRel = e => {
      if (!e.szrel) return null;
      if (view.kind === "deployment") return ws.deploymentRelationships?.[+e.szrel];
      const s = view.steps?.[+e.szrel];
      return s && { description: s.description ? `${s.order}: ${s.description}` : s.order, technology: s.technology, tags: s.rel?.tags };
    };
    const clusterCell = name => name && clusterIds.get(idx.byName.get(name)?._gvid);

    let eSeq = 0;
    for (const e of json.edges || []) {
      const tn = idx.byGvid.get(e.tail), hn = idx.byGvid.get(e.head);
      const src = clusterCell(e.ltail) || nodeCellIds.get(e.tail), dst = clusterCell(e.lhead) || nodeCellIds.get(e.head);
      if (!src || !dst) continue;
      const r = ownRel(e) || relMap.get(`${tn?.name}>${hn?.name}`);
      const st = r ? c4StyleOf(r.tags, ws.styles?.relationship) : {};
      const col = hexColor(st.color || e.color, "#707070");
      const dashed = String(st.dashed ?? (styleHas(e, "dashed") ? "true" : "false")).toLowerCase() !== "false";
      const val = r
        ? `${escHtml(r.description || "")}${r.technology ? `${r.description ? "<br>" : ""}[${escHtml(r.technology)}]` : ""}`
        : escHtml(drawnText(e)).replace(/\n/g, "<br>");
      const css = `${EDGE_CSS()}strokeColor=${col};fontColor=${col};${dashed ? "dashed=1;" : ""}endArrow=blockThin;endFill=1;`;
      cells.push(cellEdge(alloc(`e_${eSeq++}`), src, dst, val, css));
    }

    return wrapDiagram(view.label || items.name || "Structurizr", pageId, cells, coords.width, coords.height);
  }

  function mapGvArrow(name, directed) {
    if (!directed) return "none";
    const s = String(name || "").toLowerCase();
    if (!s || s === "normal") return "classic";
    if (s === "none") return "none";
    if (s === "open" || s === "vee") return "open";
    if (s === "diamond" || s === "ediamond") return "diamond";
    if (s === "dot" || s === "odot") return "oval";
    return "classic";
  }

  function buildGraphvizPage(json, items, pageId, warnings) {
    const idx = indexObjects(json);
    const bb = parseBb(json);
    const coords = makeCoords(bb, 1, 1);
    const directed = json.directed !== false;

    const nodeBoxes = new Map();
    for (const n of idx.nodes) nodeBoxes.set(n._gvid, coords.rectNode(n));
    for (const c of idx.clusters) c._rawBox = coords.rectBb(c.bb);
    const clusterBoxes = expandClusterBoxes(idx.clusters, idx.nodes, nodeBoxes, idx.parentCluster);

    const alloc = idAllocator("gv");
    const cells = [];
    const clusterIds = new Map();
    const nodeCellIds = new Map();
    const warnedShapes = new Set();

    const sortedClusters = [...idx.clusters].sort((a, b) => clusterDepth(a, idx.parentCluster) - clusterDepth(b, idx.parentCluster));
    for (const c of sortedClusters) {
      const cid = alloc(c.name);
      clusterIds.set(c._gvid, cid);
      const { parent, ox, oy } = resolveClusterParentRect(c, idx.parentCluster, clusterBoxes, clusterIds);
      const box = clusterBoxes.get(c._gvid);
      const stroke = c.color || c.pencolor ? drawnColor(c, "_draw_", "c", "#64748b") : "#64748b", fill = drawnColor(c, "_draw_", "C", "none");
      const fg = c.fontcolor ? drawnColor(c, "_ldraw_", "c", stroke) : fill === "none" ? stroke : "#0f172a";
      const dashed = styleHas(c, "dashed"), dotted = styleHas(c, "dotted"), rounded = styleHas(c, "rounded");
      const css = `rounded=${rounded ? 1 : 0};${dashed || dotted ? "dashed=1;" : ""}${dotted ? "dashPattern=1 2;" : ""}fillColor=${fill};strokeColor=${stroke};fontColor=${fg};verticalAlign=top;align=left;spacingLeft=8;spacingTop=2;html=1;container=1;collapsible=0;`;
      const rawLbl = drawnText(c) || c.name.replace(/^cluster_?/, "");
      cells.push(cellVertex(cid, escHtml(rawLbl).replace(/\n/g, "<br>"), css, parent, box.x - ox, box.y - oy, box.w, box.h));
    }

    for (const n of idx.nodes) {
      const box = nodeBoxes.get(n._gvid);
      const { parent, ox, oy } = makeNodeParent(n, idx.parentCluster, clusterBoxes, clusterIds);
      const nid = alloc(n.name);
      nodeCellIds.set(n._gvid, nid);
      const rawShape = String(n.shape || "ellipse").toLowerCase();
      let shapeCss = GV_SHAPES[rawShape];
      if (!shapeCss) {
        shapeCss = "rounded=0;";
        if (!warnedShapes.has(rawShape)) {
          warnedShapes.add(rawShape);
          warnings.push(tr("Hình Graphviz “{shape}” chưa hỗ trợ — đổi thành hình chữ nhật.", { shape: rawShape }));
        }
      }
      const rounded = styleHas(n, "rounded") && rawShape === "box";
      if (rounded) shapeCss = "rounded=1;arcSize=14;";
      const fill = rawShape === "plaintext" || rawShape === "plain" || rawShape === "none" ? "none"
        : drawnColor(n, "_draw_", "C", "#ffffff");
      const stroke = rawShape === "plaintext" || rawShape === "plain" || rawShape === "none" ? "none"
        : n.color ? drawnColor(n, "_draw_", "c", "#334155") : "#334155";
      const fg = n.fontcolor ? drawnColor(n, "_ldraw_", "c", "#0f172a") : "#0f172a";
      const dashed = styleHas(n, "dashed") ? "dashed=1;" : styleHas(n, "dotted") ? "dashed=1;dashPattern=1 2;" : "";
      const bold = styleHas(n, "bold") ? "strokeWidth=2;" : "";
      const w = rawShape === "point" ? Math.max(10, box.w) : box.w;
      const h = rawShape === "point" ? Math.max(10, box.h) : box.h;
      const rawLbl = rawShape === "point" ? "" : drawnText(n);
      const css = `${shapeCss}${dashed}${bold}whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=${stroke};fontColor=${fg};`;
      cells.push(cellVertex(nid, escHtml(rawLbl).replace(/\n/g, "<br>"), css, parent, box.x - ox, box.y - oy, w, h));
    }

    let eSeq = 0;
    for (const e of json.edges || []) {
      const src = nodeCellIds.get(e.tail), dst = nodeCellIds.get(e.head);
      if (!src || !dst) continue;
      const col = e.color ? drawnColor(e, "_draw_", "c", "#475569") : "#475569", fg = e.fontcolor ? drawnColor(e, "_ldraw_", "c", col) : col;
      const dashed = styleHas(e, "dashed") ? "dashed=1;" : styleHas(e, "dotted") ? "dashed=1;dashPattern=1 2;" : "";
      const bold = styleHas(e, "bold") ? "strokeWidth=2;" : "";
      const endArr = mapGvArrow(e.arrowhead, directed);
      const startArr = e.dir === "both" || e.dir === "back" ? mapGvArrow(e.arrowtail || "normal", true) : "none";
      const endFill = endArr === "open" || endArr === "none" ? 0 : 1;
      const startFill = startArr === "open" || startArr === "none" ? 0 : 1;
      const css = `${EDGE_CSS()}${dashed}${bold}strokeColor=${col};fontColor=${fg};startArrow=${startArr};startFill=${startFill};endArrow=${endArr};endFill=${endFill};`;
      cells.push(cellEdge(alloc(`e_${eSeq++}`), src, dst, escHtml(drawnText(e)).replace(/\n/g, "<br>"), css));
    }

    return wrapDiagram(items.name || json.name || "Graphviz", pageId, cells, coords.width, coords.height);
  }

  function buildWithWarnings(json, items = {}) {
    const warnings = [];
    const kind = items.kind || "graphviz";
    const pageId = cleanId(items.id || "page-1");
    let diagram;
    if (kind === "dbml") diagram = buildDbmlPage(json, items, pageId);
    else if (kind === "structurizr") diagram = buildStructurizrPage(json, items, pageId);
    else diagram = buildGraphvizPage(json, items, pageId, warnings);
    return { xml: wrapFile([diagram]), warnings };
  }

  function build(json, items = {}) {
    return buildWithWarnings(json, items).xml;
  }

  function buildMulti(pages) {
    const warnings = [];
    const diagrams = pages.map((p, i) => {
      const pid = cleanId(p.id || `page-${i + 1}`);
      if (p.kind === "structurizr") return buildStructurizrPage(p.json, p, pid);
      if (p.kind === "dbml") return buildDbmlPage(p.json, p, pid);
      return buildGraphvizPage(p.json, p, pid, warnings);
    });
    return { xml: wrapFile(diagrams), warnings };
  }

  return { build, buildWithWarnings, buildMulti, PT_TO_PX, DBML_HEAD_H, DBML_ROW_H, escHtml, escXml };
})();
if (typeof module !== "undefined") module.exports = { DotToDrawio };
