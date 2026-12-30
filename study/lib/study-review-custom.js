// Phiên luyện nhanh cắt ngang nhiều môn (đọc hàng đợi từ sessionStorage["study.search.queue"]).
const ReviewCustom = (() => {
  const { el } = ReviewCommon, SP = StudyProgress;
  const QKEY = "study.search.queue";
  let root, queue = [], idx = 0, right = 0, counted = false, nextBtn = null, keysOn = false;

  function readQueue() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(QKEY) || "null");
      if (!raw || !Array.isArray(raw.items)) return { title: "", items: [] };
      const items = raw.items.filter(it => it && typeof it.key === "string" && Array.isArray(it.codes) && it.codes.length);
      return { title: String(raw.title || "").slice(0, 80), items };
    } catch { return { title: "", items: [] }; }
  }

  function applyAnswer(it, ok, unsure) {
    const now = Date.now();
    for (const code of it.codes) {
      const wkey = `study.${code.toLowerCase()}.wrong`;
      const map = SP.readWrongMap(wkey);
      if (map === null) continue;
      if (ok) {
        if (map[it.key]) { SP.bump(map, it.key, true, now, unsure); SP.saveWrongMap(wkey, map); }
        else if (unsure) { SP.bump(map, it.key, true, now, true); SP.saveWrongMap(wkey, map); }
      } else {
        SP.bump(map, it.key, false, now);
        SP.saveWrongMap(wkey, map);
      }
    }
    if (typeof StudySeen !== "undefined") StudySeen.record([{ k: it.key, ok, unsure }], now);
    if (typeof StudyActivity !== "undefined") StudyActivity.record({ ts: now, attempts: counted ? 0 : 1, answered: 1 });
    counted = true;
  }

  function show(title) {
    if (idx >= queue.length) return summary(title);
    const it = queue[idx], q = it.q;
    const card = el("div", "card"), head = el("div", "q-head");
    head.append(el("span", "q-no", `Câu ${idx + 1}/${queue.length}`), ...it.codes.map(c => el("span", "chip", c)));
    if (q.topic) head.append(el("span", "chip", q.topic));
    if (typeof StudyBookmarks !== "undefined") head.append(StudyBookmarks.button(it.codes[0].toLowerCase(), q));
    card.append(head, el("p", "q-text", q.q));

    const feedback = el("div", "feedback");
    nextBtn = el("button", "main lg", idx + 1 >= queue.length ? "Xem kết quả" : "Câu tiếp →");
    nextBtn.hidden = true;
    nextBtn.onclick = () => { idx++; show(title); };

    const order = [...q.options.keys()];
    const box = ReviewCommon.optionsList(q, o => {
      const ok = o === q.answer;
      if (ok) right++;
      ReviewCommon.reveal(box, q, o);
      applyAnswer(it, ok, false);
      feedback.className = "feedback " + (ok ? "ok" : "bad");
      feedback.textContent = ok ? "✓ Chính xác!" : "✗ Chưa đúng — đã đưa vào danh sách cần ôn.";
      const ex = ReviewCommon.explainBox(q);
      const guess = ok ? el("button", "guess-btn", "🤔 Mình đoán thôi") : null;
      if (guess) {
        guess.type = "button";
        guess.onclick = () => {
          applyAnswer(it, true, true);
          feedback.textContent = "🤔 Đã đánh dấu chưa chắc — sẽ hẹn ôn lại từ ngày mai.";
          guess.disabled = true;
          nextBtn.focus();
        };
      }
      card.append(...[feedback, ex, guess, nextBtn].filter(Boolean));
      nextBtn.hidden = false;
      nextBtn.focus();
    }, ReviewCommon.keepOrder(q) ? order : ReviewCommon.shuffle(order));

    card.append(box, el("p", "muted kb-hint", "Phím 1–6 hoặc A–F chọn đáp án; Enter hoặc → sang câu tiếp."));
    root.replaceChildren(card);
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowRight") { if (nextBtn?.isConnected && !nextBtn.hidden) nextBtn.click(); return; }
    if (e.key.length !== 1) return;
    const k = e.key.toUpperCase();
    if (k === "U") { root.querySelector(".guess-btn:not(:disabled)")?.click(); return; }
    const i = /[1-6]/.test(k) ? +k - 1 : ReviewCommon.LETTERS.indexOf(k);
    root.querySelectorAll("button.opt:not(:disabled)")[i]?.click();
  }

  function summary(title) {
    const card = el("div", "card");
    const pct = queue.length ? Math.round((right / queue.length) * 100) : 0;
    card.append(
      el("h2", "", "Hoàn thành luyện nhanh"),
      el("p", "", (title ? `Chủ đề/từ khóa: "${title}". ` : "") + `Đúng ${right}/${queue.length} câu (${pct}%).`)
    );
    const acts = el("div", "actions");
    const again = el("button", "main lg", "Luyện lại");
    again.onclick = () => start(root);
    const home = el("a", "btn lg", "← Về trang Ôn tập");
    home.href = "../study.html";
    acts.append(again, home);
    card.append(acts);
    root.replaceChildren(card);
  }

  async function start(rootEl) {
    root = rootEl; idx = right = 0; counted = false;
    if (!keysOn) { keysOn = true; document.addEventListener("keydown", onKey); }
    const { title, items } = readQueue();
    if (!items.length) {
      const card = el("div", "card");
      card.append(
        el("h2", "", "Chưa có bộ câu hỏi luyện nhanh"),
        el("p", "muted", "Hãy tìm câu hỏi trên trang Ôn tập rồi bấm “Luyện nhanh N câu kết quả này”.")
      );
      const home = el("a", "btn main lg", "← Về trang Ôn tập");
      home.href = "../study.html";
      card.append(home);
      root.replaceChildren(card);
      return;
    }
    root.replaceChildren(el("p", "muted", "Đang tải câu hỏi luyện nhanh…"));
    const codes = [...new Set(items.flatMap(it => it.codes))];
    const banks = {};
    await Promise.all(codes.map(async c => { banks[c] = await ReviewCommon.loadBank(c); }));
    queue = items.map(it => {
      const q = it.codes.map(c => banks[c]?.get(it.key)).find(Boolean);
      return q ? { key: it.key, codes: it.codes, q } : null;
    }).filter(Boolean);
    if (!queue.length) {
      root.replaceChildren(el("p", "muted", "Không tải được nội dung câu hỏi cho phiên luyện nhanh."));
      return;
    }
    show(title);
  }

  return { QKEY, start };
})();
