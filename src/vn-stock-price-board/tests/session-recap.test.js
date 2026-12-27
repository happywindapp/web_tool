// Session recap: time labels, missing sources, hidden amounts, VI / EN text. Run: node --test src/vn-stock-price-board/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const make = lang => {
  const ctx = vm.createContext({ console, localStorage: { getItem: () => lang } });
  vm.runInContext(["../data-workbench/js/core/i18n-ui-language-vi-en.js", ...fs.readdirSync(path.join(__dirname, "../js/i18n")).map(f => `js/i18n/${f}`), "../vietnamese-lunar-calendar/js/calendar/lunar-solar-conversion-ho-ngoc-duc.js", "../vietnamese-lunar-calendar/js/calendar/vietnam-solar-lunar-holidays.js", "../vietnamese-lunar-calendar/js/calendar/trading-days-vn.js",
    ...["watchlist-symbol-parser", "quote-price-model", "board-columns-and-format", "portfolio-positions-math", "foreign-proprietary-flow-ranking", "put-through-trades", "earnings-season-table", "market-breadth-sectors-and-screener", "session-recap-builder"].map(f => `js/model/${f}.js`)].map(read).join("\n;\n")
    + "\n;globalThis.M = { Recap, PortfolioMath };", ctx);
  return ctx.M;
};
const { Recap, PortfolioMath } = make("vi"), EN = make("en").Recap;

const q = (sym, last, ref, x = {}) => ({ sym, ex: "HOSE", type: "S", last, ref, avg: last, ceil: ref * 1.07, floor: ref * 0.93, chg: last ? last - ref : 0, pct: last ? (last / ref - 1) * 100 : 0, totVol: 1000, fBuy: 0, fSell: 0, ...x });
const FRI = { session: "2026-12-25", today: "2026-12-25", phase: "closed", time: "15:20" };
const quotes = [q("AAA", 55, 50, { fBuy: 100, fSell: 20 }), q("BBB", 19, 20, { fSell: 50 }), q("CCC", 0, 10), q("EEE", 30, 30, { type: "E", fBuy: 9999 })];
const positions = { AAA: { qty: 1234, avgCost: 40 }, BBB: { qty: 5678, avgCost: 25 }, ZZZ: { qty: 10, avgCost: 5 } };
const full = () => ({
  when: FRI, next: "2026-12-28", hasHnx: false, quotes, idx: [{ name: "VNINDEX", value: 1800, ref: 1790, chg: 10, pct: 0.56, valueMil: 20e6, up: 200, same: 50, down: 100 }, { name: "VN30", value: 0, ref: 1660 }],
  ratios: new Map([["AAA", { mcap: 55e12 }], ["BBB", { mcap: 19e12 }]]), sectors: { of: new Map([["AAA", { 2: "1" }], ["BBB", { 2: "2" }]]) }, sectorName: c => "Sector" + c,
  foreign: [{ code: "AAA", tradingDate: "2026-12-25", netVal: 7e9, buyVal: 9e9, sellVal: 2e9 }], prop: [{ code: "BBB", date: "2026-12-24", netVal: -3e9, buyingVal: 1e9, sellingVal: 4e9 }, { code: "AAA", date: "2026-12-23", netVal: 99e9 }],
  heldCount: 3, held: PortfolioMath.summary(positions, new Map(quotes.map(x => [x.sym, x]))), fmtVnd: v => `<${v} VND>`, mine: new Set(["AAA", "BBB"]), alerts: [{ sym: "AAA", text: "hit" }],
  events: [{ sym: "AAA", date: "2026-12-28", buyBy: "2026-12-25", group: "cash", name: "Dividend" }, { sym: "BBB", date: "2026-12-29", buyBy: "2026-12-28", group: "cash", name: "Bonus" }, { sym: "AAA", date: "2026-12-25", buyBy: "", group: "meeting", name: "TodayMeeting" }, { sym: "QQQ", date: "2026-12-28", buyBy: "", group: "cash", name: "NotMine" }, { sym: "AAA", date: "2026-12-28", buyBy: "", group: "listed", name: "Listed" }],
  pt: [{ id: "1", sym: "AAA", ex: "HOSE", vol: 1e6, val: 50e9, price: 50 }], earn: { quarter: "Q3/2026", rows: [{ sym: "AAA", profit: 100e9, growth: 12, updated: "2026-12-25" }, { sym: "BBB", profit: 900e9, growth: null, updated: "2026-12-24" }, { sym: "CCC", profit: -2e8, growth: null, updated: "2026-12-25" }] },
});
const text = (d, o, R = Recap) => R.text(d.when, R.build(d, o));
const block = (d, id, o) => Recap.build(d, o).find(b => b.id === id);
const flat = b => b.lines.map(l => l.warn || `${l.label}: ${l.items.map(i => i.text).join(" · ")}`).join("\n");

test("time label: in session, after it, before the open, day off", () => {
  const w = x => Recap.when({ ...FRI, ...x });
  assert.equal(w({ phase: "open", time: "10:05" }), "Phiên 25/12/2026 — tạm tính lúc 10:05");
  assert.equal(w({ phase: "break", time: "12:00" }), "Phiên 25/12/2026 — tạm tính lúc 12:00");
  assert.equal(w({ phase: "plo", time: "14:50" }), "Phiên 25/12/2026 — tạm tính lúc 14:50");
  assert.equal(w({}), "Phiên 25/12/2026 — số cuối phiên");
  assert.match(w({ phase: "pre", today: "2026-12-28" }), /chưa mở.*25\/12\/2026/);
  assert.match(w({ today: "2026-12-27" }), /không giao dịch.*25\/12\/2026/);
  assert.match(w({ phase: "holiday", today: "2027-01-01" }), /không giao dịch/);
});

test("every block of a full session", () => {
  const d = full(), t = text(d);
  assert.match(t, /VNINDEX: 1,800\.00  \+10\.00 \(\+0\.56%\) · GTGD 20,000 tỷ · ▲200 · ■50 · ▼100/);
  assert.match(t, /VN30: chưa có số của phiên/);
  assert.match(t, /Kéo tăng \(điểm\): AAA \+/);
  assert.match(t, /Ngành mạnh nhất: Sector1 \+10\.00%\nNgành yếu nhất: Sector2 -5\.00%/);
  assert.match(t, /Khối ngoại: ròng \+7\.0 tỷ/);
  assert.match(t, /Thoả thuận: tổng 50 tỷ · AAA 50 tỷ/);
  assert.match(t, /LNST Q3\/2026 vừa có \(1 mã\): AAA 100 tỷ \(\+12%\)/);
  assert.match(t, /trần 1 · tăng 0 · đứng giá 0 · giảm 1 · sàn 0/);
  assert.doesNotMatch(t, /undefined|NaN|null/);
});

test("figures of two days are never mixed without a label", () => {
  const f = flat(block(full(), "flows"));
  assert.match(f, /Tự doanh phiên 24\/12: ròng -3\.0 tỷ/);
  assert.match(f, /số phiên 24\/12, không phải phiên 25\/12/);
  assert.doesNotMatch(f, /99/);
  const old = full(); old.foreign = [{ ...old.foreign[0], tradingDate: "2026-12-24" }];
  // Board volumes: (100 − 20) × 55 × 1e4 − 50 × 19 × 1e4 = 34.5 million; the ETF is left out.
  assert.match(flat(block(old, "flows")), /Khối ngoại \(ước tính\): ròng \+0\.0 tỷ[^]*Mua ròng nhiều nhất: AAA/);
  assert.doesNotMatch(flat(block(old, "flows")), /EEE/);
});

test("hidden amounts: only percentages, in every output", () => {
  const d = full(), on = text(d), off = text(d, { hide: false });
  assert.doesNotMatch(on, /VND/);
  for (const n of ["1234", "5678", "1,234", "5,678"]) assert.ok(!on.includes(n), n);
  assert.match(off, /<6170000 VND>/);
  // Base = 1234 × 50 + 5678 × 20 = 175,260 thousand; P&L = 6,170 − 5,678 = 492.
  assert.match(on, /Lãi\/lỗ trong phiên: \+0\.28%\nĐóng góp tăng: AAA \+10\.00% \(góp \+3\.52 điểm %\)\nĐóng góp giảm: BBB -5\.00% \(góp -3\.24 điểm %\)/);
  assert.match(on, /không tính vào lãi\/lỗ: ZZZ/);
  assert.match(on, /Cảnh báo đã báo \(1\): AAA: hit/);
  assert.doesNotMatch(JSON.stringify(Recap.build(d)), /VND/);
});

test("before the open, once the feed is cleared: no fake zero P&L", () => {
  const cleared = quotes.map(x => ({ ...x, last: 0, chg: 0, pct: 0 })), d = { ...full(), quotes: cleared, held: PortfolioMath.summary(positions, new Map(cleared.map(x => [x.sym, x]))) };
  assert.match(flat(block(d, "portfolio")), /Lãi\/lỗ trong phiên: chưa có số của phiên/);
  assert.doesNotMatch(text(d), /0\.00%/);
  assert.match(flat(block(d, "drivers")), /chưa có số/);
  assert.match(flat(block(d, "other")), /Độ rộng toàn thị trường: chưa có số/);
});

test("no holdings: shown on screen, left out of the text; alerts alone keep the block", () => {
  const d = { ...full(), heldCount: 0, held: null, alerts: [] };
  assert.match(flat(block(d, "portfolio")), /Chưa có vị thế/);
  assert.doesNotMatch(text(d), /DANH MỤC CỦA BẠN/);
  assert.match(text({ ...d, alerts: [{ sym: "AAA", text: "hit" }] }), /AAA: hit/);
});

test("next session: events up to it, last buying day, other tickers and routine listings left out", () => {
  const f = flat(block(full(), "next"));
  assert.match(f, /AAA: Dividend · BBB: phiên cuối để mua còn hưởng quyền — Bonus/);
  assert.doesNotMatch(f, /TodayMeeting|NotMine|Listed/);
  assert.match(f, /VN30F2701 ngày 21\/01\/2027/);
  assert.match(flat(block({ ...full(), next: "2027-01-21" }, "next")), /VN30F2701 đáo hạn đúng phiên này/);
  assert.match(flat(block({ ...full(), events: [] }, "next")), /không có/);
});

test("one dividend listed twice by the feed appears once", () => {
  const ev = (type, name) => ({ sym: "AAA", date: "2026-12-28", buyBy: "", group: "cash", type, name });
  assert.match(flat(block({ ...full(), events: [ev("DIVIDEND", "Cash"), ev("DIVIDEND", "Cash"), ev("ADPAYDATE", "Payment")] }, "next")), /★: AAA: Cash\n/);
  assert.match(flat(block({ ...full(), events: [ev("ADPAYDATE", "Payment")] }, "next")), /AAA: Payment/);
});

test("no market caps: no sector ranking; holdings priced on their own when the board fails", () => {
  assert.doesNotMatch(flat(block({ ...full(), ratios: null }, "drivers")), /Sector/);
  assert.match(flat(block({ ...full(), quotes: null }, "portfolio")), /Lãi\/lỗ trong phiên: \+0\.28%/);
});

test("each source missing or loading: the other blocks stay", () => {
  for (const k of Recap.SOURCES) {
    const gone = { ...full(), [k]: null }, wait = { ...full(), [k]: undefined };
    if (k === "quotes") gone.held = wait.held = null;
    const t = text(gone);
    assert.doesNotMatch(t, /undefined|NaN/, k);
    if (k !== "foreign") assert.match(t, /Không tải được/, k);
    assert.ok(t.split("\n\n").length >= 6, k);
    assert.ok(Recap.build(wait).some(b => b.loading), k);
    assert.doesNotMatch(text(wait), /Không tải được/, k);
  }
  assert.match(text({ ...full(), foreign: null }), /Khối ngoại \(ước tính\)/);
  assert.match(text({ ...full(), foreign: null, quotes: null, held: null }), /Không tải được giao dịch khối ngoại/);
  assert.ok(!Recap.build(full()).some(b => b.loading));
});

test("English text has no Vietnamese left", () => {
  const t = text(full(), { hide: false }, EN);
  assert.match(t, /^📋 Session 25\/12\/2026 — closing figures/);
  assert.doesNotMatch(t, /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i);
});
