// Unit tests for Phase 08 (DrillSession & BookSolve.evaluate): non-repeating picker, match items, untrusted draft save/resume, session history.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCalculatorModules, read } = require("./load-calculator-modules.js");

const { Calc, Num, I18n, Fin, Bond, Book, BookKrx, PriceRule } = loadCalculatorModules();

function makeMemoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: k => { map.delete(String(k)); },
    clear: () => map.clear(),
  };
}

function loadSessionModules(storage = makeMemoryStorage()) {
  const P = "web_tool.data-workbench.";
  const Store = {
    get: (k, d) => { try { const v = storage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { storage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } },
    del: k => { try { storage.removeItem(P + k); } catch {} },
  };
  const R = (label, v, d = 2, unit = "") => ({ label, v, d, unit });
  const RT = (label, text) => ({ label, text });
  const ctx = vm.createContext({
    Calc, Num, I18n, Fin, Bond, Book, BookKrx, PriceRule, R, RT,
    T: I18n.t,
    Store, localStorage: storage,
    console, Math, Date, Set, Map,
  });
  vm.runInContext([
    read("js/features/exam-practice-and-order-book-parser.js"),
    read("js/features/exam-drill-options.js"),
    read("js/features/review-schedule.js"),
    read("js/ui/order-book-solution-view.js"),
    read("js/features/exam-drill-session.js"),
    "globalThis.S = { ExamHelper, DrillOptions, ReviewSchedule, BookSolve, DrillSession, Store };",
  ].join("\n;\n"), ctx);
  return { ...ctx.S, storage };
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

test("BookSolve.evaluate matches Book and BookKrx directly for textbook and KRX books", () => {
  I18n.set("vi");
  const { BookSolve } = loadSessionModules();
  const oldBook = {
    mode: "call", exch: "HOSE", rule: "old", unit: 1000, ref: 125, last: "", minImb: false,
    rows: [
      { t: "", name: "1", side: "B", type: "LO", price: 125.4, qty: 500 },
      { t: "", name: "2", side: "S", type: "LO", price: 125.3, qty: 300 },
      { t: "", name: "3", side: "B", type: "LO", price: 125, qty: 400 },
      { t: "", name: "4", side: "S", type: "LO", price: 124.9, qty: 400 },
      { t: "", name: "5", side: "S", type: "ATO", price: "", qty: 100 },
    ],
  };
  const evOld = BookSolve.evaluate(oldBook);
  assert.equal(evOld.res.errors.length, 0);
  assert.equal(evOld.callResult.price, 125000);
  assert.equal(evOld.callResult.volume, 500);
  assert.equal(evOld.res.results[0].v, 125);
  assert.equal(evOld.res.results[1].v, 500);

  const krxBook = { ...oldBook, rule: "krx" };
  const evKrx = BookSolve.evaluate(krxBook);
  assert.equal(evKrx.res.errors.length, 0);
  assert.equal(evKrx.callResult.price, 125100);
  assert.equal(evKrx.callResult.volume, 500);
  assert.equal(evKrx.res.results[0].v, 125.1);
  assert.equal(evKrx.res.results[1].v, 500);
});

test("DrillSession.pickItems does not repeat specs, prioritizes unseen/old specs, and includes match for match subjects", () => {
  I18n.set("vi");
  const { DrillSession } = loadSessionModules();

  for (const subj of ["CBTTCK", "MG-DT-CK", "CCHN-MGCK", "all"]) {
    const items = DrillSession.pickItems({ subject: subj, count: 10, mode: "mcq", rng: makeRng(101) });
    assert.equal(items.length, 10, `${subj} should produce 10 items`);
    const ids = items.map(i => i.specId);
    assert.equal(new Set(ids).size, 10, `${subj} should not repeat spec ids`);
    assert.equal(items.filter(i => i.kind === "match").length, 1, `${subj} should include 1 match item`);
  }

  for (const subj of ["PS", "QLQ", "PT-BC-TC-DN", "TVTC-BLPHCK"]) {
    const items = DrillSession.pickItems({ subject: subj, count: 10, mode: "mcq", rng: makeRng(202) });
    assert.equal(items.filter(i => i.kind === "match").length, 0, `${subj} should not include match item`);
    assert.equal(new Set(items.map(i => i.specId)).size, items.length, `${subj} should not repeat specs`);
  }

  // Recent-session priority: mark all but 5 CBTTCK specs as recently seen.
  const cbPool = Calc.all.filter(s => Calc.inSubject(s, "CBTTCK"));
  const unseenSet = new Set(cbPool.slice(0, 5).map(s => s.id));
  const mast = {};
  cbPool.forEach((s, i) => { if (!unseenSet.has(s.id)) mast[s.id] = { ok: 1, fail: 0, ts: 1700000000000 + i * 1000, streak: 0, step: 0, dueAt: null }; });
  const picked = DrillSession.pickItems({ subject: "CBTTCK", count: 6, mode: "mcq", rng: makeRng(303), masteryOf: id => mast[id] || null });
  const pickedCalc = picked.filter(x => x.kind === "calc").map(x => x.specId);
  assert.equal(pickedCalc.length, 5);
  assert.ok(pickedCalc.every(id => unseenSet.has(id)), "unseen specs must be picked before recently seen specs");
});

test("DrillSession.buildMatchItem produces exact Book answers and 4 valid unique options across asks", () => {
  I18n.set("vi");
  const { DrillSession, BookSolve } = loadSessionModules();
  let sawKrxWhy = false, sawNoMktWhy = false, sawAdjWhy = false, sawCumWhy = false;

  for (const ask of ["price", "volume", "order"]) {
    for (let seed = 1; seed <= 40; seed++) {
      const it = DrillSession.buildMatchItem("mcq", makeRng(seed * 73 + ask.length * 19), ask);
      assert.ok(it, `match item failed for ${ask} seed=${seed}`);
      assert.equal(it.book.rule, "old", "match drill must use textbook rule");
      const ev = BookSolve.evaluate(it.book);
      const bookRes = Book.callAuction(ev.list, { anchor: ev.anchor, minImbalance: it.book.minImb });
      assert.equal(ev.callResult.price, bookRes.price);
      assert.equal(ev.callResult.volume, bookRes.volume);

      const expected = ask === "price"
        ? bookRes.price / it.book.unit
        : ask === "volume"
          ? bookRes.volume
          : DrillSession.orderFillQty(bookRes.fills, it.orderId);
      assert.equal(it.target.v, expected, `target mismatch for ${ask}`);
      assert.equal(it.mc.options.length, 4, `need 4 options for ${ask}`);
      assert.equal(new Set(it.mc.options.map(o => o.text)).size, 4, `duplicate option text for ${ask}`);
      assert.equal(it.mc.options[it.mc.answer].value, expected, `correct option mismatch for ${ask}`);
      assert.ok(it.mc.options.every(o => Number.isFinite(o.value) && o.value >= 0));
      for (const o of it.mc.options) {
        if (/KRX/.test(o.why)) sawKrxWhy = true;
        if (/ưu tiên lệnh ATO\/ATC/.test(o.why)) sawNoMktWhy = true;
        if (/kề bên|bước giá/.test(o.why)) sawAdjWhy = true;
        if (/cộng dồn|hai phía/.test(o.why)) sawCumWhy = true;
      }
    }
  }
  assert.ok(sawAdjWhy, "expected adjacent price / tick distractor");
  assert.ok(sawCumWhy, "expected cumulative volume distractor");
  assert.ok(sawNoMktWhy || sawKrxWhy, "expected KRX or ignore-ATO/ATC distractor");
});

test("DrillSession draft save/load round-trips full state and safely discards corrupted data", () => {
  I18n.set("vi");
  const { DrillSession, storage } = loadSessionModules();
  const items = DrillSession.pickItems({ subject: "CBTTCK", count: 5, mode: "mcq", rng: makeRng(55) });
  // Answer first 3 items (2 right, 1 wrong), reveal hint on 4th.
  for (let i = 0; i < 3; i++) {
    const it = items[i];
    it.done = true;
    it.chosen = i === 1 ? (it.mc.answer + 1) % 4 : it.mc.answer;
    it.ok = it.chosen === it.mc.answer;
  }
  items[3].revealed = 1;
  const session = {
    v: 1, ts: 1735340000000, subject: "CBTTCK", mode: "mcq",
    blind: true, timed: true, idx: 3, secLeft: 321, elapsedSec: 129, items,
  };
  assert.equal(DrillSession.saveDraft(session), true);
  const loaded = DrillSession.loadDraft();
  assert.ok(loaded);
  assert.equal(loaded.subject, "CBTTCK");
  assert.equal(loaded.mode, "mcq");
  assert.equal(loaded.idx, 3);
  assert.equal(loaded.secLeft, 321);
  assert.equal(loaded.elapsedSec, 129);
  assert.equal(loaded.items.length, 5);
  assert.equal(loaded.items.filter(x => x.done).length, 3);
  assert.equal(loaded.items.filter(x => x.ok).length, 2);
  assert.equal(loaded.items[3].revealed, 1);
  assert.equal(loaded.items.filter(x => x.kind === "match").length, 1);

  // Drop one missing spec before idx → idx shifts down by 1 without throwing.
  const raw = JSON.parse(storage.getItem("web_tool.data-workbench." + DrillSession.DRILL_KEY));
  raw.items[0].specId = "non-existent-spec";
  raw.items[0].kind = "calc";
  const partial = DrillSession.validateDraft(raw);
  assert.ok(partial);
  assert.equal(partial.items.length, 4);
  assert.equal(partial.idx, 2);

  // Completely corrupted JSON / poisoned payloads never throw and return null.
  for (const bad of ["{not-json", "null", "[]", '{"v":99}', '{"v":1,"subject":"FAKE","mode":"mcq","items":[{}]}']) {
    storage.setItem("web_tool.data-workbench." + DrillSession.DRILL_KEY, bad);
    assert.equal(DrillSession.loadDraft(), null, `should discard bad draft: ${bad}`);
  }
  assert.equal(DrillSession.validateDraft({ v: 1, subject: "all", mode: "mcq", items: [{ kind: "match", book: { rows: [] }, ask: "price" }] }), null);
});

test("DrillSession session history caps at 30, filters by subject, and survives bad JSON", () => {
  I18n.set("vi");
  const { DrillSession, storage } = loadSessionModules();
  storage.setItem(DrillSession.SESSIONS_KEY, "{broken");
  assert.equal(DrillSession.loadSessions().length, 0);

  for (let i = 0; i < 35; i++) {
    DrillSession.recordSession({
      ts: 1735300000000 + i * 1000,
      subject: i % 2 === 0 ? "CBTTCK" : "PS",
      n: 10, ok: i % 11, sec: 120 + i, mode: i % 3 === 0 ? "type" : "mcq",
    });
  }
  const all = DrillSession.loadSessions();
  assert.equal(all.length, 30);
  const cb5 = DrillSession.recentSessions("CBTTCK", 5);
  assert.equal(cb5.length, 5);
  assert.ok(cb5.every(s => s.subject === "CBTTCK"));
  assert.ok(cb5[0].ts > cb5[1].ts, "newest session should appear first");
});

test("DrillSession EN strings have no Vietnamese leaks", () => {
  I18n.set("en");
  const { DrillSession } = loadSessionModules();
  const viRe = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  for (const ask of ["price", "volume", "order"]) {
    for (let s = 1; s <= 10; s++) {
      const it = DrillSession.buildMatchItem("mcq", makeRng(s * 31), ask);
      assert.ok(it.mc.options.every(o => !viRe.test(o.why)), `EN leaked in why (${ask}): ${JSON.stringify(it.mc.options)}`);
      assert.ok(!viRe.test(I18n.t(it.target.label)), `EN leaked in target label: ${it.target.label}`);
    }
  }
  I18n.set("vi");
});

test("DrillSession.pickItems takes the longest-unseen specs first and has no list-order bias", () => {
  I18n.set("vi");
  const { DrillSession } = loadSessionModules();
  const pool = Calc.all.filter(s => Calc.inSubject(s, "QLQ"));
  const now = 1798000000000, day = 864e5;
  const old = new Set(pool.slice(-5).map(s => s.id));
  const mast = Object.fromEntries(pool.map(s => [s.id, { ok: 1, fail: 0, ts: now - (old.has(s.id) ? 60 : 1) * day, streak: 0, step: 0, dueAt: null }]));
  const pick = (seed, masteryOf) => DrillSession.pickItems({ subject: "QLQ", count: 5, mode: "type", rng: makeRng(seed), masteryOf, includeMatch: false, now });
  for (let seed = 1; seed <= 20; seed++) {
    assert.ok(pick(seed * 37, id => mast[id]).every(it => old.has(it.specId)), "specs unseen for 60 days must come first, seed=" + seed);
  }

  const half = Math.floor(pool.length / 2), firstHalf = new Set(pool.slice(0, half).map(s => s.id));
  let inFirst = 0, total = 0;
  for (let seed = 1; seed <= 300; seed++) for (const it of pick(seed * 7919, () => null)) { total++; if (firstHalf.has(it.specId)) inFirst++; }
  const share = inFirst / total, fair = half / pool.length;
  assert.ok(Math.abs(share - fair) < 0.05, "first half of the list picked " + share.toFixed(3) + ", fair = " + fair.toFixed(3));
});

test("typed matching answers must hit the exact price and volume", () => {
  I18n.set("vi");
  const { DrillSession, ExamHelper, BookSolve } = loadSessionModules();
  for (const bookMode of ["call", "cont"]) for (const ask of ["price", "volume"]) {
    for (let seed = 1; seed <= 25; seed++) {
      const it = DrillSession.buildMatchItem("type", makeRng(seed * 53), ask, bookMode);
      assert.ok(it);
      const grade = v => ExamHelper.gradeAnswer(Num.fmt(v, 6), { results: [it.target], steps: [] }, 0);
      const step = ask === "price" ? PriceRule.tick(it.target.v * it.book.unit, it.book.exch) / it.book.unit : 100;
      assert.equal(grade(it.target.v).ok, true, `exact ${ask} must pass: ${it.target.v}`);
      assert.equal(grade(it.target.v + step).ok, false, `${ask} one step off must fail: ${it.target.v} + ${step}`);
      const solved = BookSolve.evaluate(it.book).res.results;
      assert.ok(solved.filter(r => r.text == null).every(r => r.exact), "practice mode on the order book must be exact too");
    }
  }
  const near = ExamHelper.gradeAnswer("28,05", { results: [{ label: "Giá khớp", v: 28, d: 4, exact: true }] }, 0);
  assert.match(near.hint, /đúng tuyệt đối/);
});

test("a review session never holds more items than a resumed draft keeps", () => {
  I18n.set("vi");
  const { DrillSession } = loadSessionModules();
  const items = DrillSession.pickReviewItems({ subject: "all", dueIds: Calc.all.slice(0, 80).map(s => s.id), mode: "mcq", rng: makeRng(9) });
  assert.equal(items.length, DrillSession.MAX_ITEMS);
  const raw = JSON.parse(JSON.stringify(DrillSession.serializeDraft({ subject: "all", mode: "mcq", idx: 0, secLeft: 9, items })));
  assert.equal(DrillSession.validateDraft(raw).items.length, items.length);
});

test("tiny metrics need a real answer, while a normal rounding still passes", () => {
  I18n.set("vi");
  const { ExamHelper } = loadSessionModules();
  let checked = 0;
  for (const s of Calc.all) {
    const vals = Calc.defaults(s), res = Calc.run(s, vals);
    res.results.forEach((r, i) => {
      if (r.text != null || Math.abs(r.v) < 1e-9 || (r.d === 0 && Math.abs(r.v) < 10)) return;
      const e = r.pct ? r.v * 100 : r.v, grade = x => ExamHelper.gradeAnswer(Num.fmt(x, 10), res, i, s, vals).ok;
      checked++;
      assert.equal(grade(0), false, s.id + " accepts 0 for " + r.label);
      assert.equal(grade(e * 1.1), false, s.id + " accepts +10% for " + r.label);
      assert.ok(ExamHelper.gradeAnswer(r.pct ? Num.pct(r.v, r.d) : Num.fmt(r.v, r.d), res, i, s, vals).ok, s.id + " rejects its own printed value for " + r.label);
    });
  }
  assert.ok(checked > 400);
  const g = (txt, v, d) => ExamHelper.gradeAnswer(txt, { results: [{ label: "x", v, d }] }, 0);
  assert.equal(g("0,41", 0.4123, 4).ok, true);
  assert.equal(g("0", -0.004, 6).hint.includes("ngược dấu"), false);
});

test("typed matched price in the wrong unit fails with a unit hint", () => {
  I18n.set("vi");
  const { ExamHelper, BookSolve, DrillSession } = loadSessionModules();
  const it = DrillSession.buildMatchItem("type", makeRng(53), "price");
  const drill = v => ExamHelper.gradeAnswer(Num.fmt(v, 6), { results: [it.target] }, 0);
  assert.equal(ExamHelper.answerUnit(it.target), "nghìn đồng");
  assert.equal(drill(it.target.v * 1000).ok, false);
  assert.match(drill(it.target.v * 1000).hint, /nhập theo đồng/);
  const inDong = { ...it.book, unit: 1, ref: it.book.ref * 1000, last: it.book.last * 1000, rows: it.book.rows.map(r => ({ ...r, price: r.price === "" ? "" : r.price * 1000 })) };
  const res = BookSolve.evaluate(inDong).res;
  assert.equal(res.results[0].v, it.target.v * 1000);
  assert.equal(ExamHelper.answerUnit(res.results[0]), "đồng");
  assert.match(ExamHelper.gradeAnswer(Num.fmt(it.target.v, 6), res, 0).hint, /nhập theo nghìn đồng/);
});
