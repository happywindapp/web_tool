// Thử thách ngày (~5 phút): chọn 3 game theo seed ngày+môn, chạy nối tiếp và tổng kết +30 XP.
const GameDailyChallenge = (() => {
  const DEFAULT_SEC = 300;
  const TARGET_GAMES = 3;
  const MIN_GAMES = 2;

  function pickGames(examCode, data, now = Date.now()) {
    const day = GameRewardsProfile.today(now);
    const seed = "daily-" + day + "-" + examCode;
    const rng = GameEngine.createRng(seed);
    const usable = GameRegistry.GAMES.filter(g => !!g.file && GameRegistry.checkGame(g, data).ok);
    const shortPool = rng.shuffle(usable.filter(g => g.daily === true));
    const otherPool = rng.shuffle(usable.filter(g => !g.daily));
    const games = [...shortPool, ...otherPool].slice(0, TARGET_GAMES);
    if (games.length < MIN_GAMES) {
      return { ok: false, reason: "Môn chưa đủ 2 trò chơi khả dụng cho thử thách ngày.", seed, day, games: [] };
    }
    return { ok: true, reason: "", seed, day, games };
  }

  async function ensureLoaded(game) {
    if (GameEngine.get(game.id)) return;
    for (const f of (game.deps || [])) await GameEngine.loadScript("game/" + f);
    await GameEngine.loadScript("game/" + game.file);
  }

  function start(cfg) {
    const { exam, data, root, hud, onExit, onError, availableGames, durationSec = DEFAULT_SEC, now = Date.now() } = cfg;
    const plan = pickGames(exam.code, data, now);
    if (!plan.ok) {
      if (onError) onError(plan.reason);
      return null;
    }

    let left = Math.max(1, Math.floor(durationSec));
    let idx = 0, paused = false, stopped = false, timedOut = false, inResult = false;
    let curSession = null, tick = null;
    const results = [];

    const syncDailyHud = () => {
      if (!hud.daily) return;
      hud.daily.hidden = false;
      hud.daily.textContent = "⚡ Thử thách " + Math.min(idx + 1, plan.games.length) + "/" + plan.games.length + " · " + GameEngine.fmtTime(left);
      hud.daily.classList.toggle("bad", left <= 60);
      hud.daily.classList.toggle("warn", left > 60);
    };

    const clearTimers = () => {
      if (tick) { clearInterval(tick); tick = null; }
      document.removeEventListener("visibilitychange", onVis);
    };

    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearTimers();
      if (curSession) { curSession.stop(); curSession = null; }
      if (hud.daily) hud.daily.hidden = true;
    };

    const finishChallenge = () => {
      clearTimers();
      if (curSession) { curSession.stop(); curSession = null; }
      if (hud.daily) hud.daily.hidden = true;
      const isDone = results.length >= 2 || (timedOut && results.length >= 1);
      const dailyBonus = isDone ? GameRewardsProfile.completeDaily(exam.code) : null;
      GameRewardsView.renderDailySummary(root, {
        exam, results, timedOut, isDone, dailyBonus,
        onExit: () => { stop(); if (onExit) onExit(); }
      });
    };

    const onVis = () => {
      if (stopped) return;
      paused = document.hidden;
    };
    document.addEventListener("visibilitychange", onVis);

    tick = setInterval(() => {
      if (stopped || paused) return;
      left = Math.max(0, left - 1);
      syncDailyHud();
      if (left <= 0) {
        timedOut = true;
        clearTimers();
        if (curSession && !inResult) curSession.finish();
        else finishChallenge();
      }
    }, 1000);

    async function runStep(stepIdx) {
      if (stopped) return;
      idx = stepIdx;
      inResult = false;
      const game = plan.games[idx];
      syncDailyHud();
      try {
        await ensureLoaded(game);
      } catch (err) {
        stop();
        if (onError) onError(err.message || "Không tải được trò chơi thử thách.");
        if (onExit) onExit();
        return;
      }
      if (stopped) return;
      if (hud.title) hud.title.textContent = game.title;
      if (hud.pauseBtn) hud.pauseBtn.textContent = "Tạm dừng";
      const nextObj = { label: "", run: null };
      curSession = GameEngine.start({
        exam, game, data, root, hud,
        opts: { topic: "", timed: false, seed: plan.seed + "-" + (idx + 1) },
        next: nextObj,
        onFinish(summary) {
          inResult = true;
          const reward = GameRewardsProfile.award({ ...summary, availableGames });
          results.push({ game, summary, reward });
          if (!timedOut && idx + 1 < plan.games.length) {
            nextObj.label = "Tiếp: game " + (idx + 2) + "/" + plan.games.length;
            nextObj.run = () => runStep(idx + 1);
          } else {
            nextObj.label = "Xem tổng kết thử thách";
            nextObj.run = () => finishChallenge();
          }
          return reward;
        },
        onExit: () => { stop(); if (onExit) onExit(); }
      });
    }

    syncDailyHud();
    runStep(0);

    return {
      stop,
      togglePause() {
        if (stopped) return false;
        paused = curSession ? curSession.togglePause() : !paused;
        return paused;
      }
    };
  }

  return { DEFAULT_SEC, pickGames, start };
})();
