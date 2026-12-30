// Ngăn kéo "🧮 Nháp" trong phòng thi: máy tính biểu thức bỏ túi + giấy nháp gắn riêng từng câu hỏi.
const StudyScratchpad = (() => {
  const { el } = StudyExamUi;
  const KEYS = ["7", "8", "9", "/", "(", "4", "5", "6", "*", ")", "1", "2", "3", "-", "^", "0", ".", "%", "+", "sqrt("];

  function create({ getNote, setNote }) {
    let ans = 0, hist = [], tab = "calc", open = false;
    const panel = el("aside", "scratch-drawer no-print");
    panel.hidden = true;
    panel.setAttribute("aria-label", "Máy tính nhanh và giấy nháp");

    const head = el("div", "sc-head");
    const bCalc = el("button", "sm on", "🧮 Máy tính"), bNote = el("button", "sm", "📝 Nháp câu này"), bClose = el("button", "sm", "✕");
    bCalc.type = bNote.type = bClose.type = "button";
    bClose.title = "Đóng ngăn kéo (phím C)";
    head.append(bCalc, bNote, bClose);

    const calcPane = el("div", "sc-pane");
    const exprIn = el("input", "sc-input");
    exprIn.type = "text"; exprIn.placeholder = "VD: 1000/(1+0.08)^5 hoặc sqrt(144)";
    exprIn.setAttribute("aria-label", "Biểu thức tính nhanh");
    const outRow = el("div", "sc-out-row");
    const resEl = el("div", "sc-res", "= 0");
    const bEq = el("button", "sm main", "="), bAns = el("button", "sm", "Ans"), bClr = el("button", "sm warn", "C");
    bEq.type = bAns.type = bClr.type = "button";
    outRow.append(resEl, bAns, bClr, bEq);

    const pad = el("div", "sc-pad");
    KEYS.forEach(k => {
      const b = el("button", "sm", k === "*" ? "×" : k === "/" ? "÷" : k === "sqrt(" ? "√" : k);
      b.type = "button";
      b.onclick = () => { exprIn.value += k; exprIn.focus(); preview(); };
      pad.append(b);
    });
    const warnEl = el("div", "sc-warn");
    warnEl.hidden = true;
    const histEl = el("div", "sc-hist");
    calcPane.append(exprIn, outRow, warnEl, pad, histEl);

    const notePane = el("div", "sc-pane");
    notePane.hidden = true;
    const noteLbl = el("div", "muted sc-note-lbl", "Giấy nháp riêng cho câu đang xem (lưu tạm trong bài dở):");
    const noteArea = el("textarea", "sc-note");
    noteArea.rows = 7; noteArea.maxLength = 1500;
    noteArea.placeholder = "Ghi số liệu trung gian, công thức đang tính cho câu này…";
    notePane.append(noteLbl, noteArea);

    panel.append(head, calcPane, notePane);
    document.body.append(panel);

    function preview() {
      const r = StudyQuickMath.evaluate(exprIn.value, ans);
      resEl.textContent = r.ok ? "= " + StudyQuickMath.format(r.value) : (exprIn.value.trim() ? r.error : "= " + StudyQuickMath.format(ans));
      resEl.classList.toggle("is-err", !r.ok && Boolean(exprIn.value.trim()));
      warnEl.textContent = r.ok && r.warning ? r.warning : "";
      warnEl.hidden = !(r.ok && r.warning);
    }

    function commit() {
      const raw = exprIn.value.trim();
      if (!raw) return;
      const r = StudyQuickMath.evaluate(raw, ans);
      if (!r.ok) { preview(); return; }
      ans = r.value;
      const fmt = StudyQuickMath.format(ans);
      hist.unshift({ expr: raw, val: ans, fmt });
      if (hist.length > 10) hist.pop();
      resEl.textContent = "= " + fmt; resEl.classList.remove("is-err");
      warnEl.textContent = r.warning || "";
      warnEl.hidden = !r.warning;
      renderHist();
    }

    function renderHist() {
      histEl.replaceChildren(...hist.map(h => {
        const row = el("button", "sc-hrow");
        row.type = "button";
        row.title = "Bấm để chèn kết quả vào ô nhập";
        row.append(el("span", "sc-hexpr", h.expr), el("b", null, "= " + h.fmt));
        row.onclick = () => { exprIn.value += String(h.val); exprIn.focus(); preview(); };
        return row;
      }));
    }

    function setTab(next) {
      tab = next;
      bCalc.classList.toggle("on", tab === "calc");
      bNote.classList.toggle("on", tab === "note");
      calcPane.hidden = tab !== "calc";
      notePane.hidden = tab !== "note";
      if (open) (tab === "calc" ? exprIn : noteArea).focus();
    }

    function syncNote(qNo) {
      noteLbl.textContent = `Giấy nháp riêng cho Câu ${qNo} (lưu tạm trong bài dở):`;
      noteArea.value = getNote() || "";
    }

    function toggle(force) {
      open = typeof force === "boolean" ? force : !open;
      panel.hidden = !open;
      if (open) (tab === "calc" ? exprIn : noteArea).focus();
    }

    bCalc.onclick = () => setTab("calc");
    bNote.onclick = () => setTab("note");
    bClose.onclick = () => toggle(false);
    bEq.onclick = commit;
    bAns.onclick = () => { exprIn.value += "Ans"; exprIn.focus(); preview(); };
    bClr.onclick = () => { exprIn.value = ""; preview(); exprIn.focus(); };
    exprIn.oninput = preview;
    exprIn.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); commit(); } else if (e.key === "Escape") toggle(false); };
    noteArea.oninput = () => setNote(noteArea.value);

    return { toggle, syncNote, close: () => toggle(false), isOpen: () => open };
  }

  return { create };
})();
