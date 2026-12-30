// Màn làm bài của trang đề: đồng hồ + tạm dừng, gạch phương án, bookmark, máy tính/nháp, đo thời gian từng câu, nộp bài.
const StudyExamSession = (() => {
  const { $, el, LETTERS } = StudyExamUi;

  function create(core, { onDone }) {
    const { bank } = core;
    let s = null, tick = 0, qStartAt = 0;
    const save = () => core.saveDraft(s);

    const scratch = typeof StudyScratchpad !== "undefined"
      ? StudyScratchpad.create({ getNote: () => s?.notes?.[s.cur] || "", setNote: v => { if (s) { s.notes[s.cur] = v; save(); } } })
      : null;

    const pauseBtn = el("button", "sm", "⏸ Tạm dừng");
    pauseBtn.id = "pause-btn"; pauseBtn.type = "button";
    const calcBtn = el("button", "sm", "🧮 Nháp");
    calcBtn.id = "scratch-btn"; calcBtn.type = "button"; calcBtn.title = "Mở máy tính nhanh & giấy nháp câu này (phím C)";
    $("submit").before(pauseBtn, calcBtn);

    const pauseMask = el("div", "pause-mask");
    pauseMask.id = "exam-pause-mask"; pauseMask.hidden = true;
    const resumePausedBtn = el("button", "main lg", "▶ Tiếp tục làm bài");
    resumePausedBtn.type = "button";
    pauseMask.append(el("h3", null, "Bài thi đang tạm dừng"), el("p", "muted", "Đồng hồ đã dừng và đề thi được tạm ẩn."), resumePausedBtn);
    $("exam").append(pauseMask);

    const unsureBtn = el("button", "sm", ""), guessBtn = el("button", "sm guess-btn", "");
    unsureBtn.id = "unsure"; unsureBtn.type = guessBtn.type = "button";
    unsureBtn.title = "Báo câu này trả lời theo phỏng đoán: đúng cũng được hẹn ôn lại từ hôm sau (phím U)";
    guessBtn.title = "Hẹn ôn lại câu này từ hôm sau (phím U)";
    unsureBtn.onclick = guessBtn.onclick = toggleUnsure;
    $("flag").after(unsureBtn);

    let bmSlot = null;

    function flushTime() {
      if (!s || !qStartAt || s.pausedLeft != null) return;
      const dt = Math.min(1800, Math.max(0, (Date.now() - qStartAt) / 1000));
      s.timeSpent[s.cur] = (s.timeSpent[s.cur] || 0) + dt;
      qStartAt = Date.now();
    }

    function setPaused(paused) {
      if (!s || s.mode === "practice") return;
      if (paused) {
        flushTime();
        s.pausedLeft = Math.max(1000, s.endAt - Date.now());
        clearInterval(tick);
        qStartAt = 0;
        pauseMask.hidden = false;
        pauseBtn.textContent = "▶ Tiếp tục";
        save();
      } else {
        if (s.pausedLeft != null) { s.endAt = Date.now() + s.pausedLeft; delete s.pausedLeft; }
        pauseMask.hidden = true;
        pauseBtn.textContent = "⏸ Tạm dừng";
        qStartAt = Date.now();
        clearInterval(tick); tick = setInterval(updateTimer, 1000); updateTimer();
        save();
      }
    }

    function enter() {
      StudyExamUi.show("exam"); $("toolbar").hidden = false;
      const isPractice = s.mode === "practice";
      $("timer").hidden = isPractice;
      pauseBtn.hidden = isPractice;
      calcBtn.hidden = false;
      if (s.pausedLeft != null && !isPractice) {
        clearInterval(tick); qStartAt = 0;
        $("timer").textContent = StudyExamUi.fmtSec(Math.ceil(s.pausedLeft / 1000));
        pauseMask.hidden = false; pauseBtn.textContent = "▶ Tiếp tục";
      } else {
        pauseMask.hidden = true; pauseBtn.textContent = "⏸ Tạm dừng";
        qStartAt = Date.now();
        clearInterval(tick); tick = setInterval(updateTimer, 1000); updateTimer();
      }
      render();
    }

    function begin(draft) { if (!draft) return; s = draft; save(); enter(); }

    function resume() {
      s = core.loadDraft();
      if (s) (s.pausedLeft != null || s.endAt > Date.now()) ? enter() : finish();
      else if (core.dropBrokenDraft()) alert("Ngân hàng đề đã thay đổi nên không mở lại được bài đang làm dở. Hãy bắt đầu đề mới.");
    }

    function updateTimer() {
      if (!s || s.pausedLeft != null) return;
      const left = Math.max(0, s.endAt - Date.now()), sec = Math.ceil(left / 1000);
      $("timer").textContent = StudyExamUi.fmtSec(sec);
      $("timer").classList.toggle("warn", sec <= 600 && sec > 300);
      $("timer").classList.toggle("low", sec <= 300);
      if (left <= 0) finish();
    }

    function toggleStrike(k) {
      if (s.mode === "practice" && s.answers[s.cur] != null) return;
      const arr = s.struck[s.cur] || (s.struck[s.cur] = []);
      const pos = arr.indexOf(k);
      if (pos >= 0) arr.splice(pos, 1); else arr.push(k);
      save(); render();
    }

    function optionButton(q, o, k, reveal) {
      const got = s.answers[s.cur], struck = !reveal && (s.struck[s.cur] || []).includes(k);
      const b = el("button", "opt" + (reveal ? (o === q.answer ? " correct" : "") + (got === o ? " picked" : "") : (got === o ? " on" : "") + (struck ? " is-struck" : "")));
      b.type = "button";
      b.append(el("b", null, LETTERS[k]), el("span", "opt-txt", q.options[o]));
      if (!reveal) {
        const sx = el("span", "strike-x", struck ? "↺" : "✕");
        sx.title = struck ? "Bỏ gạch phương án này" : "Gạch bỏ phương án nhiễu (hoặc chuột phải)";
        sx.onclick = e => { e.stopPropagation(); toggleStrike(k); };
        b.append(sx);
        b.oncontextmenu = e => { e.preventDefault(); toggleStrike(k); };
      }
      b.onclick = () => pick(k);
      return b;
    }

    function renderUnsure(i, revealedRight) {
      const on = s.unsure[i];
      unsureBtn.hidden = s.mode === "practice";
      for (const b of [unsureBtn, guessBtn]) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
      unsureBtn.textContent = on ? "🤔 Đang để: chưa chắc" : "🤔 Chưa chắc";
      guessBtn.textContent = on ? "🤔 Sẽ hẹn ôn lại từ hôm sau" : "🤔 Mình đoán thôi";
      if (revealedRight) $("q-feedback").append(guessBtn);
    }
    function toggleUnsure() {
      const i = s.cur;
      if (s.mode === "practice" && s.answers[i] !== bank[s.ids[i]].answer) return;
      s.unsure[i] = !s.unsure[i]; save(); render();
    }

    const paletteClass = k => s.mode === "practice" && s.answers[k] != null ? (s.answers[k] === bank[s.ids[k]].answer ? "right" : "wrong")
      : s.flags[k] ? "flag" : s.answers[k] != null ? "done" : "";

    function render() {
      const i = s.cur, n = s.ids.length, q = bank[s.ids[i]];
      $("q-no").textContent = `Câu ${i + 1}/${n}`;
      $("q-topic").textContent = q.topic;
      $("q-text").textContent = q.q;
      if (bmSlot) bmSlot.remove();
      if (typeof StudyBookmarks !== "undefined") { bmSlot = StudyBookmarks.button(core.slug, q); $("unsure").after(bmSlot); }
      const reveal = s.mode === "practice" && s.answers[i] != null;
      $("q-opts").classList.toggle("review", reveal);
      $("q-opts").replaceChildren(...s.order[i].map((o, k) => optionButton(q, o, k, reveal)));
      $("q-feedback").hidden = !reveal;
      if (reveal) {
        const ok = s.answers[i] === q.answer;
        $("q-feedback").replaceChildren(el("span", "tag " + (ok ? "pass" : "fail"), ok ? "✓ Chính xác" : "✗ Chưa đúng"), StudyExamUi.explainBox(LETTERS[s.order[i].indexOf(q.answer)], q.explain, q), StudyExamUi.fcLink(core.code, q.topic));
      }
      $("flag").classList.toggle("on", s.flags[i]);
      $("flag").textContent = s.flags[i] ? "⚑ Đã đánh dấu" : "⚑ Đánh dấu xem lại";
      renderUnsure(i, reveal && s.answers[i] === q.answer);
      $("prev").disabled = i === 0;
      $("next").textContent = i === n - 1 ? "Nộp bài ✓" : "Câu sau →";
      $("palette").replaceChildren(...s.ids.map((_, k) => {
        const b = el("button", paletteClass(k) + (k === i ? " cur" : ""), k + 1);
        b.onclick = () => go(k);
        return b;
      }));
      const done = s.answers.filter(a => a != null).length, flagged = s.flags.filter(Boolean).length;
      $("progress").textContent = `Đã làm ${done}/${n}`;
      $("prog-fill").style.width = `${done / n * 100}%`;
      $("flag-count").textContent = flagged ? `⚑ ${flagged}` : "";
      if (scratch) scratch.syncNote(i + 1);
    }

    function pick(k) {
      if (k >= s.order[s.cur].length || (s.mode === "practice" && s.answers[s.cur] != null)) return;
      const arr = s.struck[s.cur];
      if (arr) { const ix = arr.indexOf(k); if (ix >= 0) arr.splice(ix, 1); }
      s.answers[s.cur] = s.order[s.cur][k]; save(); render();
    }
    function go(i) {
      if (i < 0 || i >= s.ids.length) return;
      flushTime(); s.cur = i; save(); render(); StudyExamUi.toTop();
    }
    function toggleFlag() { s.flags[s.cur] = !s.flags[s.cur]; save(); render(); }

    function submit() {
      const left = s.answers.filter(a => a == null).length, flagged = s.flags.filter(Boolean).length;
      const warn = [left && `${left} câu chưa trả lời`, flagged && `${flagged} câu đang đánh dấu xem lại`].filter(Boolean).join(", ");
      if (!confirm(warn ? `Còn ${warn}. Vẫn nộp bài?` : "Nộp bài?")) return;
      finish();
    }

    function finish() {
      flushTime(); clearInterval(tick); qStartAt = 0;
      pauseMask.hidden = true; if (scratch) scratch.close();
      $("toolbar").hidden = true; $("timer").hidden = true;
      const { rec, saved, duplicate } = core.submit(s);
      if (duplicate) alert("Bài này đã được nộp ở một tab khác, trang sẽ mở kết quả đã lưu.");
      if (!saved) alert("Không lưu được kết quả vào trình duyệt (bộ nhớ đầy hoặc bị chặn). Hãy dùng Lưu PDF để giữ kết quả.");
      onDone(rec);
    }

    function onKey(e) {
      if ($("exam").hidden || e.ctrlKey || e.metaKey || e.altKey || s?.pausedLeft != null) return;
      if (e.target?.closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") return go(s.cur - 1);
      if (e.key === "ArrowRight") return go(s.cur + 1);
      if (e.key === "Enter" && s.mode === "practice" && s.answers[s.cur] != null) { e.preventDefault(); return $("next").click(); }
      if (e.key.length !== 1) return;
      const k = e.key.toUpperCase();
      if (k === "U") return toggleUnsure();
      if (k === "F") return toggleFlag();
      if (k === "B" && bmSlot) return bmSlot.click();
      if (k === "C" && scratch) return scratch.toggle();
      const idx = /[1-6]/.test(k) ? +k - 1 : LETTERS.indexOf(k);
      if (idx >= 0) pick(idx);
    }

    document.addEventListener("visibilitychange", () => {
      if (!s || $("exam").hidden || s.pausedLeft != null) return;
      if (document.hidden) { flushTime(); qStartAt = 0; } else qStartAt = Date.now();
    });
    pauseBtn.onclick = () => setPaused(s?.pausedLeft == null);
    resumePausedBtn.onclick = () => setPaused(false);
    calcBtn.onclick = () => scratch && scratch.toggle();
    $("prev").onclick = () => go(s.cur - 1);
    $("next").onclick = () => s.cur === s.ids.length - 1 ? submit() : go(s.cur + 1);
    $("flag").onclick = toggleFlag;
    $("submit").onclick = submit;
    document.addEventListener("keydown", onKey);

    return { begin, resume };
  }

  return { create };
})();
