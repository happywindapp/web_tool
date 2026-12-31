// Unit tests for SimPattern (wildcard validation, exact match with SimScore, Hung exclusion, 10k scan).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/can-chi-solar-terms-nap-am.js",
  "js/horoscope/birth-chart-pillars-and-feng-shui.js",
  "js/i18n/sim-feng-shui-texts-vi-en.js",
  "js/sim/sim-number-digits-pairs-and-folk-patterns.js",
  "js/sim/plum-blossom-hexagram-casting.js",
  "js/sim/bazi-day-master-strength-useful-element.js",
  "js/sim/sim-feng-shui-scoring.js",
  "js/sim/sim-pattern-generator.js",
];

const ctx = vm.createContext({
  I18n: { add() {} },
  T: s => s,
});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { SimNumber, SimScore, SimPattern };",
  ctx
);
const { SimNumber, SimScore, SimPattern } = ctx.M;

test("SimPattern.parsePattern: validates syntax, length, leading 0 and max 4 wildcards", () => {
  assert.ok(SimPattern.parsePattern("0912345678").error, "requires at least 1 wildcard");
  assert.ok(SimPattern.parsePattern("091xxxxx88").error, "rejects 5 wildcards");
  assert.ok(SimPattern.parsePattern("1912xxx688").error, "must start with 0");
  assert.ok(SimPattern.parsePattern("0912xx688").error, "must be 10 chars");
  const ok = SimPattern.parsePattern("0912.xxx.688");
  assert.equal(ok.total, 1000);
  assert.equal(ok.wildIdx.length, 3);
});

test("SimPattern: chunked scan matches SimScore exactly and excludes Hung hexagrams", () => {
  const parsed = SimPattern.parsePattern("0912 xx 6888");
  const job = SimPattern.createJob(parsed, { year: 2026, excludeHung: true, avoidBadTail: true, minScore: 6.5, limit: 20 });
  while (!job.done) SimPattern.step(job, 50, 50);
  assert.equal(job.cursor, 100);
  for (let i = 0; i < job.top.length; i++) {
    const it = job.top[i];
    assert.equal(it.res.capped, false);
    assert.ok(it.res.score >= 6.5);
    const direct = SimScore.evaluate({ ...SimNumber.parse(it.sim), year: 2026 });
    assert.equal(it.res.score, direct.score);
    if (i > 0) assert.ok(job.top[i - 1].res.score >= it.res.score);
  }
});

test("SimPattern: 10000-combo scan completes cleanly", () => {
  const parsed = SimPattern.parsePattern("098 xxxx 688");
  const job = SimPattern.createJob(parsed, { year: 2026, minScore: 8, limit: 15 });
  const t0 = Date.now();
  while (!job.done) SimPattern.step(job, 50, 1000);
  assert.equal(job.cursor, 10000);
  assert.ok(job.top.length <= 15);
  assert.ok(Date.now() - t0 < 5000, "should complete quickly");
});
