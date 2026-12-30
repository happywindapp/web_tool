// Logic thuần cho Phase 10: gộp sao lưu 2 máy (lũy đẳng) và ước lượng dung lượng localStorage nhóm study.*.
const StudyBackupMerge = (() => {
  const DAY = 86400000, HMAX = 50, PMAX = 20, LIMIT_BYTES = 5 * 1024 * 1024;
  const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const LEGACY_BM_RE = /^study\.([a-z0-9-]+)\.bookmarks$/;
  const HIST_RE = /^study\.([a-z0-9-]+)\.history$/;
  const WRONG_RE = /^study\.([a-z0-9-]+)\.wrong$/;
  const SRS_RE = /^study\.([a-z0-9-]+)\.srs$/;
  const EXAM_RE = /^study\.([a-z0-9-]+)\.exam$/;
  const GAME_RE = /^study\.([a-z0-9-]+)\.game$/;
  const MAST_RE = /^study\.([a-z0-9-]+)\.flowchart\.mastered$/;
  const PREF_RE = /^study\.(hub\.(goal|sort|theme|lastBackup|backupSnooze)|[a-z0-9-]+\.preferNew)$/;
  const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const num = v => Math.max(0, Number(v) || 0);
  const safeParse = raw => { try { return JSON.parse(raw); } catch { return null; } };
  const safeEntries = obj => isObj(obj) ? Object.entries(obj).filter(([k]) => !BAD_KEYS.has(k)) : [];

  function mergeHistory(a, b) {
    const map = new Map();
    const put = r => {
      if (!isObj(r)) return;
      const id = r.startAt || r.endedAt;
      if (!id) return;
      const prev = map.get(id);
      const ans = x => Array.isArray(x?.answers) ? x.answers.filter(v => v != null).length : 0;
      if (!prev || num(r.endedAt) > num(prev.endedAt) || (num(r.endedAt) === num(prev.endedAt) && ans(r) > ans(prev))) map.set(id, r);
    };
    (Array.isArray(a) ? a : []).forEach(put);
    (Array.isArray(b) ? b : []).forEach(put);
    const all = [...map.values()].sort((x, y) => (num(y.endedAt) || num(y.startAt)) - (num(x.endedAt) || num(x.startAt)));
    let exams = 0, pract = 0;
    return all.filter(r => {
      const isP = r.mode === "practice" || r.mode === "drill" || r.mode === "custom";
      return isP ? (++pract <= PMAX) : (++exams <= HMAX);
    });
  }

  function mergeWrongAndSrs(lw, iw, ls, is) {
    const w = {}, s = {};
    for (const [k, v] of [...safeEntries(lw), ...safeEntries(iw)]) {
      if (!isObj(v)) continue;
      const p = w[k];
      if (!p || num(v.lastAt) > num(p.lastAt) || (num(v.lastAt) === num(p.lastAt) && num(v.miss) > num(p.miss))) w[k] = { ...v };
    }
    for (const [k, v] of [...safeEntries(ls), ...safeEntries(is)]) {
      if (!isObj(v)) continue;
      const p = s[k];
      if (!p || num(v.dueAt) > num(p.dueAt) || (num(v.dueAt) === num(p.dueAt) && num(v.step) > num(p.step))) s[k] = { ...v };
    }
    for (const k of Object.keys(w)) {
      if (!s[k]) continue;
      const resolvedAt = num(s[k].dueAt) - (s[k].step ? 7 : 3) * DAY;
      if (resolvedAt > num(w[k].lastAt)) delete w[k];
      else delete s[k];
    }
    return { w, s };
  }

  function mergeSeen(a, b) {
    const out = {};
    const keys = new Set([...safeEntries(a).map(e => e[0]), ...safeEntries(b).map(e => e[0])]);
    for (const k of keys) {
      const va = a?.[k], vb = b?.[k];
      if (typeof va !== "number") { if (typeof vb === "number") out[k] = vb; continue; }
      if (typeof vb !== "number") { out[k] = va; continue; }
      const da = Math.floor(va / 8), db = Math.floor(vb / 8);
      const first = da < db ? (va & 2) : db < da ? (vb & 2) : ((va | vb) & 2);
      const win = da > db ? va : db > da ? vb : ((va & 1) && !(va & 4) ? va : vb);
      out[k] = Math.floor(win / 8) * 8 + first + (win & 5);
    }
    return out;
  }

  function mergeMaxObj(a, b, keys) {
    const out = {};
    for (const k of keys || new Set([...safeEntries(a).map(e => e[0]), ...safeEntries(b).map(e => e[0])])) {
      out[k] = Math.max(num(a?.[k]), num(b?.[k]));
    }
    return out;
  }

  function mergeDaily(a, b) {
    const out = {};
    const keys = new Set([...safeEntries(a).map(e => e[0]), ...safeEntries(b).map(e => e[0])]);
    for (const k of keys) {
      const va = isObj(a?.[k]) ? a[k] : {}, vb = isObj(b?.[k]) ? b[k] : {};
      const pickB = num(vb.c) > num(va.c) || (num(vb.c) === num(va.c) && num(vb.s) > num(va.s));
      out[k] = { a: Math.max(num(va.a), num(vb.a)), n: Math.max(num(va.n), num(vb.n)), s: pickB ? num(vb.s) : num(va.s), c: pickB ? num(vb.c) : num(va.c), g: Math.max(num(va.g), num(vb.g)) };
    }
    return out;
  }

  function mergeBookmarks(maps) {
    const out = {};
    for (const { map, slug } of maps) {
      for (const [k, v] of safeEntries(map)) {
        if (!isObj(v)) continue;
        const next = { at: num(v.at), note: String(v.note || "").slice(0, 1000), slug: String(v.slug || slug || "") };
        const p = out[k];
        if (!p) { out[k] = next; continue; }
        const pn = p.note.trim(), nn = next.note.trim();
        const note = pn && nn ? (next.at > p.at ? nn : next.at < p.at ? pn : (nn.length >= pn.length ? nn : pn)) : (nn || pn);
        out[k] = { at: Math.max(p.at, next.at), note, slug: (next.at >= p.at ? next.slug : p.slug) || p.slug || next.slug };
      }
    }
    return out;
  }

  function mergeFlashcards(a, b) {
    const out = {};
    for (const [k, v] of [...safeEntries(a), ...safeEntries(b)]) {
      if (!isObj(v)) continue;
      const p = out[k];
      if (!p || num(v.seen) > num(p.seen) || (num(v.seen) === num(p.seen) && num(v.dueAt) > num(p.dueAt))) {
        out[k] = { lvl: Math.min(2, num(v.lvl)), dueAt: num(v.dueAt), seen: num(v.seen) };
      }
    }
    return out;
  }

  function mergeGame(a, b) {
    const out = {};
    for (const [k, v] of [...safeEntries(a), ...safeEntries(b)]) {
      if (!isObj(v)) continue;
      const p = out[k];
      if (!p) { out[k] = { ...v }; continue; }
      const newer = num(v.lastAt) >= num(p.lastAt) ? v : p;
      out[k] = { ...newer, best: Math.max(num(p.best), num(v.best)), stars: Math.max(num(p.stars), num(v.stars)), plays: Math.max(num(p.plays), num(v.plays)), lastAt: Math.max(num(p.lastAt), num(v.lastAt)) };
    }
    return out;
  }

  function mergeGameProfile(a, b) {
    const pa = isObj(a) ? a : {}, pb = isObj(b) ? b : {};
    const sa = isObj(pa.streak) ? pa.streak : {}, sb = isObj(pb.streak) ? pb.streak : {};
    const la = String(sa.last || ""), lb = String(sb.last || "");
    const last = la >= lb ? la : lb;
    const cur = la > lb ? num(sa.cur) : lb > la ? num(sb.cur) : Math.max(num(sa.cur), num(sb.cur));
    const badges = {};
    for (const [k, v] of [...safeEntries(pa.badges), ...safeEntries(pb.badges)]) {
      const ts = num(v);
      if (ts > 0) badges[k] = badges[k] ? Math.min(badges[k], ts) : ts;
    }
    const dailyLog = {};
    for (const [k, v] of [...safeEntries(pa.dailyLog), ...safeEntries(pb.dailyLog)]) {
      if (!isObj(v)) continue;
      const p = dailyLog[k];
      dailyLog[k] = p ? { code: p.code || v.code || "", done: Boolean(p.done || v.done), xp: Math.max(num(p.xp), num(v.xp)) } : { code: String(v.code || ""), done: Boolean(v.done), xp: num(v.xp) };
    }
    return {
      v: 1, xp: Math.max(num(pa.xp), num(pb.xp)),
      streak: { last, cur, best: Math.max(cur, num(sa.best), num(sb.best)) },
      stats: mergeMaxObj(pa.stats, pb.stats, ["games", "right", "perfect", "bossWins", "towerTops", "daily"]),
      exams: [...new Set([...(Array.isArray(pa.exams) ? pa.exams : []), ...(Array.isArray(pb.exams) ? pb.exams : [])])],
      badges, playLog: mergeMaxObj(pa.playLog, pb.playLog), dailyLog
    };
  }

  function mergeExamDraft(a, b) {
    if (!isObj(a)) return b;
    if (!isObj(b)) return a;
    const ans = x => Array.isArray(x.answers) ? x.answers.filter(v => v != null).length : 0;
    return num(b.startAt) > num(a.startAt) || (num(b.startAt) === num(a.startAt) && ans(b) > ans(a)) ? b : a;
  }

  function mergeEntries(localMap, incomingMap) {
    const loc = {}, inc = {}, merged = {};
    const stats = { added: 0, updated: 0, kept: 0, invalid: 0 };
    for (const [k, v] of safeEntries(localMap)) if (k.startsWith("study.") && typeof v === "string") loc[k] = v;
    for (const [k, v] of safeEntries(incomingMap)) if (k.startsWith("study.") && typeof v === "string") inc[k] = v;

    const bmSources = [];
    const collectBm = src => {
      if (src["study.hub.bookmarks"]) { const o = safeParse(src["study.hub.bookmarks"]); if (isObj(o)) bmSources.push({ map: o, slug: "" }); }
      for (const k of Object.keys(src)) {
        const m = LEGACY_BM_RE.exec(k);
        if (m && m[1] !== "hub") { const o = safeParse(src[k]); if (isObj(o)) bmSources.push({ map: o, slug: m[1] }); }
      }
    };
    collectBm(loc); collectBm(inc);
    if (bmSources.length) {
      const bm = mergeBookmarks(bmSources);
      if (Object.keys(bm).length) merged["study.hub.bookmarks"] = JSON.stringify(bm);
    }

    const wsSlugs = new Set();
    const allKeys = new Set([...Object.keys(loc), ...Object.keys(inc)]);
    for (const k of allKeys) {
      const m = WRONG_RE.exec(k) || SRS_RE.exec(k);
      if (m) wsSlugs.add(m[1]);
    }
    for (const slug of wsSlugs) {
      const wk = `study.${slug}.wrong`, sk = `study.${slug}.srs`;
      const { w, s } = mergeWrongAndSrs(safeParse(loc[wk]), safeParse(inc[wk]), safeParse(loc[sk]), safeParse(inc[sk]));
      if (Object.keys(w).length) merged[wk] = JSON.stringify(w);
      if (Object.keys(s).length) merged[sk] = JSON.stringify(s);
    }

    for (const k of allKeys) {
      if (k === "study.hub.bookmarks" || LEGACY_BM_RE.test(k) || WRONG_RE.test(k) || SRS_RE.test(k)) continue;
      if (!(k in inc)) { merged[k] = loc[k]; stats.kept++; continue; }
      if (!(k in loc)) {
        if (safeParse(inc[k]) === null && !PREF_RE.test(k)) { stats.invalid++; continue; }
        merged[k] = inc[k]; stats.added++; continue;
      }
      if (PREF_RE.test(k)) { merged[k] = loc[k]; stats.kept++; continue; }
      const la = safeParse(loc[k]), ib = safeParse(inc[k]);
      if (ib === null) { merged[k] = loc[k]; stats.invalid++; continue; }
      if (la === null) { merged[k] = inc[k]; stats.updated++; continue; }
      let res = ib;
      if (HIST_RE.test(k)) res = mergeHistory(la, ib);
      else if (k === "study.hub.seen") res = mergeSeen(la, ib);
      else if (k === "study.hub.recall") res = mergeMaxObj(la, ib, ["rr", "rw", "ur", "uw", "wr", "ww"]);
      else if (k === "study.hub.daily") res = mergeDaily(la, ib);
      else if (k === "study.hub.flashcards") res = mergeFlashcards(la, ib);
      else if (MAST_RE.test(k)) res = [...new Set([...(Array.isArray(la) ? la : []), ...(Array.isArray(ib) ? ib : [])])];
      else if (GAME_RE.test(k)) res = mergeGame(la, ib);
      else if (k === "study.game.profile") res = mergeGameProfile(la, ib);
      else if (EXAM_RE.test(k)) res = mergeExamDraft(la, ib);
      const out = JSON.stringify(res);
      merged[k] = out;
      if (out === loc[k]) stats.kept++; else stats.updated++;
    }
    for (const k of Object.keys(merged)) {
      if (k === "study.hub.bookmarks" || WRONG_RE.test(k) || SRS_RE.test(k)) {
        if (!(k in loc)) stats.added++; else if (merged[k] !== loc[k]) stats.updated++; else stats.kept++;
      }
    }
    return { merged, stats };
  }

  function estimateUsage(storage = typeof localStorage !== "undefined" ? localStorage : null) {
    const categories = {
      history: { label: "Lịch sử thi", bytes: 0, color: "#0e7490" },
      seen: { label: "Câu đã gặp", bytes: 0, color: "#2563eb" },
      wrong: { label: "Câu sai & SRS", bytes: 0, color: "#dc2626" },
      bookmarks: { label: "Ghi chú & Đánh dấu", bytes: 0, color: "#d97706" },
      flashcards: { label: "Flashcard", bytes: 0, color: "#7c3aed" },
      game: { label: "Trò chơi", bytes: 0, color: "#15803d" },
      other: { label: "Khác", bytes: 0, color: "#64748b" }
    };
    const bySlug = {};
    let totalBytes = 0;
    if (!storage) return { totalBytes, limitBytes: LIMIT_BYTES, categories, bySlug };
    const len = Number(storage.length) || 0;
    for (let i = 0; i < len; i++) {
      const k = storage.key(i);
      if (!k || !k.startsWith("study.")) continue;
      const v = storage.getItem(k) || "";
      const bytes = (k.length + v.length) * 2;
      totalBytes += bytes;
      let cat = "other";
      if (HIST_RE.test(k)) cat = "history";
      else if (k === "study.hub.seen" || k === "study.hub.recall") cat = "seen";
      else if (WRONG_RE.test(k) || SRS_RE.test(k)) cat = "wrong";
      else if (k === "study.hub.bookmarks" || LEGACY_BM_RE.test(k)) cat = "bookmarks";
      else if (k === "study.hub.flashcards") cat = "flashcards";
      else if (GAME_RE.test(k) || k === "study.game.profile") cat = "game";
      categories[cat].bytes += bytes;

      const sm = /^study\.([a-z0-9-]+)\./.exec(k);
      if (sm && sm[1] !== "hub" && sm[1] !== "game" && sm[1] !== "calc") {
        const slug = sm[1];
        const info = bySlug[slug] || (bySlug[slug] = { slug, bytes: 0, historyBytes: 0, historyCount: 0, fullCount: 0 });
        info.bytes += bytes;
        if (HIST_RE.test(k)) {
          info.historyBytes += bytes;
          const arr = safeParse(v);
          if (Array.isArray(arr)) {
            info.historyCount = arr.length;
            info.fullCount = arr.filter(r => Array.isArray(r?.qs) && r.qs.some(q => q && q.q)).length;
          }
        }
      }
    }
    return { totalBytes, limitBytes: LIMIT_BYTES, categories, bySlug };
  }

  return { LIMIT_BYTES, mergeEntries, estimateUsage };
})();