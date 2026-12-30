// Dựng thẻ kết quả cho Tìm kiếm toàn bộ 11 đề trên study.html: hiện đủ A/B/C/D tự thử, đáp án, giải thích, StudyCalcSolution và nhảy đúng 1 câu theo qHash.
const GlobalSearchView = (() => {
  const LETTERS = "ABCDEF";
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function renderItem(item) {
    const card = el("article", "gs-item");
    const meta = el("div", "gs-meta");
    if (item.topic) meta.append(el("span", "gs-topic", item.topic));
    const chips = el("div", "gs-chips");
    const keyParam = encodeURIComponent(item.key);
    for (const code of item.codes) {
      const a = el("a", "btn gs-chip", code);
      a.href = `study/${code}.html#browse&q=${keyParam}`;
      a.title = `Mở đúng câu này trong Ngân hàng đề ${code}`;
      chips.append(a);
    }
    meta.append(chips);
    card.append(meta, el("div", "gs-q", item.q));

    const valid = Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length;
    const optsWrap = el("div", "gs-opts");
    const optBtns = [];
    let picked = -1;

    const ans = el("div", "gs-ans");
    ans.hidden = true;
    ans.append(el("div", "gs-ans-ok", valid
      ? `Đáp án đúng: ${LETTERS[item.answer]}. ${item.options[item.answer]}`
      : "Chưa có đáp án."));
    if (item.explain) ans.append(el("div", "gs-ans-exp", item.explain));
    if (typeof StudyCalcSolution !== "undefined") StudyCalcSolution.attach(ans, item, item.codes[0]);

    const act = el("div", "gs-act");
    const toggle = el("button", "btn gs-toggle", "Hiện đáp án");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    act.append(toggle);
    if (typeof StudyBookmarks !== "undefined") act.append(StudyBookmarks.button(item.codes[0].toLowerCase(), { q: item.q }));

    function setOpen(open) {
      ans.hidden = !open;
      toggle.textContent = open ? "Ẩn đáp án" : "Hiện đáp án";
      toggle.setAttribute("aria-expanded", String(open));
      optBtns.forEach((b, idx) => {
        b.classList.toggle("is-correct", open && valid && idx === item.answer);
        b.classList.toggle("is-wrong", open && picked === idx && idx !== item.answer);
      });
    }

    item.options.forEach((text, idx) => {
      const b = el("button", "gs-opt");
      b.type = "button";
      b.append(el("b", null, LETTERS[idx] || String(idx + 1)), el("span", null, text));
      b.onclick = () => {
        picked = idx;
        setOpen(true);
        if (valid && typeof StudySeen !== "undefined") StudySeen.record([{ k: item.key, ok: idx === item.answer }]);
      };
      optBtns.push(b);
      optsWrap.append(b);
    });

    toggle.addEventListener("click", () => setOpen(ans.hidden));
    card.append(optsWrap, act, ans);
    return card;
  }

  return { renderItem };
})();
