// Khung câu hỏi trắc nghiệm dùng chung cho #6 Hạ boss và #7 Leo tháp.
const GameMcqCard = (() => {
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function mount(container, opts) {
    const onAnswer = typeof opts?.onAnswer === "function" ? opts.onAnswer : () => {};
    const onNext = typeof opts?.onNext === "function" ? opts.onNext : () => {};
    const qEl = el("p", "g-q");
    const optsWrap = el("div", "boss-opts");
    const fb = el("div", "g-fb");
    const nextRow = el("div", "actions");
    const btnNext = el("button", "main", "Lượt tiếp →");
    btnNext.type = "button";
    fb.hidden = nextRow.hidden = true;
    nextRow.append(btnNext);
    container.append(qEl, optsWrap, fb, nextRow);

    let curQ = null, curOpts = [], locked = false, active = true;

    function choose(origIdx, btn) {
      if (!active || locked || !curQ || !btn || btn.disabled) return;
      locked = true;
      const ok = origIdx === curQ.answer;
      optsWrap.querySelectorAll("button").forEach(b => {
        b.disabled = true;
        if (Number(b.dataset.orig) === curQ.answer) b.classList.add("is-ok");
      });
      if (!ok) btn.classList.add("is-bad");
      onAnswer({ q: curQ, origIdx, ok });
    }

    function show(q, rng) {
      curQ = q;
      locked = false;
      qEl.textContent = q.q;
      const idxs = q.options.map((_, i) => i);
      const keep = typeof StudyOptions !== "undefined" ? StudyOptions.keepOrder(q) : Boolean(q.fixed);
      curOpts = keep ? idxs : rng.shuffle(idxs);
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

    function hideTwoWrong(rng) {
      if (!active || locked || !curQ || curQ.fixed) return false;
      const wrongBtns = [...optsWrap.querySelectorAll("button")].filter(
        b => !b.disabled && Number(b.dataset.orig) !== curQ.answer
      );
      if (wrongBtns.length < 2) return false;
      const picked = rng.shuffle(wrongBtns).slice(0, 2);
      for (const b of picked) {
        b.disabled = true;
        b.classList.add("is-elim");
      }
      return true;
    }

    function showFeedback({ ok, heading, answerText, explain, nextLabel, extraEl }) {
      fb.className = "g-fb " + (ok ? "ok" : "bad");
      fb.replaceChildren(
        el("b", null, heading || (ok ? "Chính xác!" : "Chưa đúng.")),
        el("div", null, "Đáp án đúng: " + (answerText || "")),
        el("div", "g-exp", explain || "")
      );
      if (extraEl) fb.append(extraEl);
      fb.hidden = false;
      btnNext.textContent = nextLabel || "Lượt tiếp →";
      nextRow.hidden = false;
    }

    const advance = () => { if (active && locked) onNext(); };
    btnNext.onclick = advance;

    const onKey = e => {
      if (!active || !curQ) return;
      if (locked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); advance(); return; }
      if (locked) return;
      const k = e.key.toUpperCase();
      const pos = /^[1-6]$/.test(k) ? Number(k) - 1 : (/^[A-F]$/.test(k) ? k.charCodeAt(0) - 65 : -1);
      if (pos >= 0 && pos < curOpts.length) {
        const btn = optsWrap.querySelectorAll("button")[pos];
        if (btn && !btn.disabled) { e.preventDefault(); choose(curOpts[pos], btn); }
      }
    };
    document.addEventListener("keydown", onKey);

    return {
      show,
      hideTwoWrong,
      showFeedback,
      isLocked: () => locked,
      destroy() {
        active = false;
        document.removeEventListener("keydown", onKey);
      }
    };
  }

  return { mount };
})();
