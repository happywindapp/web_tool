// Game #3: Phân làn — kéo hoặc chạm chọn để đưa bước Swimlane và câu hỏi về đúng làn chủ thể.
const GameSwimlaneSort = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const pool = GameSwimlaneActors.buildPool(ctx.data);
    if (pool.cards.length < GameSwimlaneActors.MIN_CARDS || pool.lanes.length < 2) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa đủ thẻ chủ thể (cần ≥ 8)."));
      return () => {};
    }

    const deck = GameSwimlaneActors.buildRound(pool, ctx.rng, GameSwimlaneActors.ROUND_CARDS);
    const placed = new Map(pool.lanes.map(l => [l.key, []]));
    let idx = 0, locked = false, ended = false, dd = null;

    const card = el("div", "g-card");
    const meta = el("div", "g-meta");
    const mProg = el("span", "chip");
    const mSrc = el("span", "chip");
    meta.append(mProg, mSrc);

    const activeWrap = el("div", "lane-active");
    const hint = el("p", "muted lane-hint", "Kéo thẻ vào đúng làn chủ thể bên dưới (hoặc chạm/bấm thẳng vào làn, phím Tab/Enter).");
    const board = el("div", "lane-board");
    const fb = el("div", "g-fb");
    const nextRow = el("div", "actions");
    const btnNext = el("button", "main", "Thẻ tiếp →");
    btnNext.type = "button";
    fb.hidden = nextRow.hidden = true;
    nextRow.append(btnNext);
    card.append(meta, activeWrap, hint, board, fb, nextRow);
    ctx.root.replaceChildren(card);

    const clearDd = () => { if (dd) { dd.destroy(); dd = null; } };

    function renderLanes() {
      board.replaceChildren();
      for (const l of pool.lanes) {
        const zone = el("div", "lane-zone");
        zone.dataset.drop = l.key;
        zone.setAttribute("tabindex", "0");
        const head = el("div", "venn-zh");
        const list = placed.get(l.key);
        head.append(el("span", null, l.name), el("span", "chip", String(list.length)));
        const itemsEl = el("div", "lane-items");
        for (const it of list) itemsEl.append(el("div", "venn-placed", it));
        if (!list.length) itemsEl.append(el("div", "muted venn-empty", "Thả vào đây"));
        zone.append(head, itemsEl);
        zone.onclick = () => { if (!locked && !ended) evaluate(l.key, zone); };
        board.append(zone);
      }
      if (dd) dd.refresh();
    }

    function renderCard() {
      if (idx >= deck.length) { finishGame(); return; }
      locked = false;
      const cur = deck[idx];
      mProg.textContent = "Thẻ " + (idx + 1) + "/" + deck.length;
      mSrc.textContent = cur.source === "swimlane" ? "Swimlane" : "Ngân hàng đề";
      mSrc.className = cur.source === "swimlane" ? "chip ok" : "chip";
      activeWrap.replaceChildren();
      const dragCard = el("div", "lane-card");
      dragCard.dataset.drag = cur.id;
      dragCard.setAttribute("tabindex", "0");
      dragCard.append(el("div", "lane-card-t", cur.text));
      if (cur.sub) dragCard.append(el("div", "lane-card-sub", cur.sub));
      activeWrap.append(dragCard);
      fb.hidden = nextRow.hidden = true;
      renderLanes();
    }

    function evaluate(laneKey, zoneEl) {
      if (locked || ended || idx >= deck.length) return false;
      locked = true;
      const cur = deck[idx];
      const ok = laneKey === cur.actorKey;
      const shortLbl = cur.text.length > 52 ? cur.text.slice(0, 49) + "…" : cur.text;
      if (ok) {
        placed.get(cur.actorKey).push(shortLbl);
        ctx.correct({ title: cur.text });
        fb.className = "g-fb ok";
        fb.replaceChildren(
          el("b", null, "Đúng làn: " + cur.actorName),
          cur.explain ? el("div", "g-exp", cur.explain) : el("div", "muted", "Đã xếp vào làn " + cur.actorName + ".")
        );
      } else {
        if (zoneEl) {
          zoneEl.classList.add("is-wrong");
          setTimeout(() => zoneEl.classList.remove("is-wrong"), 450);
        }
        ctx.wrong(
          cur.q || { title: cur.text },
          { answer: cur.actorName, explain: cur.explain || "", topic: cur.topic || "" }
        );
        if (cur.source === "bank" && cur.q) ctx.record(cur.q, false, { seen: false });
        fb.className = "g-fb bad";
        fb.replaceChildren(
          el("b", null, "Chưa đúng làn!"),
          el("div", null, "Chủ thể đúng: " + cur.actorName),
          el("div", "g-exp", cur.explain || "")
        );
      }
      const dragEl = activeWrap.querySelector("[data-drag]");
      if (dragEl) dragEl.setAttribute("disabled", "true");
      renderLanes();
      fb.hidden = false;
      btnNext.textContent = idx + 1 >= deck.length ? "Xem kết quả" : "Thẻ tiếp →";
      nextRow.hidden = false;
      return ok;
    }

    function finishGame() {
      if (ended) return;
      ended = true;
      clearDd();
      document.removeEventListener("keydown", onKey);
      ctx.finish();
    }

    const advance = () => {
      if (!locked || ended) return;
      idx++;
      if (idx >= deck.length) finishGame();
      else renderCard();
    };
    btnNext.onclick = advance;

    const onKey = e => {
      if (ended) return;
      if (locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); advance(); }
    };
    document.addEventListener("keydown", onKey);

    dd = DragDrop.attach(card, {
      cardSelector: "[data-drag]",
      dropSelector: "[data-drop]",
      onDrop: (cardEl, zoneEl) => evaluate(zoneEl.dataset.drop, zoneEl)
    });
    renderCard();

    return () => {
      ended = true;
      clearDd();
      document.removeEventListener("keydown", onKey);
    };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "swimlane-sort", setup });
  return { setup };
})();
