// Màn kết quả, danh sách xem lại, bảng lịch sử và lưu PDF của trang đề.
const StudyExamResult = (() => {
  const { $, el, LETTERS } = StudyExamUi, { PASS, scoreOf, rightCount } = StudyExamCore;
  const FILTERS = { all: "Tất cả", wrong: "Sai", skip: "Bỏ trống", right: "Đúng", slow: "Lâu (> 2p)" };

  function create(core, { onPractice, onHistoryChange }) {
    let r = null, filter = "all";
    const status = i => r.answers[i] == null ? "skip" : r.answers[i] === r.qs[i].answer ? "right" : "wrong";
    const isSlow = i => Array.isArray(r?.timeSpent) && Number(r.timeSpent[i]) > 120;

    let paceEl = document.getElementById("r-pace");
    if (!paceEl) {
      paceEl = el("p", "muted pace-line"); paceEl.id = "r-pace"; paceEl.hidden = true;
      $("r-drill").before(paceEl);
    }
    let slowBtn = document.querySelector('#filters button[data-f="slow"]');
    if (!slowBtn) {
      slowBtn = el("button", null, "Lâu (> 2p)"); slowBtn.dataset.f = "slow"; slowBtn.hidden = true;
      $("filters").append(slowBtn);
    }

    const modeName = rec => {
      if (rec.mode === "practice") return "Luyện tập" + (rec.topic ? " · " + rec.topic : "");
      if (rec.mode === "custom") return "Tùy chỉnh" + (rec.topic ? " · " + rec.topic : "");
      if (rec.mode === "drill") return "Ôn câu sai" + (core.partById(rec.part) ? " · " + core.partById(rec.part).short : "");
      return core.multi ? (core.partById(rec.part) || core.partList[0]).name : "";
    };

    function renderSummary(n, score, count) {
      const pass = score >= PASS;
      $("r-score").textContent = score.toLocaleString("vi");
      $("r-score").className = pass ? "pass" : "fail";
      $("r-ring").style.setProperty("--p", count.right / n * 100);
      $("r-ring").style.setProperty("--c", pass ? "var(--ok-solid)" : "var(--bad-solid)");
      $("r-badge").textContent = pass ? "Đạt" : "Chưa đạt";
      $("r-badge").className = "badge " + (pass ? "pass" : "fail");
      const mode = modeName(r);
      $("r-date").textContent = `${mode && mode + " · "}Ngày làm ${StudyExamUi.fmtDate(r.startAt)} · mốc đạt ${PASS}/10 điểm`;
      $("r-right").textContent = `${count.right}/${n}`;
      $("r-wrong").textContent = count.wrong;
      $("r-skip").textContent = count.skip;
      $("r-time").textContent = StudyExamUi.fmtClock(r);
    }

    function renderDrill() {
      const box = $("r-drill"), wrongN = core.wrongIds().length;
      const guessed = r.qs.filter((_, i) => r.unsure?.[i] && status(i) === "right").length;
      const tagged = r.mode === "drill" || r.mode === "practice";
      box.hidden = !tagged && !guessed;
      box.classList.remove("done");
      if (!tagged && guessed) box.textContent = `${guessed} câu đúng nhưng chưa chắc, đã có lịch ôn lại`;
      if (tagged) {
        const info = r.drillSummary || { cleared: 0, remaining: wrongN };
        box.textContent = `Đã khắc phục ${info.cleared} câu` + (info.waiting ? ` · ${info.waiting} câu hẹn ôn lại từ ngày mai` : "") + ` · Còn lại ${info.remaining} câu cần ôn`;
        box.classList.toggle("done", info.remaining === 0);
      }
      const nCustom = r.custom ? (Number(r.custom.count) || r.qs.length) : 0;
      $("again").textContent = r.custom
        ? (r.mode === "practice" ? `Luyện tiếp ${nCustom} câu` : `Làm lại đề tùy chỉnh (${nCustom} câu)`)
        : r.mode === "custom" ? "Về màn bắt đầu"
        : r.mode === "practice" ? "Luyện tiếp 20 câu"
        : r.mode === "drill" && wrongN > 0 ? "Luyện tiếp câu sai"
        : "Làm đề mới";
    }

    function topicRow([t, [ok, c]]) {
      const tr = el("tr"), name = el("td", null, t), track = el("div", "bar-track"), fill = el("i");
      fill.style.width = `${ok / c * 100}%`;
      fill.style.background = ok / c >= .5 ? "var(--ok-solid)" : "var(--bad-solid)";
      track.append(fill); name.append(track);
      const goCell = el("td", "topic-go no-print"), goBtn = el("button", "sm", "Luyện 20 câu");
      goBtn.title = "Luyện tập 20 câu chủ đề này, hiện đáp án ngay";
      goBtn.onclick = () => onPractice(t); goCell.append(goBtn);
      tr.append(name, el("td", null, `${ok}/${c}`), goCell);
      return tr;
    }

    function show(rec) {
      r = core.hydrate(rec); filter = "all";
      const n = r.qs.length, count = { all: n, right: 0, wrong: 0, skip: 0, slow: 0 }, topics = new Map();
      r.qs.forEach((q, i) => {
        const t = topics.get(q.topic) || [0, 0], st = status(i);
        count[st]++; if (isSlow(i)) count.slow++; t[1]++; if (st === "right") t[0]++;
        topics.set(q.topic, t);
      });
      renderSummary(n, scoreOf(r), count);
      const pace = typeof StudyExamAnalytics !== "undefined" ? StudyExamAnalytics.paceStats(r.timeSpent) : null;
      paceEl.hidden = !pace;
      if (pace) paceEl.textContent = `⏱ Tốc độ: TB ${pace.avgSec} giây/câu · Chậm nhất Câu ${pace.maxIdx + 1} (${StudyExamUi.fmtSec(pace.maxSec)})` + (pace.slowCount ? ` · ${pace.slowCount} câu > 2 phút` : "");
      slowBtn.hidden = !count.slow;
      renderDrill();
      $("r-topics").replaceChildren(...[...topics].sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]).map(topicRow));
      $("r-palette").replaceChildren(...r.qs.map((_, i) => {
        const b = el("button", status(i), i + 1);
        b.onclick = () => { setFilter("all"); $("rv-" + i).scrollIntoView({ behavior: "smooth", block: "start" }); };
        return b;
      }));
      document.querySelectorAll("#filters button").forEach(b => { b.textContent = `${FILTERS[b.dataset.f]} (${count[b.dataset.f]})`; });
      setFilter("all"); StudyExamUi.show("result"); StudyExamUi.toTop();
    }

    function reviewCard(q, i) {
      const st = status(i), card = el("div", "card review " + st), head = el("div", "q-head"), opts = el("div", "opts");
      card.id = "rv-" + i; card.hidden = filter === "slow" ? !isSlow(i) : (filter !== "all" && filter !== st);
      const sec = Array.isArray(r.timeSpent) ? Number(r.timeSpent[i]) || 0 : 0;
      head.append(el("span", "q-no", `Câu ${i + 1}`), el("span", "chip", q.topic),
        el("span", "tag " + (st === "right" ? "pass" : st === "wrong" ? "fail" : "muted"), st === "right" ? "✓ Đúng" : st === "wrong" ? "✗ Sai" : "— Bỏ trống"),
        ...(sec > 0 ? [el("span", isSlow(i) ? "unsure-chip" : "chip", `⏱ ${StudyExamUi.fmtSec(sec)}`)] : []),
        ...(r.unsure?.[i] && st !== "skip" ? [el("span", "unsure-chip", "🤔 Chưa chắc")] : []), StudyExamUi.fcLink(core.code, q.topic), StudyBookmarks.button(core.slug, q));
      r.order[i].forEach((o, k) => {
        const d = el("div", "opt" + (o === q.answer ? " correct" : "") + (o === r.answers[i] ? " picked" : ""));
        d.append(el("b", null, LETTERS[k]), el("span", null, q.options[o]));
        if (o === r.answers[i]) d.append(el("span", "tag muted", "Bạn chọn"));
        opts.append(d);
      });
      card.append(head, el("p", "q-text", q.q), opts, StudyExamUi.explainBox(LETTERS[r.order[i].indexOf(q.answer)], q.explain, q));
      return card;
    }

    function setFilter(f) {
      filter = f;
      document.querySelectorAll("#filters button").forEach(b => b.classList.toggle("on", b.dataset.f === f));
      $("r-list").replaceChildren(...r.qs.map(reviewCard));
    }

    function savePdf() {
      const title = document.title;
      document.title = `${core.code}-ket-qua-${StudyExamUi.fileStamp(r.startAt)}`;
      window.print();
      document.title = title;
    }

    function historyRow(rec) {
      const tr = el("tr"), score = scoreOf(rec), act = el("td"), cell = el("td"), dateTd = el("td", null, StudyExamUi.fmtDate(rec.startAt)), tagged = rec.mode === "drill" || rec.mode === "practice" || rec.mode === "custom";
      const view = el("button", "sm", "Xem lại"), del = el("button", "sm danger", "Xóa");
      view.onclick = () => show(rec);
      del.onclick = () => {
        if (!confirm(`Xóa kết quả bài thi ngày ${StudyExamUi.fmtDate(rec.startAt)}?`)) return;
        core.removeRecord(rec);
        renderHistory();
        if (onHistoryChange) onHistoryChange();
      };
      act.append(view, del);
      cell.append(el("span", "score-pill " + (score >= PASS ? "pass" : "fail"), score.toLocaleString("vi")));
      const partTd = core.multi ? el("td", null, tagged ? null : modeName(rec)) : null;
      if (tagged) (partTd || dateTd).append(el("span", "drill-tag", partTd ? modeName(rec) : rec.mode === "drill" ? "Ôn câu sai" : rec.mode === "custom" ? "Tùy chỉnh" : "Luyện tập"));
      tr.append(...[dateTd, partTd, cell, el("td", null, `${rightCount(rec)}/${rec.qs.length}`), el("td", null, StudyExamUi.fmtClock(rec)), act].filter(Boolean));
      return tr;
    }

    function renderHistory() {
      const h = core.history();
      $("history").hidden = !h.length;
      $("h-rows").replaceChildren(...h.map(historyRow));
    }

    $("pdf").onclick = savePdf;
    document.querySelectorAll("#filters button").forEach(b => { b.onclick = () => setFilter(b.dataset.f); });

    return { show, renderHistory, current: () => r };
  }

  return { create };
})();
