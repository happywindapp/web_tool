// Nhật ký học theo ngày ở study.hub.daily = { "YYYY-MM-DD": { a: lượt, n: câu, s: tổng điểm, c: số lần có điểm, g: ván game } }.
const StudyActivity = (() => {
  const KEY = "study.hub.daily", KEEP_DAYS = 730, DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const num = v => Math.max(0, Number(v) || 0);
  const pad = n => String(n).padStart(2, "0");
  const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const entry = v => ({ a: num(v?.a), n: num(v?.n), s: num(v?.s), c: num(v?.c), g: num(v?.g) });

  function read() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { /* hỏng hoặc bị chặn */ }
    const out = {};
    if (isObj(raw)) for (const [k, v] of Object.entries(raw)) if (DAY_RE.test(k) && isObj(v)) out[k] = entry(v);
    return out;
  }

  function write(days) {
    const keep = Object.keys(days).sort().slice(-KEEP_DAYS);
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep.map(k => [k, days[k]])))); return true; } catch { return false; }
  }

  function record({ ts = Date.now(), attempts = 1, answered = 0, score = null, games = 0, undo = false } = {}) {
    const days = read(), k = dayKey(ts), d = entry(days[k]), sign = undo ? -1 : 1;
    if (undo && !days[k]) return true;
    d.a = num(d.a + sign * num(attempts)); d.n = num(d.n + sign * num(answered));
    d.g = num(d.g + sign * num(games));
    if (typeof score === "number") { d.s = num(Math.round((d.s + sign * score) * 10) / 10); d.c = num(d.c + sign); }
    if (d.a || d.n || d.g) days[k] = d; else delete days[k];
    return write(days);
  }

  // 1 lượt làm bài ở trang đề; undo = true khi người dùng xóa kết quả đó.
  const recordExam = (rec, score, undo = false) => record({
    ts: rec.endedAt, answered: rec.answers.filter(a => a != null).length,
    score: rec.mode === "drill" || rec.mode === "practice" || rec.mode === "custom" ? null : score, undo
  });

  // Ngày có chơi game lấy từ hồ sơ game: playLog (14 ngày gần nhất) + các ngày nằm trong chuỗi hiện tại.
  function gameDays(profile) {
    const out = {}, st = profile?.streak;
    for (const [k, v] of Object.entries(profile?.playLog || {})) {
      const day = k.slice(0, 10);
      if (DAY_RE.test(day)) out[day] = (out[day] || 0) + num(v);
    }
    if (st && DAY_RE.test(st.last || "")) {
      const [y, m, d] = st.last.split("-").map(Number), at = new Date(y, m - 1, d, 12);
      for (let i = Math.min(num(st.cur), KEEP_DAYS); i > 0; i--, at.setDate(at.getDate() - 1)) out[dayKey(at)] ||= 1;
    }
    return out;
  }

  // Bù ngày chỉ còn trong history/hồ sơ game (dữ liệu cũ, khôi phục từ file): lấy bên nhiều hơn chứ không cộng, nên gọi lại không đếm trùng.
  function merge(days, byDay, games = {}) {
    const out = { ...days };
    let changed = false;
    for (const [k, v] of Object.entries(byDay)) {
      const d = entry(out[k]);
      if (v.answered < d.n || (v.answered === d.n && v.attempts <= d.a)) continue;
      out[k] = { a: v.attempts, n: v.answered, s: v.scoreSum, c: v.scoreCount, g: d.g };
      changed = true;
    }
    for (const [k, g] of Object.entries(games)) {
      if (g <= entry(out[k]).g) continue;
      out[k] = { ...entry(out[k]), g };
      changed = true;
    }
    return { days: out, changed };
  }

  function sync(byDay, games) {
    const { days, changed } = merge(read(), byDay, games);
    if (changed) write(days);
    return days;
  }

  // Đổi sang dạng StudyHubStats dùng: { byDay, total }.
  function toActivity(days) {
    const byDay = {}, total = { attempts: 0, answered: 0 };
    for (const [k, v] of Object.entries(days)) {
      const attempts = v.a + v.g;
      if (!attempts && !v.n) continue;
      byDay[k] = { attempts, answered: v.n, scoreSum: v.s, scoreCount: v.c };
      total.attempts += attempts; total.answered += v.n;
    }
    return { byDay, total };
  }

  return { KEY, dayKey, read, record, recordExam, gameDays, merge, sync, toActivity };
})();
