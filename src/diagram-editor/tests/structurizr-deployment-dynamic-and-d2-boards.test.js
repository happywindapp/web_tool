// Run: node --test src/diagram-editor/tests/structurizr-deployment-dynamic-and-d2-boards.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({
  T: (s, args) => args ? String(s).replace(/\{(\w+)\}/g, (_, k) => args[k] ?? `{${k}}`) : s,
  VendorScripts: {},
  DiagramError: class extends Error { constructor(m, o = {}) { super(m); Object.assign(this, o); } },
});
vm.runInContext([
  "js/engines/structurizr-deployment-parser.js",
  "js/engines/structurizr-dynamic-view.js",
  "js/engines/structurizr-dsl-parser.js",
  "js/engines/structurizr-view-to-dot.js",
  "js/engines/d2-engine.js",
  "js/samples/structurizr-samples.js",
  "js/samples/d2-samples.js",
].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") +
  "\n;Object.assign(globalThis, { StructurizrParser, StructurizrViews, StructurizrDeployment, StructurizrDynamic, D2Engine, STRUCTURIZR_SAMPLES, D2_SAMPLES });", ctx);

const { StructurizrParser: P, StructurizrViews: V, D2Engine, STRUCTURIZR_SAMPLES, D2_SAMPLES } = ctx;

test("structurizr deployment: sample parses Live & UAT with nested nodes, instances and inferred relationships", () => {
  const ws = P.parse(STRUCTURIZR_SAMPLES.deployment[1]);
  assert.deepEqual([...ws.errors], []);
  assert.equal(ws.deployments.length, 2);
  const views = V.list(ws);
  const liveView = views.find(v => v.id === "live-deploy");
  const uatView = views.find(v => v.id === "uat-deploy");
  assert.ok(liveView && uatView);

  const live = V.dot(ws, liveView);
  const uat = V.dot(ws, uatView);
  assert.notEqual(live.text, uat.text);
  assert.match(live.text, /subgraph cluster_/);
  assert.match(live.text, /×3/);
  assert.match(live.text, /×2/);
  assert.match(live.text, /Load Balancer/);
  // Inferred relationship from static model: api -> db ("Reads and writes")
  assert.match(live.text, /Reads and writes/);
  assert.match(live.text, /Authorizes payment/);
  assert.match(uat.text, /Staging VM/);
  assert.ok(!uat.text.includes("×3"));
});

test("structurizr deployment: warns on deploymentGroup and reports missing environment", () => {
  const ws = P.parse(`workspace {
    model {
      s = softwareSystem "S" {
        api = container "API"
      }
      deploymentEnvironment "Prod" {
        deploymentNode "Node" "Desc" "Tech" "Tag" "2..4" {
          containerInstance api "dg1"
        }
      }
    }
    views {
      deployment s "MissingEnv" "bad" {
        include *
      }
    }
  }`);
  assert.ok(ws.warnings.some(w => w.args?.kw === "deploymentGroup"));
  assert.equal(ws.errors.length, 1);
  assert.equal(ws.errors[0].line, 13);
  assert.match(ws.errors[0].msg, /môi trường/);
});

test("structurizr deployment: supports explicit node-to-node relationship with compound=true", () => {
  const ws = P.parse(`workspace {
    model {
      s = softwareSystem "S" {
        api = container "API"
      }
      deploymentEnvironment "Live" {
        n1 = deploymentNode "Cluster A" {
          infra = infrastructureNode "Proxy"
        }
        n2 = deploymentNode "Cluster B" {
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
  }`);
  assert.deepEqual([...ws.errors], []);
  const out = V.dot(ws, V.list(ws)[0]);
  assert.match(out.text, /compound=true/);
  assert.match(out.text, /ltail="cluster_/);
  assert.match(out.text, /lhead="cluster_/);
});

test("structurizr dynamic: preserves numbered step order matching source", () => {
  const ws = P.parse(STRUCTURIZR_SAMPLES.deployment[1]);
  const dynView = V.list(ws).find(v => v.id === "checkout-flow");
  assert.ok(dynView);
  const out = V.dot(ws, dynView);
  assert.equal(out.count, 5);
  const i1 = out.text.indexOf("1: Clicks checkout");
  const i2 = out.text.indexOf("2: POST /orders");
  const i3 = out.text.indexOf("3: Authorizes card");
  const i4 = out.text.indexOf("4: Inserts paid order");
  assert.ok(i1 > 0 && i1 < i2 && i2 < i3 && i3 < i4, "steps must appear in order 1..4");
});

test("structurizr dynamic: errors on exact line when relationship is missing in model", () => {
  const ws = P.parse(`workspace {
    model {
      a = softwareSystem "A"
      b = softwareSystem "B"
      c = softwareSystem "C"
      a -> b "Calls"
    }
    views {
      dynamic * "d" {
        a -> b "Step 1"
        b -> c "Missing link"
      }
    }
  }`);
  assert.equal(ws.errors.length, 1);
  assert.equal(ws.errors[0].line, 11);
  assert.match(ws.errors[0].msg, /Không có quan hệ/);
});

test("structurizr dynamic: parallel { } block numbers sequentially and emits warning", () => {
  const ws = P.parse(`workspace {
    model {
      a = softwareSystem "A"
      b = softwareSystem "B"
      c = softwareSystem "C"
      d = softwareSystem "D"
      a -> b "Req"
      b -> c "Read C"
      b -> d "Read D"
    }
    views {
      dynamic * "p" {
        a -> b "Start" {
          { b -> c "Fetch C" }
          { b -> d "Fetch D" }
        }
      }
    }
  }`);
  assert.deepEqual([...ws.errors], []);
  assert.ok(ws.warnings.some(w => w.msg.includes("song song")));
  const out = V.dot(ws, V.list(ws)[0]);
  assert.match(out.text, /1: Start/);
  assert.match(out.text, /2: Fetch C/);
  assert.match(out.text, /3: Fetch D/);
});

test("d2: boardList enumerates nested layers/scenarios/steps and stepNavOf computes sequences", () => {
  const tree = {
    name: "",
    layers: [{ name: "sub", layers: [{ name: "deep", layers: [], scenarios: [], steps: [] }], scenarios: [], steps: [{ name: "ls1", layers: [], scenarios: [], steps: [] }] }],
    scenarios: [{ name: "s1", layers: [], scenarios: [], steps: [] }],
    steps: [{ name: "st1", layers: [], scenarios: [], steps: [] }, { name: "st2", layers: [], scenarios: [], steps: [] }],
  };
  const list = D2Engine.boardList(tree);
  assert.deepEqual([...list.map(b => b.path)], [
    "layers.sub",
    "layers.sub.layers.deep",
    "layers.sub.steps.ls1",
    "scenarios.s1",
    "steps.st1",
    "steps.st2",
  ]);
  const nav0 = D2Engine.stepNavOf(list, "");
  assert.deepEqual([...nav0.seq], ["", "steps.st1", "steps.st2"]);
  assert.equal(nav0.idx, 0);
  const nav1 = D2Engine.stepNavOf(list, "steps.st1");
  assert.deepEqual([...nav1.seq], ["", "steps.st1", "steps.st2"]);
  assert.equal(nav1.idx, 1);
  const navSub = D2Engine.stepNavOf(list, "layers.sub");
  assert.deepEqual([...navSub.seq], ["layers.sub", "layers.sub.steps.ls1"]);
  assert.equal(navSub.idx, 0);
  assert.equal(D2Engine.stepNavOf(list, "scenarios.s1"), null);
});

test("d2: rewriteBoardLinks turns internal board links into data-d2-board and leaves external URLs for sanitizer", () => {
  const boards = [{ path: "layers.checkout" }, { path: "scenarios.fallback" }];
  const svg = [
    '<svg>',
    '<a href="root.layers.checkout" xlink:href="root.layers.checkout"><rect/></a>',
    '<a href="root" xlink:href="root"><rect/></a>',
    '<a href="https://example.com" xlink:href="https://example.com"><rect/></a>',
    '<a href="javascript:alert(1)"><rect/></a>',
    '</svg>',
  ].join("");
  const out = D2Engine.rewriteBoardLinks(svg, boards);
  assert.match(out, /data-d2-board="layers\.checkout" class="d2-board-link"/);
  assert.match(out, /data-d2-board="" class="d2-board-link"/);
  assert.match(out, /href="https:\/\/example\.com"/, "external link stays untouched so SvgSanitizer strips it");
  assert.match(out, /href="javascript:alert\(1\)"/, "unsafe URL stays untouched so SvgSanitizer strips it");
});

test("samples: deployment and boards keys exist", () => {
  assert.ok(STRUCTURIZR_SAMPLES.deployment);
  assert.ok(D2_SAMPLES.boards);
});

const dyn = steps => P.parse(`workspace {
  model {
    a = softwareSystem "A"
    b = softwareSystem "B"
    r1 = a -> b "Calls" "HTTPS"
  }
  views {
    dynamic * "d" {
      ${steps}
    }
  }
}`);

test("structurizr dynamic: a reply runs against the relationship and does not take its description", () => {
  const ws = dyn('a -> b "Ask"\n      b -> a\n      b -> a "Answer"');
  assert.deepEqual([...ws.errors], []);
  assert.deepEqual([...ws.views[0].steps.map(s => [s.from.id, s.to.id, s.description, s.technology].join("|"))], ["a|b|Ask|HTTPS", "b|a||HTTPS", "b|a|Answer|HTTPS"]);
});

test("structurizr dynamic: a step may name the relationship by its identifier", () => {
  const ws = dyn('r1\n      r1 "Again"\n      5: r1 "Fifth"');
  assert.deepEqual([...ws.errors], []);
  assert.deepEqual([...ws.views[0].steps.map(s => s.order + "|" + s.description)], ["1|Calls", "2|Again", "5|Fifth"]);
  const bad = dyn("nope");
  assert.equal(bad.errors.length, 1);
  assert.equal(bad.errors[0].args.id, "nope");
});

test("structurizr deployment: a scoped include * keeps every infrastructure node and leaves other systems out", () => {
  const ws = P.parse(`workspace {
    model {
      s = softwareSystem "S" {
        api = container "API"
      }
      o = softwareSystem "Other" {
        job = container "Job"
      }
      m = softwareSystem "Mail"
      api -> job "Feeds"
      api -> m "Sends"
      deploymentEnvironment "Live" {
        deploymentNode "Edge" {
          infrastructureNode "Firewall"
        }
        deploymentNode "App" {
          containerInstance api
        }
        deploymentNode "Far" {
          containerInstance job
        }
        deploymentNode "Cloud" {
          softwareSystemInstance m
        }
      }
    }
    views {
      deployment s "Live" "dep" {
        include *
      }
    }
  }`);
  const text = V.dot(ws, V.list(ws)[0]).text;
  for (const name of ["Firewall", "Edge", "API", "Mail", "Cloud"]) assert.ok(text.includes(name), name);
  for (const name of ["Job", "Far"]) assert.ok(!text.includes(name), name);
});
