// Game #13: Đoán thuật ngữ — đọc mô tả đã che đáp án và mở dần chữ cái (tối đa 3 gợi ý).
const GameTermGuess = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const rounds = GameTermGuessLogic.buildRound(ctx.data, ctx.opts.topic, ctx.rng);
    if (!rounds.length) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa đủ thuật ngữ ngắn trong cây kiến thức."));
      return () => {};
    }

    let idx = 0, locked = false, ended = false, hintsUsed = 0;
    let revealed = new Set();

    const card = el("div", "g-card");
    const meta = el("div", "g-meta");
    const mProg = el("span", "chip");
    const mPts = el("span", "chip ok");
    const mBranch = el("span", "chip");
    meta.append(mProg, mPts, mBranch);

    const noteEl = el("div", "g-claim tg-note");
    const tilesEl = el("div", "tg-tiles");

    const form = el("form", "tg-form");
    const input = el("input", "qc-input");
    input.type = "text";
    input.setAttribute("autocomplete", "off");
    input.placeholder = "Nhập thuật ngữ (không cần dấu)…";
    const btnCheck = el("button", "main", "Kiểm tra");
    btnCheck.type = "submit";
    const btnHint = el("button", "warn", "Gợi ý");
    btnHint.type = "button";
    const btnSkip = el("button", "danger", "Bỏ qua");
    btnSkip.type = "button";
    const actRow = el("div", "tg-acts");
    actRow.append(btnCheck, btnHint, btnSkip);
    form.append(input, actRow);

    const fb = el("div", "g-fb");
    const nextRow = el("div", "actions");
    const btnNext = el("button", "main", "Lượt tiếp →");
    btnNext.type = "button";
    fb.hidden = nextRow.hidden = true;
    nextRow.append(btnNext);

    card.append(meta, noteEl, tilesEl, form, fb, nextRow);
    ctx.root.replaceChildren(card);

    function renderTiles(answer, revealAll) {
      tilesEl.replaceChildren();
      const { chars } = GameTermGuessLogic.letterIndices(answer);
      let wordBox = el("div", "tg-word");
      chars.forEach((ch, i) => {
        if (/\s/.test(ch)) {
          if (wordBox.childNodes.length) { tilesEl.append(wordBox); wordBox = el("div", "tg-word"); }
          return;
        }
        const isAlphaNum = /[\p{L}\p{N}]/u.test(ch);
        const show = !isAlphaNum || revealAll || revealed.has(i);
        const box = el("span", "tg-box" + (show && isAlphaNum ? " is-open" : (!isAlphaNum ? " is-punct" : "")), show ? ch : "");
        wordBox.append(box);
      });
      if (wordBox.childNodes.length) tilesEl.append(wordBox);
    }

    function syncHintUi(answer) {
      const left = GameTermGuessLogic.MAX_HINTS - hintsUsed;
      const pts = GameTermGuessLogic.scoreForHints(hintsUsed);
      mPts.textContent = "Điểm lượt này: " + pts;
      const { idx: letterIdx } = GameTermGuessLogic.letterIndices(answer);
      const canMore = left > 0 && revealed.size < letterIdx.length;
      btnHint.textContent = "Gợi ý (còn " + left + ")";
      btnHint.disabled = locked || !canMore;
    }

    function conclude(ok) {
      locked = true;
      const term = rounds[idx];
      input.disabled = btnCheck.disabled = btnHint.disabled = btnSkip.disabled = true;
      renderTiles(term.answer, true);
      if (ok) {
        const pts = GameTermGuessLogic.scoreForHints(hintsUsed);
        ctx.correct({ title: term.answer, points: pts });
        fb.className = "g-fb ok";
        fb.replaceChildren(
          el("b", null, "Chính xác! (+" + pts + " điểm)"),
          el("div", null, term.fullName),
          el("div", "g-exp", term.note)
        );
      } else {
        ctx.wrong({ title: term.maskedNote }, { answer: term.fullName, explain: term.note, topic: term.topic });
        fb.className = "g-fb bad";
        fb.replaceChildren(
          el("b", null, "Đáp án: " + term.fullName),
          el("div", "g-exp", term.note)
        );
      }
      fb.hidden = false;
      btnNext.textContent = idx + 1 >= rounds.length ? "Xem kết quả" : "Lượt tiếp →";
      nextRow.hidden = false;
      btnNext.focus();
    }

    function renderTurn() {
      if (idx >= rounds.length) { finishGame(); return; }
      locked = false;
      hintsUsed = 0;
      revealed = new Set();
      const term = rounds[idx];
      mProg.textContent = "Lượt " + (idx + 1) + "/" + rounds.length;
      mBranch.textContent = term.branch || term.topic || "Thuật ngữ";
      noteEl.textContent = term.maskedNote;
      renderTiles(term.answer, false);
      input.value = "";
      input.disabled = btnCheck.disabled = btnSkip.disabled = false;
      input.setAttribute("aria-label", "Nhập thuật ngữ cho lượt " + (idx + 1));
      syncHintUi(term.answer);
      fb.hidden = nextRow.hidden = true;
      input.focus();
    }

    function finishGame() {
      if (ended) return;
      ended = true;
      ctx.finish();
    }

    form.onsubmit = e => {
      e.preventDefault();
      if (locked || ended) return;
      const term = rounds[idx];
      if (GameTermGuessLogic.checkGuess(input.value, term)) {
        conclude(true);
      } else {
        fb.className = "g-fb bad";
        fb.replaceChildren(el("b", null, "Chưa đúng — thử lại, dùng Gợi ý hoặc bấm Bỏ qua."));
        fb.hidden = false;
        input.focus();
      }
    };

    btnHint.onclick = () => {
      if (locked || ended || hintsUsed >= GameTermGuessLogic.MAX_HINTS) return;
      const term = rounds[idx];
      const opened = GameTermGuessLogic.revealNextHint(term.answer, revealed, ctx.rng);
      if (opened >= 0) {
        hintsUsed++;
        renderTiles(term.answer, false);
        syncHintUi(term.answer);
      }
    };

    btnSkip.onclick = () => { if (!locked && !ended) conclude(false); };
    btnNext.onclick = () => {
      if (!locked || ended) return;
      idx++;
      if (idx >= rounds.length) finishGame();
      else renderTurn();
    };

    renderTurn();
    return () => { ended = true; };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "term-guess", setup });
  return { setup };
})();
