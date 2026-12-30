// Kho tiến độ dùng chung cho đề thi và game study: câu sai (lặp lại ngắt quãng 2 lần khác ngày), lịch sử thi rút gọn, bài đang làm.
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

  // So đáp án đúng, bỏ qua hoa thường, khoảng trắng, dấu câu nhưng giữ dấu tiếng Việt và ký hiệu so sánh.
  const answerKey = q => String(q && q.options && q.options[q.answer] != null ? q.options[q.answer] : "").toLowerCase().normalize("NFC").replace(/[−–]/g, "-").replace(/[^\p{L}\p{N}<>≤≥=+\-%/]+/gu, "");

  const nextDay = ts => { const d = new Date(ts); d.setHours(24, 0, 0, 0); return d.getTime(); };
  const isDue = (v, now = Date.now()) => (v?.dueAt || 0) <= now;

  // unsure = đúng nhưng chưa chắc: vào danh sách như câu đã đúng 1/2 lần, hẹn hôm sau; lần đó không được tính là 1 lần đúng.
  function bump(map, k, ok, ts, unsure = false) {
    const v = map[k];
    if (!ok) { map[k] = { miss: (v && !v.unsure ? v.miss || 0 : 0) + 1, streak: 0, lastAt: ts, dueAt: 0 }; return false; }
    if (!v && unsure) map[k] = { miss: 1, streak: 1, unsure: true, lastAt: ts, dueAt: nextDay(ts) };
    if (!v || !isDue(v, ts)) return false;
    if (unsure) { v.lastAt = ts; v.dueAt = nextDay(ts); return false; }
    v.streak = (v.streak || 0) + 1; v.lastAt = ts;
    if (v.streak >= 2) { delete map[k]; return true; }
    v.dueAt = nextDay(ts);
    return false;
  }

  // Lịch sử thi: FULL_KEEP lần gần nhất giữ nguyên văn, lần cũ hơn chỉ giữ mã câu (k), chủ đề, đáp án rồi dựng lại từ ngân hàng đề khi xem.
  const FULL_KEEP = 10, HISTORY_RE = /^study\.[a-z0-9-]+\.history$/;
  const keyOf = q => q ? q.k || (q.q ? qHash(q) : "") : "";
  const slim = q => q && q.q ? { k: qHash(q), topic: q.topic, answer: q.answer } : q;
  const compactHistory = (list, keep = FULL_KEEP) => list.map((r, i) => i >= keep && r && Array.isArray(r.qs) ? { ...r, qs: r.qs.map(slim) } : r);

  function freeSpace() {
    let keys = [];
    try { keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(k => HISTORY_RE.test(k)); } catch { /* bị chặn */ }
    for (const k of keys) {
      try {
        const h = JSON.parse(localStorage.getItem(k));
        if (Array.isArray(h)) localStorage.setItem(k, JSON.stringify(compactHistory(h, 1)));
      } catch { /* môn có dữ liệu hỏng: giữ nguyên */ }
    }
  }

  function putText(k, text) {
    const put = () => { try { localStorage.setItem(k, text); return true; } catch { return false; } };
    if (put()) return true;
    freeSpace();
    return put();
  }
  const writeRaw = (k, v) => putText(k, JSON.stringify(v));

  const saveHistory = (hkey, list) => [FULL_KEEP, 1, 0].some(keep => writeRaw(hkey, compactHistory(list, keep)));

  // Khôi phục 1 mục từ file sao lưu; lịch sử rút gọn trước khi ghi để file cũ vẫn vừa bộ nhớ.
  function restoreItem(k, text) {
    let h = null;
    if (HISTORY_RE.test(k)) try { h = JSON.parse(text); } catch { /* giữ nguyên văn */ }
    return Array.isArray(h) ? saveHistory(k, h) : putText(k, text);
  }

  let draftFailed = false;
  function saveDraft(key, draft, warn = msg => alert(msg)) {
    if (draftFailed) { try { localStorage.setItem(key, JSON.stringify(draft)); return true; } catch { return false; } }
    if (writeRaw(key, draft)) return true;
    draftFailed = true;
    warn("Bộ nhớ trình duyệt đầy hoặc bị chặn: bài đang làm không được lưu, đóng trang là mất. Nộp bài xong hãy dùng Lưu PDF để giữ kết quả.");
    return false;
  }

  // Đáp án giữ theo lúc thi để điểm không đổi; ngân hàng đề đã sửa đáp án thì ghi rõ trong phần giải thích.
  function hydrateRecord(rec, lookup) {
    return { ...rec, qs: rec.qs.map((q, i) => {
      if (q.q) return q;
      const b = lookup(q.k), n = rec.order[i].length;
      if (!b || b.options.length !== n) return { ...q, q: "Câu này đã được sửa hoặc gỡ khỏi ngân hàng đề nên không còn nội dung lúc thi.", options: Array(n).fill("—"), explain: "" };
      const fixed = b.answer === q.answer ? "" : `Đáp án đã được sửa sau lần thi này, hiện nay là: ${b.options[b.answer]}. `;
      return { ...q, q: b.q, options: b.options, explain: fixed + (b.explain || "") };
    }) };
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
    if (Object.keys(map).length) return writeRaw(srsKey(wkey), map);
    try { localStorage.removeItem(srsKey(wkey)); return true; } catch { return false; }
  }

  function enrollReinforce(wkey, keys, ts = Date.now()) {
    if (!keys.length) return;
    const map = readSrs(wkey);
    for (const k of keys) map[k] = { step: 0, dueAt: addDays(ts, REINFORCE_DAYS[0]) };
    writeSrs(wkey, map);
  }

  // Trả về "done" (xong vòng củng cố), "next" (hẹn lần sau), "again" (chưa chắc, hẹn lại cùng khoảng cách), "dropped" (làm sai, quay lại danh sách sai), null (chưa đến hạn / không có).
  function answerReinforce(wkey, k, ok, ts = Date.now(), unsure = false) {
    const map = readSrs(wkey), v = map[k];
    if (!v) return null;
    let res;
    if (!ok) { delete map[k]; res = "dropped"; }
    else if ((v.dueAt || 0) > ts) return null;
    else if (unsure) { v.dueAt = addDays(ts, REINFORCE_DAYS[v.step] || REINFORCE_DAYS[0]); res = "again"; }
    else if (++v.step >= REINFORCE_DAYS.length) { delete map[k]; res = "done"; }
    else { v.dueAt = addDays(ts, REINFORCE_DAYS[v.step]); res = "next"; }
    writeSrs(wkey, map);
    return res;
  }

  // Đặt lại lịch ôn của 1 câu về trạng thái đã chụp (người học đổi câu trả lời thành "đoán thôi").
  function restoreEntry(wkey, k, { wrong, srs }) {
    const map = readWrongMap(wkey) || {}, smap = readSrs(wkey);
    if (wrong) map[k] = wrong; else delete map[k];
    if (srs) smap[k] = srs; else delete smap[k];
    writeRaw(wkey, map); writeSrs(wkey, smap);
  }

  // Bỏ qua câu đang nằm trong danh sách sai (đã do luồng câu sai xử lý); inBank loại câu đã gỡ khỏi ngân hàng đề.
  function countReinforce(wkey, now = Date.now(), inBank = () => true) {
    const srs = readSrs(wkey), wrong = readWrongMap(wkey) || {};
    const keys = Object.keys(srs).filter(k => !wrong[k] && inBank(k)), dueKeys = keys.filter(k => (srs[k].dueAt || 0) <= now);
    return { n: keys.length, due: dueKeys.length, keys, dueKeys };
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

  // Người học tự xóa danh sách câu sai: không coi là đã khắc phục nên gỡ luôn lịch củng cố của chính các câu đó.
  function clearWrongMap(wkey) {
    const srs = readSrs(wkey);
    for (const k of Object.keys(readWrongMap(wkey) || {})) delete srs[k];
    return writeRaw(wkey, {}) && writeSrs(wkey, srs);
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
        const q = rec.qs[j], k = keyOf(q);
        if (k) bump(map, k, rec.answers[j] != null && rec.answers[j] === q.answer, ts, Boolean(rec.unsure?.[j]));
      }
    }
    return map;
  }

  return { qHash, answerKey, nextDay, isDue, bump, readWrongMap, saveWrongMap, clearWrongMap, recordAnswer, deriveWrongMap, saveHistory, compactHistory, hydrateRecord, saveDraft, freeSpace, writeRaw, restoreItem, REINFORCE_DAYS, srsKey, readSrs, enrollReinforce, answerReinforce, restoreEntry, countReinforce };
})();
