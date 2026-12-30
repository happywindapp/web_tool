// Engine dùng chung cho các trò chơi ôn tập: vòng chơi, RNG có seed, điểm/sao, kỷ lục và đồng bộ SR.
const GameEngine = (() => {
  const DEFAULT_STARS = [90, 70, 50];
  const modules = new Map();
  const loadedScripts = new Map();

  function hashSeed(input) {
    const s = String(input ?? "");
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h || 1;
  }

  function createRng(seedInput) {
    const seed = seedInput == null || seedInput === "" ? String(Math.floor(Math.random() * 0xffffffff)) : String(seedInput);
    let a = hashSeed(seed);
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
      seed, next,
      int: (min, max) => min + Math.floor(next() * (max - min + 1)),
      pick: arr => (arr && arr.length ? arr[Math.floor(next() * arr.length)] : undefined),
      shuffle: arr => {
        const out = arr.slice();
        for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
        return out;
      }
    };
  }

  function calcStars(pct, thresholds) {
    const t = Array.isArray(thresholds) && thresholds.length === 3 ? thresholds : DEFAULT_STARS;
    return pct >= t[0] ? 3 : pct >= t[1] ? 2 : pct >= t[2] ? 1 : 0;
  }

  const fmtTime = sec => {
    const s = Math.max(0, Math.floor(sec || 0));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  };

  const gkey = slug => "study." + slug + ".game";

  function readRecords(slug) {
    try {
      const raw = localStorage.getItem(gkey(slug));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  }

  function saveRecord(slug, gameId, { score, stars, now = Date.now() }) {
    const all = readRecords(slug);
    const prev = all[gameId] || {};
    all[gameId] = {
      best: Math.max(Number(prev.best) || 0, Number(score) || 0),
      stars: Math.max(Number(prev.stars) || 0, Number(stars) || 0),
      plays: (Number(prev.plays) || 0) + 1,
      lastAt: now
    };
    try { localStorage.setItem(gkey(slug), JSON.stringify(all)); return all[gameId]; } catch { return null; }
  }

  // Chỉ ghi kho câu sai khi trang đề đã khởi tạo key, tránh mất fallback dựng từ lịch sử.
  function recordWrong(wkey, q, ok, { seen = true } = {}) {
    if (typeof StudyProgress === "undefined" || !q) return { synced: false, needsInit: false };
    if (seen && typeof StudySeen !== "undefined") StudySeen.record([{ k: StudyProgress.qHash(q), ok }]);
    if (StudyProgress.readWrongMap(wkey) === null) return { synced: false, needsInit: true };
    const cleared = StudyProgress.recordAnswer(wkey, q, ok);
    if (typeof StudyCrossSync !== "undefined") StudyCrossSync.propagate(wkey, [{ k: StudyProgress.qHash(q), ok }]);
    return { synced: true, needsInit: false, cleared };
  }

  function register(mod) {
    if (!mod || !mod.id || typeof mod.setup !== "function") throw new Error("Game module không hợp lệ");
    modules.set(mod.id, mod);
  }

  function get(id) { return modules.get(id) || null; }

  function loadScript(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => { loadedScripts.delete(src); reject(new Error("Không tải được " + src)); };
      document.head.append(s);
    });
    loadedScripts.set(src, p);
    return p;
  }

  function start(cfg) {
    const { exam, game, data, root, hud = {}, opts = {}, onExit, onSwitch, onFinish, next } = cfg;
    const mod = get(game.id);
    if (!mod) throw new Error("Chưa đăng ký game: " + game.id);
    let right = 0, wrong = 0, score = 0, elapsed = 0, paused = false, done = false, hinted = false;
    const wrongs = [];
    const rng = createRng(opts.seed);
    const links = {
      browse: p => {
        const parts = ["browse"];
        if (p && p.topic) parts.push("topic=" + encodeURIComponent(p.topic));
        if (p && p.q) parts.push("q=" + encodeURIComponent(p.q));
        return exam.code + ".html#" + parts.join("&");
      },
      flowchart: topic => exam.code + "-flowchart.html" + (topic ? "#topic=" + encodeURIComponent(topic) : "")
    };
    const syncHud = () => {
      if (hud.score) hud.score.textContent = "Điểm: " + score;
      if (hud.progress) hud.progress.textContent = "Đúng " + right + " · Sai " + wrong;
      if (hud.timer) hud.timer.textContent = opts.timed ? fmtTime(elapsed) : "Thong thả · " + fmtTime(elapsed);
    };
    const tick = setInterval(() => { if (!paused && !done) { elapsed++; syncHud(); } }, 1000);
    const onVis = () => {
      if (done) return;
      paused = document.hidden;
      if (hud.pauseBtn) hud.pauseBtn.textContent = paused ? "Tiếp tục" : "Tạm dừng";
    };
    document.addEventListener("visibilitychange", onVis);
    let cleanup = null;
    const stop = () => {
      done = true;
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
      if (typeof cleanup === "function") { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
    };
    const ctx = {
      exam: { code: exam.code, slug: exam.slug, wkey: exam.wkey },
      data, root, opts: { topic: opts.topic || "", timed: !!opts.timed, seed: rng.seed },
      links, rng,
      correct(item) {
        if (done) return;
        right++;
        score += Number(item?.points ?? 10);
        syncHud();
      },
      wrong(item, detail) {
        if (done) return;
        wrong++;
        wrongs.push({
          title: typeof item === "string" ? item : (item?.q || item?.title || ""),
          answer: detail?.answer || item?.answer || "",
          explain: detail?.explain || item?.explain || "",
          topic: detail?.topic || item?.topic || "",
          q: detail?.q || (typeof StudyProgress !== "undefined" && item?.q ? StudyProgress.qHash(item) : "")
        });
        syncHud();
      },
      // seen: false cho game chỉ báo khi sai, nếu không kho câu đã gặp sẽ lệch về phía sai.
      record(q, ok, how) {
        const r = recordWrong(exam.wkey, q, ok, how);
        if (r.needsInit && !hinted && hud.notice) {
          hinted = true;
          hud.notice.textContent = "Mở trang đề 1 lần để đồng bộ câu sai.";
          hud.notice.hidden = false;
        }
        return r;
      },
      finish(extra) {
        if (done) return;
        stop();
        const total = right + wrong;
        const pct = total ? Math.round((right / total) * 100) : 0;
        const finalScore = typeof extra?.score === "number" ? extra.score : score;
        const stars = typeof extra?.stars === "number" ? extra.stars : calcStars(pct, extra?.starThresholds);
        saveRecord(exam.slug, game.id, { score: finalScore, stars });
        if (total >= 1 && typeof StudyActivity !== "undefined") {
          StudyActivity.record({ ts: Date.now(), attempts: 0, answered: Math.min(50, total), games: 1 });
        }
        const reward = typeof onFinish === "function"
          ? onFinish({ examCode: exam.code, gameId: game.id, right, wrong, total, pct, score: finalScore, stars, elapsed, extra: extra || {} })
          : null;
        GameResult.render(root, {
          title: game.title, score: finalScore, pct, right, total, timeText: fmtTime(elapsed),
          stars, wrongs, links, reward, next, onAgain: () => start(cfg), onSwitch, onExit
        });
      }
    };
    root.replaceChildren();
    if (hud.notice) { hud.notice.hidden = true; hud.notice.textContent = ""; }
    syncHud();
    cleanup = mod.setup(ctx);
    return {
      stop,
      finish: extra => ctx.finish(extra),
      togglePause() {
        if (done) return false;
        paused = !paused;
        if (hud.pauseBtn) hud.pauseBtn.textContent = paused ? "Tiếp tục" : "Tạm dừng";
        return paused;
      }
    };
  }

  return { createRng, calcStars, fmtTime, readRecords, saveRecord, recordWrong, register, get, loadScript, start };
})();
