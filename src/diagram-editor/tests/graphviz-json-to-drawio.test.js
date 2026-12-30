// Run: node --test src/diagram-editor/tests/graphviz-json-to-drawio.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const vendor = path.join(root, "../../tools/vendor");
const Viz = require(path.join(vendor, "plantuml-1.2026.9/viz-global.js"));

const loadFiles = files => files.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n");
const ctx = vm.createContext({
  T: (s, a) => String(s).replace(/\{(\w+)\}/g, (_, k) => a?.[k] ?? `{${k}}`),
  MERMAID_SAMPLES: {}, PLANTUML_SAMPLES: {}, DRAWIO_SAMPLES: {}, D2_SAMPLES: {},
});
vm.runInContext(
  fs.readFileSync(path.join(vendor, "dbml-parse-11.0.0.min.js"), "utf8") + "\n;\n" +
  loadFiles([
    "js/samples/dbml-samples.js",
    "js/samples/dbml/dbml-schema-core-banking.js",
    "js/samples/dbml/dbml-schema-securities-brokerage.js",
    "js/samples/dbml/dbml-schema-online-shopping-marketplace.js",
    "js/samples/dbml/dbml-schema-crypto-exchange.js",
    "js/samples/dbml/dbml-schema-online-game-mmorpg.js",
    "js/samples/dbml/dbml-schema-logistics-delivery.js",
    "js/samples/dbml-c4-erd-samples.js",
    "js/samples/dbml-ddd-erd-samples.js",
    "js/samples/structurizr-samples.js",
    "js/samples/graphviz-samples.js",
    "js/samples/c4/c4-model-digital-banking.js",
    "js/samples/c4/c4-model-securities-trading.js",
    "js/samples/c4/c4-model-online-shopping.js",
    "js/samples/c4/c4-model-crypto-exchange.js",
    "js/samples/c4/c4-model-online-game.js",
    "js/samples/c4/c4-model-logistics.js",
    "js/samples/c4/c4-level-views.js",
    "js/samples/c4/c4-to-mermaid-plantuml.js",
    "js/samples/c4/c4-to-d2.js",
    "js/samples/c4/c4-to-drawio.js",
    "js/samples/c4/c4-to-structurizr.js",
    "js/samples/c4/c4-sample-registry.js",
    "js/samples/ddd/ddd-model-digital-banking.js",
    "js/samples/ddd/ddd-model-securities-trading.js",
    "js/samples/ddd/ddd-model-online-shopping.js",
    "js/samples/ddd/ddd-model-crypto-exchange.js",
    "js/samples/ddd/ddd-model-online-game.js",
    "js/samples/ddd/ddd-model-logistics.js",
    "js/samples/ddd/ddd-diagram-views.js",
    "js/samples/ddd/ddd-to-mermaid-plantuml.js",
    "js/samples/ddd/ddd-to-d2.js",
    "js/samples/ddd/ddd-to-drawio.js",
    "js/samples/ddd/ddd-to-structurizr.js",
    "js/samples/ddd/ddd-sample-registry.js",
    "js/core/graphviz-json-to-drawio-pure.js",
    "js/engines/dbml-schema-to-dot.js",
    "js/engines/structurizr-deployment-parser.js",
    "js/engines/structurizr-dynamic-view.js",
    "js/engines/structurizr-dsl-parser.js",
    "js/engines/structurizr-view-to-dot.js",
  ]) + "\n;Object.assign(globalThis, { DbmlParse, DbmlToDot, StructurizrParser, StructurizrViews, DotToDrawio, DBML_SAMPLES, STRUCTURIZR_SAMPLES, GRAPHVIZ_SAMPLES });",
  ctx
);

const { DbmlParse, DbmlToDot, StructurizrParser, StructurizrViews, DotToDrawio, DBML_SAMPLES, STRUCTurizr_SAMPLES, GRAPHVIZ_SAMPLES } = {
  ...ctx,
  STRUCTurizr_SAMPLES: ctx.STRUCTURIZR_SAMPLES,
};

let vizPromise;
const getViz = () => (vizPromise ??= Viz.instance());

function parseDbml(code) {
  const file = DbmlParse.DEFAULT_ENTRY, layout = new DbmlParse.MemoryProjectLayout();
  layout.setSource(file, code);
  const report = new DbmlParse.Compiler(layout).interpretFile(file);
  assert.deepEqual([...report.getErrors()], []);
  return report.getValue();
}

function unescXml(s) {
  return s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e) => {
    const lo = e.toLowerCase();
    if (lo === "amp") return "&";
    if (lo === "lt") return "<";
    if (lo === "gt") return ">";
    if (lo === "quot") return '"';
    if (lo === "apos") return "'";
    if (lo.startsWith("#x")) return String.fromCodePoint(parseInt(lo.slice(2), 16));
    if (lo.startsWith("#")) return String.fromCodePoint(parseInt(lo.slice(1), 10));
    return _;
  });
}

// Strict lightweight XML validator for <mxfile> diagrams: verifies balanced tags, unique IDs, valid edge endpoints, and no raw bad chars.
function parseDrawio(xml) {
  assert.ok(!/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), "XML contains illegal control chars");
  const stack = [];
  const diagrams = [];
  let cur = null;
  const tagRe = /<\/?([A-Za-z_][A-Za-z0-9_.-]*)((?:\s+[A-Za-z_][A-Za-z0-9_.:-]*="[^"]*")*)\s*(\/?)>/g;
  let lastIdx = 0, m;
  while ((m = tagRe.exec(xml))) {
    const between = xml.slice(lastIdx, m.index);
    assert.ok(!/[<>]/.test(between), `Stray < or > in text: ${between.slice(0, 40)}`);
    lastIdx = tagRe.lastIndex;
    const raw = m[0], tag = m[1], attrStr = m[2], selfClose = m[3] === "/";
    if (raw.startsWith("</")) {
      const top = stack.pop();
      assert.equal(top, tag, `Mismatched closing tag </${tag}> vs <${top}>`);
      if (tag === "diagram") cur = null;
      continue;
    }
    const attrs = {};
    for (const am of attrStr.matchAll(/([A-Za-z_][A-Za-z0-9_.:-]*)="([^"]*)"/g)) {
      const v = am[2];
      assert.ok(!/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(v), `Unescaped & in ${am[1]}=${v}`);
      attrs[am[1]] = unescXml(v);
    }
    if (tag === "diagram") {
      cur = { name: attrs.name, id: attrs.id, cells: [], cellMap: new Map() };
      diagrams.push(cur);
    } else if (tag === "mxCell" && cur) {
      const cell = { ...attrs, geom: null };
      cur.cells.push(cell);
      assert.ok(!cur.cellMap.has(cell.id), `Duplicate cell id "${cell.id}" in diagram "${cur.name}"`);
      cur.cellMap.set(cell.id, cell);
    } else if (tag === "mxGeometry" && cur && cur.cells.length) {
      cur.cells[cur.cells.length - 1].geom = {
        x: Number(attrs.x || 0), y: Number(attrs.y || 0),
        w: Number(attrs.width || 0), h: Number(attrs.height || 0),
      };
    }
    if (!selfClose) stack.push(tag);
  }
  assert.deepEqual(stack, [], `Unclosed XML tags: ${stack.join(", ")}`);
  assert.ok(!/[<>]/.test(xml.slice(lastIdx)), "Trailing stray < or >");
  assert.ok(diagrams.length >= 1, "Expected at least 1 <diagram>");
  for (const d of diagrams) {
    assert.ok(d.cellMap.has("0") && d.cellMap.has("1"), `Missing root cells 0/1 in "${d.name}"`);
    for (const c of d.cells) {
      if (c.edge === "1") {
        assert.ok(d.cellMap.has(c.source), `Edge "${c.id}" source "${c.source}" missing in "${d.name}"`);
        assert.ok(d.cellMap.has(c.target), `Edge "${c.id}" target "${c.target}" missing in "${d.name}"`);
      }
      if (c.parent) {
        assert.ok(d.cellMap.has(c.parent), `Cell "${c.id}" parent "${c.parent}" missing in "${d.name}"`);
      }
    }
  }
  return diagrams;
}

function assertNoOverlaps(diagram, label) {
  const byParent = new Map();
  for (const c of diagram.cells) {
    if (c.vertex !== "1" || !c.geom || c.parent === "0") continue;
    const parentCell = diagram.cellMap.get(c.parent);
    if (parentCell && /swimlane/.test(parentCell.style || "")) continue; // stacked rows
    const arr = byParent.get(c.parent) || [];
    arr.push(c);
    byParent.set(c.parent, arr);
  }
  for (const [parentId, list] of byParent) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i].geom, b = list[j].geom;
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(!(ox > 2 && oy > 2), `${label} (${diagram.name}, parent=${parentId}): "${list[i].id}" overlaps "${list[j].id}" by ${ox.toFixed(1)}x${oy.toFixed(1)}px`);
      }
    }
  }
}

function assertPositionFidelity(diagram, json, label, maxErr = 0.05) {
  const bb = json.bb.split(",").map(Number);
  const bw = Math.max(1, bb[2] - bb[0]), bh = Math.max(1, bb[3] - bb[1]);
  const pt = DotToDrawio.PT_TO_PX;
  // Compute absolute coordinates of cells in draw.io.
  const abs = c => {
    let x = c.geom?.x || 0, y = c.geom?.y || 0, cur = diagram.cellMap.get(c.parent);
    while (cur && cur.geom) { x += cur.geom.x; y += cur.geom.y; cur = diagram.cellMap.get(cur.parent); }
    return { cx: x + (c.geom?.w || 0) / 2, cy: y + (c.geom?.h || 0) / 2 };
  };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const pairs = [];
  for (const o of json.objects || []) {
    if (!o.pos) continue;
    const cell = diagram.cellMap.get(o.name.replace(/[^A-Za-z0-9_.-]/g, "_"));
    if (!cell || !cell.geom) continue;
    const p = o.pos.split(",").map(Number);
    const a = abs(cell);
    minX = Math.min(minX, a.cx); maxX = Math.max(maxX, a.cx);
    minY = Math.min(minY, a.cy); maxY = Math.max(maxY, a.cy);
    pairs.push({ name: o.name, gx: (p[0] - bb[0]) / bw, gy: (bb[3] - p[1]) / bh, ax: a.cx, ay: a.cy, gpxX: (p[0] - bb[0]) * pt + 24, gpxY: (bb[3] - p[1]) * pt + 24 });
  }
  if (pairs.length < 2) return;
  const spanX = Math.max(1, Math.max(...pairs.map(p => p.gpxX)) - Math.min(...pairs.map(p => p.gpxX)));
  const spanY = Math.max(1, Math.max(...pairs.map(p => p.gpxY)) - Math.min(...pairs.map(p => p.gpxY)));
  const dSpanX = Math.max(1, maxX - minX), dSpanY = Math.max(1, maxY - minY);
  const dMinX = Math.min(...pairs.map(p => p.ax)), dMinY = Math.min(...pairs.map(p => p.ay));
  const gMinX = Math.min(...pairs.map(p => p.gpxX)), gMinY = Math.min(...pairs.map(p => p.gpxY));
  for (const p of pairs) {
    const ex = Math.abs((p.ax - dMinX) / dSpanX - (p.gpxX - gMinX) / spanX);
    const ey = Math.abs((p.ay - dMinY) / dSpanY - (p.gpxY - gMinY) / spanY);
    assert.ok(ex < maxErr && ey < maxErr, `${label}: node "${p.name}" drifted (${(ex * 100).toFixed(2)}%, ${(ey * 100).toFixed(2)}%)`);
  }
}

test("dot-to-drawio: all valid DBML samples produce valid XML, unique IDs, no overlaps, <5% drift", async () => {
  const viz = await getViz();
  const entries = Object.entries(DBML_SAMPLES).filter(([k]) => k !== "broken");
  assert.ok(entries.length >= 10);
  for (const [key, [, code]] of entries) {
    const db = parseDbml(code);
    const dot = DbmlToDot.build(db, { rankdir: "LR", fields: "all", enums: "show" });
    const json = viz.renderJSON(dot, { engine: "dot" });
    const xml = DotToDrawio.build(json, { kind: "dbml", name: key, db, cfg: {} });
    const diagrams = parseDrawio(xml);
    assert.equal(diagrams.length, 1);
    assertNoOverlaps(diagrams[0], `dbml:${key}`);
    assertPositionFidelity(diagrams[0], json, `dbml:${key}`);
    // Verify crow's foot style and row-level edge targets when refs exist.
    const refEdges = diagrams[0].cells.filter(c => c.edge === "1" && c.id.startsWith("ref_"));
    if (db.refs.length) {
      assert.ok(refEdges.length > 0, `dbml:${key} expected ref edges`);
      for (const e of refEdges) {
        assert.match(e.style, /ERone|ERmany|ERzeroToOne/);
        assert.match(e.source, /^t\d+_f\d+$|^t\d+$/);
        assert.match(e.target, /^t\d+_f\d+$|^t\d+$/);
      }
    }
  }
});

test("dot-to-drawio: DBML 30-column table scales cleanly with row-level connectors and zero overlap", async () => {
  const viz = await getViz();
  const cols = Array.from({ length: 30 }, (_, i) => `  col_${i + 1} varchar(100) [not null]`).join("\n");
  const code = `Table big_table {\n  id bigint [pk, increment]\n${cols}\n}\nTable child_a {\n  id bigint [pk]\n  big_id bigint [ref: > big_table.id]\n}\nTable child_b {\n  id bigint [pk]\n  col_ref bigint [ref: > big_table.col_15]\n}`;
  const db = parseDbml(code);
  const dot = DbmlToDot.build(db, { rankdir: "LR", fields: "all", enums: "show" });
  const json = viz.renderJSON(dot, { engine: "dot" });
  const xml = DotToDrawio.build(json, { kind: "dbml", name: "big-30", db, cfg: {} });
  const [d] = parseDrawio(xml);
  assertNoOverlaps(d, "dbml:big-30");
  assertPositionFidelity(d, json, "dbml:big-30");
  const t0 = d.cellMap.get("t0");
  const rows = d.cells.filter(c => c.parent === "t0");
  assert.equal(rows.length, 31);
  assert.ok(t0.geom.h >= DotToDrawio.DBML_HEAD_H + 31 * DotToDrawio.DBML_ROW_H - 0.1);
  const refToCol15 = d.cells.find(c => c.edge === "1" && c.target === "t0_f15");
  assert.ok(refToCol15, "Expected FK edge to attach directly to row t0_f15");
});

test("dot-to-drawio: DBML filtered near:/only: exports only visible tables", async () => {
  const viz = await getViz();
  const db = parseDbml(DBML_SAMPLES.groups[1]);
  const cfg = { group: "only:customer_data" };
  const dot = DbmlToDot.build(db, cfg);
  const json = viz.renderJSON(dot, { engine: "dot" });
  const xml = DotToDrawio.build(json, { kind: "dbml", name: "filtered", db, cfg });
  const [d] = parseDrawio(xml);
  assertNoOverlaps(d, "dbml:filtered");
  assert.ok(d.cells.some(c => /accounts/.test(c.value || "")));
  assert.ok(!d.cells.some(c => /<b>trades<\/b>/.test(c.value || "")));
});

test("dot-to-drawio: all valid Structurizr samples export multi-page .drawio with valid XML", async () => {
  const viz = await getViz();
  const entries = Object.entries(STRUCTurizr_SAMPLES).filter(([k]) => k !== "broken");
  assert.ok(entries.length >= 10);
  for (const [key, [, code]] of entries) {
    const ws = StructurizrParser.parse(code);
    assert.deepEqual([...ws.errors], [], `structurizr:${key} parse error`);
    const views = StructurizrViews.list(ws);
    const pages = [];
    for (const v of views) {
      const out = StructurizrViews.dot(ws, v, {});
      if (out.count) pages.push({ kind: "structurizr", id: v.id, name: v.label, ws, view: v, json: viz.renderJSON(out.text, { engine: "dot" }) });
    }
    const { xml } = DotToDrawio.buildMulti(pages);
    const diagrams = parseDrawio(xml);
    assert.equal(diagrams.length, pages.length, `structurizr:${key} page count mismatch`);
    diagrams.forEach((d, i) => {
      assertNoOverlaps(d, `structurizr:${key}:${d.name}`);
      assertPositionFidelity(d, pages[i].json, `structurizr:${key}:${d.name}`);
    });
  }
});

test("dot-to-drawio: all valid Graphviz samples export valid XML and warn on unknown shapes", async () => {
  const viz = await getViz();
  const entries = Object.entries(GRAPHVIZ_SAMPLES).filter(([k]) => k !== "broken");
  for (const [key, [, code]] of entries) {
    const engine = key === "network" ? "neato" : "dot";
    const json = viz.renderJSON(code, { engine });
    const { xml, warnings } = DotToDrawio.buildWithWarnings(json, { kind: "graphviz", name: key });
    assert.equal(warnings.length, 0, `graphviz:${key} unexpected warnings: ${warnings.join("; ")}`);
    const [d] = parseDrawio(xml);
    assertNoOverlaps(d, `graphviz:${key}`);
    assertPositionFidelity(d, json, `graphviz:${key}`);
  }
  const oddJson = viz.renderJSON('digraph Odd { a [shape=Mdiamond, label="Odd"]; b [shape=egg]; a -> b; }', { engine: "dot" });
  const odd = DotToDrawio.buildWithWarnings(oddJson, { kind: "graphviz", name: "odd" });
  parseDrawio(odd.xml);
  assert.equal(odd.warnings.length, 2);
  assert.match(odd.warnings[0], /mdiamond/i);
});

test("dot-to-drawio: double-escapes HTML/XML characters in untrusted labels", async () => {
  const viz = await getViz();
  const xssDot = `digraph X { a [shape=box, label="<script>alert(\\"x\\")</script> & 'q'"]; b [shape=box, label="safe"]; a -> b [label="<b>bold</b> & raw"]; }`;
  const json = viz.renderJSON(xssDot, { engine: "dot" });
  const xml = DotToDrawio.build(json, { kind: "graphviz", name: 'x" & <y>' });
  const [d] = parseDrawio(xml);
  const a = d.cellMap.get("a");
  assert.ok(a.value.includes("&lt;script&gt;"), `Expected HTML-escaped script tag, got: ${a.value}`);
  assert.ok(!a.value.includes("<script>"), "Raw <script> leaked into HTML value");
  assert.ok(a.value.includes("&amp;") && a.value.includes("&quot;") && a.value.includes("&#39;"));
});

const c4Page = async (code, id) => {
  const viz = await getViz(), ws = StructurizrParser.parse(code);
  assert.deepEqual([...ws.errors], []);
  const v = StructurizrViews.list(ws).find(x => x.id === id), json = viz.renderJSON(StructurizrViews.dot(ws, v, {}).text, { engine: "dot" });
  return parseDrawio(DotToDrawio.buildMulti([{ kind: "structurizr", id, name: v.label, ws, view: v, json }]).xml)[0];
};
const plain = c => String(c.value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

test("dot-to-drawio: C4 dynamic keeps each step with its number, also between the same two boxes", async () => {
  const d = await c4Page('workspace {\n model {\n a = softwareSystem "A"\n b = softwareSystem "B"\n a -> b "Calls" "HTTPS"\n }\n views {\n dynamic * "d" {\n a -> b "Ask"\n b -> a "Answer"\n a -> b "Thanks"\n }\n }\n}', "d");
  assert.deepEqual(d.cells.filter(c => c.edge === "1").map(plain).sort(), ["1: Ask [HTTPS]", "2: Answer [HTTPS]", "3: Thanks [HTTPS]"]);
});

test("dot-to-drawio: C4 deployment keeps node names, kinds, instance counts and links between frames", async () => {
  const d = await c4Page(`workspace {
    model {
      s = softwareSystem "S" {
        api = container "API" "Does work" "Go"
      }
      deploymentEnvironment "Live" {
        n1 = deploymentNode "Edge" "" "nginx" "" "2" {
          infrastructureNode "Proxy" "" "HAProxy"
        }
        n2 = deploymentNode "App" "" "Linux" {
          containerInstance api
        }
        n1 -> n2 "Routes" "HTTPS"
      }
    }
    views {
      deployment * "Live" "dep" {
        include *
      }
    }
  }`, "dep");
  const text = d.cells.map(plain);
  for (const want of ["Edge ×2 [nginx]", "App [Linux]", "Proxy [Infrastructure Node: HAProxy]", "API [Container: Go] Does work", "Routes [HTTPS]"]) assert.ok(text.includes(want), want + " in " + text.join(" / "));
  const edge = d.cells.find(c => c.edge === "1");
  assert.deepEqual([plain(d.cellMap.get(edge.source)), plain(d.cellMap.get(edge.target))], ["Edge ×2 [nginx]", "App [Linux]"]);
});

test("dot-to-drawio: Graphviz clusters of any name, HTML labels and X11/HSV colours", async () => {
  const viz = await getViz();
  const json = viz.renderJSON('digraph { subgraph clusterA { label=<<B>Core &amp; x</B><BR/>two>; bgcolor=lightsteelblue; a [style=filled, fillcolor="0.6 0.5 0.9", color=steelblue3, label=<<TABLE><TR><TD>k</TD><TD>v</TD></TR><TR><TD>q</TD></TR></TABLE>>] } b [fontcolor=gray40, color=transparent, label="x <b>"]; a -> b [color=tomato, label=<one <I>two</I>>] }', { engine: "dot" });
  const { xml, warnings } = DotToDrawio.buildWithWarnings(json, { kind: "graphviz", name: "g" }), [d] = parseDrawio(xml);
  assert.deepEqual([...warnings], []);
  const frame = d.cells.find(c => c.id === "clusterA"), a = d.cellMap.get("a"), b = d.cellMap.get("b"), e = d.cells.find(c => c.edge === "1");
  assert.equal(frame.value, "Core &amp; x<br>two");
  assert.match(frame.style, /fillColor=#b0c4de/);
  assert.equal(a.parent, "clusterA");
  assert.equal(a.value, "k v<br>q");
  assert.match(a.style, /fillColor=#72a0e5;strokeColor=#4f94cd/);
  assert.equal(b.value, "x &lt;b&gt;");
  assert.match(b.style, /strokeColor=none;fontColor=#666666/);
  assert.equal(e.value, "one two");
  assert.match(e.style, /strokeColor=#ff6347/);
});
