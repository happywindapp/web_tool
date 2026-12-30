// With the shared masking switch off, One Editor's results and reports keep the data; on (or module absent, e.g. in a Worker) they are masked.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8");
let on = true;
const T = (s, p = {}) => s.replace(/\{(\w+)\}/g, (_, k) => p[k]);
const DataMasking = { on: () => on }, I18n = { num: String }, DW = "../../data-workbench/js/";
const FILES = [DW + "core/text-utils.js", DW + "parsers/json-tolerant-parser.js", DW + "converters/value-model.js", DW + "diff/json-structural-diff.js", "extras/har-model-pure.js"];
const LATER = ["extras/secret-text-scan-pure.js", "extras/api-test-evaluate-pure.js", "extras/smart-anonymizer-pure.js", "log/log-trace-report-text.js"];
const bundle = FILES.map(read).join("\n;\n") + "\n;const HarModel = harModelFactory(/^(authorization|cookie)$|token|password|secret/i);\n" + LATER.map(read).join("\n;\n") + "\n;return { HarModel, ApiEval, TraceReport };";
const { HarModel, ApiEval, TraceReport } = new Function("T", "I18n", "DataMasking", bundle)(T, I18n, DataMasking);
const PLAN = [DW + "core/text-utils.js", DW + "parsers/json-tolerant-parser.js", DW + "parsers/markup-tolerant-parser.js", "core/paste-content-detect-pure.js", "core/sql-token-stream-pure.js", "extras/sql-plan-mssql-read-pure.js", "extras/sql-plan-postgres-read-pure.js", "extras/sql-plan-model-pure.js", "extras/phase-30-plan-demos.js"];
const { PlanPg, SqlPlan, PowerDemos, SqlPlanText } = new Function("T", "I18n", "DataMasking", "const PowerDemos = {};\n" + PLAN.map(read).join("\n") + "\n" + read("extras/sql-plan-report-text.js") + "\nreturn { PlanPg, SqlPlan, PowerDemos, SqlPlanText };")(T, I18n, DataMasking);
const both = fn => { on = true; const a = fn(); on = false; const b = fn(); on = true; return [a, b]; };

test("API Studio: headers, URL and body", () => {
  const [h1, h2] = both(() => ApiEval.hideHeader("Authorization", "Bearer abc123token", []));
  assert.ok(!h1.includes("abc123token"));
  assert.equal(h2, "Bearer abc123token");
  const [b1, b2] = both(() => ApiEval.hideBody('{"password":"p@ss-12345"}', ["p@ss-12345"]));
  assert.ok(!b1.includes("p@ss-12345"));
  assert.ok(b2.includes("p@ss-12345"));
});

test("HAR table: the caller chooses", () => {
  const rows = [{ i: 0, method: "GET", status: 200, type: "xhr", size: 1, time: 1, url: "https://api.example.com/x?token=abc123token" }];
  assert.ok(!HarModel.table(rows).includes("abc123token"));
  assert.ok(HarModel.table(rows, false).includes("abc123token"));
});

test("execution plan report: values of the SQL text", () => {
  const key = Object.keys(PowerDemos).find(k => k.includes("plan") && SqlPlan.detect(PowerDemos[k].payload().views[0][0].t.slice(0, 4096)) !== "mssql");
  const plan = SqlPlan.build(PlanPg.read(PowerDemos[key].payload().views[0][0].t));
  plan.statements[0].sql = "SELECT * FROM orders WHERE account = '001C123456'";
  const [masked, plain] = both(() => SqlPlanText.markdown(plan));
  assert.ok(!masked.includes("001C123456") && masked.includes("Đã bỏ giá trị"));
  assert.ok(plain.includes("001C123456") && !plain.includes("Đã bỏ giá trị"));
});
