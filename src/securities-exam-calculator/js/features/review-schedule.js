// Pure spaced-repetition review schedule, legacy key migration, and drill ordering (same 2-day rule + 3/7d reinforce as study pages).
const ReviewSchedule = (() => {
  const MASTERY_KEY = "study.calc.mastery";
  const FAVS_KEY = "study.calc.favs";
  const OLD_MASTERY_KEY = "web_tool.data-workbench.securities-exam-calculator.mastery";
  const OLD_FAVS_KEY = "web_tool.data-workbench.securities-exam-calculator.favs";
  const REINFORCE_DAYS = [3, 7];

  const isObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const posInt = x => Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;

  function startOfDay(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function nextDay(ts) {
    const d = new Date(ts);
    d.setHours(24, 0, 0, 0);
    return d.getTime();
  }

  function addDays(ts, n) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + n);
    return d.getTime();
  }

  function fmtDayMonth(ts) {
    const d = new Date(ts);
    const p = n => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}`;
  }

  // Legacy Store.set(k, JSON.stringify(val)) double-encoded values; accept both single and double JSON strings.
  function parseJsonFlex(raw) {
    if (raw == null || raw === "") return undefined;
    if (typeof raw !== "string") return raw;
    try {
      const first = JSON.parse(raw);
      if (typeof first === "string") {
        try { return JSON.parse(first); } catch { return undefined; }
      }
      return first;
    } catch {
      return undefined;
    }
  }

  function normalizeEntry(raw) {
    if (!isObj(raw)) return null;
    const dueAt = typeof raw.dueAt === "number" && Number.isFinite(raw.dueAt) && raw.dueAt >= 0 ? raw.dueAt : null;
    const step = Math.min(REINFORCE_DAYS.length, posInt(raw.step));
    const streak = Math.min(2, posInt(raw.streak));
    return {
      ok: posInt(raw.ok),
      fail: posInt(raw.fail),
      ts: Number.isFinite(raw.ts) && raw.ts > 0 ? Math.floor(raw.ts) : 0,
      streak,
      step,
      dueAt,
    };
  }

  function parseMasteryMap(raw) {
    const parsed = parseJsonFlex(raw);
    if (!isObj(parsed)) return {};
    const out = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!k) continue;
      const clean = normalizeEntry(v);
      if (clean) out[k] = clean;
    }
    return out;
  }

  function parseFavsList(raw) {
    const parsed = parseJsonFlex(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const id of parsed) {
      if (typeof id !== "string" || !id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= 30) break;
    }
    return out;
  }

  // Migrate legacy mastery map: specs with fail > ok become due immediately; others keep counts only.
  function migrateMastery(oldRaw) {
    const parsed = parseJsonFlex(oldRaw);
    if (!isObj(parsed)) return {};
    const out = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!k || !isObj(v)) continue;
      const ok = posInt(v.ok);
      const fail = posInt(v.fail);
      const ts = Number.isFinite(v.ts) && v.ts > 0 ? Math.floor(v.ts) : 0;
      out[k] = { ok, fail, ts, streak: 0, step: 0, dueAt: fail > ok ? 0 : null };
    }
    return out;
  }

  function migrateFavs(oldRaw) {
    return parseFavsList(oldRaw);
  }

  function isDue(entry, now = Date.now()) {
    return Boolean(entry && typeof entry.dueAt === "number" && Number.isFinite(entry.dueAt) && entry.dueAt <= now);
  }

  function isMastered(entry, now = Date.now()) {
    if (!entry || entry.ok <= 0) return false;
    if (isDue(entry, now)) return false;
    if (entry.dueAt !== null && entry.step === 0) return false;
    if (entry.dueAt !== null && entry.step >= 1) return true;
    return entry.ok >= entry.fail;
  }

  // Same SRS rule as study/lib/study-progress-store.js:
  // fail → due immediately; 2 corrects on different days when due → reinforce +3d then +7d; fail in reinforce → back to wrong list.
  function recordResult(prevEntry, ok, ts = Date.now()) {
    const cur = normalizeEntry(prevEntry) || { ok: 0, fail: 0, ts: 0, streak: 0, step: 0, dueAt: null };
    if (!ok) {
      return { ok: cur.ok, fail: cur.fail + 1, ts, streak: 0, step: 0, dueAt: 0 };
    }
    if (cur.dueAt === null) {
      return { ok: cur.ok + 1, fail: cur.fail, ts, streak: 0, step: 0, dueAt: null };
    }
    if (cur.dueAt > ts) {
      return { ...cur, ok: cur.ok + 1, ts };
    }
    if (cur.step === 0) {
      const streak = cur.streak + 1;
      if (streak >= 2) {
        return { ok: cur.ok + 1, fail: cur.fail, ts, streak: 0, step: 1, dueAt: addDays(ts, REINFORCE_DAYS[0]) };
      }
      return { ok: cur.ok + 1, fail: cur.fail, ts, streak: 1, step: 0, dueAt: nextDay(ts) };
    }
    if (cur.step < REINFORCE_DAYS.length) {
      return { ok: cur.ok + 1, fail: cur.fail, ts, streak: 0, step: cur.step + 1, dueAt: addDays(ts, REINFORCE_DAYS[cur.step]) };
    }
    return { ok: cur.ok + 1, fail: cur.fail, ts, streak: 0, step: 0, dueAt: null };
  }

  function dueIds(masteryMap, allowedIds, now = Date.now()) {
    if (!isObj(masteryMap) || !Array.isArray(allowedIds)) return [];
    return allowedIds.filter(id => isDue(masteryMap[id], now));
  }

  // Order for drill picking: due → unseen → remaining (oldest seen first).
  function rankForDrill(id, masteryMap, lastSeen, rng = Math.random, now = Date.now()) {
    const m = masteryMap && masteryMap[id] || null;
    const ts = lastSeen && id in lastSeen ? (lastSeen[id] || 0) : (m && Number.isFinite(m.ts) ? m.ts : 0);
    if (isDue(m, now)) return ts / 1e14 + rng() * 0.05;
    if (!ts && (!m || (m.ok === 0 && m.fail === 0))) return 1 + rng();
    return 2 + ts / 1e14 + rng() * 0.05;
  }

  function tooltipText(entry, now = Date.now(), tr = (s, p) => s.replace(/\{(\w+)\}/g, (_, k) => p && k in p ? p[k] : `{${k}}`)) {
    if (!entry || (entry.ok === 0 && entry.fail === 0)) return "";
    if (isDue(entry, now)) {
      return tr("Đúng {ok} · Sai {fail} · Đến hạn ôn hôm nay", { ok: entry.ok, fail: entry.fail });
    }
    if (entry.dueAt !== null && entry.dueAt > now) {
      return tr("Đúng {ok} · Sai {fail} · Ôn lại: {d}", { ok: entry.ok, fail: entry.fail, d: fmtDayMonth(entry.dueAt) });
    }
    return tr("Đúng {ok} · Sai {fail}", { ok: entry.ok, fail: entry.fail });
  }

  function scheduledSummary(masteryMap, specIds, now = Date.now()) {
    if (!isObj(masteryMap) || !Array.isArray(specIds)) return { count: 0, earliestDue: null, dateText: "" };
    const seen = new Set();
    let count = 0;
    let earliestDue = null;
    for (const id of specIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const m = masteryMap[id];
      if (m && typeof m.dueAt === "number" && m.dueAt > now) {
        count++;
        if (earliestDue === null || m.dueAt < earliestDue) earliestDue = m.dueAt;
      }
    }
    return { count, earliestDue, dateText: earliestDue !== null ? fmtDayMonth(earliestDue) : "" };
  }

  return {
    MASTERY_KEY, FAVS_KEY, OLD_MASTERY_KEY, OLD_FAVS_KEY, REINFORCE_DAYS,
    startOfDay, nextDay, addDays, fmtDayMonth,
    parseJsonFlex, normalizeEntry, parseMasteryMap, parseFavsList,
    migrateMastery, migrateFavs,
    isDue, isMastered, recordResult, dueIds, rankForDrill, tooltipText, scheduledSummary,
  };
})();
