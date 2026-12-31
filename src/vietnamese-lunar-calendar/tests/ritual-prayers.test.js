// Unit tests for RitualData & RitualEngine (auto-match by lunar/solar term/memorial day & placeholder rendering).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/can-chi-solar-terms-nap-am.js",
  "js/i18n/vietnamese-ritual-prayers-data-vi-en.js",
  "js/calendar/ritual-prayer-renderer.js",
];

const ctx = vm.createContext({});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { LunarCal, RitualEngine };",
  ctx
);
const { LunarCal, RitualEngine } = ctx.M;

test("RitualEngine: has 15 prayers with complete metadata and no unreplaced placeholders on render", () => {
  const list = RitualEngine.list();
  assert.equal(list.length, 15);
  const jd = LunarCal.jdFromDate(17, 2, 2026); // Mùng 1 Tết Bính Ngọ 2026
  for (const it of list) {
    assert.ok(it.id && it.title && it.titleEn && it.summaryEn && it.checklist.length >= 3);
    const out = RitualEngine.render(it.id, { jd, tinChu: "Nguyễn Văn A", diaChi: "Hà Nội", nguoiGio: "Ông nội" });
    assert.ok(!/\{[a-zA-Z]+\}/.test(out.text), `Unreplaced placeholder in ${it.id}`);
    assert.ok(out.text.includes("Bính Ngọ"));
    assert.ok(out.text.includes("17/02/2026"));
  }
});

test("RitualEngine.matchForDay: matches Tet, Kitchen Gods, Vu Lan, Mid-Autumn & memorial events", () => {
  assert.equal(RitualEngine.matchForDay(LunarCal.toJd(1, 1, 2026, false))[0].id, "tet-m1");
  assert.equal(RitualEngine.matchForDay(LunarCal.toJd(23, 12, 2025, false))[0].id, "tao-quan");
  assert.equal(RitualEngine.matchForDay(LunarCal.toJd(15, 7, 2026, false))[0].id, "vu-lan");
  assert.equal(RitualEngine.matchForDay(LunarCal.toJd(15, 8, 2026, false))[0].id, "trung-thu");
  const giaoThua = RitualEngine.matchForDay(LunarCal.jdFromDate(16, 2, 2026));
  assert.deepEqual([...giaoThua.map(x => x.id)], ["giao-thua-ngoai", "giao-thua-trong"]);
  const mem = RitualEngine.matchForDay(LunarCal.jdFromDate(10, 5, 2026), [{ ev: { kind: "memorial", title: "Giỗ cụ" } }]);
  assert.equal(mem[0].id, "gio");
  assert.equal(mem[0].nguoiGio, "Giỗ cụ");
});
