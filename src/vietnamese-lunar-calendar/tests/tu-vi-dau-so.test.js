// Unit tests for TuViCore & TuViStars (150-cell Tu Vi table spots, 12 palaces, 14 major stars, cycles, Tuan/Triet).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const ctx = vm.createContext({});
vm.runInContext([
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/can-chi-solar-terms-nap-am.js",
  "js/horoscope/birth-chart-pillars-and-feng-shui.js",
  "js/horoscope/tu-vi-palaces-and-main-stars.js",
  "js/horoscope/tu-vi-aux-stars-and-cycles.js",
].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n") + "\n;globalThis.M = { BirthChart, TuViCore, TuViStars };", ctx);
const { BirthChart, TuViCore, TuViStars } = ctx.M;

test("TuViCore.tuViPos: matches classic 30×5 table spots", () => {
  // Thủy Nhị Cục (2): d=1→Sửu(1), d=2→Dần(2), d=3→Dần(2), d=4→Mão(3), d=30→Thìn(4)
  assert.equal(TuViCore.tuViPos(1, 2), 1);
  assert.equal(TuViCore.tuViPos(2, 2), 2);
  assert.equal(TuViCore.tuViPos(3, 2), 2);
  assert.equal(TuViCore.tuViPos(4, 2), 3);
  // Hỏa Lục Cục (6): d=1→Dậu(9), d=2→Ngọ(6), d=3→Hợi(11), d=4→Thìn(4), d=5→Sửu(1), d=6→Dần(2)
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(d => TuViCore.tuViPos(d, 6)), [9, 6, 11, 4, 1, 2]);
  // Every day 1..30 across all 5 cuc stays in 0..11
  for (const c of [2, 3, 4, 5, 6]) for (let d = 1; d <= 30; d++) {
    const p = TuViCore.tuViPos(d, c);
    assert.ok(p >= 0 && p <= 11);
  }
});

test("TuViStars.buildFull: 12 unique palaces, 14 unique major stars, 4 Tu Hoa, Tuan/Triet & Dai Van direction", () => {
  const cases = [
    { name: "1986 pre-Tet male", male: true, d: 11, m: 1, y: 1986, hour: 1, minute: 30, viewYear: 2026 },
    { name: "2015 leap male", male: true, d: 25, m: 7, y: 2015, hour: 10, minute: 30, viewYear: 2026 },
    { name: "1990 female", male: false, d: 15, m: 6, y: 1990, hour: 23, minute: 30, viewYear: 2026 },
  ];
  for (const tc of cases) {
    const chart = BirthChart.compute(tc);
    const tv = TuViStars.buildFull(chart, tc.viewYear);
    assert.ok(tv, tc.name);
    assert.equal(tv.palaces.length, 12);
    assert.equal(new Set(tv.palaces.map(p => p.name)).size, 12, `${tc.name}: 12 unique palace names`);
    const allMajors = tv.palaces.flatMap(p => p.major.map(s => s.name));
    assert.equal(allMajors.length, 14, `${tc.name}: 14 major stars`);
    assert.equal(new Set(allMajors).size, 14, `${tc.name}: unique major stars`);
    assert.equal(tv.tuHoa.length, 4);
    assert.equal(tv.tuan.length, 2);
    assert.equal(tv.triet.length, 2);
    assert.equal(tv.palaces.filter(p => p.isThan).length, 1);
    assert.equal(tv.palaces.filter(p => p.isMenh).length, 1);
    // Menh at opposite of Thien Di
    const menhP = tv.palaces.find(p => p.name === "Mệnh");
    const diP = tv.palaces.find(p => p.name === "Thiên Di");
    assert.equal((menhP.chi + 6) % 12, diP.chi);
    // Check Dai Van starts at cuc at Menh
    assert.equal(menhP.daiVan, tv.cuc);
  }
});

test("TuViStars.buildFull: returns null cleanly when birth hour is missing", () => {
  const chart = BirthChart.compute({ male: true, d: 15, m: 6, y: 1990 });
  assert.equal(TuViStars.buildFull(chart, 2026), null);
});
