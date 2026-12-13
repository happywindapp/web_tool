const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function makeStorage(initial = {}, opts = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: k => {
      if (opts.throwGet) throw new Error("blocked");
      return store.has(k) ? store.get(k) : null;
    },
    setItem: (k, v) => {
      if (opts.throwSet) throw new Error("quota");
      store.set(k, String(v));
    },
    removeItem: k => { store.delete(k); },
    _store: store
  };
}

function loadRewardEnv(storageInitial = {}, storageOpts = {}) {
  const localStorage = makeStorage(storageInitial, storageOpts);
  let lastRender = null;
  const fakeDoc = {
    hidden: false,
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  const sandbox = {
    window: {}, localStorage, document: fakeDoc,
    setInterval: () => 1, clearInterval: () => {},
    GameResult: { render: (root, payload) => { lastRender = payload; } },
    Date, Math, Object, Array, Map, Set, Number, String, JSON, Promise, Error
  };
  const load = rel => vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  load("study/lib/study-progress-store.js");
  load("study/game/game-swimlane-actors.js");
  load("study/game/game-registry.js");
  load("study/game/game-rewards-profile.js");
  load("study/game/game-engine.js");
  load("study/game/game-daily-challenge.js");
  const api = vm.runInNewContext("({ GameRegistry, GameRewardsProfile, GameEngine, GameDailyChallenge })", sandbox);
  return { ...api, localStorage, getLastRender: () => lastRender };
}

describe("Study Game Rewards (Phase 09)", () => {
  it("tính XP theo right/total/stars, giảm dần lượt 1..6, pct < 40, trần 120 và total < 3", () => {
    const { GameRewardsProfile: R } = loadRewardEnv();
    assert.deepEqual(R.calcXp({ right: 2, total: 2, pct: 100, stars: 3, playsToday: 1 }).xpGain, 0);
    assert.ok(R.calcXp({ right: 2, total: 2, pct: 100, stars: 3, playsToday: 1 }).reasons.length > 0);

    // 8 đúng, 3 sao, pct 80: 8*5 + 3*5 = 55 XP
    assert.equal(R.calcXp({ right: 8, total: 10, pct: 80, stars: 3, playsToday: 1 }).xpGain, 55);
    assert.equal(R.calcXp({ right: 8, total: 10, pct: 80, stars: 3, playsToday: 2 }).xpGain, 55);
    assert.equal(R.calcXp({ right: 8, total: 10, pct: 80, stars: 3, playsToday: 3 }).xpGain, 27);
    assert.equal(R.calcXp({ right: 8, total: 10, pct: 80, stars: 3, playsToday: 4 }).xpGain, 27);
    assert.equal(R.calcXp({ right: 8, total: 10, pct: 80, stars: 3, playsToday: 5 }).xpGain, 11);
    assert.equal(R.calcXp({ right: 8, total: 10, pct: 80, stars: 3, playsToday: 6 }).xpGain, 11);

    // pct < 40: base * 0.5, không cộng sao
    const low = R.calcXp({ right: 3, total: 10, pct: 30, stars: 2, playsToday: 1 });
    assert.equal(low.xpGain, 7);
    assert.ok(low.reasons.some(s => s.includes("40%")));

    // Trần 120 XP/ván
    const cap = R.calcXp({ right: 30, total: 30, pct: 100, stars: 3, playsToday: 1 });
    assert.equal(cap.xpGain, 120);
    assert.ok(cap.reasons.some(s => s.includes("120")));
  });

  it("tính cấp đúng tại các ngưỡng 99/100/299/300/599/600 XP", () => {
    const { GameRewardsProfile: R } = loadRewardEnv();
    assert.equal(R.levelOf(0).level, 1);
    assert.equal(R.levelOf(99).level, 1);
    assert.equal(R.levelOf(100).level, 2);
    assert.equal(R.levelOf(299).level, 2);
    assert.equal(R.levelOf(300).level, 3);
    assert.equal(R.levelOf(599).level, 3);
    assert.equal(R.levelOf(600).level, 4);
  });

  it("chuỗi ngày theo giờ địa phương: liên tiếp, cách 2 ngày, cùng ngày, 31/12→1/1 và 23:59→00:01", () => {
    const { GameRewardsProfile: R } = loadRewardEnv();
    const base = { examCode: "CBTTCK", gameId: "true-false-sprint", right: 5, wrong: 1, total: 6, pct: 83, score: 50, stars: 2 };

    // 23:59 ngày 31/12/2026 giờ địa phương
    const t1 = new Date(2026, 11, 31, 23, 59, 0).getTime();
    assert.equal(R.today(t1), "2026-12-31");
    let res = R.award(base, t1);
    assert.equal(res.streak.cur, 1);

    // 00:01 ngày 01/01/2027 giờ địa phương (liên tiếp qua năm mới)
    const t2 = new Date(2027, 0, 1, 0, 1, 0).getTime();
    assert.equal(R.today(t2), "2027-01-01");
    res = R.award(base, t2);
    assert.equal(res.streak.cur, 2);

    // Cùng ngày 01/01/2027 ván 2 ⇒ giữ nguyên chuỗi 2
    const t2b = new Date(2027, 0, 1, 18, 0, 0).getTime();
    res = R.award(base, t2b);
    assert.equal(res.streak.cur, 2);

    // Ngày 02/01/2027 ⇒ chuỗi 3 + huy hiệu streak-3
    const t3 = new Date(2027, 0, 2, 9, 0, 0).getTime();
    res = R.award(base, t3);
    assert.equal(res.streak.cur, 3);
    assert.equal(res.streak.best, 3);
    assert.ok(res.newBadges.some(b => b.id === "streak-3"));

    // Cách 2 ngày (04/01/2027) ⇒ reset về 1, giữ best = 3
    const t5 = new Date(2027, 0, 4, 10, 0, 0).getTime();
    res = R.award(base, t5);
    assert.equal(res.streak.cur, 1);
    assert.equal(res.streak.best, 3);

    // Ván 0 câu đúng không tính chuỗi
    const t6 = new Date(2027, 0, 5, 10, 0, 0).getTime();
    res = R.award({ ...base, right: 0, wrong: 5, total: 5, pct: 0, stars: 0 }, t6);
    assert.equal(res.streak.cur, 1);
    assert.equal(res.streak.last, "2027-01-04");
  });

  it("trao đủ 10 huy hiệu đúng 1 lần, thử thách ngày +30 XP 1 lần/ngày và dọn log quá 14 ngày", () => {
    const { GameRewardsProfile: R } = loadRewardEnv();
    const d = day => new Date(2026, 11, day, 10, 0, 0).getTime();

    // first-game + perfect
    const r1 = R.award({ examCode: "CBTTCK", gameId: "true-false-sprint", right: 8, wrong: 0, total: 8, pct: 100, stars: 3 }, d(1));
    assert.ok(r1.newBadges.some(b => b.id === "first-game"));
    assert.ok(r1.newBadges.some(b => b.id === "perfect"));
    const firstTs = R.read().badges["first-game"];

    // Không trao lại first-game / perfect
    const r2 = R.award({ examCode: "CBTTCK", gameId: "true-false-sprint", right: 10, wrong: 0, total: 10, pct: 100, stars: 3 }, d(1));
    assert.equal(r2.newBadges.length, 0);
    assert.equal(R.read().badges["first-game"], firstTs);

    // first-boss & tower-top
    const rb = R.award({ examCode: "CBTTCK", gameId: "weak-topic-boss", right: 5, wrong: 0, total: 5, pct: 100, stars: 3, extra: { win: true } }, d(1));
    assert.ok(rb.newBadges.some(b => b.id === "first-boss"));
    const rt = R.award({ examCode: "CBTTCK", gameId: "knowledge-tower", right: 15, wrong: 0, total: 15, pct: 100, stars: 3, extra: { win: true } }, d(1));
    assert.ok(rt.newBadges.some(b => b.id === "tower-top"));

    // explorer & star-collector
    const recs = {
      g1: { plays: 1, stars: 3 }, g2: { plays: 1, stars: 3 }, g3: { plays: 1, stars: 3 },
      g4: { plays: 1, stars: 3 }, g5: { plays: 1, stars: 3 }
    };
    const re = R.award({
      examCode: "CBTTCK", gameId: "g5", right: 4, wrong: 0, total: 4, pct: 100, stars: 3,
      availableGames: ["g1", "g2", "g3", "g4", "g5"], records: recs
    }, d(1));
    assert.ok(re.newBadges.some(b => b.id === "explorer"));
    assert.ok(re.newBadges.some(b => b.id === "star-collector"));

    // daily-7 và không +30 lần 2 cùng ngày (bất kể môn)
    const d1 = R.completeDaily("CBTTCK", d(1));
    assert.equal(d1.xpGain, 30);
    assert.equal(d1.alreadyDone, false);
    const d1b = R.completeDaily("PS", d(1));
    assert.equal(d1b.xpGain, 0);
    assert.equal(d1b.alreadyDone, true);
    let lastDaily = null;
    for (let i = 2; i <= 7; i++) lastDaily = R.completeDaily("CBTTCK", d(i));
    assert.ok(lastDaily.newBadges.some(b => b.id === "daily-7"));

    // Chuỗi 30 ngày + kiểm dọn log 14 ngày
    let got7 = false, got30 = false;
    for (let i = 2; i <= 30; i++) {
      const rr = R.award({ examCode: "CBTTCK", gameId: "true-false-sprint", right: 3, wrong: 0, total: 3, pct: 100, stars: 3 }, d(i));
      if (rr.newBadges.some(b => b.id === "streak-7")) got7 = true;
      if (rr.newBadges.some(b => b.id === "streak-30")) got30 = true;
    }
    assert.equal(got7, true);
    assert.equal(got30, true);
    assert.equal(Object.keys(R.read().badges).length, 10);

    const p = R.read();
    assert.equal(p.playLog["2026-12-01|CBTTCK|true-false-sprint"], undefined, "playLog > 14 ngày phải bị dọn");
    assert.equal(p.dailyLog["2026-12-01"], undefined, "dailyLog > 14 ngày phải bị dọn");
    assert.ok(p.playLog["2026-12-30|CBTTCK|true-false-sprint"] >= 1);
  });

  it("chịu lỗi JSON hỏng/thiếu field và storage ném lỗi không throw", () => {
    const env1 = loadRewardEnv({ "study.game.profile": "{broken json" });
    const p1 = env1.GameRewardsProfile.read();
    assert.equal(p1.xp, 0);
    assert.equal(p1.streak.cur, 0);

    const env2 = loadRewardEnv({ "study.game.profile": JSON.stringify({ xp: 42 }) });
    const p2 = env2.GameRewardsProfile.read();
    assert.equal(p2.xp, 42);
    assert.deepEqual(p2.stats.games, 0);

    const env3 = loadRewardEnv({}, { throwSet: true });
    const r = env3.GameRewardsProfile.award({ examCode: "CBTTCK", gameId: "term-guess", right: 4, wrong: 0, total: 4, pct: 100, stars: 3 }, new Date(2026, 11, 13, 12, 0).getTime());
    assert.equal(r.saved, false);
    assert.ok(env3.GameRewardsProfile.getStorageError().length > 0);
    assert.equal(env3.GameRewardsProfile.read().xp, r.xpGain, "vẫn giữ tiến độ trong bộ nhớ");
  });

  it("chọn game thử thách ngày: cùng seed cùng bộ, khác ngày khác bộ, môn ít game", () => {
    const { GameDailyChallenge: D } = loadRewardEnv();
    const dataSandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data/CBTTCK-bank.js"), "utf8"), dataSandbox);
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "study/data/CBTTCK-diagram.js"), "utf8"), dataSandbox);
    const raw = dataSandbox.window.STUDY_DATA.CBTTCK;
    const fullData = { bank: raw.bank, diagram: raw.diagram, models: raw.models || [], recognize: raw.recognize || {} };

    const tA = new Date(2026, 11, 13, 8, 0).getTime();
    const tB = new Date(2026, 11, 14, 8, 0).getTime();
    const pA1 = D.pickGames("CBTTCK", fullData, tA);
    const pA2 = D.pickGames("CBTTCK", fullData, tA);
    const pB = D.pickGames("CBTTCK", fullData, tB);
    assert.equal(pA1.ok, true);
    assert.equal(pA1.games.length, 3);
    assert.deepEqual(pA1.games.map(g => g.id), pA2.games.map(g => g.id));
    assert.notDeepEqual(pA1.games.map(g => g.id), pB.games.map(g => g.id));
    assert.ok(pA1.games.every(g => g.daily === true));

    // Môn ít game: chỉ đủ 1 game daily (#5) + 1 game thường (#6) ⇒ vẫn đủ 2 game
    const tinyBank = Array.from({ length: 6 }, (_, i) => ({ topic: "T", q: "Câu " + i, options: ["A", "B"], answer: 0 }));
    const smallData = { bank: tinyBank, diagram: {}, models: [], recognize: {} };
    const pSmall = D.pickGames("TEST", smallData, tA);
    assert.equal(pSmall.ok, true);
    assert.equal(pSmall.games.length, 2);

    // Môn không đủ 2 game ⇒ ok: false + lý do
    const emptyData = { bank: [], diagram: {}, models: [], recognize: {} };
    const pEmpty = D.pickGames("EMPTY", emptyData, tA);
    assert.equal(pEmpty.ok, false);
    assert.ok(pEmpty.reason.length > 5);
  });

  it("GameEngine.start không truyền onFinish vẫn chạy như cũ; finish() gọi lặp chỉ cộng XP 1 lần", () => {
    const { GameEngine, getLastRender } = loadRewardEnv();
    GameEngine.register({
      id: "dummy-test",
      setup(ctx) {
        ctx.correct({ q: "1" }); ctx.correct({ q: "2" }); ctx.correct({ q: "3" });
        return () => {};
      }
    });
    const fakeRoot = { replaceChildren: () => {} };
    const baseCfg = {
      exam: { code: "CBTTCK", slug: "cbttck", wkey: "study.cbttck.wrong" },
      game: { id: "dummy-test", title: "Dummy" },
      data: {}, root: fakeRoot, opts: { seed: "1" }
    };

    const s1 = GameEngine.start(baseCfg);
    s1.finish();
    assert.equal(getLastRender().reward, null);
    assert.equal(getLastRender().right, 3);

    let calls = 0;
    const s2 = GameEngine.start({
      ...baseCfg,
      onFinish(summary) { calls++; return { xpGain: summary.right * 5, level: 1, levelUp: false, newBadges: [], reasons: [] }; }
    });
    s2.finish();
    s2.finish();
    assert.equal(calls, 1, "finish() gọi lặp không được cộng XP 2 lần");
    assert.equal(getLastRender().reward.xpGain, 15);
  });
});
