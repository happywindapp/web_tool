// Unit tests for CalSearch (upcoming reminders & accent-insensitive global search).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/vietnam-solar-lunar-holidays.js",
  "js/calendar/annual-recurring-events.js",
  "js/i18n/vietnam-history-events-by-month-vi-en.js",
  "js/i18n/world-history-events-by-month-vi-en.js",
  "js/calendar/calendar-global-search.js",
];

const ctx = vm.createContext({
  I18n: { add() {}, lang: "vi" },
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? "") : s,
});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { LunarCal, CalSearch };",
  ctx
);
const { LunarCal, CalSearch } = ctx.M;

test("CalSearch.norm: strips Vietnamese diacritics and maps đ→d", () => {
  assert.equal(CalSearch.norm("Giỗ Ông Nội · Tết Đoan Ngọ"), "gio ong noi · tet doan ngo");
});

test("CalSearch.upcoming: merges annual events, day notes and optional moon days sorted by daysLeft", () => {
  const today = LunarCal.jdFromDate(13, 2, 2026);
  const annualEvents = [{ id: "e1", title: "Giỗ ông nội", kind: "memorial", calendar: "lunar", d: 1, m: 1, note: "" }]; // 17/2/2026 = +4 days
  const dayNotes = [{ id: "n1", jd: today + 1, text: "Họp ngân hàng\nChi tiết", at: 1 }, { id: "n2", jd: today + 20, text: "Quá xa", at: 2 }];
  const up = CalSearch.upcoming({ today, annualEvents, dayNotes, days: 7, includeMoon: true });
  assert.equal(up[0].kind, "dayNote");
  assert.equal(up[0].daysLeft, 1);
  assert.ok(up.some(x => x.kind === "annual" && x.daysLeft === 4));
  assert.ok(up.some(x => x.kind === "moon" && x.daysLeft === 4));
  assert.ok(!up.some(x => x.title === "Quá xa"));
  assert.equal(CalSearch.upcoming({ today, annualEvents, dayNotes, days: 0 }).length, 0);
});

test("CalSearch.search: accent-insensitive across notes, dayNotes, annual, holidays and history", () => {
  const today = LunarCal.jdFromDate(1, 5, 2026);
  const args = {
    today, year: 2026,
    notes: [{ id: "g1", text: "Mua vé tàu Tết", at: 10 }],
    dayNotes: [{ id: "d1", jd: today + 2, text: "Gặp đối tác", at: 5 }],
    annualEvents: [{ id: "a1", title: "Giỗ bà ngoại", kind: "memorial", calendar: "lunar", d: 15, m: 7, note: "" }],
  };
  assert.equal(CalSearch.search({ ...args, query: "doi tac" }).items.length, 1);
  assert.equal(CalSearch.search({ ...args, query: "gio ba" }).items[0].kind, "annual");
  assert.equal(CalSearch.search({ ...args, query: "ve tau" }).items[0].jd, null);
  assert.ok(CalSearch.search({ ...args, query: "hung vuong" }).items.some(x => x.kind === "holidays"));
  assert.ok(CalSearch.search({ ...args, query: "tuyen ngon" }).items.some(x => x.kind === "history"));
  // Empty query lists personal items
  assert.equal(CalSearch.search({ ...args, query: "", kind: "all" }).items.length, 3);
});
