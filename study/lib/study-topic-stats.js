// Độ phủ và điểm yếu theo chủ đề (không DOM, không storage), tính từ kho câu đã gặp và chỉ mục câu hỏi.
const StudyTopicStats = (() => {
  const MIN_SEEN = 5;
  const cache = new WeakMap();

  // index = STUDY_QUESTION_INDEX[mã đề] = { "<chủ đề>": "hash1 hash2 …" }.
  function keysOf(index) {
    if (!cache.has(index)) cache.set(index, Object.entries(index).map(([topic, ks]) => [topic, ks.split(" ")]));
    return cache.get(index);
  }
  const allKeys = index => new Set(keysOf(index).flatMap(([, ks]) => ks));

  function coverage(index, seen) {
    let n = 0, met = 0;
    for (const [, ks] of keysOf(index)) for (const k of ks) { n++; if (k in seen) met++; }
    return { n, seen: met };
  }

  // Tỷ lệ đúng khi gặp lại câu lần trước đúng (r), đúng nhưng chưa chắc (u), sai (w); số cộng thêm là giả định ban đầu khi còn ít dữ liệu.
  // Câu sai được ôn nhiều nên có thể nhớ tốt hơn câu đúng; giữ khoảng cách MIN_GAP để chủ đề còn sai không rớt khỏi bảng điểm yếu.
  const MIN_GAP = .2;
  function rates(c) {
    const r = (c.rr + 9) / (c.rr + c.rw + 10), cap = Math.max(0, r - MIN_GAP);
    return { r, u: Math.min(cap, (c.ur + 5) / (c.ur + c.uw + 10)), w: Math.min(cap, (c.wr + 6) / (c.wr + c.ww + 10)) };
  }

  function tally(ks, seen) {
    const t = { n: ks.length, seen: 0, first: 0, r: 0, u: 0, w: 0 };
    for (const k of ks) {
      const v = seen[k];
      if (v === undefined) continue;
      t.seen++; t[StudySeen.stateOf(v)]++;
      if (StudySeen.firstOk(v)) t.first++;
    }
    return t;
  }

  const sum = (list, f) => list.reduce((a, x) => a + x[f], 0);

  // parts = StudyExamParts.list(mã đề). gain = số điểm (thang 10 của phần thi) còn tăng được nếu nắm chắc cả chủ đề.
  function topics(index, seen, recall, parts) {
    const p = rates(recall), rows = keysOf(index).map(([topic, ks]) => ({ topic, ...tally(ks, seen) })), out = [];
    for (const part of parts) {
      const inPart = rows.filter(t => StudyExamParts.match(parts, t.topic) === part);
      const base = (sum(inPart, "first") + 2) / (sum(inPart, "seen") + 5);
      for (const group of part.mix || [part]) {
        const inGroup = part.mix ? inPart.filter(t => StudyExamParts.match(part.mix, t.topic) === group) : inPart;
        const total = sum(inGroup, "n"), share = part.mix ? group.count / part.count : 1;
        for (const t of inGroup) {
          const unseen = (t.first + 8 * base) / (t.seen + 8);
          const rate = (t.r * p.r + t.u * p.u + t.w * p.w + (t.n - t.seen) * unseen) / t.n;
          out.push({ topic: t.topic, part: part.id, n: t.n, seen: t.seen, right: t.r + t.u, rate, gain: Math.max(0, 10 * t.n / total * share * (p.r - rate)), enough: t.seen >= MIN_SEEN });
        }
      }
    }
    return out;
  }

  // Chỉ xếp hạng chủ đề đủ dữ liệu và còn tăng được ít nhất 0,05 điểm.
  const weakest = (list, n) => list.filter(t => t.enough && t.gain >= .05).sort((a, b) => b.gain - a.gain).slice(0, n);

  // Độ phủ tổng của nhiều môn (đã loại trùng qHash giữa các môn).
  function uniqueCoverage(indexMap, codes, seen) {
    const uniq = new Set();
    let rawTotal = 0;
    for (const code of (codes || [])) {
      const idx = indexMap && indexMap[code];
      if (!idx) continue;
      for (const [, ks] of keysOf(idx)) {
        rawTotal += ks.length;
        for (const k of ks) uniq.add(k);
      }
    }
    let met = 0;
    for (const k of uniq) if (seen && (k in seen)) met++;
    return { n: uniq.size, seen: met, rawTotal };
  }

  return { MIN_SEEN, allKeys, coverage, uniqueCoverage, rates, topics, weakest };
})();
