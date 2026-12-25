// Game #5: Đúng/Sai tốc độ — phán đoán nhanh phương án ghép với câu hỏi.
const GameTrueFalseSprint = (() => {
  const NEG_RE = /(?:^|[^\p{L}])(không đúng|sai|ngoại trừ|không phải)(?:$|[^\p{L}])/iu;
  const CAPS_KHONG = /(?:^|[^\p{L}])KHÔNG(?:$|[^\p{L}])/u;
  const RELAXED_TURNS = 20;
  const TIMED_SECONDS = 60;

  function isEligible(q) {
    if (!q || q.fixed || !Array.isArray(q.options) || q.options.length < 2) return false;
    if (typeof q.answer !== "number" || q.answer < 0 || q.answer >= q.options.length) return false;
    const text = String(q.q || "");
    return !NEG_RE.test(text) && !CAPS_KHONG.test(text);
  }

  function buildDeck(bank, rng, count, topic) {
    let pool = (bank || []).filter(isEligible);
    if (topic) {
      const byTopic = pool.filter(q => q.topic === topic);
      if (byTopic.length) pool = byTopic;
    }
    if (!pool.length) return [];
    const n = Math.max(1, Number(count) || RELAXED_TURNS);
    const half = Math.floor(n / 2);
    const flags = Array(half).fill(true).concat(Array(n - half).fill(false));
    const truthFlags = rng.shuffle(flags);
    let bag = rng.shuffle(pool);
    let bi = 0;
    const deck = [];
    for (let i = 0; i < n; i++) {
      if (bi >= bag.length) { bag = rng.shuffle(pool); bi = 0; }
      const q = bag[bi++];
      const isTrue = truthFlags[i];
      let shownIdx = q.answer;
      if (!isTrue) {
        const wrongIdxs = [];
        for (let k = 0; k < q.options.length; k++) if (k !== q.answer) wrongIdxs.push(k);
        shownIdx = rng.pick(wrongIdxs);
      }
      deck.push({ q, isTrue, shownText: q.options[shownIdx], correctText: q.options[q.answer] });
    }
    return deck;
  }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const timed = !!ctx.opts.timed;
    const totalTurns = timed ? 120 : RELAXED_TURNS;
    const deck = buildDeck(ctx.data.bank, ctx.rng, totalTurns, ctx.opts.topic);
    if (!deck.length) {
      ctx.root.replaceChildren(el("div", "card", "Không có câu hỏi phù hợp cho Đúng/Sai tốc độ."));
      return () => {};
    }

    let idx = 0, locked = false, ended = false, leftSec = TIMED_SECONDS, swipeStart = null;
    const card = el("div", "g-card");
    const meta = el("div", "g-meta");
    const turnLbl = el("span", "chip");
    const topicLbl = el("span", "muted");
    const timerBadge = el("span", "tf-timer");
    meta.append(turnLbl, topicLbl);
    if (timed) meta.append(timerBadge);

    const qEl = el("p", "g-q");
    const claimEl = el("div", "g-claim");
    const btns = el("div", "tf-btns");
    const btnFalse = el("button", "tf-btn tf-bad", "← Sai");
    const btnTrue = el("button", "tf-btn tf-ok", "Đúng →");
    btnFalse.type = btnTrue.type = "button";
    btnFalse.dataset.choice = "false";
    btnTrue.dataset.choice = "true";
    btns.append(btnFalse, btnTrue);

    const fb = el("div", "g-fb");
    fb.hidden = true;
    const nextRow = el("div", "actions");
    const btnNext = el("button", "main", "Câu tiếp →");
    btnNext.type = "button";
    nextRow.append(btnNext);
    nextRow.hidden = true;

    const hint = el("p", "muted", "Phím ← (Sai) / → (Đúng) hoặc quẹt trái/phải trên thẻ phương án.");
    hint.style.margin = "10px 0 0";
    hint.style.fontSize = "13px";
    card.append(meta, qEl, claimEl, btns, fb, nextRow, hint);
    ctx.root.replaceChildren(card);

    function syncTimer() {
      timerBadge.textContent = "Còn " + leftSec + "s";
      timerBadge.classList.toggle("low", leftSec <= 10);
    }

    function renderTurn() {
      if (idx >= deck.length) { finishGame(); return; }
      locked = false;
      const cur = deck[idx];
      turnLbl.textContent = timed ? ("Câu " + (idx + 1)) : ("Câu " + (idx + 1) + "/" + deck.length);
      topicLbl.textContent = cur.q.topic || "";
      qEl.textContent = cur.q.q;
      claimEl.textContent = "Phương án: " + cur.shownText;
      btnFalse.disabled = btnTrue.disabled = false;
      fb.hidden = true;
      nextRow.hidden = true;
    }

    function answer(choice) {
      if (locked || ended) return;
      locked = true;
      btnFalse.disabled = btnTrue.disabled = true;
      const cur = deck[idx];
      const ok = choice === cur.isTrue;
      if (ok) {
        ctx.correct(cur.q);
      } else {
        ctx.wrong(cur.q, { answer: cur.correctText, explain: cur.q.explain || "", topic: cur.q.topic || "" });
        ctx.record(cur.q, false, { seen: false });
      }
      fb.className = "g-fb " + (ok ? "ok" : "bad");
      fb.replaceChildren(
        el("b", null, (ok ? "Chính xác! " : "Chưa đúng! ") + "Phát biểu ghép trên là " + (cur.isTrue ? "ĐÚNG." : "SAI.")),
        el("div", null, "Đáp án đúng: " + cur.correctText),
        cur.q.explain ? el("div", "g-exp", cur.q.explain) : el("div", "g-exp", "")
      );
      fb.hidden = false;
      btnNext.textContent = (!timed && idx + 1 >= deck.length) ? "Xem kết quả" : "Câu tiếp →";
      nextRow.hidden = false;
    }

    function advance() {
      if (!locked || ended) return;
      idx++;
      if (!timed && idx >= deck.length) { finishGame(); return; }
      renderTurn();
    }

    let timerId = null;
    function finishGame() {
      if (ended) return;
      ended = true;
      if (timerId) { clearInterval(timerId); timerId = null; }
      ctx.finish();
    }

    if (timed) {
      syncTimer();
      timerId = setInterval(() => {
        if (ended || document.hidden) return;
        leftSec--;
        syncTimer();
        if (leftSec <= 0) finishGame();
      }, 1000);
    }

    btnFalse.onclick = () => answer(false);
    btnTrue.onclick = () => answer(true);
    btnNext.onclick = () => advance();

    const onDown = e => { swipeStart = { x: e.clientX, y: e.clientY }; };
    const onUp = e => {
      if (!swipeStart || locked || ended) { swipeStart = null; return; }
      const dx = e.clientX - swipeStart.x;
      const dy = e.clientY - swipeStart.y;
      swipeStart = null;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)) answer(dx > 0);
    };
    claimEl.addEventListener("pointerdown", onDown);
    claimEl.addEventListener("pointerup", onUp);

    const onKey = e => {
      if (ended) return;
      if (!locked && e.key === "ArrowLeft") { e.preventDefault(); answer(false); }
      else if (!locked && e.key === "ArrowRight") { e.preventDefault(); answer(true); }
      else if (locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); advance(); }
    };
    document.addEventListener("keydown", onKey);
    renderTurn();

    return () => {
      ended = true;
      if (timerId) clearInterval(timerId);
      document.removeEventListener("keydown", onKey);
      claimEl.removeEventListener("pointerdown", onDown);
      claimEl.removeEventListener("pointerup", onUp);
    };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "true-false-sprint", setup });
  return { isEligible, buildDeck, RELAXED_TURNS, TIMED_SECONDS };
})();
