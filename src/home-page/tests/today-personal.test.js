// Run: node --test src/home-page/tests/today-personal.test.js — personal reminders from study & lunar calendar localStorage.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, plain } = require("./load-home-modules.js");

const CAL = "../vietnamese-lunar-calendar/js/calendar/";
const { TodayPersonal, TradingDays } = load([
  CAL + "lunar-solar-conversion-ho-ngoc-duc.js",
  CAL + "vietnam-solar-lunar-holidays.js",
  CAL + "annual-recurring-events.js",
  CAL + "trading-days-vn.js",
  "../vn-stock-price-board/js/model/quote-price-model.js",
  "js/model/today-personal.js",
], ["TodayPersonal", "TradingDays"], { Date });

const fakeStore = obj => {
  const m = new Map(Object.entries(obj));
  return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => (m.has(k) ? m.get(k) : null) };
};

test("empty or broken storage yields zero reminders without throwing", () => {
  const now = new Date("2026-12-30T10:00:00+07:00");
  assert.deepEqual(plain(TodayPersonal.collect(fakeStore({}), now)), { studyDue: 0, studyResume: null, calcDue: 0, events: [], dayNotes: 0 });
  assert.deepEqual(plain(TodayPersonal.collect(fakeStore({
    "study.qlq.wrong": "{bad",
    "study.calc.mastery": "[]",
    "web_tool.vietnamese-lunar-calendar.annualEvents": "not-json",
    "web_tool.vietnamese-lunar-calendar.dayNotes": "123",
  }), now)), { studyDue: 0, studyResume: null, calcDue: 0, events: [], dayNotes: 0 });
});

test("deduplicates study due questions across subjects, counts calc mastery and latest draft exam", () => {
  const now = new Date("2026-12-30T10:00:00+07:00"), ts = now.getTime();
  const s = fakeStore({
    "study.qlq.wrong": JSON.stringify({ q1: { miss: 2, dueAt: ts - 1000 }, q2: { miss: 1, dueAt: ts + 864e5 }, q3: { miss: 0, dueAt: 0 } }),
    "study.ps.wrong": JSON.stringify({ q1: { miss: 1, dueAt: 0 }, q4: { miss: 1, dueAt: ts } }),
    "study.qlq.srs": JSON.stringify({ q5: { step: 0, dueAt: ts - 500 }, q6: { step: 1, dueAt: ts + 10000 } }),
    "study.qlq.exam": JSON.stringify({ startAt: 100, qs: [{ q: "a" }] }),
    "study.ps.exam": JSON.stringify({ startAt: 200, qs: [{ q: "b" }] }),
    "study.calc.mastery": JSON.stringify({ c1: { dueAt: ts - 1 }, c2: { dueAt: ts + 9999 }, c3: { dueAt: ts } }),
  });
  const r = plain(TodayPersonal.collect(s, now));
  assert.equal(r.studyDue, 3); // q1, q4, q5
  assert.equal(r.studyResume, "PS");
  assert.equal(r.calcDue, 2);
});

test("resolves upcoming solar & lunar annual events across year boundary and counts today's notes", () => {
  const now = new Date("2026-12-28T10:00:00+07:00");
  const jdToday = TradingDays.fromIso("2026-12-28");
  const s = fakeStore({
    "web_tool.vietnamese-lunar-calendar.annualEvents": JSON.stringify([
      { id: "e1", title: "Sinh nhật A", kind: "birthday", calendar: "solar", d: 28, m: 12 },
      { id: "e2", title: "Kỷ niệm năm mới", kind: "anniversary", calendar: "solar", d: 2, m: 1 },
      { id: "e3", title: "Quá xa", kind: "other", calendar: "solar", d: 20, m: 1 },
    ]),
    "web_tool.vietnamese-lunar-calendar.dayNotes": JSON.stringify([
      { id: "n1", jd: jdToday, text: "Họp chiều", at: 1 },
      { id: "n2", jd: jdToday, text: "   ", at: 2 },
      { id: "n3", jd: jdToday + 1, text: "Ngày mai", at: 3 },
    ]),
  });
  const r = plain(TodayPersonal.collect(s, now));
  assert.deepEqual(r.events.map(e => [e.title, e.days]), [["Sinh nhật A", 0], ["Kỷ niệm năm mới", 5]]);
  assert.equal(r.dayNotes, 1);
});
