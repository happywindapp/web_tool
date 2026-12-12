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

  function saveWrongMap(wkey, map) {
    if (writeRaw(wkey, map)) return true;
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

  return { qHash, nextDay, isDue, bump, readWrongMap, saveWrongMap, recordAnswer };
})();
