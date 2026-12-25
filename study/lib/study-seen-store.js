// Kho câu đã gặp của mọi môn: study.hub.seen = { qHash: ngày × 8 + cờ }; study.hub.recall đếm kết quả khi gặp lại câu vào ngày khác.
const StudySeen = (() => {
  const KEY = "study.hub.seen", RKEY = "study.hub.recall", OK = 1, FIRST_OK = 2, UNSURE = 4;
  const RECALL = ["rr", "rw", "ur", "uw", "wr", "ww"], HISTORY_RE = /^study\.[a-z0-9-]+\.history$/;
  const EPOCH = Date.UTC(2026, 0, 1), DAY = 86400000;
  const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const parse = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const dayOf = ts => { const d = new Date(ts); return Math.max(0, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / DAY)); };

  // state: r = lần gần nhất đúng, u = đúng nhưng chưa chắc, w = sai.
  const stateOf = v => !(v & OK) ? "w" : v & UNSURE ? "u" : "r";
  const firstOk = v => Boolean(v & FIRST_OK);
  const lastDay = v => Math.floor(v / 8);

  function apply(seen, recall, { k, ok, unsure }, ts) {
    const old = seen[k], day = dayOf(ts);
    // Bài dở hết giờ được nộp muộn mang ngày cũ, không được đè kết quả mới hơn.
    if (old !== undefined && day < lastDay(old)) return;
    if (old !== undefined && lastDay(old) !== day) recall[stateOf(old) + (ok ? "r" : "w")]++;
    const first = old === undefined ? (ok ? FIRST_OK : 0) : old & FIRST_OK;
    seen[k] = day * 8 + first + (ok ? OK + (unsure ? UNSURE : 0) : 0);
  }

  const emptyRecall = () => Object.fromEntries(RECALL.map(k => [k, 0]));
  function readRecall() {
    const raw = parse(RKEY), out = emptyRecall();
    if (isObj(raw)) for (const k of RECALL) out[k] = Math.max(0, Number(raw[k]) || 0);
    return out;
  }

  function fromHistories(histories) {
    const seen = {}, recall = emptyRecall(), tsOf = r => r.endedAt || r.startAt || 0;
    const recs = histories.flat().filter(r => r && Array.isArray(r.qs) && Array.isArray(r.answers)).sort((a, b) => tsOf(a) - tsOf(b));
    for (const r of recs) r.qs.forEach((q, i) => {
      const k = q && (q.k || (q.q ? StudyProgress.qHash(q) : ""));
      if (k && r.answers[i] != null) apply(seen, recall, { k, ok: r.answers[i] === q.answer, unsure: r.unsure?.[i] }, tsOf(r));
    });
    return { seen, recall };
  }

  function storedHistories() {
    try { return Object.keys(localStorage).filter(k => HISTORY_RE.test(k)).map(parse).filter(Array.isArray); } catch { return []; }
  }

  const save = (seen, recall) => StudyProgress.writeRaw(KEY, seen) && StudyProgress.writeRaw(RKEY, recall);

  // Chưa có kho thì dựng 1 lần từ lịch sử thi của mọi môn.
  function load() {
    const raw = parse(KEY);
    if (isObj(raw)) return { seen: raw, recall: readRecall() };
    const built = fromHistories(storedHistories());
    if (Object.keys(built.seen).length) save(built.seen, built.recall);
    return built;
  }

  // items = [{ k, ok, unsure }], chỉ gồm câu đã trả lời.
  function record(items, ts = Date.now()) {
    if (!items.length) return true;
    const { seen, recall } = load();
    for (const it of items) apply(seen, recall, it, ts);
    return save(seen, recall);
  }

  // Sau khi khôi phục file sao lưu: thêm các câu chỉ có trong lịch sử vừa khôi phục.
  function fillFromHistories() {
    const { seen, recall } = load(), extra = fromHistories(storedHistories()).seen;
    const missing = Object.keys(extra).filter(k => !(k in seen));
    for (const k of missing) seen[k] = extra[k];
    if (missing.length) save(seen, recall);
  }

  return { KEY, load, record, fillFromHistories, stateOf, firstOk, lastDay };
})();
