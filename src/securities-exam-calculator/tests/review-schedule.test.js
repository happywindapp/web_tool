// Unit tests for Phase 09 (ReviewSchedule, legacy key migration, key-name safety, match-call/match-cont review, multi-window merge).
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { loadCalculatorModules, read } = require("./load-calculator-modules.js");

const { Calc, Num, I18n, Fin, Bond, Book, BookKrx, PriceRule } = loadCalculatorModules();

function makeMemoryStorage() {
  const map = new Map();
  return {
    map,
    get length() { return map.size; },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: k => { map.delete(String(k)); },
    clear: () => map.clear(),
  };
}

function loadReviewModules(storage = makeMemoryStorage()) {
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
    read("js/ui/exam-study-features-view.js"),
    "globalThis.M = { ReviewSchedule, DrillSession, StudyTools, ExamHelper, BookSolve, Store };",
  ].join("\n;\n"), ctx);
  return { ...ctx.M, storage };
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const localTs = (y, m, d, hh = 10, mm = 0) => new Date(y, m - 1, d, hh, mm, 0, 0).getTime();

test("ReviewSchedule SRS lifecycle with fake clock: wrong → same-day right ignored → next day → +3d → +7d → done; wrong resets", () => {
  const { ReviewSchedule } = loadReviewModules();
  const d0_10 = localTs(2026, 12, 1, 10, 0);
  const d0_11 = localTs(2026, 12, 1, 11, 0);
  const d0_15 = localTs(2026, 12, 1, 15, 0);
  const d1_09 = localTs(2026, 12, 2, 9, 0);
  const d3_23 = localTs(2026, 12, 4, 23, 59);
  const d4_08 = localTs(2026, 12, 5, 8, 0);
  const d11_23 = localTs(2026, 12, 11, 23, 59);
  const d12_08 = localTs(2026, 12, 12, 8, 0);

  // Never failed + right → not scheduled
  let e = ReviewSchedule.recordResult(null, true, d0_10);
  assert.equal(e.ok, 1);
  assert.equal(e.fail, 0);
  assert.equal(e.dueAt, null);
  assert.equal(ReviewSchedule.isDue(e, d0_10), false);
  assert.equal(ReviewSchedule.isMastered(e, d0_10), true);

  // Fail → enters wrong list, due immediately
  e = ReviewSchedule.recordResult(e, false, d0_10);
  assert.equal(e.fail, 1);
  assert.equal(e.streak, 0);
  assert.equal(e.step, 0);
  assert.equal(e.dueAt, 0);
  assert.equal(ReviewSchedule.isDue(e, d0_10), true);
  assert.equal(ReviewSchedule.isMastered(e, d0_10), false);

  // 1st correct while due → streak 1, due tomorrow midnight
  e = ReviewSchedule.recordResult(e, true, d0_11);
  assert.equal(e.streak, 1);
  assert.equal(e.step, 0);
  assert.equal(e.dueAt, localTs(2026, 12, 2, 0, 0));
  assert.equal(ReviewSchedule.isDue(e, d0_15), false);
  assert.equal(ReviewSchedule.isMastered(e, d0_15), false);

  // Same-day correct again → NOT counted toward streak
  e = ReviewSchedule.recordResult(e, true, d0_15);
  assert.equal(e.ok, 3);
  assert.equal(e.streak, 1);
  assert.equal(e.dueAt, localTs(2026, 12, 2, 0, 0));

  // Next day correct (2nd different day) → exits wrong list, reinforce +3d (Dec 5)
  e = ReviewSchedule.recordResult(e, true, d1_09);
  assert.equal(e.streak, 0);
  assert.equal(e.step, 1);
  assert.equal(e.dueAt, localTs(2026, 12, 5, 0, 0));
  assert.equal(ReviewSchedule.isDue(e, d3_23), false);
  assert.equal(ReviewSchedule.isMastered(e, d3_23), true);
  assert.equal(ReviewSchedule.isDue(e, d4_08), true);

  // +3d correct → reinforce +7d (Dec 12)
  e = ReviewSchedule.recordResult(e, true, d4_08);
  assert.equal(e.step, 2);
  assert.equal(e.dueAt, localTs(2026, 12, 12, 0, 0));
  assert.equal(ReviewSchedule.isDue(e, d11_23), false);
  assert.equal(ReviewSchedule.isDue(e, d12_08), true);

  // Wrong during reinforcement → back to wrong list, due immediately
  const reset = ReviewSchedule.recordResult(e, false, d12_08);
  assert.equal(reset.step, 0);
  assert.equal(reset.streak, 0);
  assert.equal(reset.dueAt, 0);
  assert.equal(ReviewSchedule.isDue(reset, d12_08), true);

  // +7d correct → completed reinforcement, no longer scheduled
  const done = ReviewSchedule.recordResult(e, true, d12_08);
  assert.equal(done.step, 0);
  assert.equal(done.streak, 0);
  assert.equal(done.dueAt, null);
  assert.equal(ReviewSchedule.isDue(done, d12_08), false);
  assert.equal(ReviewSchedule.isMastered(done, d12_08), true);
});

test("Legacy migration: full, missing, broken JSON, idempotent, preserves old keys", () => {
  const { ReviewSchedule, StudyTools, storage } = loadReviewModules();
  const sampleSpec = Calc.all[0].id;
  const secondSpec = Calc.all[1].id;

  // Legacy double-encoded format produced by Store.set(k, JSON.stringify(val))
  const oldMast = {
    [sampleSpec]: { ok: 1, fail: 3, ts: 1700000000000 },
    [secondSpec]: { ok: 4, fail: 2, ts: 1700000001000 },
  };
  const oldFavs = [sampleSpec, "non-existent-spec", secondSpec];
  storage.setItem(ReviewSchedule.OLD_MASTERY_KEY, JSON.stringify(JSON.stringify(oldMast)));
  storage.setItem(ReviewSchedule.OLD_FAVS_KEY, JSON.stringify(JSON.stringify(oldFavs)));

  StudyTools.loadStorage();
  // Old keys MUST NOT be deleted
  assert.ok(storage.getItem(ReviewSchedule.OLD_MASTERY_KEY));
  assert.ok(storage.getItem(ReviewSchedule.OLD_FAVS_KEY));
  // New keys written under study.calc.*
  const migratedMast = JSON.parse(storage.getItem(ReviewSchedule.MASTERY_KEY));
  assert.equal(migratedMast[sampleSpec].dueAt, 0, "fail > ok must be due immediately");
  assert.equal(migratedMast[sampleSpec].fail, 3);
  assert.equal(migratedMast[secondSpec].dueAt, null, "ok >= fail keeps counts only");
  assert.equal(migratedMast[secondSpec].ok, 4);
  const migratedFavs = JSON.parse(storage.getItem(ReviewSchedule.FAVS_KEY));
  assert.equal(JSON.stringify(migratedFavs), JSON.stringify([sampleSpec, secondSpec]));

  // Running loadStorage a second time must not duplicate favs or overwrite new mastery
  StudyTools.recordMastery(secondSpec, true, localTs(2026, 12, 28, 12, 0));
  StudyTools.loadStorage();
  assert.equal(StudyTools.masteryOf(secondSpec).ok, 5);
  assert.equal(JSON.parse(storage.getItem(ReviewSchedule.FAVS_KEY)).length, 2);

  // Missing keys degrade gracefully
  const empty = loadReviewModules();
  empty.StudyTools.loadStorage();
  assert.equal(empty.StudyTools.dueCount("all"), 0);
  assert.equal(empty.StudyTools.favSpecs("all").length, 0);

  // Broken legacy JSON does not throw
  const broken = loadReviewModules();
  broken.storage.setItem(ReviewSchedule.OLD_MASTERY_KEY, "{broken-json");
  broken.storage.setItem(ReviewSchedule.OLD_FAVS_KEY, "{broken-favs");
  broken.StudyTools.loadStorage();
  assert.equal(broken.StudyTools.dueCount("all"), 0);
  assert.equal(broken.StudyTools.favSpecs("all").length, 0);
});

test("Storage key safety: never writes study.calc.(wrong|srs|bookmarks|history)", () => {
  const { StudyTools, DrillSession, storage } = loadReviewModules();
  const forbidden = /^study\.calc\.(wrong|srs|bookmarks|history)$/;
  const specId = Calc.all[0].id;
  StudyTools.loadStorage();
  StudyTools.recordMastery(specId, false);
  StudyTools.toggleFav(specId);
  DrillSession.recordSession({ ts: Date.now(), subject: "CBTTCK", n: 5, ok: 3, sec: 120, mode: "mcq" });
  const keys = [...storage.map.keys()];
  assert.ok(keys.includes("study.calc.mastery"));
  assert.ok(keys.includes("study.calc.favs"));
  assert.ok(keys.includes("study.calc.sessions"));
  assert.ok(keys.every(k => !forbidden.test(k)), `forbidden key found in ${keys.join(", ")}`);
});

test("Multi-window safety: recordMastery re-reads latest localStorage before writing", () => {
  const storage = makeMemoryStorage();
  const tabA = loadReviewModules(storage);
  const tabB = loadReviewModules(storage);
  const idA = Calc.all[0].id;
  const idB = Calc.all[1].id;
  tabA.StudyTools.loadStorage();
  tabB.StudyTools.loadStorage();
  tabA.StudyTools.recordMastery(idA, false, localTs(2026, 12, 28, 9, 0));
  tabB.StudyTools.recordMastery(idB, false, localTs(2026, 12, 28, 9, 1));
  const saved = JSON.parse(storage.getItem("study.calc.mastery"));
  assert.ok(saved[idA], "tabA update must survive tabB write");
  assert.ok(saved[idB], "tabB update must also be saved");
});

test("DrillSession orders due → unseen → remaining and builds review items for match-call and match-cont", () => {
  I18n.set("vi");
  const { DrillSession, StudyTools, BookSolve } = loadReviewModules();
  const now = localTs(2026, 12, 28, 10, 0);
  const cbPool = Calc.all.filter(s => Calc.inSubject(s, "CBTTCK"));
  const dueSpec = cbPool[0].id;
  const seenSpec = cbPool[1].id;
  const mast = {
    [dueSpec]: { ok: 0, fail: 1, ts: now - 1000, streak: 0, step: 0, dueAt: 0 },
    [seenSpec]: { ok: 5, fail: 0, ts: now - 500, streak: 0, step: 0, dueAt: null },
  };
  const items = DrillSession.pickItems({
    subject: "CBTTCK", count: 5, mode: "mcq", rng: makeRng(77),
    masteryOf: id => mast[id] || null, includeMatch: false, now,
  });
  assert.ok(items.some(it => it.specId === dueSpec), "due spec must be picked first");

  // match-call & match-cont in pickReviewItems
  const rev = DrillSession.pickReviewItems({
    subject: "CBTTCK", dueIds: [dueSpec, "match-call", "match-cont"], mode: "mcq", rng: makeRng(88),
  });
  assert.equal(rev.length, 3);
  const contItem = rev.find(x => x.specId === "match-cont");
  assert.ok(contItem, "review session must build match-cont");
  assert.equal(contItem.book.mode, "cont");
  assert.equal(contItem.mc.options.length, 4);
  const ev = BookSolve.evaluate(contItem.book);
  assert.equal(ev.res.errors.length, 0);
  const draft = DrillSession.validateDraft(DrillSession.serializeDraft({
    v: 1, ts: now, subject: "CBTTCK", mode: "mcq", blind: true, timed: false, idx: 0, secLeft: 270, elapsedSec: 0, items: rev,
  }));
  assert.ok(draft && draft.items.some(x => x.specId === "match-cont"));

  // dueCount includes match-call & match-cont for match subjects
  StudyTools.loadStorage();
  StudyTools.recordMastery("match-call", false, now);
  StudyTools.recordMastery("match-cont", false, now);
  assert.ok(StudyTools.dueIds("CBTTCK", now).includes("match-call"));
  assert.ok(StudyTools.dueIds("CBTTCK", now).includes("match-cont"));
  assert.ok(!StudyTools.dueIds("PS", now).includes("match-call"));
});

test("ReviewSchedule EN strings have no Vietnamese leaks", () => {
  I18n.set("en");
  const { ReviewSchedule, DrillSession } = loadReviewModules();
  const viRe = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const now = localTs(2026, 12, 28, 10, 0);
  const samples = [
    { ok: 1, fail: 2, ts: now, streak: 0, step: 0, dueAt: 0 },
    { ok: 2, fail: 1, ts: now, streak: 1, step: 0, dueAt: ReviewSchedule.nextDay(now) },
    { ok: 3, fail: 0, ts: now, streak: 0, step: 0, dueAt: null },
  ];
  for (const e of samples) {
    const tip = ReviewSchedule.tooltipText(e, now, I18n.t);
    assert.ok(!viRe.test(tip), `EN leaked in tooltip: ${tip}`);
  }
  const contItem = DrillSession.buildMatchItem("mcq", makeRng(19), null, "cont");
  assert.ok(contItem);
  assert.ok(!viRe.test(I18n.t(contItem.target.label)));
  assert.ok(contItem.mc.options.every(o => !viRe.test(o.why)));
  I18n.set("vi");
});

test("ReviewSchedule.dueIds lists the oldest attempt first so capped sessions rotate", () => {
  const { ReviewSchedule } = loadReviewModules();
  const due = ts => ({ ok: 0, fail: 1, ts, streak: 0, step: 0, dueAt: 0 });
  const map = { a: due(300), b: due(100), c: due(200), d: { ...due(50), dueAt: null } };
  assert.deepEqual([...ReviewSchedule.dueIds(map, ["a", "b", "c", "d"], 1000)], ["b", "c", "a"]);
});
