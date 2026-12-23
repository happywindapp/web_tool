// Phiên ôn câu sai toàn cục: gộp câu đến hạn của mọi môn + câu củng cố (3 → 7 ngày), ghi kết quả về từng môn.
const ReviewWrong = (() => {
  const { el } = ReviewCommon, SP = StudyProgress;
  const REVIEW_LOG_KEY = "study.hub.reviewLog";
  let root, queue = [], idx = 0, right = 0, cleared = 0, countedSession = false, params;

  const pad = n => String(n).padStart(2, "0");
  const todayKey = (now = Date.now()) => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  function logReviewAnswer(now) {
    try {
      const raw = JSON.parse(localStorage.getItem(REVIEW_LOG_KEY) || "{}");
      const log = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      const k = todayKey(now);
      const cur = log[k] && typeof log[k] === "object" ? log[k] : { attempts: 0, answered: 0 };
      if (!countedSession) { cur.attempts = (Number(cur.attempts) || 0) + 1; countedSession = true; }
      cur.answered = (Number(cur.answered) || 0) + 1;
      log[k] = cur;
      const keys = Object.keys(log).sort().slice(-30);
      localStorage.setItem(REVIEW_LOG_KEY, JSON.stringify(Object.fromEntries(keys.map(x => [x, log[x]]))));
    } catch { /* ignore */ }
  }

  function readWrongOrHistory(slug, now) {
    const wkey = `study.${slug}.wrong`, raw = SP.readWrongMap(wkey);
    if (raw !== null) return raw;
    try {
      const h = JSON.parse(localStorage.getItem(`study.${slug}.history`) || "null");
      return Array.isArray(h) ? SP.deriveWrongMap(h, now) : {};
    } catch { return {}; }
  }

  async function buildQueue({ code, all, n }) {
    const now = Date.now(), items = [];
    for (const slug of ReviewCommon.slugsWithData().filter(s => !code || s === code.toLowerCase())) {
      const wkey = `study.${slug}.wrong`, wmap = readWrongOrHistory(slug, now), srs = SP.readSrs(wkey);
      for (const [k, v] of Object.entries(wmap)) if (v && v.miss > 0 && (all || SP.isDue(v, now))) items.push({ slug, k, kind: "wrong", miss: v.miss });
      for (const [k, v] of Object.entries(srs)) if (!wmap[k] && (all || (v.dueAt || 0) <= now)) items.push({ slug, k, kind: "srs", miss: 0, step: v.step || 0 });
    }
    items.sort((a, b) => (b.miss - a.miss) || (Math.random() - 0.5));
    const picked = items.slice(0, n), banks = {};
    await Promise.all([...new Set(picked.map(i => ReviewCommon.codeOf(i.slug)))].map(async c => { banks[c] = await ReviewCommon.loadBank(c); }));
    return { queue: picked.filter(i => { i.q = banks[ReviewCommon.codeOf(i.slug)]?.get(i.k); return i.q; }), total: items.length };
  }

  function apply(it, ok) {
    const wkey = `study.${it.slug}.wrong`, now = Date.now();
    logReviewAnswer(now);
    const map = readWrongOrHistory(it.slug, now);
    if (it.kind === "wrong") {
      const before = map[it.k]?.streak || 0, done = SP.bump(map, it.k, ok, now);
      SP.saveWrongMap(wkey, map);
      if (!ok) return "✗ Sai — câu quay lại danh sách cần ôn.";
      if (done) { cleared++; return `✓ Đã khắc phục! Hẹn củng cố sau ${SP.REINFORCE_DAYS[0]} ngày.`; }
      return (map[it.k]?.streak || 0) > before ? "✓ Đúng lần 1/2 — hẹn ôn lại từ ngày mai." : "✓ Đúng (câu chưa đến hạn nên chưa tính).";
    }
    const res = SP.answerReinforce(wkey, it.k, ok, now);
    if (!ok) { SP.bump(map, it.k, false, now); SP.saveWrongMap(wkey, map); return "✗ Sai — câu quay lại danh sách cần ôn."; }
    if (res === "done") { cleared++; return "✓ Hoàn tất vòng củng cố."; }
    if (res === "next") return `✓ Đúng — hẹn củng cố lần cuối sau ${SP.REINFORCE_DAYS[1]} ngày.`;
    return "✓ Đúng (chưa đến hạn củng cố).";
  }

  function show() {
    if (idx >= queue.length) return summary();
    const it = queue[idx], q = it.q;
    const card = el("div", "card"), head = el("div", "q-head");
    head.append(el("span", "q-no", `Câu ${idx + 1}/${queue.length}`), el("span", "chip", ReviewCommon.codeOf(it.slug)), el("span", "chip", q.topic || ""),
      el("span", "tag " + (it.kind === "wrong" ? "fail" : "muted"), it.kind === "wrong" ? `Sai ${it.miss}×` : "Củng cố"));
    head.append(StudyBookmarks.button(it.slug, q));
    card.append(head, el("p", "q-text", q.q));
    const feedback = el("div", "feedback"), nextBtn = el("button", "main lg", idx + 1 >= queue.length ? "Xem kết quả" : "Câu tiếp →");
    nextBtn.hidden = true; nextBtn.onclick = () => { idx++; show(); };
    const box = ReviewCommon.optionsList(q, o => {
      const ok = o === q.answer;
      if (ok) right++;
      ReviewCommon.reveal(box, q, o);
      feedback.className = "feedback " + (ok ? "ok" : "bad");
      feedback.textContent = apply(it, ok);
      const ex = ReviewCommon.explainBox(q);
      card.append(...[feedback, ex, nextBtn].filter(Boolean));
      nextBtn.hidden = false; nextBtn.focus();
    });
    card.append(box);
    root.replaceChildren(card);
  }

  function summary() {
    const card = el("div", "card");
    card.append(el("h2", "", "Kết thúc phiên ôn"), el("p", "", `Đúng ${right}/${queue.length} câu · khắc phục/hoàn tất ${cleared} câu.`));
    const again = el("button", "main lg", "Ôn tiếp"), home = el("a", "btn lg", "← Về trang Ôn tập");
    again.onclick = () => start(root, params); home.href = "../study.html";
    card.append(el("div", "actions"));
    card.lastChild.append(again, home);
    root.replaceChildren(card);
  }

  async function start(rootEl, p) {
    root = rootEl; params = p; idx = right = cleared = 0; countedSession = false;
    root.replaceChildren(el("p", "muted", "Đang tải câu hỏi cần ôn…"));
    const r = await buildQueue(p);
    queue = r.queue;
    if (!queue.length) {
      const card = el("div", "card");
      card.append(el("h2", "", "🎉 Không có câu nào đến hạn ôn"), el("p", "muted", "Làm thêm đề thi hoặc quay lại vào ngày mai."));
      const all = el("a", "btn lg", "Vẫn ôn cả câu chưa đến hạn"), home = el("a", "btn lg", "← Về trang Ôn tập");
      all.href = `?mode=wrong&all=1${p.code ? "&code=" + encodeURIComponent(p.code) : ""}`; home.href = "../study.html";
      card.append(el("div", "actions"));
      card.lastChild.append(all, home);
      root.replaceChildren(card);
      return;
    }
    show();
  }

  return { start, buildQueue };
})();
