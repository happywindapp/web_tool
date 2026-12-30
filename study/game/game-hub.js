// Điều phối màn chọn môn, hub game và chạy game cho study/game.html.
const GameHub = (() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  let curExam = null, curData = null, curTopic = "", session = null, dailyCtrl = null, timed = false, warnedStorage = false;
  const TOPIC_GAMES = new Set(["true-false-sprint", "weak-topic-boss", "knowledge-tower", "quick-calc", "matrix-grid", "number-flip-match", "term-guess"]);
  const params = () => new URLSearchParams(location.search);
  const hudRefs = () => ({ score: $("hud-score"), progress: $("hud-progress"), timer: $("hud-timer"), pauseBtn: $("hud-pause"), notice: $("sync-notice"), daily: $("hud-daily") });
  const playableIds = d => GameRegistry.GAMES.filter(g => !!g.file && GameRegistry.checkGame(g, d).ok).map(g => g.id);

  function appendRewardStrip(wrap) {
    if (typeof GameRewardsProfile === "undefined" || typeof GameRewardsView === "undefined") return;
    const err = !warnedStorage ? GameRewardsProfile.getStorageError() : "";
    if (err) warnedStorage = true;
    wrap.append(GameRewardsView.renderHubStrip(GameRewardsProfile.read(), { storageErr: err }));
  }

  function setUrl(examCode, gameId, topic) {
    const q = new URLSearchParams();
    if (examCode) q.set("exam", examCode);
    if (gameId) q.set("g", gameId);
    if (topic) q.set("topic", topic);
    const seed = params().get("seed");
    if (seed) q.set("seed", seed);
    const qs = q.toString();
    try { history.replaceState(null, "", qs ? "?" + qs : location.pathname); } catch { /* file:// */ }
  }

  function showErr(msg) { const box = $("err-box"); box.textContent = msg; box.hidden = !msg; }

  function stopSession() {
    if (dailyCtrl) { dailyCtrl.stop(); dailyCtrl = null; }
    if (session) { session.stop(); session = null; }
    $("game-hud").hidden = $("game-stage").hidden = true;
  }

  function renderExamPicker() {
    stopSession();
    curExam = null; curData = null; setUrl("", "", "");
    $("page-title").textContent = "Trò chơi ôn tập · Chọn môn";
    $("back-exam").hidden = $("back-fc").hidden = true;
    const wrap = $("hub-view");
    wrap.hidden = false; wrap.replaceChildren(); showErr("");
    appendRewardStrip(wrap);
    const head = el("div", "sec-head");
    head.append(el("h2", null, "Chọn môn học để chơi"));
    wrap.append(head);
    const grid = el("div", "exam-grid");
    for (const raw of GameRegistry.EXAMS) {
      const m = GameRegistry.examMeta(raw.code);
      const recs = Object.values(GameEngine.readRecords(m.slug));
      const stars = recs.reduce((s, r) => s + (Number(r.stars) || 0), 0);
      const plays = recs.reduce((s, r) => s + (Number(r.plays) || 0), 0);
      const a = el("a", "card exam-card");
      a.href = "game.html?exam=" + encodeURIComponent(m.code);
      const top = el("div", "ec-top");
      top.append(el("span", "code-pill", m.code));
      if (m.twoPart) top.append(el("span", "chip", "2 phần"));
      a.append(top, el("h3", null, m.title), el("p", "muted ec-stat", plays ? ("Đã chơi " + plays + " lượt · " + stars + " ★") : "Chưa có lượt chơi"));
      grid.append(a);
    }
    wrap.append(grid);
  }

  async function loadExamData(code) {
    const loaded = (window.STUDY_DATA && window.STUDY_DATA[code]) || {}, jobs = [];
    if (!Array.isArray(loaded.bank)) jobs.push(GameEngine.loadScript("data/" + code + "-bank.js").catch(() => "data/" + code + "-bank.js"));
    if (!loaded.diagram) jobs.push(GameEngine.loadScript("data/" + code + "-diagram.js").catch(() => "data/" + code + "-diagram.js"));
    const failed = (await Promise.all(jobs)).filter(Boolean);
    const d = (window.STUDY_DATA && window.STUDY_DATA[code]) || {};
    return { failed, data: { bank: d.bank || [], diagram: d.diagram || {}, models: d.models || [], recognize: d.recognize || {} } };
  }

  function renderHub(exam, data) {
    stopSession();
    const topics = new Map();
    for (const q of (data.bank || [])) if (q && q.topic) topics.set(q.topic, (topics.get(q.topic) || 0) + 1);
    const urlTopic = params().get("topic") || "";
    curTopic = topics.has(urlTopic) ? urlTopic : (topics.has(curTopic) ? curTopic : "");
    setUrl(exam.code, "", curTopic);
    $("page-title").textContent = "Trò chơi ôn tập · " + exam.code;
    $("back-exam").href = exam.code + ".html";
    $("back-exam").textContent = "← Thi thử " + exam.code;
    $("back-fc").href = exam.code + "-flowchart.html";
    $("back-exam").hidden = $("back-fc").hidden = false;
    const wrap = $("hub-view");
    wrap.hidden = false; wrap.replaceChildren();
    appendRewardStrip(wrap);
    const head = el("div", "sec-head"), left = el("div");
    left.append(el("h2", null, exam.title), el("p", "muted", "Ngân hàng " + data.bank.length + " câu · Chọn trò chơi để luyện nhanh"));
    const changeBtn = el("button", "sm", "Đổi môn");
    changeBtn.type = "button"; changeBtn.onclick = renderExamPicker;
    head.append(left, changeBtn);
    wrap.append(head);
    if (topics.size > 1) {
      const tbar = el("div", "hub-topic-bar");
      const lbl = el("label", null, "Lọc theo chủ đề: ");
      lbl.htmlFor = "hub-topic";
      const sel = el("select"); sel.id = "hub-topic";
      sel.append(new Option("Tất cả chủ đề (" + data.bank.length + " câu)", ""));
      for (const [t, n] of topics) sel.append(new Option(t + " (" + n + " câu)", t));
      sel.value = curTopic;
      sel.onchange = () => { curTopic = sel.value; renderHub(exam, data); };
      tbar.append(lbl, sel);
      wrap.append(tbar);
    }
    if (typeof GameDailyChallenge !== "undefined") {
      wrap.append(GameRewardsView.renderDailyBar(GameDailyChallenge.pickGames(exam.code, data), GameRewardsProfile.isDailyDone(), () => startDaily()));
    }
    const recs = GameEngine.readRecords(exam.slug), grid = el("div", "game-grid");
    for (const g of GameRegistry.GAMES) {
      const check = GameRegistry.checkGame(g, data), rec = recs[g.id], playable = check.ok && !!g.file;
      const card = el("article", "card game-card" + (playable ? "" : " is-disabled"));
      card.dataset.game = g.id;
      const top = el("div", "gc-top");
      top.append(el("span", "code-pill", "#" + g.no), el("span", "chip", g.source));
      if (curTopic && playable) top.append(el("span", "chip" + (TOPIC_GAMES.has(g.id) ? " ok" : ""), TOPIC_GAMES.has(g.id) ? "Theo chủ đề" : "Cả môn"));
      if (!check.ok) top.append(el("span", "chip bad", "Thiếu dữ liệu"));
      else if (!g.file) top.append(el("span", "chip warn", "Sắp có"));
      else if (rec) top.append(el("span", "chip ok", "★".repeat(rec.stars || 0) + " · " + rec.best));
      card.append(top, el("h3", null, g.title), el("p", "muted gc-desc", g.desc));
      if (!check.ok) card.append(el("p", "gc-reason", check.reason));
      else if (!g.file) card.append(el("p", "gc-reason", "Sắp ra mắt (Phase " + g.phase + ")."));
      else {
        const btn = el("button", "main sm", rec ? "Chơi lại" : "Chơi ngay");
        btn.type = "button"; btn.onclick = () => launchGame(g);
        card.append(btn);
      }
      grid.append(card);
    }
    wrap.append(grid);
  }

  async function launchGame(game) {
    if (!curExam || !curData) return;
    const check = GameRegistry.checkGame(game, curData);
    if (!check.ok) { showErr("Không thể mở " + game.title + ": " + check.reason); return; }
    if (!GameEngine.get(game.id)) {
      if (!game.file) { showErr(game.title + " đang trong giai đoạn sắp có."); return; }
      try {
        for (const f of (game.deps || [])) await GameEngine.loadScript("game/" + f);
        await GameEngine.loadScript("game/" + game.file);
      } catch (err) { showErr(err.message); return; }
    }
    showErr("");
    setUrl(curExam.code, game.id, curTopic);
    $("hub-view").hidden = true; $("game-hud").hidden = $("game-stage").hidden = false;
    $("hud-title").textContent = game.title; $("hud-pause").textContent = "Tạm dừng";
    session = GameEngine.start({
      exam: curExam, game, data: curData, root: $("game-stage"), hud: hudRefs(),
      opts: { topic: curTopic, timed, seed: params().get("seed") || "" },
      onFinish: s => typeof GameRewardsProfile !== "undefined" ? GameRewardsProfile.award({ ...s, availableGames: playableIds(curData) }) : null,
      onSwitch: () => renderHub(curExam, curData), onExit: () => renderHub(curExam, curData)
    });
  }

  function startDaily(extraCfg) {
    if (!curExam || !curData || typeof GameDailyChallenge === "undefined") return;
    stopSession(); showErr("");
    $("hub-view").hidden = true; $("game-hud").hidden = $("game-stage").hidden = false;
    dailyCtrl = GameDailyChallenge.start({
      exam: curExam, data: curData, root: $("game-stage"), hud: hudRefs(),
      availableGames: playableIds(curData), onError: showErr,
      onExit: () => renderHub(curExam, curData), ...(extraCfg || {})
    });
  }

  async function openExam(code, gameId) {
    const meta = GameRegistry.examMeta(code);
    if (!meta) { renderExamPicker(); showErr("Không tìm thấy mã môn: " + code); return; }
    curExam = meta;
    $("hub-view").hidden = false;
    $("hub-view").replaceChildren(el("p", "muted", "Đang tải dữ liệu môn " + meta.code + "…"));
    const { failed, data } = await loadExamData(meta.code);
    curData = data;
    showErr(failed.length ? ("Không tải được file dữ liệu: " + failed.join(", ") + ". Một số trò chơi có thể không khả dụng.") : "");
    renderHub(meta, data);
    if (gameId) {
      const g = GameRegistry.gameById(gameId);
      if (g) await launchGame(g); else showErr("Không tìm thấy trò chơi: " + gameId);
    }
  }

  function initTheme() {
    if (typeof StudyTheme !== "undefined") { StudyTheme.init("btn-theme", "study.game.theme"); return; }
    const key = "study.game.theme", apply = v => { if (v) document.documentElement.dataset.theme = v; };
    try { apply(localStorage.getItem(key)); } catch { /* ignore */ }
    $("btn-theme").onclick = () => {
      const dark = document.documentElement.dataset.theme === "dark" ||
        (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
      const next = dark ? "light" : "dark";
      apply(next); try { localStorage.setItem(key, next); } catch { /* ignore */ }
    };
  }

  function init() {
    initTheme();
    $("btn-mode").onclick = () => {
      timed = !timed;
      $("btn-mode").textContent = timed ? "⏱ Tính giờ" : "☕ Thong thả";
      $("btn-mode").setAttribute("aria-pressed", String(timed));
    };
    $("hud-pause").onclick = () => { if (dailyCtrl) dailyCtrl.togglePause(); else if (session) session.togglePause(); };
    $("hud-exit").onclick = () => { if (curExam && curData) renderHub(curExam, curData); };
    const p = params();
    if (p.get("exam")) openExam(p.get("exam"), p.get("g") || ""); else renderExamPicker();
  }

  document.addEventListener("DOMContentLoaded", init);
  return { openExam, launchGame, startDaily, renderExamPicker };
})();
