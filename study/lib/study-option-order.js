// Thứ tự phương án khi hiện câu hỏi: xáo trộn, trừ câu mà chữ cái A, B, C… có ý nghĩa.
const StudyOptions = (() => {
  const LETTERS = "ABCDEF";
  // Giải thích có nhắc "phương án B"… thì giữ thứ tự gốc để chữ cái còn khớp màn hình.
  const LETTER_REF = /(?:phương án|đáp án|lựa chọn|ý|câu|cả)\s+["“'(]?[A-F](?![\p{L}\p{N}])|(?<![\p{L}\p{N}])[A-F]\s+(?:đúng|sai|là đáp án)/iu;
  const keepOrder = q => Boolean(q.fixed) || LETTER_REF.test(q.explain || "");
  const shuffle = (a, rnd = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const orderOf = q => { const k = [...q.options.keys()]; return keepOrder(q) ? k : shuffle(k); };
  return { LETTERS, keepOrder, shuffle, orderOf };
})();
