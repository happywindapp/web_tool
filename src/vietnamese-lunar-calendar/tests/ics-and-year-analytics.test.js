// Unit tests for IcsExport (UTF-8 folding, VALARM, moon/terms/trading/notes) & YearAnalytics (24 solar terms, holiday breaks, PTO bridges).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const FILES = [
  "js/calendar/lunar-solar-conversion-ho-ngoc-duc.js",
  "js/calendar/can-chi-solar-terms-nap-am.js",
  "js/calendar/vietnam-solar-lunar-holidays.js",
  "js/calendar/trading-days-vn.js",
  "js/calendar/annual-recurring-events.js",
  "js/calendar/ics-calendar-export.js",
  "js/calendar/year-solar-terms-and-long-weekends.js",
];

const ctx = vm.createContext({
  T: (s, p) => p ? s.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? "") : s,
});
vm.runInContext(
  FILES.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n;\n")
    + "\n;globalThis.M = { LunarCal, IcsExport, YearAnalytics };",
  ctx
);
const { LunarCal, IcsExport, YearAnalytics } = ctx.M;

test("IcsExport.foldUtf8: folds strictly <= 75 UTF-8 octets without breaking multi-byte characters", () => {
  const line = "SUMMARY:" + "Ngày giỗ ông bà tổ tiên Việt Nam — chuẩn bị mâm cúng truyền thống đầy đủ";
  const folded = IcsExport.foldUtf8(line);
  for (const part of folded.split("\r\n")) {
    assert.ok(Buffer.byteLength(part, "utf8") <= 75, `Line exceeded 75 bytes: ${Buffer.byteLength(part, "utf8")}`);
    assert.ok(!part.includes("\uFFFD"), "No broken UTF-8 characters");
  }
  assert.equal(folded.replace(/\r\n /g, ""), line);
});

test("IcsExport.build: emits VALARM, moon days, 24 solar terms, day notes & trading holidays", () => {
  const events = [{ id: "e1", title: "Giỗ ông", kind: "memorial", calendar: "lunar", d: 15, m: 7, note: "Cúng trưa" }];
  const dayNotes = [{ id: "n1", jd: LunarCal.jdFromDate(10, 5, 2026), text: "Họp dự án" }];
  const ics = IcsExport.build(events, 2026, 1, {
    alarmDays: 3, includeHolidays: true, includeMoon: true, includeTerms: true, includeTrading: true, dayNotes,
  });
  assert.ok(ics.includes("BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P3D\r\n"));
  assert.ok(ics.includes("Mùng 1 tháng"));
  assert.ok(ics.includes("Rằm tháng"));
  assert.ok(ics.includes("🌿 Lập xuân"));
  assert.ok(ics.includes("Họp dự án"));
  assert.ok(ics.includes("VN30F2601"));
  for (const line of ics.split("\r\n")) {
    assert.ok(Buffer.byteLength(line, "utf8") <= 75, `ICS line > 75 bytes: ${line}`);
  }
});

test("YearAnalytics.solarTermsOfYear: returns exactly 24 chronological solar terms in 2026", () => {
  const terms = YearAnalytics.solarTermsOfYear(2026);
  assert.equal(terms.length, 24);
  for (let i = 1; i < terms.length; i++) assert.ok(terms[i].jd > terms[i - 1].jd);
  const lapXuan = terms.find(t => t.name === "Lập xuân");
  assert.deepEqual({ ...lapXuan.solar }, { d: 4, m: 2, y: 2026 });
  assert.ok(/^\d{2}:\d{2}$/.test(lapXuan.hm));
});

test("YearAnalytics.holidayBreaks: groups 2026 breaks and PTO bridges exclude already-off days", () => {
  const res = YearAnalytics.holidayBreaks(2026);
  assert.equal(res.estimated, false);
  assert.ok(res.breaks.length >= 5);
  const tet = res.breaks.find(b => b.names.includes("Tết Nguyên Đán"));
  assert.ok(tet && tet.totalDays >= 9, "Tet Binh Ngo 2026 break should span 9 days with adjacent weekends");
  for (const br of res.bridges) {
    assert.ok(br.leaveCount === 1 || br.leaveCount === 2);
    assert.ok(br.totalDays >= 4);
  }
});
