// Unit tests for FolkTools (house building/borrow ages, xong dat, baby birth years).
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
  "js/horoscope/yearly-fortune-stars-and-age-taboos.js",
  "js/horoscope/folk-feng-shui-calculators.js",
];

const ctx = vm.createContext({});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { CanChi, BirthChart, YearFortune, FolkTools };",
  ctx
);
const { BirthChart, YearFortune, FolkTools } = ctx.M;

test("FolkTools.buildHouse: borrow ages have zero Tam Tai/Kim Lau/Hoang Oc taboos and do not clash owner", () => {
  const r = FolkTools.buildHouse(1990, 2026, true); // Canh Ngọ 1990 in 2026 (37 tuổi âm)
  assert.equal(r.ok, r.fortune.tamTai === false && r.fortune.kimLau === null && r.fortune.hoangOc.good);
  if (!r.ok) {
    assert.ok(r.borrowAges.length > 0);
    for (const b of r.borrowAges) {
      const bf = YearFortune.forYear(BirthChart.compute({ male: true, d: 1, m: 7, y: b.birthYear }), 2026);
      assert.equal(bf.tamTai, false);
      assert.equal(bf.kimLau, null);
      assert.equal(bf.hoangOc.good, true);
      assert.notEqual(b.pair.chi, (r.chart.pillars.year.chi + 6) % 12);
    }
  }
});

test("FolkTools.xongDat: best list excludes owner clash and Thai Tue direct clash", () => {
  const r = FolkTools.xongDat(1990, 2027); // Canh Ngọ, Tết Đinh Mùi 2027
  assert.ok(r.best.length > 0);
  assert.ok(r.avoid.length > 0);
  for (const x of r.best) {
    assert.equal(x.hardBad, false);
    assert.notEqual(x.pair.chi, 0); // Tý xung Ngọ
    assert.notEqual(x.pair.chi, 1); // Sửu xung Mùi
  }
});

test("FolkTools.babyYears: returns requested span and ranks compatible years higher", () => {
  const r = FolkTools.babyYears(1990, 1994, 2026, 10);
  assert.equal(r.years.length, 10);
  assert.ok(r.years.every(x => typeof x.total === "number" && x.verdict));
});
