// Game #12: Lật thẻ con số — lật 2 thẻ ghép đúng mốc giá trị và ý nghĩa.
const GameNumberFlipMatch = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 600;
    const targetPairs = isMobile ? GameNumberFlipLogic.MOBILE_PAIRS : GameNumberFlipLogic.DESKTOP_PAIRS;
    const deck = GameNumberFlipLogic.buildDeck(
      ctx.data?.diagram?.numbers || [],
      { topic: ctx.opts.topic, targetPairs },
      ctx.rng
    );
    if (deck.pairs.length < GameNumberFlipLogic.MIN_PAIRS) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa đủ con số cần nhớ khác nhau (cần ≥ 4)."));
      return () => {};
    }

    let first = null, second = null, busy = false, ended = false, flipTimer = null;
    const matched = new Set();
    const btnById = new Map();

    const card = el("div", "g-card");
    const meta = el("div", "g-meta");
    const progChip = el("span", "chip");
    const hintText = el("span", "muted", "Lật 2 thẻ để ghép Con số ↔ Ý nghĩa");
    meta.append(progChip, hintText);

    const preview = el("div", "nf-preview");
    preview.hidden = true;
    const grid = el("div", "nf-grid");
    const fb = el("div", "g-fb");
    fb.hidden = true;

    card.append(meta, preview, grid, fb);
    ctx.root.replaceChildren(card);

    const stopTimer = () => { if (flipTimer) { clearTimeout(flipTimer); flipTimer = null; } };

    const syncProg = () => {
      progChip.textContent = "Đã ghép " + matched.size + "/" + deck.pairs.length + " cặp";
    };

    function showPreview(c) {
      const sideLabel = c.side === "value" ? "Con số" : "Ý nghĩa";
      const kindLbl = GameNumberFlipLogic.KIND_LABEL[c.kind] || "";
      preview.replaceChildren(
        el("span", "chip", sideLabel + (kindLbl ? " · " + kindLbl : "")),
        el("span", "nf-preview-txt", c.text)
      );
      preview.hidden = false;
    }

    function updateCardView(c) {
      const btn = btnById.get(c.id);
      if (!btn) return;
      const isMatch = matched.has(c.pairId);
      const isUp = isMatch || first?.id === c.id || second?.id === c.id;
      btn.className = "nf-card" + (isUp ? " is-up" : "") + (isMatch ? " is-matched" : "") +
        (c.side === "value" ? " is-val" : " is-mean");
      btn.disabled = isMatch;
      btn.setAttribute("aria-pressed", String(isUp));
      btn.replaceChildren();
      if (!isUp) {
        btn.append(
          el("span", "nf-back-q", "?"),
          el("span", "nf-back-sub", c.side === "value" ? "Con số" : "Ý nghĩa")
        );
      } else {
        const tag = c.side === "value" ? "Con số" : (GameNumberFlipLogic.KIND_LABEL[c.kind] || "Ý nghĩa");
        btn.append(el("span", "nf-tag", tag), el("span", "nf-txt", c.shortText));
      }
    }

    function onFlip(c) {
      if (ended || busy || matched.has(c.pairId)) return;
      if (first && first.id === c.id) return;
      showPreview(c);
      if (!first) {
        first = c;
        updateCardView(c);
        return;
      }
      second = c;
      updateCardView(c);

      if (first.pairId === second.pairId && first.side !== second.side) {
        const valCard = first.side === "value" ? first : second;
        const meanCard = first.side === "meaning" ? first : second;
        matched.add(first.pairId);
        const a = first, b = second;
        first = second = null;
        updateCardView(a);
        updateCardView(b);
        ctx.correct({ title: valCard.text + " — " + meanCard.shortText });
        fb.className = "g-fb ok";
        fb.replaceChildren(el("b", null, "Khớp cặp!"), el("div", null, valCard.text + ": " + meanCard.text));
        fb.hidden = false;
        syncProg();
        if (matched.size >= deck.pairs.length) {
          ended = true;
          stopTimer();
          ctx.finish();
        }
      } else {
        busy = true;
        const a = first, b = second;
        ctx.wrong(
          { title: a.shortText + " ↔ " + b.shortText },
          { answer: "Hai thẻ không cùng một mốc số liệu", topic: a.topic || b.topic || "", q: a.q || b.q || "" }
        );
        fb.className = "g-fb bad";
        fb.replaceChildren(el("b", null, "Chưa khớp — úp thẻ lại sau giây lát."));
        fb.hidden = false;
        flipTimer = setTimeout(() => {
          flipTimer = null;
          if (ended) return;
          first = second = null;
          busy = false;
          updateCardView(a);
          updateCardView(b);
        }, 900);
      }
    }

    for (const c of deck.cards) {
      const btn = el("button", "nf-card");
      btn.type = "button";
      btn.dataset.cardId = c.id;
      btn.dataset.pairId = c.pairId;
      btn.onclick = () => onFlip(c);
      btnById.set(c.id, btn);
      updateCardView(c);
      grid.append(btn);
    }

    syncProg();
    return () => { ended = true; stopTimer(); };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "number-flip-match", setup });
  return { setup };
})();
