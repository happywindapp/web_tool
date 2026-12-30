// Dựng thẻ kết quả cho Tìm kiếm toàn bộ 11 đề trên study.html: highlight từ khóa, nhãn trạng thái, A–D tự thử, StudyCalcSolution và nhảy đúng 1 câu theo qHash.
const GlobalSearchView = (() => {
  const LETTERS = "ABCDEF";
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const foldChar = ch => ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

  // Trả mảng đoạn { text, hit } khớp không dấu, an toàn tuyệt đối (không regex từ input, không innerHTML).
  function highlightParts(text, words) {
    const src = String(text || "");
    const clean = (words || []).map(w => String(w || "").trim().toLowerCase()).filter(Boolean);
    if (!src || !clean.length) return [{ text: src, hit: false }];
    let folded = "";
    const map = [];
    for (let i = 0; i < src.length; i++) {
      const f = foldChar(src[i]);
      for (let j = 0; j < f.length; j++) { folded += f[j]; map.push(i); }
    }
    const ranges = [];
    for (const w of clean) {
      let from = 0, at;
      while ((at = folded.indexOf(w, from)) >= 0) {
        const s = map[at], e = map[at + w.length - 1] + 1;
        ranges.push([s, e]);
        from = at + w.length;
      }
    }
    if (!ranges.length) return [{ text: src, hit: false }];
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
      const last = merged[merged.length - 1], cur = ranges[i];
      if (cur[0] <= last[1]) last[1] = Math.max(last[1], cur[1]);
      else merged.push(cur);
    }
    const out = [];
    let pos = 0;
    for (const [s, e] of merged) {
      if (s > pos) out.push({ text: src.slice(pos, s), hit: false });
      out.push({ text: src.slice(s, e), hit: true });
      pos = e;
    }
    if (pos < src.length) out.push({ text: src.slice(pos), hit: false });
    return out;
  }

  function appendHighlighted(node, text, words) {
    for (const part of highlightParts(text, words)) {
      if (part.hit) node.append(el("mark", "gs-hit", part.text));
      else node.append(document.createTextNode(part.text));
    }
  }

  function statusChips(item, status) {
    const out = [];
    if (!status) return out;
    const w = status.wrong?.get(item.key);
    const seenVal = status.seen?.[item.key];
    if (w && w.miss > 0) {
      out.push(el("span", w.unsure ? "gs-st is-warn" : "gs-st is-bad", w.unsure ? "🤔 Chưa chắc" : `Sai ${w.miss}×`));
    } else if (seenVal !== undefined) {
      out.push(el("span", "gs-st is-ok", "Đã gặp"));
    } else {
      out.push(el("span", "gs-st is-new", "Chưa gặp"));
    }
    if (status.bookmarks?.has(item.key)) out.push(el("span", "gs-st is-star", "★ Đã lưu"));
    return out;
  }

  function renderItem(item, rawQuery, opts = {}) {
    const words = opts.words || [];
    const status = opts.status || null;
    const card = el("article", "gs-item");
    const meta = el("div", "gs-meta");
    const leftMeta = el("div", "gs-meta-left");
    if (item.topic) leftMeta.append(el("span", "gs-topic", item.topic));
    leftMeta.append(...statusChips(item, status));
    const chips = el("div", "gs-chips");
    const keyParam = encodeURIComponent(item.key);
    for (const code of item.codes) {
      const a = el("a", "btn gs-chip", code);
      a.href = `study/${code}.html#browse&q=${keyParam}`;
      a.title = `Mở đúng câu này trong Ngân hàng đề ${code}`;
      chips.append(a);
    }
    meta.append(leftMeta, chips);
    const qEl = el("div", "gs-q");
    appendHighlighted(qEl, item.q, words);
    card.append(meta, qEl);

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
      const span = el("span");
      appendHighlighted(span, text, words);
      b.append(el("b", null, LETTERS[idx] || String(idx + 1)), span);
      b.onclick = () => {
        const shouldRecord = picked === -1 && ans.hidden;
        picked = idx;
        setOpen(true);
        if (shouldRecord && valid && typeof StudySeen !== "undefined") StudySeen.record([{ k: item.key, ok: idx === item.answer }]);
      };
      optBtns.push(b);
      optsWrap.append(b);
    });

    toggle.addEventListener("click", () => setOpen(ans.hidden));
    card.append(optsWrap, act, ans);
    return card;
  }

  return { highlightParts, renderItem };
})();
