// Lớp thông minh cho 11 trang Study Flowchart: gắn tiến độ thật từ StudySeen/wrong lên Mind Map & Cornell, tách nút Luyện 20 câu (#practice) và nhảy thẳng đúng Game.
const FlowchartSmart = (() => {
  const { $, el, svgEl, addSvgText } = FlowchartSvg;
  const TAB_GAMES = {
    mindmap: [["diagram-fill", "🎮 Lấp sơ đồ"]],
    flowchart: [["process-sequence", "🎮 Xếp quy trình"], ["diagram-fill", "🎮 Lấp sơ đồ"]],
    models: [["swimlane-sort", "🎮 Phân làn"], ["process-sequence", "🎮 Xếp quy trình"]],
    recognize: [["problem-type-recognize", "🎮 Nhận dạng bài"]],
    tree: [["term-guess", "🎮 Đoán thuật ngữ"]],
    venn: [["venn-three-baskets", "🎮 Ba giỏ phân loại"]],
    matrix: [["matrix-grid", "🎮 Ô ma trận"]],
    numbers: [["number-flip-match", "🎮 Lật thẻ con số"]]
  };

  function matchTopics(indexForCode, spec) {
    if (!indexForCode || !spec || !spec.topic) return [];
    const names = Object.keys(indexForCode);
    if (names.includes(spec.topic)) return [spec.topic];
    return names.filter(n => n.endsWith(" – " + spec.topic));
  }

  function statsByTopicId(code, topicLinks, indexAll, seen, wrongMap) {
    const idx = indexAll && indexAll[code], out = {};
    if (!idx || !topicLinks) return out;
    for (const [tid, spec] of Object.entries(topicLinks)) {
      const matched = matchTopics(idx, spec);
      if (!matched.length) continue;
      const hashSet = new Set();
      for (const m of matched) for (const k of String(idx[m] || "").split(" ")) if (k) hashSet.add(k);
      let seenN = 0, rightN = 0, wrongN = 0;
      for (const k of hashSet) {
        if (seen && k in seen) {
          seenN++;
          if (typeof StudySeen === "undefined" || StudySeen.stateOf(seen[k]) !== "w") rightN++;
        }
        if (wrongMap && wrongMap[k] && Number(wrongMap[k].miss) > 0) wrongN++;
      }
      const accPct = seenN ? Math.round((rightN / seenN) * 100) : null;
      const tone = !seenN ? "none" : (accPct < 50 || wrongN >= 3) ? "bad" : accPct < 75 ? "warn" : "ok";
      out[tid] = { total: hashSet.size, seen: seenN, right: rightN, wrongCount: wrongN, accPct, tone, matchedTopic: matched[0], matchedTopics: matched };
    }
    return out;
  }

  function loadIndex(cb) {
    if (window.STUDY_QUESTION_INDEX) { cb(); return; }
    const s = document.createElement("script");
    s.src = "data/question-index.js";
    s.onload = cb;
    s.onerror = cb;
    document.head.append(s);
  }

  function injectGameButtons(code) {
    for (const [view, list] of Object.entries(TAB_GAMES)) {
      const head = document.querySelector(`#v-${view} .sec-head`);
      if (!head || head.querySelector(".fc-game-links")) continue;
      const wrap = el("div", "fc-game-links no-print");
      for (const [gid, label] of list) {
        const a = el("a", "fc-game-btn", label);
        a.href = `game.html?exam=${encodeURIComponent(code)}&g=${encodeURIComponent(gid)}`;
        wrap.append(a);
      }
      head.append(wrap);
    }
  }

  function attach(ctx) {
    let stats = {};
    let onlyWeak = false;

    const recompute = () => {
      const seen = typeof StudySeen !== "undefined" ? StudySeen.load().seen : {};
      const wmap = typeof StudyProgress !== "undefined" ? (StudyProgress.readWrongMap(`study.${ctx.slug}.wrong`) || {}) : {};
      stats = statsByTopicId(ctx.code, ctx.TOPIC_LINKS, window.STUDY_QUESTION_INDEX, seen, wmap);
    };

    ctx.makeTopicActions = topicId => {
      const spec = ctx.TOPIC_LINKS && ctx.TOPIC_LINKS[topicId];
      const st = stats[topicId];
      const topics = st?.matchedTopics?.length ? st.matchedTopics : (spec?.topic ? [spec.topic] : []);
      const out = [];
      for (const t of topics) {
        const shortLbl = topics.length > 1 ? t.split(" – ")[0] : "";
        const p = el("a", "practice-link", shortLbl ? `🎯 Luyện 20 câu (${shortLbl}) →` : "🎯 Luyện 20 câu →");
        p.href = `${ctx.EXAM_FILE}#practice&topic=${encodeURIComponent(t)}`;
        p.title = `Bắt đầu luyện tập 20 câu chấm điểm ngay cho chủ đề: ${t}`;
        out.push(p);
      }
      const b = el("a", "fc-browse-link", "Xem ngân hàng câu");
      b.href = StudyMap.buildQuizUrl(ctx.EXAM_FILE, ctx.TOPIC_LINKS, topicId);
      out.push(b);
      return out;
    };

    ctx.paintBranchBadge = (g, b, { bx, by, bW, bH, dir }) => {
      const st = stats[b.id];
      if (!st || !st.seen) return;
      const bg = st.tone === "ok" ? "var(--ok-solid)" : st.tone === "warn" ? "var(--warn-solid)" : "var(--bad-solid)";
      const label = st.wrongCount ? `${st.accPct}% · ${st.wrongCount} sai` : `${st.accPct}%`;
      const bw = Math.max(44, label.length * 6.4 + 12);
      const px = dir < 0 ? bx + bW - bw - 6 : bx + 6, py = by - bH / 2 - 11;
      g.append(svgEl("rect", { x: px, y: py, width: bw, height: 19, rx: 9.5, fill: bg, stroke: "var(--panel)", "stroke-width": 1.2 }));
      addSvgText(g, px + bw / 2, py + 9.5, label, { size: 10.2, weight: 700, fill: "#fff" });
    };

    ctx.branchProgressEl = topicId => {
      const st = stats[topicId];
      if (!st || !st.seen) return null;
      const box = el("div", `fc-prog-box is-${st.tone}`);
      box.textContent = `Tiến độ thật: Đã gặp ${st.seen}/${st.total} câu · Đúng ${st.accPct}%` + (st.wrongCount ? ` · ${st.wrongCount} câu hay sai` : "");
      return box;
    };

    ctx.cornellBadgeEl = topicId => {
      const st = stats[topicId];
      if (!st || !st.seen) return null;
      return el("span", `chip ${st.tone}`, `Đúng ${st.accPct}% (${st.seen}/${st.total})` + (st.wrongCount ? ` · ${st.wrongCount} sai` : ""));
    };

    ctx.filterCornell = items => (!onlyWeak ? items : items.filter(c => { const st = stats[c.id]; return st && (st.tone === "bad" || st.tone === "warn" || st.wrongCount > 0); }));

    // Thêm checkbox lọc chủ đề yếu ở thanh công cụ Cornell
    const cnTools = document.querySelector(".cornell-tools");
    if (cnTools && !document.getElementById("cn-weak-only")) {
      const lbl = el("label", "no-print"), chk = el("input");
      chk.type = "checkbox"; chk.id = "cn-weak-only";
      chk.onchange = () => { onlyWeak = chk.checked; ctx.renderCornell(); };
      lbl.append(chk, " Chỉ chủ đề yếu / có câu sai");
      cnTools.insertBefore(lbl, $("cn-reset-mastery"));
    }

    injectGameButtons(ctx.code);
    requestAnimationFrame(() => loadIndex(() => {
      recompute();
      if (ctx.state.view === "mindmap") FlowchartMindConcept.renderMindMap(ctx);
      else if (ctx.state.view === "cornell") FlowchartRecognizeCornell.renderCornell(ctx);
    }));
  }

  return { TAB_GAMES, matchTopics, statsByTopicId, attach };
})();
