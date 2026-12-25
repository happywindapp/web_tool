// Phần dùng chung của trang Ôn tập toàn cục (study/review.html): dựng DOM, tìm môn có dữ liệu, nạp ngân hàng câu hỏi lười.
const ReviewCommon = (() => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const LETTERS = "ABCDEF";
  const cache = {};

  function slugsWithData() {
    const out = new Set();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const m = /^study\.([a-z0-9-]+)\.(wrong|srs|bookmarks|history)$/.exec(localStorage.key(i) || "");
        if (m) out.add(m[1]);
      }
    } catch { /* ignore */ }
    return [...out].sort();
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

  // Giải thích có nhắc "phương án B"… thì giữ thứ tự gốc để chữ cái còn khớp màn hình.
  const LETTER_REF = /(?:phương án|đáp án|lựa chọn|ý|câu|cả)\s+["“'(]?[A-F](?![\p{L}\p{N}])|(?<![\p{L}\p{N}])[A-F]\s+(?:đúng|sai|là đáp án)/iu;
  const keepOrder = q => Boolean(q.fixed) || LETTER_REF.test(q.explain || "");

  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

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

  const explainBox = q => q.explain ? el("div", "explain", q.explain) : null;
  return { el, LETTERS, keepOrder, shuffle, slugsWithData, loadBank, optionsList, reveal, explainBox, codeOf: slug => slug.toUpperCase() };
})();
