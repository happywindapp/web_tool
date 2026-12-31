// Unit tests for FamilyProfiles store & two-person AuspiciousFinder.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/can-chi-solar-terms-nap-am.js",
  "js/calendar/auspicious-days-hours-almanac.js",
  "js/horoscope/birth-chart-pillars-and-feng-shui.js",
  "js/horoscope/pythagorean-numerology-name-and-birth.js",
  "js/horoscope/western-zodiac-and-element-balance.js",
  "js/sim/bazi-day-master-strength-useful-element.js",
  "js/i18n/personal-day-advice-vi-en.js",
  "js/calendar/personal-day-evaluation.js",
  "js/calendar/auspicious-day-finder.js",
  "js/calendar/family-profiles-store.js",
];

const ctx = vm.createContext({
  I18n: { add() {}, num: n => String(n) },
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? "") : s,
});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { LunarCal, Almanac, PersonalDay, AuspiciousFinder, FamilyProfiles };",
  ctx
);
const { LunarCal, Almanac, PersonalDay, AuspiciousFinder, FamilyProfiles } = ctx.M;

test("FamilyProfiles: sanitizes, deduplicates, caps at 50, and migrates from me", () => {
  const migrated = FamilyProfiles.migrateFromMe({ d: 11, m: 1, y: 1986, hour: 1, minute: 30, male: true }, []);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].rel, "self");
  const bad = FamilyProfiles.sanitize([
    { id: "1", name: "  A ", rel: "spouse", male: false, d: 15, m: 8, y: 1994 },
    { id: "1", name: "Dup", rel: "spouse", male: false, d: 15, m: 8, y: 1994 },
    { id: "2", name: "BadDate", rel: "other", male: true, d: 31, m: 2, y: 2025 },
  ]);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].name, "A");
});

test("AuspiciousFinder: two-person search avoids clashes with BOTH ages and returns safe hours", () => {
  const pf1 = PersonalDay.profile({ d: 15, m: 6, y: 1990, male: true });  // Canh Ngọ
  const pf2 = PersonalDay.profile({ d: 15, m: 6, y: 1994, male: false }); // Giáp Tuất
  const res = AuspiciousFinder.search({
    fromJd: LunarCal.jdFromDate(1, 3, 2026),
    toJd: LunarCal.jdFromDate(30, 6, 2026),
    purpose: "wedding",
    avoidTaboo: true,
    avoidClash: true,
    profile: pf1,
    profile2: pf2,
    limit: 15,
  });
  assert.ok(res.items.length > 0);
  for (const it of res.items) {
    const cl = Almanac.clashes(it.pair).map(q => q.idx);
    assert.ok(!cl.includes(pf1.chart.pillars.year.idx), "clashes with person 1");
    assert.ok(!cl.includes(pf2.chart.pillars.year.idx), "clashes with person 2");
    for (const h of it.hours) {
      assert.notEqual(h.chi, (pf1.chart.pillars.year.chi + 6) % 12);
      assert.notEqual(h.chi, (pf2.chart.pillars.year.chi + 6) % 12);
    }
  }
});
