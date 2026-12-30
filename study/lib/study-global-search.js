// Tìm kiếm câu hỏi trên toàn bộ ngân hàng đề (lõi chỉ mục & lọc; phần tải lười/DOM ở study-global-search-mount.js).
const GlobalSearch = (() => {
  const norm = s => String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

  function buildIndex(banksByCode, hashFn, answerKeyFn) {
    const hash = hashFn || (typeof StudyProgress !== "undefined" ? StudyProgress.qHash : null);
    const ansKey = answerKeyFn || (typeof StudyProgress !== "undefined" ? StudyProgress.answerKey : null);
    if (!hash || !ansKey) throw new Error("Thiếu StudyProgress.qHash / answerKey");
    const byKey = new Map();
    for (const [code, val] of Object.entries(banksByCode || {})) {
      const bank = Array.isArray(val) ? val : val && val.bank;
      if (!Array.isArray(bank)) continue;
      for (const q of bank) {
        if (!q || !q.q) continue;
        const key = hash(q);
        // Tách thẻ theo đáp án chuẩn hóa để câu trùng lời dẫn khác đáp án không bị chấm sai.
        const bucket = key + "\n" + ansKey(q);
        const cur = byKey.get(bucket);
        if (cur) {
          if (!cur.codes.includes(code)) cur.codes.push(code);
          if (!cur.explain && q.explain) cur.explain = q.explain;
          if (!cur.topic && q.topic) cur.topic = q.topic;
          const nt = norm(q.topic || "");
          if (nt && !cur.hay.includes(nt)) cur.hay += " " + nt;
          continue;
        }
        const opts = Array.isArray(q.options) ? q.options : [];
        const hay = norm([q.topic || "", q.q, ...opts, q.explain || ""].join(" "));
        byKey.set(bucket, { key, q: q.q, options: opts, answer: q.answer, explain: q.explain || "", topic: q.topic || "", codes: [code], hay });
      }
    }
    return Array.from(byKey.values());
  }

  function search(index, query, opts = {}) {
    const nq = norm(query);
    if (nq.length < 2) return [];
    const words = nq.split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const {
      code = "", codes = null,
      onlyWrong = false, onlyBookmarked = false, onlyUnseen = false,
      wrongSet = null, bookmarkSet = null, seenObj = null
    } = opts;
    const allow = Array.isArray(codes) && codes.length ? new Set(codes) : null;
    return index.filter(it => {
      if (code && !it.codes.includes(code)) return false;
      if (allow && !it.codes.some(c => allow.has(c))) return false;
      if (onlyWrong && (!wrongSet || !wrongSet.has(it.key))) return false;
      if (onlyBookmarked && (!bookmarkSet || !bookmarkSet.has(it.key))) return false;
      if (onlyUnseen && seenObj && (it.key in seenObj)) return false;
      return words.every(w => it.hay.includes(w));
    });
  }

  function readWrongMapAll(codes) {
    const out = new Map();
    if (typeof StudyProgress === "undefined") return out;
    for (const c of codes || []) {
      const m = StudyProgress.readWrongMap(`study.${c.toLowerCase()}.wrong`);
      if (!m) continue;
      for (const [k, v] of Object.entries(m)) {
        if (!v || !(Number(v.miss) > 0)) continue;
        const prev = out.get(k);
        if (!prev || v.miss > prev.miss || (v.miss === prev.miss && !v.unsure && prev.unsure)) out.set(k, v);
      }
    }
    return out;
  }

  function readWrongSet(codes) {
    return new Set(readWrongMapAll(codes).keys());
  }

  function readBookmarkSet(codes) {
    const out = new Set();
    if (typeof StudyBookmarks === "undefined") return out;
    if (typeof StudyBookmarks.readAll === "function") {
      for (const k of Object.keys(StudyBookmarks.readAll())) out.add(k);
      return out;
    }
    for (const c of codes || []) for (const k of Object.keys(StudyBookmarks.read(c.toLowerCase()))) out.add(k);
    return out;
  }

  const api = { norm, buildIndex, search, readWrongMapAll, readWrongSet, readBookmarkSet };
  api.mount = cfg => GlobalSearchMount.mount(api, cfg);
  return api;
})();
