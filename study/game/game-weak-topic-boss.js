// Game #6: Hạ boss chủ đề yếu — đánh boss tại chủ đề có nhiều câu sai nhất.
const GameWeakTopicBoss = (() => {
  const MIN_HP = 5, MAX_HP = 12, MAX_HEAL_OVER = 3, MAX_TURNS = 30;
  const clampHp = n => Math.max(MIN_HP, Math.min(MAX_HP, n));

  function listTopics(bank) {
    const map = new Map();
    for (const q of (bank || [])) {
      const t = q?.topic || "Chung";
      map.set(t, (map.get(t) || 0) + 1);
    }
    return [...map.entries()].map(([topic, count]) => ({ topic, count })).sort((a, b) => b.count - a.count);
  }

  function pickBoss(bank, wrongMap, qHashFn, now = Date.now()) {
    const stats = new Map();
    const map = wrongMap && typeof wrongMap === "object" ? wrongMap : null;
    if (map && typeof qHashFn === "function") {
      for (const q of (bank || [])) {
        if (!q) continue;
        const rec = map[qHashFn(q)];
        if (!rec) continue;
        const t = q.topic || "Chung";
        const cur = stats.get(t) || { topic: t, count: 0, due: 0, miss: 0 };
        cur.count++;
        if ((rec.dueAt || 0) <= now) cur.due++;
        cur.miss += Number(rec.miss) || 1;
        stats.set(t, cur);
      }
    }
    if (!stats.size) return { autoPicked: false, topic: "", wrongCount: 0, hp: MIN_HP, topics: listTopics(bank) };
    const top = [...stats.values()].sort((a, b) =>
      (b.count - a.count) || (b.due - a.due) || (b.miss - a.miss) || a.topic.localeCompare(b.topic)
    )[0];
    return { autoPicked: true, topic: top.topic, wrongCount: top.count, hp: clampHp(top.count), topics: listTopics(bank) };
  }

  function buildQueue(bank, topic, wrongMap, qHashFn, rng, now = Date.now()) {
    const inTopic = (bank || []).filter(q => q && (q.topic || "Chung") === topic);
    const map = wrongMap && typeof wrongMap === "object" ? wrongMap : {};
    const due = [], otherWrong = [], rest = [];
    for (const q of inTopic) {
      const rec = typeof qHashFn === "function" ? map[qHashFn(q)] : null;
      if (rec && (rec.dueAt || 0) <= now) due.push(q);
      else if (rec) otherWrong.push(q);
      else rest.push(q);
    }
    return [...rng.shuffle(due), ...rng.shuffle(otherWrong), ...rng.shuffle(rest)].slice(0, MAX_TURNS);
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
    const info = pickBoss(ctx.data.bank, wrongMap, qHashFn);
    let keyHandler = null;
    const setKey = fn => {
      if (keyHandler) document.removeEventListener("keydown", keyHandler);
      keyHandler = fn;
      if (fn) document.addEventListener("keydown", fn);
    };

    function startBattle(topic, initHp, wrongCount) {
      const queue = buildQueue(ctx.data.bank, topic, wrongMap, qHashFn, ctx.rng);
      if (!queue.length) { ctx.root.replaceChildren(el("div", "card", "Chủ đề chưa có câu hỏi.")); return; }
      const maxHp = initHp + MAX_HEAL_OVER;
      let hp = initHp, turn = 0, locked = false, ended = false, curOpts = [];

      const card = el("div", "g-card"), bHead = el("div", "boss-head"), bRow = el("div", "boss-row");
      const bHpTxt = el("span", "chip bad"), bTurnTxt = el("span", "chip");
      bRow.append(el("strong", null, "Boss: " + topic), bHpTxt, bTurnTxt);
      const bBar = el("div", "boss-bar"), bFill = el("div", "boss-fill");
      bBar.append(bFill);
      const bSub = el("span", "muted", wrongCount ? ("Có " + wrongCount + " câu hay sai · Đúng −1 HP, sai +1 HP") : "Chế độ luyện chủ đề · Đúng −1 HP, sai +1 HP");
      bSub.style.fontSize = "13px";
      bHead.append(bRow, bBar, bSub);
      const qEl = el("p", "g-q"), optsWrap = el("div", "boss-opts"), fb = el("div", "g-fb"), nextRow = el("div", "actions");
      fb.hidden = nextRow.hidden = true;
      const btnNext = el("button", "main", "Lượt tiếp →"); btnNext.type = "button";
      nextRow.append(btnNext);
      card.append(bHead, qEl, optsWrap, fb, nextRow);
      ctx.root.replaceChildren(card);

      const syncBoss = () => {
        bHpTxt.textContent = "HP " + hp + "/" + initHp + " (tối đa " + maxHp + ")";
        bTurnTxt.textContent = "Lượt " + Math.min(turn + 1, queue.length) + "/" + queue.length;
        bFill.style.width = Math.round((hp / maxHp) * 100) + "%";
      };

      function finishBattle() {
        if (ended) return;
        ended = true;
        setKey(null);
        ctx.finish();
      }

      function renderTurn() {
        if (hp <= 0 || turn >= queue.length) { finishBattle(); return; }
        locked = false;
        syncBoss();
        const q = queue[turn];
        qEl.textContent = q.q;
        const idxs = q.options.map((_, i) => i);
        curOpts = q.fixed ? idxs : ctx.rng.shuffle(idxs);
        optsWrap.replaceChildren();
        curOpts.forEach((origIdx, pos) => {
          const btn = el("button", "boss-opt", String.fromCharCode(65 + pos) + ". " + q.options[origIdx]);
          btn.type = "button";
          btn.dataset.orig = String(origIdx);
          btn.onclick = () => choose(origIdx, btn);
          optsWrap.append(btn);
        });
        fb.hidden = nextRow.hidden = true;
      }

      function choose(origIdx, clickedBtn) {
        if (locked || ended) return;
        locked = true;
        const q = queue[turn];
        const ok = origIdx === q.answer;
        optsWrap.querySelectorAll("button").forEach(b => {
          b.disabled = true;
          if (Number(b.dataset.orig) === q.answer) b.classList.add("is-ok");
        });
        if (!ok && clickedBtn) clickedBtn.classList.add("is-bad");
        if (ok) {
          hp = Math.max(0, hp - 1);
          ctx.correct(q);
          ctx.record(q, true);
        } else {
          hp = Math.min(maxHp, hp + 1);
          ctx.wrong(q, { answer: q.options[q.answer], explain: q.explain || "", topic: q.topic || "" });
          ctx.record(q, false);
        }
        syncBoss();
        fb.className = "g-fb " + (ok ? "ok" : "bad");
        fb.replaceChildren(
          el("b", null, ok ? (hp === 0 ? "Đòn quyết định! Đã hạ gục boss." : "Trúng đích! Boss −1 HP.") : "Trượt! Boss hồi +1 HP."),
          el("div", null, "Đáp án đúng: " + q.options[q.answer]),
          el("div", "g-exp", q.explain || "")
        );
        fb.hidden = false;
        btnNext.textContent = (hp <= 0 || turn + 1 >= queue.length) ? "Xem kết quả" : "Lượt tiếp →";
        nextRow.hidden = false;
      }

      const advance = () => {
        if (!locked || ended) return;
        turn++;
        if (hp <= 0 || turn >= queue.length) finishBattle();
        else renderTurn();
      };

      btnNext.onclick = advance;
      setKey(e => {
        if (ended) return;
        if (locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); advance(); return; }
        if (locked) return;
        const k = e.key.toUpperCase();
        const pos = /^[1-6]$/.test(k) ? Number(k) - 1 : (/^[A-F]$/.test(k) ? k.charCodeAt(0) - 65 : -1);
        if (pos >= 0 && pos < curOpts.length) { e.preventDefault(); choose(curOpts[pos], optsWrap.querySelectorAll("button")[pos]); }
      });
      renderTurn();
    }

    if (ctx.opts.topic && info.topics.some(t => t.topic === ctx.opts.topic)) {
      startBattle(ctx.opts.topic, info.autoPicked && info.topic === ctx.opts.topic ? info.hp : MIN_HP, info.topic === ctx.opts.topic ? info.wrongCount : 0);
    } else if (info.autoPicked) {
      startBattle(info.topic, info.hp, info.wrongCount);
    } else {
      const card = el("div", "g-card");
      card.append(
        el("h2", null, "Chọn chủ đề để khiêu chiến Boss"),
        el("p", "muted", "Chưa có câu sai nào được ghi nhận cho môn này. Chọn 1 chủ đề để bắt đầu (HP khởi đầu: " + MIN_HP + ").")
      );
      const grid = el("div", "boss-topics");
      for (const t of info.topics) {
        const b = el("button", "boss-topic"); b.type = "button";
        b.append(el("span", null, t.topic), el("span", "chip", t.count + " câu"));
        b.onclick = () => startBattle(t.topic, MIN_HP, 0);
        grid.append(b);
      }
      card.append(grid);
      ctx.root.replaceChildren(card);
    }

    return () => setKey(null);
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "weak-topic-boss", setup });
  return { pickBoss, buildQueue, listTopics, MIN_HP, MAX_HP, MAX_HEAL_OVER, MAX_TURNS };
})();
