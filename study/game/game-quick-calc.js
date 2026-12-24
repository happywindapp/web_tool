// Game #10: Tính nhanh — giải 5 bài tập sinh ngẫu nhiên từ ExamCalcEngine và xem lời giải từng bước.
const GameQuickCalc = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function setup(ctx) {
    const engine = window.ExamCalcEngine;
    if (!engine || !engine.Calc || !engine.Num) {
      ctx.root.replaceChildren(el("div", "card", "Không tải được engine Bài tập chứng khoán."));
      return () => {};
    }
    const rounds = GameQuickCalcLogic.buildRound(engine, ctx.exam?.code, ctx.opts.topic, ctx.rng);
    if (!rounds.length) {
      ctx.root.replaceChildren(el("div", "card", "Môn chưa có dạng bài tính nhanh phù hợp."));
      return () => {};
    }

    const timed = !!ctx.opts.timed;
    const TURN_SEC = GameQuickCalcLogic.TURN_SEC;
    let idx = 0, locked = false, ended = false, leftSec = TURN_SEC, timer = null;

    const card = el("div", "g-card");
    const meta = el("div", "g-meta");
    const mProg = el("span", "chip");
    const mMode = el("span", "chip");
    const mTime = el("span", "tf-timer");
    mTime.hidden = !timed;
    meta.append(mProg, mMode, mTime);

    const titleEl = el("h3", "qc-title");
    const givenList = el("dl", "qc-given");
    const askEl = el("p", "qc-ask");

    const form = el("form", "qc-form");
    const inputWrap = el("div", "qc-input-row");
    const input = el("input", "qc-input");
    input.type = "text";
    input.setAttribute("inputmode", "decimal");
    input.setAttribute("autocomplete", "off");
    input.placeholder = "Nhập đáp số (vd: 1.234,5 hoặc 1234.5)…";
    const unitEl = el("span", "qc-unit");
    const btnCheck = el("button", "main", "Kiểm tra");
    btnCheck.type = "submit";
    inputWrap.append(input, unitEl, btnCheck);
    form.append(inputWrap);

    const fb = el("div", "g-fb");
    const nextRow = el("div", "actions");
    const btnNext = el("button", "main", "Bài tiếp →");
    btnNext.type = "button";
    fb.hidden = nextRow.hidden = true;
    nextRow.append(btnNext);

    card.append(meta, titleEl, givenList, askEl, form, fb, nextRow);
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
        mTime.className = leftSec <= 15 ? "tf-timer low" : "tf-timer";
        if (leftSec <= 0) resolve(true);
      }, 1000);
    }

    function renderSteps(item) {
      const box = el("div", "qc-steps");
      box.append(el("div", "qc-steps-h", "Lời giải từng bước:"));
      const ol = el("ol", "qc-steps-list");
      item.steps.forEach((s, i) => {
        ol.append(el("li", item.formula[i] ? "qc-formula" : null, s));
      });
      box.append(ol);
      return box;
    }

    function resolve(timedOut) {
      if (locked || ended) return;
      const item = rounds[idx];
      let ok = false;
      if (!timedOut) {
        const chk = GameQuickCalcLogic.checkAnswer(input.value, item, engine.Num);
        if (!chk.valid) {
          fb.className = "g-fb bad";
          fb.replaceChildren(el("b", null, "Giá trị chưa phải số hợp lệ — hãy nhập lại (vd: 1.234,5 hoặc 1234.5)."));
          fb.hidden = false;
          input.focus();
          return;
        }
        ok = chk.ok;
      }

      locked = true;
      stopTimer();
      input.disabled = btnCheck.disabled = true;

      if (ok) {
        ctx.correct({ title: item.title });
        fb.className = "g-fb ok";
        fb.replaceChildren(
          el("b", null, "Chính xác!"),
          el("div", null, item.targetLabel + " = " + item.displayAnswer)
        );
      } else {
        const expText = item.steps.slice(0, 3).join(" · ");
        ctx.wrong({ title: item.title + " — " + item.targetLabel }, { answer: item.displayAnswer, explain: expText });
        fb.className = "g-fb bad";
        const link = el("a", "btn sm", "Mở Bài tập chứng khoán →");
        link.href = GameQuickCalcLogic.calcLink(ctx.exam?.code, item.id);
        link.target = "_blank";
        link.rel = "noopener";
        const linkWrap = el("div", "qc-calc-link");
        linkWrap.append(link, el("span", "muted", " (mở với số mặc định của dạng bài)"));
        fb.replaceChildren(
          el("b", null, timedOut ? "Hết giờ!" : "Chưa chính xác."),
          el("div", null, "Đáp số đúng: " + item.displayAnswer),
          renderSteps(item),
          linkWrap
        );
      }
      fb.hidden = false;
      btnNext.textContent = idx + 1 >= rounds.length ? "Xem kết quả" : "Bài tiếp →";
      nextRow.hidden = false;
      btnNext.focus();
    }

    function renderTurn() {
      if (idx >= rounds.length) { finishGame(); return; }
      locked = false;
      const item = rounds[idx];
      mProg.textContent = "Bài " + (idx + 1) + "/" + rounds.length;
      mMode.textContent = timed ? "⏱ " + TURN_SEC + "s/bài" : "☕ Thong thả";
      titleEl.textContent = item.title;
      givenList.replaceChildren();
      for (const g of item.given) {
        const row = el("div", "qc-given-row");
        row.append(el("dt", null, g.label), el("dd", null, g.value));
        givenList.append(row);
      }
      askEl.textContent = "Tính: " + item.targetLabel + (item.pct ? " (nhập theo %)" : "");
      input.value = "";
      input.disabled = btnCheck.disabled = false;
      input.setAttribute("aria-label", "Đáp số cho " + item.targetLabel);
      unitEl.textContent = item.unit || "";
      unitEl.hidden = !item.unit;
      fb.hidden = nextRow.hidden = true;
      startTimer();
      input.focus();
    }

    function finishGame() {
      if (ended) return;
      ended = true;
      stopTimer();
      ctx.finish();
    }

    form.onsubmit = e => { e.preventDefault(); resolve(false); };
    btnNext.onclick = () => {
      if (!locked || ended) return;
      idx++;
      if (idx >= rounds.length) finishGame();
      else renderTurn();
    };

    renderTurn();
    return () => { ended = true; stopTimer(); };
  }

  if (typeof GameEngine !== "undefined") GameEngine.register({ id: "quick-calc", setup });
  return { setup };
})();
