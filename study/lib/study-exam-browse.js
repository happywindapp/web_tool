// Màn "Ôn tập ngân hàng đề" của trang đề: lọc, tìm, ẩn đáp án để tự kiểm tra, link #browse&topic=&q=.
const StudyExamBrowse = (() => {
  const { $, el, LETTERS, norm } = StudyExamUi;

  function create(core, { onWrongChange }) {
    const { bank, keys } = core, picks = new Map();
    let hay = null, shown = [], list = null;
    const topicMatch = (bt, t) => t[0] === "~" ? bt.endsWith(" – " + t.slice(1)) : bt === t;

    function open() {
      onWrongChange();
      filter();
      StudyExamUi.show("browse"); StudyExamUi.toTop();
    }

    // Chế độ ẩn đáp án: bấm 1 phương án mới lộ đúng/sai + giải thích của câu đó.
    function card(i, wMap = core.loadWrong()) {
      const q = bank[i], hide = $("b-hide").checked, got = hide ? picks.get(i) : undefined, isOpen = !hide || got != null, w = wMap[keys[i]];
      const box = el("div", "card review" + (got == null ? "" : got === q.answer ? " right" : " wrong")), head = el("div", "q-head"), opts = el("div", "opts");
      box.dataset.i = i;
      head.append(el("span", "q-no", `Câu ${i + 1}`), el("span", "chip", q.topic));
      if (w && w.miss > 0) head.append(el("span", "wrong-chip", (w.unsure ? "Chưa chắc" : `Sai ${w.miss}×` + (w.streak ? ` · ${w.streak}/2` : "")) + (StudyProgress.isDue(w) ? "" : ` · ôn lại từ ${StudyExamUi.fmtDay(w.dueAt)}`)));
      head.append(StudyBookmarks.button(core.slug, q));
      if (got != null) head.append(el("span", "tag " + (got === q.answer ? "pass" : "fail"), got === q.answer ? "✓ Đúng" : "✗ Sai"));
      q.options.forEach((text, o) => {
        const d = el(isOpen ? "div" : "button", "opt" + (isOpen && o === q.answer ? " correct" : "") + (o === got ? " picked" : ""));
        d.append(el("b", null, LETTERS[o]), el("span", null, text));
        if (!isOpen) d.onclick = () => { answer(i, o); box.replaceWith(card(i)); };
        opts.append(d);
      });
      box.append(head, el("p", "q-text", q.q), opts);
      if (isOpen) box.append(StudyExamUi.explainBox(LETTERS[q.answer], q.explain, q));
      return box;
    }

    function answer(i, o) {
      picks.set(i, o);
      if (o !== bank[i].answer) onWrongChange(core.recordWrong(i));
      StudySeen.record([{ k: keys[i], ok: o === bank[i].answer }]);
      count();
    }

    function filter() {
      const map = core.loadWrong(), t = $("b-topic").value, onlyWrong = $("b-wrong").checked, words = norm($("b-search").value).split(/\s+/).filter(Boolean);
      if (words.length) hay ||= bank.map((q, i) => norm([q.topic, q.q, ...q.options, q.explain || "", keys[i]].join(" ")));
      shown = [...bank.keys()].filter(i => (!onlyWrong || map[keys[i]]?.miss > 0) && (!t || topicMatch(bank[i].topic, t)) && words.every(w => hay[i].includes(w)));
      list ||= StudyLazyList.create($("b-list"));
      list.set(shown, i => card(i, map));
      count();
    }

    function count() {
      const ok = [...picks].filter(([i, o]) => bank[i].answer === o).length;
      $("b-count").textContent = `Hiển thị ${shown.length}/${bank.length} câu` + ($("b-hide").checked && picks.size ? ` · Tự kiểm tra: đúng ${ok}/${picks.size}` : "");
    }

    // Trả về true nếu link hiện tại trỏ vào ngân hàng đề.
    function applyLink() {
      const rawHash = location.hash.replace(/^#/, ""), qs = new URLSearchParams(location.search), linked = /^browse[&?]/.test(rawHash);
      const hp = new URLSearchParams(linked ? rawHash.slice(7) : "");
      const topic = hp.get("topic") || qs.get("topic") || "", q = hp.get("q") || qs.get("q") || "";
      if (qs.get("browse") !== "1" && rawHash !== "browse" && !linked && !topic && !q) return false;
      const sel = $("b-topic"), has = v => [...sel.options].some(o => o.value === v);
      let val = topic && has(topic) ? topic : "";
      const merged = topic && !val ? bank.filter(x => x.topic.endsWith(" – " + topic)).length : 0;
      if (merged) {
        val = "~" + topic;
        if (!has(val)) sel.insertBefore(new Option(`${topic} — gộp các phần (${merged})`, val), sel.children[1] || null);
      }
      sel.value = val;
      $("b-search").value = val ? q : (q || topic);
      open();
      return true;
    }

    $("browse-open").onclick = open;
    $("b-search").oninput = $("b-topic").onchange = $("b-wrong").onchange = () => filter();
    $("b-hide").onchange = () => { picks.clear(); filter(); };

    return { applyLink };
  }

  return { create };
})();
