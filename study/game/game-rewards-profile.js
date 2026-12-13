// Lớp thưởng thuần: XP, cấp, chuỗi ngày, 10 huy hiệu và kho localStorage "study.game.profile".
const GameRewardsProfile = (() => {
  const KEY = "study.game.profile", LOG_DAYS = 14, DAILY_XP = 30, MAX_GAME_XP = 120;
  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  let memProfile = null, storageErr = "";

  const toInt = v => Math.max(0, Math.floor(Number(v) || 0));
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const xpForLevel = lv => 50 * lv * (lv - 1);

  function today(now) {
    const d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function diffDays(fromYmd, toYmd) {
    const a = DATE_RE.exec(String(fromYmd || "")), b = DATE_RE.exec(String(toYmd || ""));
    if (!a || !b) return NaN;
    return Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
  }

  const emptyProfile = () => ({
    v: 1, xp: 0, streak: { last: "", cur: 0, best: 0 },
    stats: { games: 0, right: 0, perfect: 0, bossWins: 0, towerTops: 0, daily: 0 },
    exams: [], badges: {}, playLog: {}, dailyLog: {}
  });

  function normalize(raw) {
    const p = emptyProfile();
    if (!isObj(raw)) return p;
    p.xp = toInt(raw.xp);
    if (isObj(raw.streak)) {
      p.streak.last = typeof raw.streak.last === "string" && DATE_RE.test(raw.streak.last) ? raw.streak.last : "";
      p.streak.cur = toInt(raw.streak.cur);
      p.streak.best = Math.max(p.streak.cur, toInt(raw.streak.best));
    }
    if (isObj(raw.stats)) for (const k of Object.keys(p.stats)) p.stats[k] = toInt(raw.stats[k]);
    if (Array.isArray(raw.exams)) p.exams = [...new Set(raw.exams.filter(x => typeof x === "string" && x.trim()))];
    if (isObj(raw.badges)) {
      for (const [k, v] of Object.entries(raw.badges)) if (Number.isFinite(Number(v)) && Number(v) > 0) p.badges[k] = Number(v);
    }
    if (isObj(raw.playLog)) {
      for (const [k, v] of Object.entries(raw.playLog)) if (toInt(v) > 0) p.playLog[k] = toInt(v);
    }
    if (isObj(raw.dailyLog)) {
      for (const [k, v] of Object.entries(raw.dailyLog)) {
        if (DATE_RE.test(k) && isObj(v)) p.dailyLog[k] = { code: String(v.code || ""), done: !!v.done, xp: toInt(v.xp) };
      }
    }
    return p;
  }

  function pruneLogs(p, day) {
    const dropOld = (obj, sliceLen) => {
      for (const k of Object.keys(obj)) {
        const d = diffDays(sliceLen ? k.slice(0, sliceLen) : k, day);
        if (!Number.isFinite(d) || d >= LOG_DAYS || d < -1) delete obj[k];
      }
    };
    dropOld(p.playLog, 10);
    dropOld(p.dailyLog, 0);
  }

  function readExamRecords(examCode, fallback) {
    if (isObj(fallback)) return fallback;
    if (!examCode) return {};
    try {
      const raw = localStorage.getItem("study." + String(examCode).toLowerCase() + ".game");
      const parsed = raw ? JSON.parse(raw) : null;
      return isObj(parsed) ? parsed : {};
    } catch { return {}; }
  }

  const BADGES = [
    { id: "first-game", name: "Khởi động", desc: "Hoàn thành ván đầu tiên", icon: "🎯", test: p => p.stats.games >= 1 },
    { id: "first-boss", name: "Hạ boss", desc: "Thắng game #6 lần đầu", icon: "🐉", test: p => p.stats.bossWins >= 1 },
    { id: "tower-top", name: "Đỉnh tháp", desc: "Leo đủ 15 tầng game #7", icon: "🏰", test: p => p.stats.towerTops >= 1 },
    { id: "perfect", name: "Không tì vết", desc: "Ván ≥ 8 câu, đúng 100%", icon: "💎", test: p => p.stats.perfect >= 1 },
    { id: "streak-3", name: "Bền bỉ", desc: "Chuỗi 3 ngày liên tiếp", icon: "🔥", test: p => p.streak.best >= 3 },
    { id: "streak-7", name: "Một tuần chăm chỉ", desc: "Chuỗi 7 ngày liên tiếp", icon: "🌟", test: p => p.streak.best >= 7 },
    { id: "streak-30", name: "Kỷ luật thép", desc: "Chuỗi 30 ngày liên tiếp", icon: "👑", test: p => p.streak.best >= 30 },
    {
      id: "explorer", name: "Nhà thám hiểm", desc: "Trong 1 môn đã chơi mọi game khả dụng", icon: "🧭",
      test: (p, ctx) => {
        const avail = Array.isArray(ctx?.availableGames) ? ctx.availableGames : [];
        if (!avail.length) return false;
        const recs = readExamRecords(ctx?.examCode, ctx?.records);
        return avail.every(id => toInt(recs[id]?.plays) >= 1 || id === ctx?.gameId);
      }
    },
    {
      id: "star-collector", name: "Ngôi sao", desc: "Trong 1 môn có ≥ 5 game đạt 3 ★", icon: "⭐",
      test: (p, ctx) => Object.values(readExamRecords(ctx?.examCode, ctx?.records)).filter(r => toInt(r?.stars) >= 3).length >= 5
    },
    { id: "daily-7", name: "Thói quen", desc: "Hoàn thành 7 thử thách ngày", icon: "⚡", test: p => p.stats.daily >= 7 }
  ];

  function levelOf(xp) {
    const val = toInt(xp);
    let lv = 1;
    while (xpForLevel(lv + 1) <= val) lv++;
    const curMin = xpForLevel(lv), nextMin = xpForLevel(lv + 1), needed = nextMin - curMin;
    return { level: lv, xp: val, curMin, nextMin, inLevel: val - curMin, needed, pct: Math.min(100, Math.round(((val - curMin) / needed) * 100)) };
  }

  function calcXp({ right = 0, total = 0, pct = 0, stars = 0, playsToday = 1 }) {
    const reasons = [];
    if (toInt(total) < 3) return { xpGain: 0, reasons: ["Ván dưới 3 câu (0 XP)"] };
    let raw = toInt(right) * 5;
    if (pct >= 40) raw += toInt(stars) * 5;
    else { raw *= 0.5; reasons.push("Tỷ lệ đúng dưới 40% (×0,5, không cộng sao)"); }
    const n = toInt(playsToday) || 1;
    if (n >= 5) { raw *= 0.2; reasons.push("Chơi lại từ lượt 5 trong ngày (×0,2)"); }
    else if (n >= 3) { raw *= 0.5; reasons.push("Chơi lại lượt " + n + " trong ngày (×0,5)"); }
    let xpGain = Math.floor(raw);
    if (xpGain > MAX_GAME_XP) { xpGain = MAX_GAME_XP; reasons.push("Đạt trần 120 XP/ván"); }
    return { xpGain, reasons };
  }

  function exists() {
    if (storageErr && memProfile) return true;
    try { return localStorage.getItem(KEY) !== null; } catch { return !!memProfile; }
  }

  function read() {
    // Ưu tiên bản trong bộ nhớ nếu lần ghi trước bị chặn storage.
    if (storageErr && memProfile) return normalize(memProfile);
    try {
      const raw = localStorage.getItem(KEY);
      return raw === null ? emptyProfile() : normalize(JSON.parse(raw));
    } catch { return memProfile ? normalize(memProfile) : emptyProfile(); }
  }

  function write(p) {
    memProfile = p;
    try { localStorage.setItem(KEY, JSON.stringify(p)); storageErr = ""; return true; }
    catch { storageErr = "Không lưu được tiến độ XP vào trình duyệt (chỉ giữ tạm trong phiên này)."; return false; }
  }

  function unlockBadges(p, ctx, ts) {
    const unlocked = [];
    for (const b of BADGES) if (!p.badges[b.id] && b.test(p, ctx)) { p.badges[b.id] = ts; unlocked.push(b); }
    return unlocked;
  }

  function award(summary, now = Date.now()) {
    const ts = now instanceof Date ? now.getTime() : Number(now), day = today(ts);
    const p = read(), beforeLv = levelOf(p.xp);
    const code = String(summary?.examCode || ""), gid = String(summary?.gameId || "");
    const right = toInt(summary?.right), total = toInt(summary?.total), stars = toInt(summary?.stars);
    const pct = total ? (typeof summary?.pct === "number" ? summary.pct : Math.round((right / total) * 100)) : 0;
    const logKey = day + "|" + code + "|" + gid;
    const playsToday = total >= 3 ? (toInt(p.playLog[logKey]) + 1) : (toInt(p.playLog[logKey]) || 1);
    if (total >= 3) p.playLog[logKey] = playsToday;

    const { xpGain, reasons } = calcXp({ right, total, pct, stars, playsToday });
    p.xp += xpGain; p.stats.games += 1; p.stats.right += right;
    if (total >= 8 && right === total && pct === 100) p.stats.perfect += 1;
    if (summary?.extra?.win === true) {
      if (gid === "weak-topic-boss") p.stats.bossWins += 1;
      if (gid === "knowledge-tower") p.stats.towerTops += 1;
    }
    if (code && !p.exams.includes(code)) p.exams.push(code);

    if (right >= 1) {
      const d = diffDays(p.streak.last, day);
      if (!p.streak.last || d > 1) { p.streak.cur = 1; p.streak.last = day; }
      else if (d === 1) { p.streak.cur += 1; p.streak.last = day; }
      p.streak.best = Math.max(p.streak.best, p.streak.cur);
    }

    const newBadges = unlockBadges(p, { examCode: code, gameId: gid, availableGames: summary?.availableGames, records: summary?.records }, ts);
    pruneLogs(p, day);
    const saved = write(p), afterLv = levelOf(p.xp);
    return { xpGain, reasons, level: afterLv.level, levelInfo: afterLv, levelUp: afterLv.level > beforeLv.level, newBadges, streak: { ...p.streak }, saved };
  }

  function completeDaily(examCode, now = Date.now()) {
    const ts = now instanceof Date ? now.getTime() : Number(now), day = today(ts);
    const p = read(), beforeLv = levelOf(p.xp);
    if (p.dailyLog[day]?.done) {
      return { xpGain: 0, alreadyDone: true, level: beforeLv.level, levelInfo: beforeLv, levelUp: false, newBadges: [], saved: true };
    }
    p.xp += DAILY_XP; p.stats.daily += 1;
    p.dailyLog[day] = { code: String(examCode || ""), done: true, xp: DAILY_XP };
    const newBadges = unlockBadges(p, { examCode }, ts);
    pruneLogs(p, day);
    const saved = write(p), afterLv = levelOf(p.xp);
    return { xpGain: DAILY_XP, alreadyDone: false, level: afterLv.level, levelInfo: afterLv, levelUp: afterLv.level > beforeLv.level, newBadges, saved };
  }

  const isDailyDone = (now = Date.now()) => !!read().dailyLog[today(now)]?.done;
  const getStorageError = () => storageErr;

  return { KEY, BADGES, DAILY_XP, today, diffDays, levelOf, calcXp, exists, read, award, completeDaily, isDailyDone, getStorageError };
})();
