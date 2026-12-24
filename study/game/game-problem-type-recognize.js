// Game #8: Nhận dạng dạng bài — đọc Đề cho / Đề hỏi để chọn đúng dạng bài tập tính toán.
const GameProblemTypeRecognize = (() => {
  const ROUNDS = 10, TURN_SEC = 8;

  function calcLink(examCode, id) {
    if (!id) return "";
    return "../tools/securities-exam-calculator.html?subject=" +
      encodeURIComponent(examCode || "") + "&calc=" + encodeURIComponent(id);
  }

  function pickDistractors(items, target, rng, count = 3) {
    const seen = new Set([target.t]);
    const sameTab = [], otherTab = [];
    for (const it of (items || [])) {
      if (!it || !it.t || seen.has(it.t)) continue;
      seen.add(it.t);
      if (it.tab === target.tab) sameTab.push(it);
      else otherTab.push(it);
    }
    const pool = [...rng.shuffle(sameTab), ...rng.shuffle(otherTab)];
    return pool.slice(0, count);
  }

  function buildRounds(items, rng, count = ROUNDS) {
    const valid = (items || []).filter(it => it && it.t && (Array.isArray(it.ask) || Array.isArray(it.give)));
    const picked = rng.shuffle(valid).slice(0, Math.min(count, valid.length));
    return picked.map(target => {
      const distractors = pickDistractors(valid, target, rng, 3);
      const choices = rng.shuffle([target, ...distractors]);
      return { target, choices };
    });
  }

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function renderBullets(title, arr) {
    const box = el("div", "rec-box");
    box.append(el("div", "rec-lbl", title));
    const ul = el("ul", "rec-list");
    for (const s of (arr || [])) ul.append(el("li", null, s));
    if (!ul.childNodes.length) ul.append(el("li", "muted", "—"));
    box.append(ul);
    return box;
  }

  function setup(ctx) {
    const items = ctx.data?.recognize?.items || [];
    const rounds = buildRounds(items, ctx.rng, ROUNDS);
    if (!rounds.length) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa có dữ liệu nhận dạng dạng bài."));
      return () => {};
    }

    const timed = !!ctx.opts.timed;
    let idx = 0, locked = false, ended = false, leftSec = TURN_SEC, timer = null;

    const card = el("div", "g-card");
    const meta = el("div", "g-meta");
    const mProg = el("span", "chip");
    const mTab = el("span", "chip");
    const mTime = el("span", "tf-timer");
    mTime.hidden = !timed;
    meta.append(mProg, mTab, mTime);

    const clueWrap = el("div", "rec-clues");
    const optsWrap = el("div", "boss-opts");
    const fb = el("div", "g-fb");
    const nextRow = el("div", "actions");
    const btnNext = el("button", "main", "Lượt tiếp →");
    btnNext.type = "button";
    fb.hidden = nextRow.hidden = true;
    nextRow.append(btnNext);
    card.append(meta, clueWrap, optsWrap, fb, nextRow);
    ctx.root.replaceChildren(card);

    const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };

    function startTimer() {
      stopTimer();
      if (!timed) return;
      leftSec = TURN_SEC;
      mTime.textContent = leftSec + "s";
      mTime.className = "tf-timer";
      timer = setInterval(() => {
        if (ended || locked || document.hidden) return;
        leftSec--;
        mTime.textContent = Math.max(0, leftSec) + "s";
        mTime.className = leftSec <= 3 ? "tf-timer low" : "tf-timer";
        if (leftSec <= 0) resolve(null, null, true);
      }, 1000);
    }

    function resolve(choice, btn, timedOut) {
      if (locked || ended) return;
      locked = true;
      stopTimer();
      const { target } = rounds[idx];
      const ok = !timedOut && choice && choice.t === target.t;
      optsWrap.querySelectorAll("button").forEach(b => {
        b.disabled = true;
        if (b.dataset.name === target.t) b.classList.add("is-ok");
      });
      if (!ok && btn) btn.classList.add("is-bad");

      const clueSummary = "Đề hỏi: " + ((target.ask || [])[0] || target.t);
      if (ok) ctx.correct({ title: target.t });
      else ctx.wrong({ title: clueSummary }, { answer: target.t, explain: target.tab ? ("Nhóm: " + target.tab) : "" });

      fb.className = "g-fb " + (ok ? "ok" : "bad");
      fb.replaceChildren(
        el("b", null, ok ? "Chính xác!" : (timedOut ? "Hết giờ!" : "Chưa đúng.")),
        el("div", null, "Dạng bài: " + target.t)
      );
      const href = !ok ? calcLink(ctx.exam?.code, target.id) : "";
      if (href) {
        const a = el("a", "btn sm", "Mở Bài tập chứng khoán →");
        a.href = href; a.target = "_blank"; a.rel = "noopener";
        fb.append(a);
      }
      fb.hidden = false;
      btnNext.textContent = idx + 1 >= rounds.length ? "Xem kết quả" : "Lượt tiếp →";
      nextRow.hidden = false;
    }

    function renderTurn() {
      if (idx >= rounds.length) { finishGame(); return; }
      locked = false;
      const { target, choices } = rounds[idx];
      mProg.textContent = "Lượt " + (idx + 1) + "/" + rounds.length;
      mTab.textContent = timed ? "⏱ " + TURN_SEC + "s/lượt" : "☕ Thong thả";
      clueWrap.replaceChildren(
        renderBullets("Đề cho", target.give),
        renderBullets("Đề hỏi", target.ask)
      );
      optsWrap.replaceChildren();
      choices.forEach((c, pos) => {
        const b = el("button", "boss-opt", String.fromCharCode(65 + pos) + ". " + c.t);
        b.type = "button";
        b.dataset.name = c.t;
        b.onclick = () => resolve(c, b, false);
        optsWrap.append(b);
      });
      fb.hidden = nextRow.hidden = true;
      startTimer();
    }

    function finishGame() {
      if (ended) return;
      ended = true;
      stopTimer();
      document.removeEventListener("keydown", onKey);
      ctx.finish();
    }

    const advance = () => {
      if (!locked || ended) return;
      idx++;
      if (idx >= rounds.length) finishGame();
      else renderTurn();
    };
    btnNext.onclick = advance;

    const onKey = e => {
      if (ended) return;
      if (locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); advance(); return; }
      if (locked) return;
      const k = e.key.toUpperCase();
      const pos = /^[1-4]$/.test(k) ? Number(k) - 1 : (/^[A-D]$/.test(k) ? k.charCodeAt(0) - 65 : -1);
      const btns = optsWrap.querySelectorAll("button");
      if (pos >= 0 && pos < btns.length) {
        e.preventDefault();
        resolve(rounds[idx].choices[pos], btns[pos], false);
      }
    };
    document.addEventListener("keydown", onKey);
    renderTurn();

    return () => {
      ended = true;
      stopTimer();
      document.removeEventListener("keydown", onKey);
    };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "problem-type-recognize", setup });
  return { buildRounds, pickDistractors, calcLink, ROUNDS, TURN_SEC };
})();
