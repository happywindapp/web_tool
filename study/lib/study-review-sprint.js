// Chế độ "Ôn nước rút" trước ngày thi (study/review.html?mode=sprint): gộp ưu tiên sai ≥ 2× → chưa chắc → đã đánh dấu, loại trùng qHash, hỗ trợ In PDF 1 tờ ôn tủ.
const ReviewSprint = (() => {
  const { el, readWrongOrHistory, codesForHash, answerKey } = ReviewCommon;

  function buildList(codes, now) {
    const byKey = new Map();
    const allow = Array.isArray(codes) && codes.length ? new Set(codes.map(c => c.toLowerCase())) : null;
    const slugs = ReviewCommon.slugsWithData().filter(s => !allow || allow.has(s));
    const ensure = k => {
      if (!byKey.has(k)) byKey.set(k, { key: k, codes: [], miss: 0, unsure: false, bookmarked: false, note: "", prio: 9 });
      return byKey.get(k);
    };
    for (const slug of slugs) {
      const code = ReviewCommon.codeOf(slug);
      const wmap = readWrongOrHistory(slug, now);
      for (const [k, v] of Object.entries(wmap)) {
        if (!v || !(Number(v.miss) > 0)) continue;
        if (v.miss >= 2 || v.unsure) {
          const it = ensure(k);
          if (!it.codes.includes(code)) it.codes.push(code);
          if (!v.unsure) it.miss = Math.max(it.miss, Number(v.miss) || 0);
          if (v.unsure) it.unsure = true;
        }
      }
    }
    if (typeof StudyBookmarks !== "undefined") {
      for (const [k, v] of Object.entries(StudyBookmarks.readAll())) {
        const bmCodes = codesForHash(k, v?.slug).filter(c => c !== "HUB" && (!allow || allow.has(c.toLowerCase())));
        if (!bmCodes.length) continue;
        const it = ensure(k);
        for (const c of bmCodes) if (!it.codes.includes(c)) it.codes.push(c);
        it.bookmarked = true;
        if (!it.note && v?.note) it.note = String(v.note);
      }
    }
    const items = [...byKey.values()];
    for (const it of items) {
      it.prio = it.miss >= 2 ? 1 : it.unsure ? 2 : 3;
    }
    items.sort((a, b) => (a.prio - b.prio) || (b.miss - a.miss) || ((b.bookmarked ? 1 : 0) - (a.bookmarked ? 1 : 0)));
    return items;
  }

  function showEmpty(root) {
    const card = el("div", "card");
    card.append(
      el("h2", "", "🔥 Chưa có câu nào để ôn nước rút"),
      el("p", "muted", "Khi bạn có câu sai ≥ 2×, câu đánh dấu Chưa chắc, hoặc câu ★ Đã lưu, chúng sẽ tự xuất hiện tại đây.")
    );
    const home = el("a", "btn main lg", "← Về trang Ôn tập");
    home.href = "../study.html";
    card.append(home);
    root.replaceChildren(card);
  }

  async function start(root, { codes = [] } = {}) {
    root.replaceChildren(el("p", "muted", "Đang tổng hợp bộ câu hỏi ôn nước rút…"));
    const allItems = buildList(codes, Date.now());
    let limit = 50, viewMode = "sheet";

    if (!allItems.length) return showEmpty(root);

    const loadCodes = [...new Set(allItems.flatMap(it => it.codes))];
    const banks = {};
    await Promise.all(loadCodes.map(async c => { banks[c] = await ReviewCommon.loadBank(c); }));
    const resolved = allItems.map(it => {
      const q = it.codes.map(c => banks[c]?.get(it.key)).find(Boolean);
      if (!q) return null;
      const ak = answerKey(q);
      const matchCodes = it.codes.filter(c => { const cq = banks[c]?.get(it.key); return cq && answerKey(cq) === ak; });
      return matchCodes.length ? { ...it, codes: matchCodes, q } : null;
    }).filter(Boolean);
    if (!resolved.length) return showEmpty(root);

    const bar = el("div", "bm-bar no-print");
    const selN = el("select");
    selN.setAttribute("aria-label", "Số câu hiển thị");
    selN.append(new Option("30 câu", "30"), new Option("50 câu", "50"), new Option(`Tất cả (${resolved.length})`, "0"));
    selN.value = resolved.length <= 30 ? "0" : "50";
    const modeBtn = el("button", "", "Chế độ: Tờ ôn tủ (hiện đáp án)");
    const printBtn = el("button", "main", "🖨 In / Lưu PDF ôn tủ");
    const stat = el("span", "muted");
    bar.append(selN, modeBtn, printBtn, stat);
    const list = el("div", "sprint-list");
    root.replaceChildren(bar, list);

    function render() {
      limit = Number(selN.value) || 0;
      const slice = limit > 0 ? resolved.slice(0, limit) : resolved;
      const c2 = slice.filter(x => x.prio === 1).length;
      const cu = slice.filter(x => x.prio === 2).length;
      const cb = slice.filter(x => x.bookmarked).length;
      stat.textContent = `${slice.length}/${resolved.length} câu (Sai ≥2×: ${c2} · Chưa chắc: ${cu} · ★ Đã lưu: ${cb})`;
      list.replaceChildren();
      slice.forEach((it, idx) => {
        const card = el("div", "card"), head = el("div", "q-head");
        head.append(el("span", "q-no", `Câu ${idx + 1}/${slice.length}`), ...it.codes.map(c => el("span", "chip", c)));
        if (it.miss >= 2) head.append(el("span", "tag fail", `Sai ${it.miss}×`));
        else if (it.unsure) head.append(el("span", "tag muted", "🤔 Chưa chắc"));
        if (it.bookmarked) head.append(el("span", "chip", "★ Đã lưu"));
        card.append(head, el("p", "q-text", it.q.q));
        if (viewMode === "sheet") {
          const box = ReviewCommon.optionsList(it.q);
          ReviewCommon.reveal(box, it.q, -1);
          const ex = ReviewCommon.explainBox(it.q);
          card.append(box, ...(ex ? [ex] : []));
        } else {
          const fb = el("div", "feedback"); fb.hidden = true;
          const exWrap = el("div"); exWrap.hidden = true;
          const box = ReviewCommon.optionsList(it.q, o => {
            const ok = o === it.q.answer;
            ReviewCommon.reveal(box, it.q, o);
            fb.className = "feedback " + (ok ? "ok" : "bad");
            fb.textContent = ok ? "✓ Chính xác!" : "✗ Chưa đúng.";
            fb.hidden = false;
            const ex = ReviewCommon.explainBox(it.q);
            if (ex) { exWrap.replaceChildren(ex); exWrap.hidden = false; }
          });
          card.append(box, fb, exWrap);
        }
        if (it.note) card.append(el("div", "explain", "Ghi chú: " + it.note));
        list.append(card);
      });
    }

    selN.onchange = render;
    modeBtn.onclick = () => {
      viewMode = viewMode === "sheet" ? "quiz" : "sheet";
      modeBtn.textContent = viewMode === "sheet" ? "Chế độ: Tờ ôn tủ (hiện đáp án)" : "Chế độ: Làm nhanh (ẩn đáp án)";
      render();
    };
    printBtn.onclick = () => {
      viewMode = "sheet";
      modeBtn.textContent = "Chế độ: Tờ ôn tủ (hiện đáp án)";
      render();
      window.print();
    };
    render();
  }

  return { buildList, start };
})();
