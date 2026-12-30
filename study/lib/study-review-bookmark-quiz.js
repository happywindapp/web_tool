// Chế độ tự kiểm tra tương tác trên tập câu đã đánh dấu (study/review.html?mode=bookmark).
const ReviewBookmarkQuiz = (() => {
  const { el } = ReviewCommon;

  function start(root, items, { onBack }) {
    const deck = ReviewCommon.shuffle(items.filter(r => r && r.q));
    if (!deck.length) { onBack(); return; }
    let idx = 0, right = 0, nextBtn = null;

    function cleanup() { document.removeEventListener("keydown", onKey); }
    function back() { cleanup(); onBack(); }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight" || e.key === "Enter") { if (nextBtn?.isConnected && !nextBtn.hidden) { e.preventDefault(); nextBtn.click(); } return; }
      if (e.key.length !== 1) return;
      const k = e.key.toUpperCase();
      const i = /[1-6]/.test(k) ? +k - 1 : ReviewCommon.LETTERS.indexOf(k);
      root.querySelectorAll("button.opt:not(:disabled)")[i]?.click();
    }
    document.addEventListener("keydown", onKey);

    function summary() {
      cleanup();
      const card = el("div", "card");
      card.append(
        el("h2", "", "Kết quả tự kiểm tra câu đã lưu"),
        el("p", "", `Đúng ${right}/${deck.length} câu (${Math.round(right / deck.length * 100)}%).`)
      );
      const acts = el("div", "actions");
      const again = el("button", "main lg", "Luyện lại bộ này"), ret = el("button", "lg", "← Quay lại danh sách");
      again.onclick = () => start(root, items, { onBack });
      ret.onclick = onBack;
      acts.append(again, ret);
      card.append(acts);
      root.replaceChildren(card);
    }

    function show() {
      if (idx >= deck.length) return summary();
      const r = deck[idx], q = r.q, codes = r.codes || [ReviewCommon.codeOf(r.slug)];
      const bar = el("div", "bm-bar no-print");
      const retBtn = el("button", "sm", "← Quay lại danh sách"); retBtn.onclick = back;
      bar.append(retBtn, el("span", "muted", `Tự kiểm tra câu đã lưu: ${idx + 1}/${deck.length} · Đúng ${right}`));

      const card = el("div", "card"), head = el("div", "q-head");
      head.append(el("span", "q-no", `Câu ${idx + 1}/${deck.length}`), ...codes.map(c => el("span", "chip", c)), el("span", "chip", q.topic || ""));
      card.append(head, el("p", "q-text", q.q));

      const feedback = el("div", "feedback");
      nextBtn = el("button", "main lg", idx + 1 >= deck.length ? "Xem kết quả" : "Câu tiếp →");
      nextBtn.hidden = true; nextBtn.onclick = () => { idx++; show(); };

      const order = [...q.options.keys()];
      const box = ReviewCommon.optionsList(q, o => {
        const ok = o === q.answer;
        if (ok) right++;
        ReviewCommon.reveal(box, q, o);
        feedback.className = "feedback " + (ok ? "ok" : "bad");
        feedback.textContent = ok ? "✓ Chính xác!" : "✗ Chưa đúng.";
        const ex = ReviewCommon.explainBox(q);
        const noteBox = r.note ? el("div", "explain", "📝 Ghi chú của bạn: " + r.note) : null;
        const fc = q.topic ? Object.assign(el("a", "fc-link no-print", "Xem sơ đồ chủ đề →"), { href: `${codes[0]}-flowchart.html#topic=${encodeURIComponent(q.topic)}` }) : null;
        if (typeof StudySeen !== "undefined") StudySeen.record([{ k: r.k, ok }]);
        card.append(...[feedback, ex, noteBox, fc, nextBtn].filter(Boolean));
        nextBtn.hidden = false; nextBtn.focus();
      }, ReviewCommon.keepOrder(q) ? order : ReviewCommon.shuffle(order));

      card.append(box, el("p", "muted kb-hint", "Phím 1–6 / A–F chọn đáp án; Enter hoặc → sang câu tiếp."));
      root.replaceChildren(bar, card);
    }

    show();
  }

  return { start };
})();
