// Bộ dựng Đề tùy chỉnh (nhiều chủ đề, lọc nguồn, số câu, chế độ giờ) cho màn #start của 11 trang đề.
const StudyCustomQuiz = (() => {
  const NUM_OPT_RE = /\d+(?:[.,]\d+)?\s*(?:%|đồng|đ|tỷ|triệu|nghìn|ngàn|năm|tháng|ngày|cp|cổ phiếu|trái phiếu|điểm|lần|usd|\$)/i;
  const PURE_NUM_RE = /^\s*[-−+]?\d[\d.,\s]*%?\s*$/;

  const isCalcQuestion = q => {
    if (!q || !Array.isArray(q.options)) return false;
    let hits = 0;
    for (const o of q.options) if (NUM_OPT_RE.test(o) || PURE_NUM_RE.test(o)) hits++;
    return hits >= 2;
  };

  function filterPool(bank, keys, { topics = null, source = "all", seen = {}, wrongMap = {}, bookmarkMap = {} } = {}) {
    const topicSet = topics && topics.size ? topics : null;
    const out = [];
    for (let i = 0; i < bank.length; i++) {
      const q = bank[i], k = keys[i];
      if (topicSet && !topicSet.has(q.topic)) continue;
      if (source === "unseen" && (k in seen)) continue;
      if (source === "wrong" && !(wrongMap[k] && Number(wrongMap[k].miss) > 0)) continue;
      if (source === "bookmarked" && !(k in bookmarkMap)) continue;
      if (source === "calc" && !isCalcQuestion(q)) continue;
      out.push(i);
    }
    return out;
  }

  function weakestTopics(bank, keys, seen, n = 3) {
    const byT = new Map();
    for (let i = 0; i < bank.length; i++) {
      const t = bank[i].topic, v = seen[keys[i]];
      if (!byT.has(t)) byT.set(t, { seen: 0, right: 0 });
      if (v !== undefined) {
        const cur = byT.get(t); cur.seen++;
        if (StudySeen.stateOf(v) === "r") cur.right++;
      }
    }
    return [...byT.entries()].filter(([, s]) => s.seen > 0).sort((a, b) => (a[1].right / a[1].seen) - (b[1].right / b[1].seen)).slice(0, n).map(([t]) => t);
  }

  function mount(core, { onStart, onPrint }) {
    const { el } = StudyExamUi, { bank, keys } = core;
    const anchor = document.querySelector(".practice-row");
    if (!anchor) return null;

    const topicCounts = new Map();
    bank.forEach(q => topicCounts.set(q.topic, (topicCounts.get(q.topic) || 0) + 1));

    const det = el("details", "custom-quiz");
    det.append(el("summary", null, "🎛 Đề tùy chỉnh (nhiều chủ đề · nguồn lọc) & In đề trắng PDF"));

    const body = el("div", "cq-body");
    const tActs = el("div", "cq-tacts");
    const bAll = el("button", "sm", "Chọn tất cả"), bNone = el("button", "sm", "Bỏ chọn"), bWeak = el("button", "sm warn", "3 chủ đề yếu nhất");
    bAll.type = bNone.type = bWeak.type = "button";
    tActs.append(bAll, bNone, bWeak);

    const tGrid = el("div", "cq-topics");
    const chks = [];
    for (const [t, c] of topicCounts) {
      const l = el("label", "cq-tchk"), i = el("input");
      i.type = "checkbox"; i.value = t; i.checked = true;
      l.append(i, el("span", null, `${t} (${c})`));
      chks.push(i); tGrid.append(l);
    }

    const row = el("div", "cq-row");
    const mkSel = (lbl, opts) => {
      const l = el("label", "cq-field"), s = el("select");
      opts.forEach(([v, t]) => s.append(new Option(t, v)));
      l.append(el("span", null, lbl), s);
      return { l, s };
    };
    const fSrc = mkSel("Nguồn câu", [["all", "Tất cả"], ["unseen", "Chỉ câu chưa gặp"], ["wrong", "Câu sai / chưa chắc"], ["bookmarked", "Câu đã đánh dấu"], ["calc", "Câu tính toán (có số)"]]);
    const fCnt = mkSel("Số câu", [["10", "10 câu"], ["20", "20 câu"], ["30", "30 câu"], ["50", "50 câu"]]); fCnt.s.value = "20";
    const fMode = mkSel("Chế độ", [["practice", "Hiện đáp án ngay"], ["custom", "Nộp cuối giờ (có đồng hồ)"]]);
    const fMin = mkSel("Thời gian", [["15", "15 phút"], ["30", "30 phút"], ["60", "60 phút"], ["90", "90 phút"]]); fMin.s.value = "30";
    row.append(fSrc.l, fCnt.l, fMode.l, fMin.l);

    const foot = el("div", "cq-foot");
    const info = el("span", "muted cq-info");
    const bGo = el("button", "main", "▶ Bắt đầu đề tùy chỉnh"); bGo.type = "button";
    const bPrt = el("button", "", "🖨 In đề trắng (PDF)"); bPrt.type = "button";
    const lExp = el("label", "cq-fchk"), cExp = el("input"); cExp.type = "checkbox";
    lExp.append(cExp, " Kèm giải thích ở phiếu đáp án");
    foot.append(info, bGo, bPrt, lExp);

    body.append(tActs, tGrid, row, foot);
    det.append(body);
    anchor.after(det);

    function currentPool() {
      const selected = new Set(chks.filter(c => c.checked).map(c => c.value));
      if (!selected.size) return [];
      const { seen } = StudySeen.load();
      const bm = typeof StudyBookmarks !== "undefined" ? (StudyBookmarks.readAll ? StudyBookmarks.readAll() : StudyBookmarks.read(core.slug)) : {};
      return filterPool(bank, keys, { topics: selected.size === chks.length ? null : selected, source: fSrc.s.value, seen, wrongMap: core.loadWrong(), bookmarkMap: bm });
    }

    function refresh() {
      fMin.l.hidden = fMode.s.value !== "custom";
      const pool = currentPool(), want = Number(fCnt.s.value) || 20, actual = Math.min(want, pool.length);
      info.textContent = pool.length ? `Khớp ${pool.length} câu (bốc ${actual} câu)` : "0 câu phù hợp với bộ lọc đang chọn";
      bGo.disabled = bPrt.disabled = actual === 0;
    }

    function pickIds() {
      const pool = currentPool(), want = Number(fCnt.s.value) || 20;
      return StudyOptions.shuffle(pool).slice(0, Math.min(want, pool.length));
    }

    bAll.onclick = () => { chks.forEach(c => { c.checked = true; }); refresh(); };
    bNone.onclick = () => { chks.forEach(c => { c.checked = false; }); refresh(); };
    bWeak.onclick = () => {
      const weak = new Set(weakestTopics(bank, keys, StudySeen.load().seen, 3));
      if (!weak.size) { alert("Chưa đủ dữ liệu làm bài để xếp hạng chủ đề yếu."); return; }
      chks.forEach(c => { c.checked = weak.has(c.value); }); refresh();
    };
    chks.forEach(c => { c.onchange = refresh; });
    fSrc.s.onchange = fCnt.s.onchange = fMode.s.onchange = refresh;

    bGo.onclick = () => {
      const ids = pickIds(), selected = chks.filter(c => c.checked).map(c => c.value);
      if (!ids.length) return;
      const label = selected.length === chks.length ? "Toàn môn" : `${selected.length} chủ đề`;
      const custom = {
        topics: selected.length === chks.length ? null : selected,
        source: fSrc.s.value,
        count: Number(fCnt.s.value) || 20,
        mode: fMode.s.value,
        minutes: Number(fMin.s.value) || 30
      };
      onStart(ids, { mode: custom.mode, minutes: custom.minutes, label, custom });
    };
    bPrt.onclick = () => {
      const ids = pickIds();
      if (!ids.length) return;
      onPrint(ids, { minutes: Number(fMin.s.value) || Math.ceil(ids.length * 1.2), withExplain: cExp.checked });
    };

    refresh();
    return { refresh };
  }

  return { isCalcQuestion, filterPool, weakestTopics, mount };
})();
