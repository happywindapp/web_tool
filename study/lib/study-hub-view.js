// Dashboard tổng quan, gợi ý hôm nay, mục tiêu thi, nhắc sao lưu (trang Ôn tập).
const StudyHubView = (() => {
  const S = StudyHubStats;
  const GOAL_KEY = "study.hub.goal", BACKUP_KEY = "study.hub.lastBackup", SNOOZE_KEY = "study.hub.backupSnooze", REVIEW_LOG_KEY = "study.hub.reviewLog";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const rd = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const fmtDate = s => s.split("-").reverse().join("/");
  let live, goalForm, goalInputs, goalOut, paths = [], onExport = () => {}, lastItems = [], rerender = () => {};

  const field = (label, input) => { const l = el("label", "goal-field"); l.append(el("span", "", label), input); return l; };

  function buildGoalForm() {
    const details = el("details", "goal"), sum = el("summary", "", "🎯 Mục tiêu thi & kế hoạch");
    const path = el("select"), date = el("input"), target = el("input"), daily = el("input");
    path.append(new Option("Tất cả các môn", "all"), ...paths.map(p => new Option(p.label, p.id)));
    date.type = "date"; target.type = "number"; daily.type = "number";
    Object.assign(target, { min: S.PASS, max: 10, step: 0.5 }); Object.assign(daily, { min: 0, max: 500, step: 5, placeholder: "tự gợi ý" });
    const g = S.validGoal(rd(GOAL_KEY)) || { path: "all", date: "", target: S.PASS, daily: 0 };
    goalInputs = { path, date, target, daily };
    syncGoalInputs(g);
    const save = () => {
      wr(GOAL_KEY, S.validGoal({ path: path.value, date: date.value, target: target.value, daily: daily.value }));
      rerender();
    };
    [path, date, target, daily].forEach(i => i.addEventListener("change", save));
    const row = el("div", "goal-row");
    row.append(field("Lộ trình", path), field("Ngày thi", date), field("Điểm mục tiêu (≥5)", target), field("Câu mỗi ngày", daily));
    goalOut = el("div", "goal-out");
    details.append(sum, row, goalOut);
    return details;
  }

  function syncGoalInputs(g) {
    if (!goalInputs) return;
    const set = (inp, val) => { if (document.activeElement !== inp) inp.value = val; };
    set(goalInputs.path, [...goalInputs.path.options].some(o => o.value === g.path) ? g.path : "all");
    set(goalInputs.date, g.date);
    set(goalInputs.target, String(g.target));
    set(goalInputs.daily, g.daily ? String(g.daily) : "");
  }

  function mount(root, opts) {
    paths = opts.paths; onExport = opts.onExport; rerender = opts.onChange;
    live = el("div", "dash-live");
    goalForm = buildGoalForm();
    root.replaceChildren(live, goalForm);
  }

  const tile = (icon, label, value, sub) => {
    const t = el("div", "tile");
    t.append(el("div", "tile-ico", icon), el("div", "tile-val", value), el("div", "tile-lbl", label));
    if (sub) t.append(el("div", "tile-sub", sub));
    return t;
  };

  function renderBackup(items, now) {
    const hasData = items.some(s => s.attempts > 0 || s.wrong.n > 0 || s.hasExam);
    if (!S.backupDue({ last: rd(BACKUP_KEY), snooze: rd(SNOOZE_KEY), hasData, now })) return null;
    const last = Number(rd(BACKUP_KEY)) || 0;
    const box = el("div", "dash-banner"), btnNow = el("button", "btn main sm", "⬇ Sao lưu ngay"), btnLater = el("button", "btn sm", "Nhắc lại sau 3 ngày");
    btnNow.type = btnLater.type = "button";
    btnNow.onclick = onExport;
    btnLater.onclick = () => { wr(SNOOZE_KEY, now + 3 * S.DAY); rerender(); };
    box.append(el("span", "", last ? `Đã ${Math.floor((now - last) / S.DAY)} ngày chưa sao lưu tiến độ — dữ liệu chỉ nằm trong trình duyệt, xóa cache là mất.` : "Tiến độ chưa từng được sao lưu — dữ liệu chỉ nằm trong trình duyệt, xóa cache là mất."), btnNow, btnLater);
    return box;
  }

  function renderChart(byDay, now) {
    const days = S.lastDays(byDay, 14, now), max = Math.max(1, ...days.map(d => d.answered));
    const chart = el("div", "chart");
    for (const d of days) {
      const col = el("div", "chart-col");
      const scoreTag = el("span", "chart-sc" + (d.avgScore == null ? "" : d.avgScore >= S.PASS ? " is-pass" : " is-fail"), d.avgScore == null ? "" : String(d.avgScore));
      const bar = el("div", "chart-bar" + (d.attempts ? (d.avgScore == null ? "" : d.avgScore >= S.PASS ? " is-pass" : " is-fail") : " is-empty"));
      bar.style.height = `${d.answered ? Math.max(8, Math.round(d.answered / max * 100)) : 2}%`;
      col.title = `${fmtDate(d.key)}: ${d.answered} câu · ${d.attempts} lượt` + (d.avgScore != null ? ` · Điểm TB ${d.avgScore}` : "");
      col.append(scoreTag, bar, el("span", "chart-day", String(d.day)));
      chart.append(col);
    }
    return chart;
  }

  function countCalcDue(now) {
    try {
      const m = JSON.parse(localStorage.getItem("study.calc.mastery"));
      if (!m || typeof m !== "object" || Array.isArray(m)) return 0;
      return Object.values(m).filter(v => v && typeof v.dueAt === "number" && Number.isFinite(v.dueAt) && v.dueAt <= now).length;
    } catch { return 0; }
  }

  function renderSuggest(items, scope, goal, now) {
    const list = S.suggest(items, { target: goal.target, now, codes: scope.map(s => s.code) });
    const box = el("div", "suggest");
    box.append(el("h3", "", "👉 Học gì hôm nay?"));
    if (!list.length) box.append(el("p", "dash-muted", "Chưa có gợi ý — chọn một môn bên dưới để bắt đầu."));
    else {
      const [first, ...rest] = list, a = el("a", "btn main suggest-main", first.title);
      a.href = first.href;
      box.append(a, el("div", "dash-muted", first.note));
      if (rest.length) {
        const more = el("div", "suggest-more");
        rest.slice(0, 3).forEach(o => { const l = el("a", "btn sm", o.title); l.href = o.href; l.title = o.note; more.append(l); });
        box.append(more);
      }
    }
    const calcDue = countCalcDue(now);
    if (calcDue > 0) {
      const row = el("div", "suggest-more");
      const link = el("a", "btn sm", `🧮 Bài tập: ${calcDue} dạng đến hạn ôn`);
      link.href = "tools/securities-exam-calculator.html?review=1&subject=all";
      row.append(link);
      box.append(row);
    }
    return box;
  }

  function renderGoalInfo(goal, scope, act, now) {
    goalOut.replaceChildren();
    const info = S.goalInfo(goal, scope, act.byDay[S.dayKey(now)]?.answered || 0, now);
    const line = (t, cls) => goalOut.append(el("p", cls || "dash-muted", t));
    if (goal.date) line(info.daysLeft >= 0 ? `Còn ${info.daysLeft} ngày đến kỳ thi (${fmtDate(goal.date)}).` : `Ngày thi ${fmtDate(goal.date)} đã qua — hãy chọn ngày mới.`, info.daysLeft >= 0 && info.daysLeft <= 7 ? "dash-warn" : "dash-muted");
    else line("Chọn ngày thi để có đếm ngược và gợi ý số câu mỗi ngày.");
    const pct = info.daily ? Math.min(100, Math.round(info.todayAnswered / info.daily * 100)) : 0;
    line(`Hôm nay: ${info.todayAnswered}/${info.daily} câu` + (goal.daily ? "" : " (gợi ý: mỗi môn chưa đạt ≈ 1 đề 50 câu chia đều số ngày còn lại)"));
    const bar = el("div", "bar"), fill = el("div", "bar-fill");
    fill.style.width = `${pct}%`; bar.append(fill); goalOut.append(bar);
    if (info.unmet.length) line(`Chưa đạt mục tiêu ${goal.target} (${info.unmet.length}/${scope.length} môn): ${info.unmet.map(s => s.code).join(", ")}`);
    else if (scope.length) line("🎉 Mọi môn trong lộ trình đã đạt mục tiêu.", "dash-ok");
    if (info.belowPass.length) line(`⚠ Dưới ngưỡng đậu ${S.PASS}: ${info.belowPass.map(s => `${s.code} (${s.avg3})`).join(", ")}`, "dash-warn");
  }

  function render(items, now = Date.now()) {
    lastItems = items;
    const goal = S.validGoal(rd(GOAL_KEY)) || { path: "all", date: "", target: S.PASS, daily: 0 };
    syncGoalInputs(goal);
    const path = paths.find(p => p.id === goal.path);
    const scope = path ? items.filter(s => path.codes.includes(s.code)) : items;
    const histories = items.map(s => s.hist), games = typeof GameRewardsProfile === "undefined" ? {} : StudyActivity.gameDays(GameRewardsProfile.read());
    const act = StudyActivity.toActivity(StudyActivity.sync(S.activity(histories, rd(REVIEW_LOG_KEY)).byDay, games)), st = S.streak(act.byDay, now), avg = S.recentAvg(histories);
    const due = S.dueTotal(items), marks = typeof StudyBookmarks !== "undefined" && typeof StudyBookmarks.countAll === "function" ? StudyBookmarks.countAll() : items.reduce((n, s) => n + s.bookmarks, 0);
    const started = items.filter(s => s.attempts > 0).sort((a, b) => a.avg3 - b.avg3), weakest = started[0];
    const tiles = el("div", "tiles");
    tiles.append(
      tile("🔥", "Chuỗi ngày học", `${st.days} ngày`, st.activeToday ? "Hôm nay đã học" : st.days ? "Học hôm nay để giữ chuỗi" : "Bắt đầu chuỗi mới"),
      tile("📝", "Câu đã làm", String(act.total.answered), `${act.total.attempts} lượt (mọi chế độ)`),
      tile("🎯", "Điểm TB 5 lần thi gần nhất", avg == null ? "—" : String(avg), avg == null ? "Chưa có lần thi" : avg >= S.PASS ? "Trên ngưỡng đậu" : "Dưới ngưỡng đậu"),
      tile("⚠", "Môn yếu nhất", weakest ? weakest.code : "—", weakest ? `Điểm TB ${weakest.avg3}` : "Chưa có điểm")
    );
    const links = el("div", "dash-links");
    const aDue = el("a", "btn" + (due ? " warn" : ""), `🔁 Ôn câu sai toàn bộ (${due} đến hạn)`), aMark = el("a", "btn", `★ Câu đã đánh dấu (${marks})`), aFc = el("a", "btn", "🃏 Flashcard & Anki");
    aDue.href = "study/review.html?mode=wrong"; aMark.href = "study/review.html?mode=bookmark"; aFc.href = "study/flashcard.html";
    links.append(aDue, aMark, aFc);
    const grid = el("div", "dash-grid");
    grid.append(renderSuggest(items, scope, goal, now), tiles);
    const chartBox = el("div", "chart-box");
    chartBox.append(el("div", "dash-muted", "14 ngày gần nhất — số câu đã làm & điểm TB mỗi ngày"), renderChart(act.byDay, now));
    const banner = renderBackup(items, now);
    live.replaceChildren(...[banner, grid, StudyHubWeakTopics.panel(scope), links, chartBox].filter(Boolean));
    renderGoalInfo(goal, scope, act, now);
    return goal.target;
  }

  const markBackedUp = () => wr(BACKUP_KEY, Date.now());
  return { mount, render, markBackedUp, rerender: () => render(lastItems) };
})();
