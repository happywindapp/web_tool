// Game #7: Leo tháp — 15 tầng, mốc an toàn 5 & 10, 3 mạng, 3 quyền trợ giúp, dùng lại GameMcqCard.
const GameKnowledgeTower = (() => {
  const TOTAL_FLOORS = 15, SAFE_FLOORS = [5, 10], MAX_LIVES = 3;

  function fallbackFloor(cleared) {
    if (cleared >= 10) return 10;
    if (cleared >= 5) return 5;
    return 0;
  }

  function tierForFloor(floor) {
    if (floor <= 5) return 0;
    if (floor <= 10) return 1;
    return 2;
  }

  function buildPools(bank, wrongMap, qHashFn, rng, topic) {
    const src = (bank || []).filter(q => q && Array.isArray(q.options) && q.options.length >= 2 && (!topic || q.topic === topic));
    const map = wrongMap && typeof wrongMap === "object" ? wrongMap : {};
    const fresh = [], wrongList = [];
    for (const q of src) {
      const rec = typeof qHashFn === "function" ? map[qHashFn(q)] : null;
      if (rec && Number(rec.miss) > 0) wrongList.push({ q, miss: Number(rec.miss) || 1 });
      else fresh.push(q);
    }
    const freshShuffled = rng.shuffle(fresh);
    const wrongSorted = rng.shuffle(wrongList).sort((a, b) => b.miss - a.miss).map(x => x.q);
    const tier0 = [...freshShuffled, ...wrongSorted];
    const tier1 = rng.shuffle([...freshShuffled, ...wrongSorted]);
    const tier2 = [...wrongSorted, ...freshShuffled];
    return [tier0, tier1, tier2];
  }

  function drawFromTier(pools, tier, used) {
    const list = pools[tier] || [];
    for (const q of list) {
      if (!used.has(q)) { used.add(q); return q; }
    }
    for (const p of pools) {
      for (const q of p) {
        if (!used.has(q)) { used.add(q); return q; }
      }
    }
    return list[0] || null;
  }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const wkey = ctx.exam?.wkey || "";
    const wrongMap = (typeof StudyProgress !== "undefined" && wkey) ? StudyProgress.readWrongMap(wkey) : null;
    const qHashFn = typeof StudyProgress !== "undefined" ? StudyProgress.qHash : null;
    const pools = buildPools(ctx.data.bank, wrongMap, qHashFn, ctx.rng, ctx.opts.topic);
    if (!pools[0].length) {
      ctx.root.replaceChildren(el("div", "card", "Không đủ câu hỏi cho chế độ Leo tháp."));
      return () => {};
    }

    let cleared = 0, bestFloor = 0, lives = MAX_LIVES, ended = false, curQ = null;
    const used = new Set();
    const helps = { fifty: true, diagram: true, swap: true };

    const card = el("div", "g-card");
    const head = el("div", "tower-head");
    const topRow = el("div", "boss-row");
    const floorChip = el("span", "chip");
    const lifeChip = el("span", "chip bad");
    const bestChip = el("span", "chip ok");
    topRow.append(floorChip, lifeChip, bestChip);
    const ladder = el("div", "tower-steps");
    const stepNodes = [];
    for (let f = 1; f <= TOTAL_FLOORS; f++) {
      const s = el("span", "tower-step" + (SAFE_FLOORS.includes(f) ? " is-safe" : ""), String(f));
      ladder.append(s);
      stepNodes.push(s);
    }
    const helpRow = el("div", "tower-helps");
    const bFifty = el("button", "sm warn", "50/50 Loại 2 phương án");
    const bDiag = el("button", "sm", "Xem sơ đồ");
    const bSwap = el("button", "sm", "Đổi câu");
    [bFifty, bDiag, bSwap].forEach(b => { b.type = "button"; });
    helpRow.append(bFifty, bDiag, bSwap);
    head.append(topRow, ladder, helpRow);
    card.append(head);
    ctx.root.replaceChildren(card);

    let mcq = null;
    const destroyMcq = () => { if (mcq) { mcq.destroy(); mcq = null; } };

    const syncHud = () => {
      const curFloor = Math.min(cleared + 1, TOTAL_FLOORS);
      const tier = tierForFloor(curFloor);
      const tierName = tier === 0 ? "Dễ" : tier === 1 ? "Trung bình" : "Khó";
      floorChip.textContent = "Tầng " + curFloor + "/" + TOTAL_FLOORS + " · " + tierName;
      lifeChip.textContent = "♥".repeat(Math.max(0, lives)) + "♡".repeat(Math.max(0, MAX_LIVES - lives)) + " (" + lives + " mạng)";
      bestChip.textContent = "Cao nhất: T" + bestFloor;
      stepNodes.forEach((n, idx) => {
        const f = idx + 1;
        n.classList.toggle("is-done", f <= cleared);
        n.classList.toggle("is-cur", f === curFloor && cleared < TOTAL_FLOORS);
      });
      const locked = mcq ? mcq.isLocked() : false;
      bFifty.disabled = ended || locked || !helps.fifty || !curQ || !!curQ.fixed || (curQ.options.length < 4);
      bDiag.disabled = ended || !helps.diagram || !curQ;
      bSwap.disabled = ended || locked || !helps.swap;
    };

    function finishTower() {
      if (ended) return;
      ended = true;
      destroyMcq();
      const pct = Math.round((bestFloor / TOTAL_FLOORS) * 100);
      ctx.finish({ score: bestFloor, stars: GameEngine.calcStars(pct), win: bestFloor >= TOTAL_FLOORS });
    }

    function nextQuestion() {
      if (ended || cleared >= TOTAL_FLOORS || lives <= 0) { finishTower(); return; }
      const targetFloor = cleared + 1;
      curQ = drawFromTier(pools, tierForFloor(targetFloor), used);
      if (!curQ) { finishTower(); return; }
      mcq.show(curQ, ctx.rng);
      syncHud();
    }

    bFifty.onclick = () => {
      if (!helps.fifty || !mcq || !curQ || curQ.fixed) return;
      if (mcq.hideTwoWrong(ctx.rng)) { helps.fifty = false; syncHud(); }
    };
    bDiag.onclick = () => {
      if (!helps.diagram || !curQ) return;
      helps.diagram = false;
      syncHud();
      const url = ctx.links.flowchart(curQ.topic || "");
      try { window.open(url, "_blank", "noopener"); } catch { /* ignore */ }
    };
    bSwap.onclick = () => {
      if (!helps.swap || !mcq || mcq.isLocked()) return;
      helps.swap = false;
      nextQuestion();
    };

    mcq = GameMcqCard.mount(card, {
      onAnswer({ q, ok }) {
        if (ended) return;
        let heading = "";
        if (ok) {
          cleared++;
          if (cleared > bestFloor) bestFloor = cleared;
          ctx.correct({ ...q, points: 1 });
          ctx.record(q, true);
          heading = cleared >= TOTAL_FLOORS
            ? "Chinh phục đỉnh tháp tầng 15!"
            : (SAFE_FLOORS.includes(cleared) ? ("Đạt mốc an toàn tầng " + cleared + "!") : ("Vượt tầng " + cleared + "!"));
        } else {
          lives--;
          const dropTo = fallbackFloor(cleared);
          cleared = dropTo;
          ctx.wrong(q, { answer: q.options[q.answer], explain: q.explain || "", topic: q.topic || "" });
          ctx.record(q, false);
          heading = lives <= 0
            ? "Hết mạng! Dừng ở tầng cao nhất " + bestFloor + "."
            : ("Sai! Mất 1 mạng, rơi về " + (dropTo ? ("mốc an toàn tầng " + dropTo) : "chân tháp (tầng 1)") + ".");
        }
        syncHud();
        const doneNow = cleared >= TOTAL_FLOORS || lives <= 0;
        mcq.showFeedback({
          ok, heading,
          answerText: q.options[q.answer],
          explain: q.explain || "",
          nextLabel: doneNow ? "Xem kết quả" : ("Lên tầng " + (cleared + 1) + " →")
        });
      },
      onNext() {
        if (ended) return;
        if (cleared >= TOTAL_FLOORS || lives <= 0) finishTower();
        else nextQuestion();
      }
    });

    nextQuestion();
    return () => { ended = true; destroyMcq(); };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "knowledge-tower", setup });
  return { fallbackFloor, tierForFloor, buildPools, drawFromTier, TOTAL_FLOORS, SAFE_FLOORS, MAX_LIVES };
})();
