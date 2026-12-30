// Phần dùng chung của trang Ôn tập toàn cục (study/review.html): dựng DOM, tìm môn có dữ liệu, nạp ngân hàng câu hỏi lười.
const ReviewCommon = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const { LETTERS, keepOrder, shuffle } = StudyOptions;
  const cache = {};

  function slugsWithData() {
    const out = new Set();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const m = /^study\.([a-z0-9-]+)\.(wrong|srs|bookmarks|history)$/.exec(localStorage.key(i) || "");
        if (m && m[1] !== "hub") out.add(m[1]);
      }
    } catch { /* ignore */ }
    return [...out].sort();
  }

  function readWrongOrHistory(slug, now = Date.now()) {
    const wkey = `study.${slug}.wrong`, raw = StudyProgress.readWrongMap(wkey);
    if (raw !== null) return raw;
    try {
      const h = JSON.parse(localStorage.getItem(`study.${slug}.history`) || "null");
      return Array.isArray(h) ? StudyProgress.deriveWrongMap(h, now) : {};
    } catch { return {}; }
  }

  const answerKey = q => StudyProgress.answerKey(q);

  function codesForHash(k, fallbackSlug) {
    const idx = window.STUDY_QUESTION_INDEX || null, out = [];
    if (idx) {
      for (const [c, topics] of Object.entries(idx)) {
        if (Object.values(topics).some(ks => (" " + ks + " ").includes(" " + k + " "))) out.push(c);
      }
    }
    if (!out.length && fallbackSlug && fallbackSlug.toLowerCase() !== "hub") out.push(fallbackSlug.toUpperCase());
    return out;
  }

  // Trả về Map qHash → câu hỏi của đề; null nếu không nạp được.
  function loadBank(code) {
    if (cache[code]) return cache[code];
    const ready = () => window.STUDY_DATA && window.STUDY_DATA[code] && Array.isArray(window.STUDY_DATA[code].bank);
    const build = () => new Map(window.STUDY_DATA[code].bank.filter(q => q && q.q).map(q => [StudyProgress.qHash(q), q]));
    cache[code] = ready() ? Promise.resolve(build()) : new Promise(resolve => {
      const s = document.createElement("script");
      s.src = `data/${code}-bank.js`;
      s.onload = () => resolve(ready() ? build() : null);
      s.onerror = () => resolve(null);
      document.head.append(s);
    });
    return cache[code];
  }

  function optionsList(q, onPick, order = [...q.options.keys()]) {
    const box = el("div", "opts");
    order.forEach((o, i) => {
      const b = el(onPick ? "button" : "div", "opt");
      if (onPick) { b.type = "button"; b.onclick = () => onPick(o, box); }
      b.append(el("b", "", LETTERS[i]), el("span", "", q.options[o]));
      b.dataset.o = o;
      box.append(b);
    });
    return box;
  }

  function reveal(box, q, picked) {
    box.querySelectorAll(".opt").forEach(b => {
      const o = Number(b.dataset.o);
      if (b.tagName === "BUTTON") b.disabled = true;
      if (o === q.answer) b.classList.add("correct");
      else if (o === picked) b.classList.add("picked-wrong");
    });
  }

  const explainBox = q => {
    const linked = typeof StudyCalcSolution !== "undefined" && StudyCalcSolution.has(q);
    if (!q.explain && !linked) return null;
    const ex = el("div", "explain", q.explain || "");
    if (linked) StudyCalcSolution.attach(ex, q);
    return ex;
  };
  return { el, LETTERS, keepOrder, shuffle, slugsWithData, readWrongOrHistory, answerKey, codesForHash, loadBank, optionsList, reveal, explainBox, codeOf: slug => slug.toUpperCase() };
})();
