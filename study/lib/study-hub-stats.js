// Thống kê thuần (không DOM, không storage) cho trang Ôn tập: hoạt động, chuỗi ngày, gợi ý, mục tiêu, nhắc sao lưu.
const StudyHubStats = (() => {
  const PASS = 5, DAY = 86400000, BACKUP_EVERY_DAYS = 7;
  const pad = n => String(n).padStart(2, "0");
  const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const midnight = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const recTs = r => (r && (r.endedAt || r.startAt)) || 0;
  const isExamRec = r => Boolean(r) && r.mode !== "drill" && r.mode !== "practice" && r.mode !== "custom";
  const round1 = n => Math.round(n * 10) / 10;

  function scoreOf(rec) {
    if (!rec || typeof rec !== "object") return null;
    if (Array.isArray(rec.qs) && rec.qs.length > 0 && Array.isArray(rec.answers)) {
      let ok = 0;
      for (let i = 0; i < rec.qs.length; i++) if (rec.qs[i] && rec.answers[i] === rec.qs[i].answer) ok++;
      return round1((ok / rec.qs.length) * 10);
    }
    return typeof rec.score === "number" && Number.isFinite(rec.score) ? round1(rec.score) : null;
  }

  // history mới nhất ở đầu mảng; avg3 = điểm TB tối đa 3 lần thi gần nhất.
  function summarizeHistory(arr) {
    const scores = arr.filter(isExamRec).map(scoreOf).filter(s => s !== null);
    if (!scores.length) return null;
    const recent = scores.slice(0, 3);
    return { count: scores.length, best: Math.max(...scores), latest: scores[0], avg3: round1(recent.reduce((a, b) => a + b, 0) / recent.length) };
  }

  // wrongMap = danh sách câu sai của môn; inBank loại câu đã sửa hoặc gỡ khỏi ngân hàng đề (phiên ôn không hỏi được).
  function countWrong(wrongMap, now = Date.now(), inBank = () => true) {
    const list = Object.entries(wrongMap || {}).filter(([k, v]) => v && typeof v === "object" && Number(v.miss) > 0 && inBank(k));
    const dueKeys = list.filter(([, v]) => (v.dueAt || 0) <= now).map(([k]) => k);
    return { n: list.length, due: dueKeys.length, dueKeys };
  }

  function activity(histories, reviewLog) {
    const byDay = {}, total = { attempts: 0, answered: 0 };
    const slot = k => byDay[k] || (byDay[k] = { attempts: 0, answered: 0, scoreSum: 0, scoreCount: 0 });
    for (const arr of histories) for (const r of arr) {
      const ts = recTs(r);
      if (!ts) continue;
      const answered = Array.isArray(r.answers) ? r.answers.filter(a => a != null).length : 0;
      const d = slot(dayKey(ts));
      d.attempts++; d.answered += answered; total.attempts++; total.answered += answered;
      const sc = isExamRec(r) ? scoreOf(r) : null;
      if (sc !== null) { d.scoreSum += sc; d.scoreCount++; }
    }
    if (reviewLog && typeof reviewLog === "object" && !Array.isArray(reviewLog)) {
      for (const [k, v] of Object.entries(reviewLog)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object") continue;
        const att = Math.max(0, Number(v.attempts) || 0), ans = Math.max(0, Number(v.answered) || 0);
        if (!att && !ans) continue;
        const d = slot(k);
        d.attempts += att; d.answered += ans; total.attempts += att; total.answered += ans;
      }
    }
    return { byDay, total };
  }

  function streak(byDay, now) {
    const d = new Date(now); d.setHours(12, 0, 0, 0);
    const activeToday = Boolean(byDay[dayKey(now)]);
    if (!activeToday) d.setDate(d.getDate() - 1);
    let days = 0;
    while (byDay[dayKey(d)]) { days++; d.setDate(d.getDate() - 1); }
    return { days, activeToday };
  }

  function lastDays(byDay, n, now) {
    const out = [], d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (n - 1));
    for (let i = 0; i < n; i++, d.setDate(d.getDate() + 1)) {
      const v = byDay[dayKey(d)] || { attempts: 0, answered: 0, scoreSum: 0, scoreCount: 0 };
      const avgScore = v.scoreCount > 0 ? round1(v.scoreSum / v.scoreCount) : null;
      out.push({ key: dayKey(d), day: d.getDate(), attempts: v.attempts, answered: v.answered, avgScore });
    }
    return out;
  }

  function recentAvg(histories, n = 5) {
    const recs = histories.flat().filter(r => isExamRec(r) && recTs(r) && scoreOf(r) !== null).sort((a, b) => recTs(b) - recTs(a)).slice(0, n);
    return recs.length ? round1(recs.reduce((s, r) => s + scoreOf(r), 0) / recs.length) : null;
  }

  function lastAt(histArr, exam) {
    return Math.max(0, exam && exam.startAt || 0, ...histArr.map(recTs));
  }

  const isStarted = s => s.attempts > 0 || s.hasExam || s.mastered > 0 || s.wrong.n > 0;
  function roadmapStatus(s, target) {
    if (!s) return "none";
    if (s.attempts > 0 && s.avg3 >= target) return "done";
    return isStarted(s) ? "wip" : "none";
  }

  // Câu trùng giữa các môn chỉ tính 1 lần, khớp số câu của phiên ôn.
  const dueTotal = items => new Set(items.flatMap(s => [...(s.wrong.dueKeys || []), ...(s.reinforce.dueKeys || [])])).size;

  function suggest(items, { target = PASS, now = Date.now(), codes = null } = {}) {
    const out = [];
    for (const s of items) if (s.hasExam) out.push({ kind: "resume", code: s.code, href: `study/${s.code}.html#resume`, title: `Làm tiếp ${s.name}`, note: `${s.answered}/${s.total} câu` });
    const due = dueTotal(items);
    if (due) out.push({ kind: "review", href: "study/review.html?mode=wrong", title: `Ôn ${due} câu đến hạn`, note: "tất cả các môn" });
    const scope = codes ? items.filter(s => codes.includes(s.code)) : items;
    const free = () => scope.filter(s => !out.some(o => o.code === s.code));
    const weak = free().filter(s => s.attempts > 0 && s.avg3 < target).sort((a, b) => a.avg3 - b.avg3)[0];
    const topic = weak?.weak?.[0]?.topic;
    if (weak) out.push({ kind: "weak", code: weak.code, href: `study/${weak.code}.html` + (topic ? `#practice&topic=${encodeURIComponent(topic)}` : ""), title: topic ? `Luyện ${weak.code}: ${topic}` : `Luyện ${weak.name}`, note: `điểm TB ${weak.avg3} < mục tiêu ${target}` });

    const stale = free().filter(s => s.attempts > 0 && now - s.lastAt > 3 * DAY).sort((a, b) => a.lastAt - b.lastAt)[0];
    if (stale) out.push({ kind: "stale", code: stale.code, href: `study/${stale.code}.html`, title: `Ôn lại ${stale.name}`, note: `${Math.floor((now - stale.lastAt) / DAY)} ngày chưa học` });
    const fresh = free().find(s => !isStarted(s));
    if (fresh) out.push({ kind: "new", code: fresh.code, href: `study/${fresh.code}.html`, title: `Bắt đầu ${fresh.name}`, note: "chưa học" });
    return out;
  }

  function sortItems(items, mode, pins = []) {
    const pinSet = new Set(Array.isArray(pins) ? pins : []);
    const ord = (a, b) => a.ord - b.ord;
    const cmp = {
      low: (a, b) => (a.attempts > 0 ? a.avg3 : 99) - (b.attempts > 0 ? b.avg3 : 99) || ord(a, b),
      recent: (a, b) => b.lastAt - a.lastAt || ord(a, b),
      wrong: (a, b) => (b.wrong.n + b.reinforce.n) - (a.wrong.n + a.reinforce.n) || ord(a, b)
    }[mode] || ord;
    return items.slice().sort((a, b) => (pinSet.has(b.code) ? 1 : 0) - (pinSet.has(a.code) ? 1 : 0) || cmp(a, b));
  }

  function heatmapCells(byDay, days = 90, now = Date.now()) {
    const list = lastDays(byDay, days, now);
    const max = Math.max(1, ...list.map(d => d.answered));
    return list.map(d => ({
      ...d,
      level: d.answered <= 0 ? 0 : Math.min(4, Math.ceil((d.answered / max) * 4))
    }));
  }

  function recentRecords(items, limit = 15) {
    const out = [];
    for (const s of (items || [])) {
      for (const r of (s.hist || [])) {
        const ts = recTs(r);
        if (!ts) continue;
        out.push({
          code: s.code,
          mode: r.mode || "exam",
          part: r.part || "",
          startAt: r.startAt || ts,
          endedAt: r.endedAt || ts,
          score: scoreOf(r),
          total: Array.isArray(r.qs) ? r.qs.length : (Array.isArray(r.answers) ? r.answers.length : 0)
        });
      }
    }
    return out.sort((a, b) => b.endedAt - a.endedAt).slice(0, limit);
  }

  function validGoal(g) {
    if (!g || typeof g !== "object") return null;
    const target = Math.min(10, Math.max(PASS, Number(g.target) || PASS));
    const daily = Math.min(500, Math.max(0, Math.round(Number(g.daily) || 0)));
    const date = /^\d{4}-\d{2}-\d{2}$/.test(g.date || "") ? g.date : "";
    return { path: String(g.path ?? "all"), date, target, daily };
  }

  function goalInfo(goal, scope, todayAnswered, now) {
    const unmet = scope.filter(s => !(s.attempts > 0 && s.avg3 >= goal.target));
    const [y, m, d] = goal.date ? goal.date.split("-").map(Number) : [0, 0, 0];
    const daysLeft = goal.date ? Math.round((new Date(y, m - 1, d).getTime() - midnight(now)) / DAY) : null;
    const recommended = daysLeft > 0 ? Math.ceil(unmet.length * 50 / daysLeft) : unmet.length * 50;
    return { daysLeft, unmet, belowPass: unmet.filter(s => s.attempts > 0 && s.avg3 < PASS), recommended, daily: goal.daily || recommended, todayAnswered };
  }

  function backupDue({ last, snooze, hasData, now }) {
    return Boolean(hasData) && now - (Number(last) || 0) > BACKUP_EVERY_DAYS * DAY && now > (Number(snooze) || 0);
  }

  const api = { PASS, DAY, dayKey, scoreOf, summarizeHistory, countWrong, activity, streak, lastDays, heatmapCells, recentRecords, recentAvg, lastAt, isStarted, roadmapStatus, dueTotal, suggest, sortItems, validGoal, goalInfo, backupDue };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  return api;
})();
