// Danh sách câu đã đánh dấu: ghi chú, lọc theo môn, hiện/ẩn đáp án, in / lưu PDF.
const ReviewBookmarks = (() => {
  const { el } = ReviewCommon;

  async function start(root, { code }) {
    root.replaceChildren(el("p", "muted", "Đang tải câu đã đánh dấu…"));
    const slugs = ReviewCommon.slugsWithData().filter(s => StudyBookmarks.count(s) > 0);
    const banks = {};
    await Promise.all(slugs.map(async s => { banks[s] = await ReviewCommon.loadBank(ReviewCommon.codeOf(s)); }));
    const all = slugs.flatMap(s => Object.entries(StudyBookmarks.read(s)).map(([k, v]) => ({ slug: s, k, at: v.at || 0, note: v.note || "", q: banks[s]?.get(k) })));
    all.sort((a, b) => b.at - a.at);
    let filter = code ? code.toLowerCase() : "all", showAll = false;

    const bar = el("div", "bm-bar no-print"), sel = el("select"), toggle = el("button", "", "Hiện tất cả đáp án"), print = el("button", "main", "🖨 In / Lưu PDF");
    function rebuildSelect() {
      const counts = new Map();
      for (const r of all) counts.set(r.slug, (counts.get(r.slug) || 0) + 1);
      sel.replaceChildren(new Option(`Tất cả môn (${all.length})`, "all"), ...[...counts.entries()].map(([s, n]) => new Option(`${ReviewCommon.codeOf(s)} (${n})`, s)));
      if (![...sel.options].some(o => o.value === filter)) filter = "all";
      sel.value = filter;
    }
    rebuildSelect();
    const list = el("div", "bm-list"), count = el("span", "muted");
    bar.append(sel, toggle, print, count);

    function paint() {
      list.replaceChildren();
      const rows = all.filter(r => (filter === "all" || r.slug === filter) && StudyBookmarks.read(r.slug)[r.k]);
      count.textContent = `${rows.length} câu`;
      if (!rows.length) { list.append(el("p", "muted", "Chưa có câu nào được đánh dấu. Bấm “☆ Lưu câu này” khi xem đề, kết quả hoặc kết quả tìm kiếm.")); return; }
      for (const r of rows) list.append(card(r));
    }

    function card(r) {
      const c = el("div", "card"), head = el("div", "q-head"), q = r.q;
      head.append(el("span", "chip", ReviewCommon.codeOf(r.slug)), el("span", "chip", q?.topic || ""));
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

    sel.onchange = () => { filter = sel.value; paint(); };
    toggle.onclick = () => { showAll = !showAll; toggle.textContent = showAll ? "Ẩn tất cả đáp án" : "Hiện tất cả đáp án"; paint(); };
    print.onclick = () => { showAll = true; paint(); window.print(); };
    root.replaceChildren(bar, list);
    paint();
  }

  return { start };
})();
