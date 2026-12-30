// Khởi động trang đề: màn bắt đầu, nút bấm, link mở thẳng. Mỗi trang chỉ gọi StudyExam.start(mã đề).
const StudyExam = (() => {
  const { $ } = StudyExamUi;

  function start(code) {
    const core = StudyExamCore.create(code), { bank, partList, multi } = core;
    const session = StudyExamSession.create(core, { onDone: rec => result.show(rec) });
    const renderAnalytics = () => { if (typeof StudyExamAnalytics !== "undefined") StudyExamAnalytics.renderStart(core, { onPractice: startPractice }); };
    const result = StudyExamResult.create(core, { onPractice: startPractice, onHistoryChange: renderAnalytics });
    const browse = StudyExamBrowse.create(core, { onWrongChange: renderWrong });

    const coverage = StudyExamCoverage.create(core);
    const customQuiz = typeof StudyCustomQuiz !== "undefined" ? StudyCustomQuiz.mount(core, {
      onStart: (ids, cfg) => { if (canLeave("đề tùy chỉnh")) session.begin(core.newCustom(ids, cfg)); },
      onPrint: (ids, cfg) => { if (typeof StudyBlankPrint !== "undefined") StudyBlankPrint.print(core, ids, cfg); }
    }) : null;

    function renderWrong(map = core.loadWrong()) {
      const ids = core.wrongIds(map), n = ids.length, dueNote = list => { const d = core.dueIds(list, map).length; return d < list.length ? ` · ${d} đến hạn` : ""; };
      $("drill-open").hidden = $("wrong-clear").hidden = n === 0;
      $("drill-open").textContent = `Luyện câu hay sai (${n})${dueNote(ids)}`;
      $("drill-open").title = "Ưu tiên câu đã đến hạn ôn; câu làm đúng lần 1 được hẹn ôn lại từ hôm sau";
      $("b-wrong-count").textContent = n;
      if (!multi) return;
      const lists = partList.map(p => [p, core.wrongIds(map, p.id)]);
      if (!lists.every(([, l]) => l.length)) { $("drill-picker").hidden = true; return; }
      const label = (name, l) => `${name} (${l.length}${dueNote(l)})`;
      $("drill-all").textContent = label("Tất cả", ids);
      for (const [p, l] of lists) $("drill-" + p.id).textContent = label(p.name, l);
    }

    const canLeave = action => !core.loadDraft() || confirm(`Bỏ bài đang làm dở và bắt đầu ${action}?`);
    const startExam = part => { if (canLeave("đề mới")) session.begin(core.newExam(part, coverage.preferNew())); };
    function startPractice(topic) { if (canLeave("luyện tập")) session.begin(core.newPractice(topic)); }
    function startDrill(scope = "all") {
      if (!canLeave("luyện câu hay sai")) return;
      const { ids, due } = core.drillPick(scope);
      if (ids.length && !due && !confirm(`Chưa có câu nào đến hạn ôn (câu làm đúng lần 1 được hẹn ôn lại từ hôm sau).\nVẫn luyện ${ids.length} câu? Lượt này chỉ ghi nhận câu làm sai, câu làm đúng chưa được tính là đã khắc phục.`)) return;
      if (!ids.length) { renderWrong(); return; }
      if (multi) $("drill-picker").hidden = true;
      session.begin(core.newDrill(scope, ids));
    }

    function startCustom(cfg) {
      if (!canLeave("đề tùy chỉnh")) return;
      const topicSet = Array.isArray(cfg.topics) && cfg.topics.length ? new Set(cfg.topics) : null;
      const { seen } = StudySeen.load();
      const bm = typeof StudyBookmarks !== "undefined" ? (StudyBookmarks.readAll ? StudyBookmarks.readAll() : StudyBookmarks.read(core.slug)) : {};
      const pool = typeof StudyCustomQuiz !== "undefined"
        ? StudyCustomQuiz.filterPool(bank, core.keys, { topics: topicSet, source: cfg.source || "all", seen, wrongMap: core.loadWrong(), bookmarkMap: bm })
        : [];
      if (!pool.length) {
        alert("Bộ lọc đề tùy chỉnh hiện không còn câu nào phù hợp. Trang sẽ quay về màn bắt đầu.");
        showStart();
        return;
      }
      const want = Number(cfg.count) || 20;
      const ids = StudyOptions.shuffle(pool).slice(0, Math.min(want, pool.length));
      const label = topicSet ? `${topicSet.size} chủ đề` : "Toàn môn";
      session.begin(core.newCustom(ids, { mode: cfg.mode || "custom", minutes: Number(cfg.minutes) || 30, label, custom: cfg }));
    }

    function again() {
      const r = result.current();
      if (r?.custom) return startCustom(r.custom);
      if (r?.mode === "custom") return showStart();
      if (r?.mode === "practice") {
        if (r.topic && !bank.some(q => q.topic === r.topic)) return showStart();
        return startPractice(r.topic || "");
      }
      if (r?.mode === "drill") {
        const pref = r.part || "all";
        if (core.wrongIds(undefined, pref).length) return startDrill(pref);
        if (core.wrongIds().length) return startDrill();
      }
      startExam((core.partById(r?.part) || partList[0]).id);
    }

    function openDrill() {
      const withWrong = partList.filter(p => core.wrongIds(undefined, p.id).length);
      if (multi && withWrong.length > 1) { $("drill-picker").hidden = !$("drill-picker").hidden; return; }
      startDrill(multi && withWrong.length ? withWrong[0].id : "all");
    }

    function clearWrong() {
      const n = core.wrongIds().length;
      if (!n || !confirm(`Xóa toàn bộ ${n} câu khỏi danh sách cần ôn?`)) return;
      core.clearWrong();
      $("b-wrong").checked = false;
      renderWrong({});
    }

    function showStart() {
      $("resume").hidden = !core.loadDraft();
      if (multi) $("drill-picker").hidden = true;
      renderWrong();
      coverage.render();
      if (customQuiz) customQuiz.refresh();
      result.renderHistory(); renderAnalytics(); StudyExamUi.show("start"); StudyExamUi.toTop();
    }

    function fillTopics() {
      const topics = new Map();
      bank.forEach(q => topics.set(q.topic, (topics.get(q.topic) || 0) + 1));
      $("bank-count").textContent = bank.length;
      $("topic-count").textContent = topics.size;
      const options = g => [...topics].filter(([t]) => core.groupOf(t) === g).map(([t, c]) => new Option(`${t} (${c})`, t));
      const optgroup = g => { const o = document.createElement("optgroup"); o.label = g.name; o.append(...options(g)); return o; };
      $("b-topic").replaceChildren(new Option(`Tất cả chủ đề (${bank.length})`, ""), ...core.groups.flatMap(g => multi ? optgroup(g) : options(g)));
      $("p-topic").replaceChildren(...$("b-topic").cloneNode(true).children); $("p-topic").value = "";
    }

    // #practice&topic=<chủ đề>, #resume, và #review=<startAt>; gỡ link sau khi dùng để tải lại trang không mở thêm bài mới.
    function applyLink() {
      if (browse.applyLink()) return;
      const rev = /^#review=(\d+)$/.exec(location.hash);
      if (rev) {
        try { window.history.replaceState(null, "", location.pathname + location.search); } catch { /* trình duyệt chặn đổi địa chỉ */ }
        const rec = core.history().find(x => String(x?.startAt) === rev[1]);
        if (rec) result.show(rec);
        return;
      }
      const [, action, rest] = /^#(practice|resume)(?:&(.*))?$/.exec(location.hash) || [];
      if (!action) return;
      try { window.history.replaceState(null, "", location.pathname + location.search); } catch { /* trình duyệt chặn đổi địa chỉ */ }
      if (action === "resume") return session.resume();
      const topic = new URLSearchParams(rest).get("topic") || "";
      if (topic && !bank.some(q => q.topic === topic)) return;
      startPractice(topic);
    }

    fillTopics();
    if (typeof StudyTheme !== "undefined") StudyTheme.init("btn-theme");
    if (multi) {
      for (const p of partList) { $("begin-" + p.id).onclick = () => startExam(p.id); $("drill-" + p.id).onclick = () => startDrill(p.id); }
      $("drill-all").onclick = () => startDrill();
      $("drill-cancel").onclick = () => { $("drill-picker").hidden = true; };
    } else $("begin").onclick = () => startExam(partList[0].id);
    $("practice-open").onclick = () => startPractice($("p-topic").value);
    $("resume").onclick = session.resume;
    $("again").onclick = again;
    $("drill-open").onclick = openDrill;
    $("wrong-clear").onclick = clearWrong;
    $("home").onclick = $("b-home").onclick = showStart;
    $("calc-open").onclick = () => { location.href = `../tools/securities-exam-calculator.html?subject=${core.code}`; };
    $("flowchart-open").onclick = () => { location.href = `${core.code}-flowchart.html`; };
    $("game-open").onclick = () => { location.href = `game.html?exam=${core.code}`; };
    if ($("flashcard-open")) $("flashcard-open").onclick = () => { location.href = `flashcard.html?exam=${core.code}`; };
    showStart();
    window.addEventListener("hashchange", applyLink);
    applyLink();
  }

  return { start };
})();
