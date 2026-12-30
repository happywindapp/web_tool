// Đồng bộ trạng thái câu sai (wrong) & củng cố (srs) xuyên 11 đề theo qHash, bảo vệ các câu trùng lời dẫn nhưng khác đáp án đúng.
const StudyCrossSync = (() => {
  const KEY_RE = /^study\.([a-z0-9-]+)\.(wrong|srs)$/;
  let diffSetCache = null, diffSrc = null;

  function diffSet() {
    const arr = typeof window !== "undefined" ? window.STUDY_QUESTION_DIFF_ANSWER : null;
    if (arr !== diffSrc) {
      diffSrc = arr;
      diffSetCache = Array.isArray(arr) ? new Set(arr) : new Set();
    }
    return diffSetCache;
  }

  const isAmbiguous = k => diffSet().has(k);

  function listTrackedSlugs(exclude) {
    const skip = exclude instanceof Set ? exclude : new Set(exclude ? [String(exclude).toLowerCase()] : []);
    const slugs = new Set();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const m = KEY_RE.exec(localStorage.key(i) || "");
        if (m && !skip.has(m[1])) slugs.add(m[1]);
      }
    } catch { /* bị chặn */ }
    return [...slugs];
  }

  // Lan truyền kết quả sang các môn KHÁC đang theo dõi cùng qHash (không tự thêm câu sai vào môn chưa học).
  function propagate(sourceWkey, entries, ts = Date.now(), excludeSlugs = null) {
    if (!Array.isArray(entries) || !entries.length || typeof StudyProgress === "undefined") return 0;
    const m = /^study\.([a-z0-9-]+)\.wrong$/.exec(sourceWkey || "");
    const skip = new Set();
    if (m) skip.add(m[1]);
    if (Array.isArray(excludeSlugs) || excludeSlugs instanceof Set) {
      for (const s of excludeSlugs) if (s) skip.add(String(s).toLowerCase());
    }
    const usable = entries.filter(e => e && e.k && !isAmbiguous(e.k));
    if (!usable.length) return 0;

    let touched = 0;
    for (const slug of listTrackedSlugs(skip)) {
      const wkey = `study.${slug}.wrong`;
      const map = StudyProgress.readWrongMap(wkey);
      const srs = StudyProgress.readSrs(wkey);
      let dirtyMap = false;

      for (const { k, ok, unsure = false } of usable) {
        const inWrong = Boolean(map && map[k] && Number(map[k].miss) > 0);
        const inSrs = Boolean(srs[k]);
        if (!inWrong && !inSrs) continue;

        if (!ok) {
          if (inSrs) StudyProgress.answerReinforce(wkey, k, false, ts, false);
          if (map) { StudyProgress.bump(map, k, false, ts, false); dirtyMap = true; }
          touched++;
        } else if (inWrong) {
          StudyProgress.bump(map, k, true, ts, Boolean(unsure));
          dirtyMap = true;
          touched++;
        } else if (inSrs) {
          StudyProgress.answerReinforce(wkey, k, true, ts, Boolean(unsure));
          touched++;
        }
      }
      if (dirtyMap) StudyProgress.saveWrongMap(wkey, map);
    }
    return touched;
  }

  return { isAmbiguous, propagate };
})();
