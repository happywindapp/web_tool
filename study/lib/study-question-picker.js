// Bốc câu cho đề thi và luyện tập (không DOM, không storage). seenDay(id) = ngày gặp gần nhất, undefined nếu chưa gặp.
const StudyPicker = (() => {
  const { shuffle } = StudyOptions;

  // Ưu tiên câu chưa gặp nhưng giữ số câu mỗi chủ đề như lượt bốc ngẫu nhiên; hết câu mới thì lấy câu lâu chưa gặp nhất.
  function exam(pool, n, { topicOf, seenDay, preferNew = false, rnd = Math.random }) {
    const drawn = shuffle([...pool], rnd).slice(0, n);
    if (!preferNew) return drawn;
    const byTopic = new Map();
    for (const id of shuffle([...pool], rnd)) {
      const t = topicOf(id);
      if (byTopic.has(t)) byTopic.get(t).push(id); else byTopic.set(t, [id]);
    }
    for (const ids of byTopic.values()) ids.sort((a, b) => (seenDay(a) ?? -1) - (seenDay(b) ?? -1));
    return drawn.map(id => byTopic.get(topicOf(id)).shift());
  }

  // Luyện tập: câu đến hạn ôn, rồi câu chưa gặp, rồi các câu khác.
  function practice(pool, n, { isDue, seenDay, rnd = Math.random }) {
    const rank = id => isDue(id) ? 0 : seenDay(id) === undefined ? 1 : 2;
    const sorted = shuffle([...pool], rnd).map(id => [rank(id), id]).sort((a, b) => a[0] - b[0]);
    return shuffle(sorted.slice(0, n).map(([, id]) => id), rnd);
  }

  return { exam, practice };
})();
