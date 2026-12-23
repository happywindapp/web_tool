// Kho tiến độ câu sai dùng chung (lặp lại ngắt quãng 2 lần khác ngày) cho đề thi và game study.
const StudyProgress = (() => {
  const MAX_ENTRIES = 200;

  const qHash = q => {
    const t = String(q && q.q || "").toLowerCase().replace(/\s+/g, " ").trim();
    let h1 = 0x811c9dc5, h2 = 5381;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2, 33) ^ c;
    }
    return (h1 >>> 0).toString(36) + "-" + (h2 >>> 0).toString(36) + "-" + t.length.toString(36);
  };

  const nextDay = ts => { const d = new Date(ts); d.setHours(24, 0, 0, 0); return d.getTime(); };
  const isDue = (v, now = Date.now()) => (v?.dueAt || 0) <= now;

  function bump(map, k, ok, ts) {
    const v = map[k];
    if (!ok) { map[k] = { miss: (v?.miss || 0) + 1, streak: 0, lastAt: ts, dueAt: 0 }; return false; }
    if (!v || !isDue(v, ts)) return false;
    v.streak = (v.streak || 0) + 1; v.lastAt = ts;
    if (v.streak >= 2) { delete map[k]; return true; }
    v.dueAt = nextDay(ts);
    return false;
  }

  function writeRaw(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
  }

  function readWrongMap(wkey) {
    let raw = null;
    try { raw = localStorage.getItem(wkey); } catch { return {}; }
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch { /* fallback */ }
    return {};
  }

  // Củng cố sau khi khắc phục: câu rời khỏi danh sách sai được hẹn ôn lại sau 3 rồi 7 ngày (key *.srs).
  const REINFORCE_DAYS = [3, 7];
  const addDays = (ts, n) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
  const srsKey = wkey => wkey.replace(/\.wrong$/, ".srs");

  function readSrs(wkey) {
    try {
      const o = JSON.parse(localStorage.getItem(srsKey(wkey)));
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch { return {}; }
  }

  function writeSrs(wkey, map) {
    try {
      if (Object.keys(map).length) localStorage.setItem(srsKey(wkey), JSON.stringify(map));
      else localStorage.removeItem(srsKey(wkey));
      return true;
    } catch { return false; }
  }

  function enrollReinforce(wkey, keys, ts = Date.now()) {
    if (!keys.length) return;
    const map = readSrs(wkey);
    for (const k of keys) map[k] = { step: 0, dueAt: addDays(ts, REINFORCE_DAYS[0]) };
    writeSrs(wkey, map);
  }

  // Trả về "done" (xong vòng củng cố), "next" (hẹn lần sau), "dropped" (làm sai, quay lại danh sách sai), null (chưa đến hạn / không có).
  function answerReinforce(wkey, k, ok, ts = Date.now()) {
    const map = readSrs(wkey), v = map[k];
    if (!v) return null;
    let res;
    if (!ok) { delete map[k]; res = "dropped"; }
    else if ((v.dueAt || 0) > ts) return null;
    else if (++v.step >= REINFORCE_DAYS.length) { delete map[k]; res = "done"; }
    else { v.dueAt = addDays(ts, REINFORCE_DAYS[v.step]); res = "next"; }
    writeSrs(wkey, map);
    return res;
  }

  // Bỏ qua câu đang nằm trong danh sách sai (đã do luồng câu sai xử lý).
  function countReinforce(wkey, now = Date.now()) {
    const srs = readSrs(wkey), wrong = readWrongMap(wkey) || {};
    const keys = Object.keys(srs).filter(k => !wrong[k]);
    return { n: keys.length, due: keys.filter(k => (srs[k].dueAt || 0) <= now).length, keys };
  }

  function saveWrongMap(wkey, map) {
    const prev = /\.wrong$/.test(wkey) ? readWrongMap(wkey) : null;
    if (writeRaw(wkey, map)) {
      if (prev) enrollReinforce(wkey, Object.keys(prev).filter(k => !(k in map) && prev[k] && prev[k].miss > 0));
      return true;
    }
    const entries = Object.entries(map)
      .sort((a, b) => (b[1].miss - a[1].miss) || (b[1].lastAt - a[1].lastAt))
      .slice(0, MAX_ENTRIES);
    return writeRaw(wkey, Object.fromEntries(entries));
  }

  function recordAnswer(wkey, q, ok, ts = Date.now()) {
    const map = readWrongMap(wkey) || {};
    const cleared = bump(map, qHash(q), ok, ts);
    saveWrongMap(wkey, map);
    return cleared;
  }

  function deriveWrongMap(histArr, now = Date.now()) {
    const map = {};
    if (!Array.isArray(histArr)) return map;
    for (let i = histArr.length - 1; i >= 0; i--) {
      const rec = histArr[i];
      if (!rec || !Array.isArray(rec.qs) || !Array.isArray(rec.answers)) continue;
      const ts = rec.endedAt || rec.startAt || now;
      for (let j = 0; j < rec.qs.length; j++) {
        const q = rec.qs[j];
        if (!q || !q.q) continue;
        bump(map, qHash(q), rec.answers[j] != null && rec.answers[j] === q.answer, ts);
      }
    }
    return map;
  }

  return { qHash, nextDay, isDue, bump, readWrongMap, saveWrongMap, recordAnswer, deriveWrongMap, REINFORCE_DAYS, srsKey, readSrs, enrollReinforce, answerReinforce, countReinforce };
})();
