// Danh sách câu đã đánh dấu: tìm kiếm (cả ghi chú), lọc môn/chủ đề, tự kiểm tra, in / lưu PDF.
const ReviewBookmarks = (() => {
  const { el } = ReviewCommon;
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

  async function start(root, { code }) {
    root.replaceChildren(el("p", "muted", "Đang tải câu đã đánh dấu…"));
    const bmMap = StudyBookmarks.readAll();
    const bmKeys = Object.keys(bmMap);
    const diffSet = new Set(Array.isArray(window.STUDY_QUESTION_DIFF_ANSWER) ? window.STUDY_QUESTION_DIFF_ANSWER : []);
    const allMeta = bmKeys.map(k => {
      const v = bmMap[k], rawCodes = ReviewCommon.codesForHash(k, v.slug);
      const savedCode = v.slug ? ReviewCommon.codeOf(v.slug) : "";
      const pickedCode = (savedCode && rawCodes.includes(savedCode)) ? savedCode : (rawCodes[0] || "");
      // Câu trùng lời dẫn khác đáp án chỉ giữ môn đã chọn để chip và bộ lọc không gắn sai đáp án.
      const codes = (diffSet.has(k) && pickedCode) ? [pickedCode] : rawCodes;
      return { k, at: v.at || 0, note: v.note || "", slug: (pickedCode || v.slug || "").toLowerCase(), pickedCode, codes };
    });
    const neededCodes = [...new Set(allMeta.map(m => m.pickedCode).filter(Boolean))];
    const banks = {};
    await Promise.all(neededCodes.map(async c => { banks[c] = await ReviewCommon.loadBank(c); }));
    const all = allMeta.map(m => ({ ...m, q: banks[m.pickedCode]?.get(m.k) }));
    all.sort((a, b) => b.at - a.at);
    let filter = code ? code.toUpperCase() : "all", topicFilter = "", query = "", showAll = false;

    const bar = el("div", "bm-bar no-print");
    const sel = el("select"), topicSel = el("select"), search = el("input");
    search.type = "search"; search.className = "bm-search"; search.placeholder = "Tìm câu hỏi hoặc ghi chú (không dấu)…";
    search.setAttribute("aria-label", "Tìm câu đã đánh dấu");
    const quizBtn = el("button", "main", "🎯 Tự kiểm tra");
    const toggle = el("button", "", "Hiện tất cả đáp án");
    const print = el("button", "", "🖨 In / Lưu PDF");
    const count = el("span", "muted");
    bar.append(sel, topicSel, search, quizBtn, toggle, print, count);

    function rebuildSelect() {
      const counts = new Map();
      for (const r of all) for (const c of r.codes) counts.set(c, (counts.get(c) || 0) + 1);
      sel.replaceChildren(new Option(`Tất cả môn (${all.length})`, "all"), ...[...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([c, n]) => new Option(`${c} (${n})`, c)));
      if (![...sel.options].some(o => o.value === filter)) filter = "all";
      sel.value = filter;
      rebuildTopics();
    }

    function rebuildTopics() {
      const tCounts = new Map();
      for (const r of all) {
        if ((filter === "all" || r.codes.includes(filter)) && r.q?.topic) {
          tCounts.set(r.q.topic, (tCounts.get(r.q.topic) || 0) + 1);
        }
      }
      topicSel.replaceChildren(new Option(`Tất cả chủ đề (${tCounts.size})`, ""), ...[...tCounts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([t, n]) => new Option(`${t} (${n})`, t)));
      if (![...topicSel.options].some(o => o.value === topicFilter)) topicFilter = "";
      topicSel.value = topicFilter;
    }

    function filteredRows() {
      const words = norm(query).split(/\s+/).filter(Boolean), curMap = StudyBookmarks.readAll();
      return all.filter(r => {
        if (filter !== "all" && !r.codes.includes(filter)) return false;
        if (!curMap[r.k]) return false;
        if (topicFilter && r.q?.topic !== topicFilter) return false;
        if (!words.length) return true;
        const hay = norm([r.q?.topic, r.q?.q, ...(r.q?.options || []), r.q?.explain, r.note].join(" "));
        return words.every(w => hay.includes(w));
      });
    }

    const list = el("div", "bm-list");
    rebuildSelect();

    function paint() {
      list.replaceChildren();
      const rows = filteredRows();
      count.textContent = `${rows.length} câu`;
      const testable = rows.filter(r => r.q);
      quizBtn.disabled = !testable.length;
      quizBtn.textContent = `🎯 Tự kiểm tra (${testable.length})`;
      if (!rows.length) {
        list.append(el("p", "muted", all.length ? "Không có câu đã lưu nào khớp bộ lọc." : "Chưa có câu nào được đánh dấu. Bấm “☆ Lưu câu này” khi xem đề, kết quả hoặc kết quả tìm kiếm."));
        return;
      }
      for (const r of rows) list.append(card(r));
    }

    function card(r) {
      const c = el("div", "card"), head = el("div", "q-head"), q = r.q;
      head.append(...r.codes.map(cd => el("span", "chip", cd)), el("span", "chip", q?.topic || ""));
      const rm = el("button", "sm no-print", "★ Bỏ lưu");
      rm.onclick = () => { StudyBookmarks.remove(r.slug, r.k); const ix = all.indexOf(r); if (ix >= 0) all.splice(ix, 1); rebuildSelect(); paint(); };
      head.append(rm);
      c.append(head);
      if (!q) { c.append(el("p", "muted", "Câu này không còn trong ngân hàng đề hiện tại.")); return c; }
      c.append(el("p", "q-text", q.q));
      const box = ReviewCommon.optionsList(q);
      const ans = el("div", "bm-ans"), ex = ReviewCommon.explainBox(q);
      ans.append(...[ex].filter(Boolean));
      const open = () => { ReviewCommon.reveal(box, q, -1); ans.hidden = false; };
      ans.hidden = true;
      const show = el("button", "sm no-print", "Hiện đáp án");
      show.onclick = () => { if (ans.hidden) { open(); show.textContent = "Ẩn đáp án"; } else { box.querySelectorAll(".opt").forEach(b => b.classList.remove("correct")); ans.hidden = true; show.textContent = "Hiện đáp án"; } };
      if (showAll) { open(); show.textContent = "Ẩn đáp án"; }
      const note = el("textarea", "bm-note"); note.rows = 2; note.maxLength = 1000; note.placeholder = "Ghi chú của bạn…"; note.value = r.note;
      let nt = 0;
      const saveNote = () => { clearTimeout(nt); r.note = note.value; StudyBookmarks.setNote(r.slug, r.k, note.value); };
      note.oninput = () => { clearTimeout(nt); nt = setTimeout(saveNote, 250); };
      note.onchange = saveNote;
      c.append(box, ans, show, note);
      return c;
    }

    sel.onchange = () => { filter = sel.value; rebuildTopics(); paint(); };
    topicSel.onchange = () => { topicFilter = topicSel.value; paint(); };
    search.oninput = () => { query = search.value; paint(); };
    quizBtn.onclick = () => {
      const rows = filteredRows().filter(r => r.q);
      if (rows.length && typeof ReviewBookmarkQuiz !== "undefined") ReviewBookmarkQuiz.start(root, rows, { onBack: () => { root.replaceChildren(bar, list); paint(); } });
    };
    toggle.onclick = () => { showAll = !showAll; toggle.textContent = showAll ? "Ẩn tất cả đáp án" : "Hiện tất cả đáp án"; paint(); };
    print.onclick = () => { showAll = true; paint(); window.print(); };
    root.replaceChildren(bar, list);
    paint();
  }

  return { start };
})();
