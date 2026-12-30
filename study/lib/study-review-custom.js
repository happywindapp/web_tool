// Phiên luyện nhanh cắt ngang nhiều môn (đọc hàng đợi từ sessionStorage["study.search.queue"]).
const ReviewCustom = (() => {
  const { el, readWrongOrHistory, answerKey } = ReviewCommon, SP = StudyProgress;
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

  function resolveItems(items, banks) {
    return items.map(it => {
      const q = it.codes.map(c => banks[c]?.get(it.key)).find(Boolean);
      if (!q) return null;
      const ak = answerKey(q);
      const codes = it.codes.filter(c => { const cq = banks[c]?.get(it.key); return cq && answerKey(cq) === ak; });
      return codes.length ? { key: it.key, codes, q } : null;
    }).filter(Boolean);
  }

  function applyEntry(k, slug, kind, ok, now, unsure) {
    const wkey = `study.${slug}.wrong`, map = readWrongOrHistory(slug, now);
    if (!ok) {
      if (kind === "srs") SP.answerReinforce(wkey, k, false, now);
      SP.bump(map, k, false, now);
      SP.saveWrongMap(wkey, map);
      return "✗ Chưa đúng — đã đưa vào danh sách cần ôn.";
    }
    if (kind === "srs") {
      const res = SP.answerReinforce(wkey, k, true, now, unsure);
      if (res === "again") return "🤔 Đã đánh dấu chưa chắc — hẹn củng cố lại, chưa tính lần này.";
      if (res === "done") return "✓ Hoàn tất vòng củng cố.";
      return res === "next" ? `✓ Chính xác — hẹn củng cố lần cuối sau ${SP.REINFORCE_DAYS[1]} ngày.` : "✓ Chính xác (chưa đến hạn củng cố).";
    }
    if (kind === "wrong") {
      const before = map[k]?.streak || 0, due = SP.isDue(map[k], now), done = SP.bump(map, k, true, now, unsure);
      SP.saveWrongMap(wkey, map);
      if (unsure) return due ? "🤔 Đã đánh dấu chưa chắc — hẹn ôn lại, chưa tính lần này." : "🤔 Đã đánh dấu chưa chắc — giữ nguyên lịch ôn đang có.";
      if (done) return `✓ Đã khắc phục! Hẹn củng cố sau ${SP.REINFORCE_DAYS[0]} ngày.`;
      return (map[k]?.streak || 0) > before ? "✓ Đúng lần 1/2 — hẹn ôn lại từ ngày mai." : "✓ Chính xác (câu chưa đến hạn nên chưa tính).";
    }
    if (unsure) {
      SP.bump(map, k, true, now, true);
      SP.saveWrongMap(wkey, map);
      return "🤔 Đã đánh dấu chưa chắc — sẽ hẹn ôn lại từ ngày mai.";
    }
    return "✓ Chính xác!";
  }

  function apply(it, ok) {
    const now = Date.now();
    it.before = it.codes.map(c => {
      const slug = c.toLowerCase(), wkey = `study.${slug}.wrong`;
      const w = readWrongOrHistory(slug, now)[it.key], s = SP.readSrs(wkey)[it.key];
      return { slug, kind: w ? "wrong" : s ? "srs" : "none", wrong: w ? { ...w } : undefined, srs: s ? { ...s } : undefined };
    });
    const msgs = it.before.map(snap => applyEntry(it.key, snap.slug, snap.kind, ok, now, false));
    if (typeof StudySeen !== "undefined") StudySeen.record([{ k: it.key, ok }], now);
    if (typeof StudyActivity !== "undefined") StudyActivity.record({ ts: now, attempts: counted ? 0 : 1, answered: 1 });
    counted = true;
    return msgs[0];
  }

  function markGuess(it) {
    const now = Date.now();
    const snaps = it.before || [];
    for (const snap of snaps) {
      const wkey = `study.${snap.slug}.wrong`;
      // Chỉ gọi restoreEntry khi khoá .wrong đã tồn tại, tránh ghi {} đè mất câu sai suy từ .history.
      if (SP.readWrongMap(wkey) !== null) SP.restoreEntry(wkey, it.key, { wrong: snap.wrong, srs: snap.srs });
    }
    const msgs = snaps.map(snap => applyEntry(it.key, snap.slug, snap.kind, true, now, true));
    if (typeof StudySeen !== "undefined") StudySeen.record([{ k: it.key, ok: true, unsure: true }], now);
    return msgs[0] || "🤔 Đã đánh dấu chưa chắc — sẽ hẹn ôn lại từ ngày mai.";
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
      feedback.className = "feedback " + (ok ? "ok" : "bad");
      feedback.textContent = apply(it, ok);
      const ex = ReviewCommon.explainBox(q);
      const guess = ok ? el("button", "guess-btn", "🤔 Mình đoán thôi") : null;
      if (guess) {
        guess.type = "button";
        guess.onclick = () => {
          feedback.textContent = markGuess(it);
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
    queue = resolveItems(items, banks);
    if (!queue.length) {
      root.replaceChildren(el("p", "muted", "Không tải được nội dung câu hỏi cho phiên luyện nhanh."));
      return;
    }
    show(title);
  }

  return { QKEY, start, apply, markGuess, resolveItems };
})();
