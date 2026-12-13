// Logic thuần cho Game #13 (Đoán thuật ngữ): che đáp án trong note, ô chữ gợi ý và so khớp bỏ dấu.
const GameTermGuessLogic = (() => {
  const ROUNDS = 8, MAX_HINTS = 3, MASK = "＿＿＿";

  function norm(s) {
    return String(s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Che cả khớp nguyên gốc không phân biệt hoa thường lẫn khớp không dấu trên chuỗi gốc.
  function maskNote(note, answer) {
    const src = String(note || "");
    const ans = String(answer || "").trim();
    if (!src || !ans) return src;
    let out = src.replace(new RegExp(escapeRe(ans), "gi"), MASK);
    const nAns = norm(ans);
    if (!nAns) return out;
    const chars = Array.from(out);
    const mapNorm = [];
    for (let i = 0; i < chars.length; i++) {
      const nc = norm(chars[i]);
      if (nc) mapNorm.push({ idx: i, ch: nc });
      else if (/\s/.test(chars[i])) mapNorm.push({ idx: i, ch: " " });
    }
    const flat = mapNorm.map(x => x.ch).join("");
    const ranges = [];
    let pos = 0;
    while (pos < flat.length) {
      const hit = flat.indexOf(nAns, pos);
      if (hit < 0) break;
      const start = mapNorm[hit].idx;
      const end = mapNorm[hit + nAns.length - 1].idx + 1;
      ranges.push([start, end]);
      pos = hit + nAns.length;
    }
    if (!ranges.length) return out;
    let rebuilt = "", cursor = 0;
    for (const [s, e] of ranges) {
      if (s < cursor) continue;
      rebuilt += chars.slice(cursor, s).join("") + MASK;
      cursor = e;
    }
    return rebuilt + chars.slice(cursor).join("");
  }

  function letterIndices(answer) {
    const chars = Array.from(String(answer || ""));
    const idx = [];
    for (let i = 0; i < chars.length; i++) {
      if (/[\p{L}\p{N}]/u.test(chars[i])) idx.push(i);
    }
    return { chars, idx };
  }

  function revealNextHint(answer, revealedSet, rng) {
    const { idx } = letterIndices(answer);
    const hidden = idx.filter(i => !revealedSet.has(i));
    if (!hidden.length) return -1;
    const pick = rng.pick(hidden);
    revealedSet.add(pick);
    return pick;
  }

  function checkGuess(input, term) {
    const g = norm(input);
    if (!g || !term) return false;
    return g === norm(term.answer) || g === norm(term.fullName);
  }

  function scoreForHints(hintsUsed) {
    return Math.max(0, 3 - (Number(hintsUsed) || 0));
  }

  function buildRound(data, topic, rng, count = ROUNDS) {
    const all = typeof GameRegistry !== "undefined" ? GameRegistry.extractTerms(data) : [];
    const tq = norm(topic);
    let pool = all;
    if (tq) {
      const sub = all.filter(it => norm(it.topic).includes(tq) || norm(it.branch).includes(tq));
      if (sub.length >= 1) pool = sub;
    }
    return rng.shuffle(pool).slice(0, Math.min(count, pool.length)).map(it => ({
      ...it,
      maskedNote: maskNote(it.note, it.answer)
    }));
  }

  return { ROUNDS, MAX_HINTS, MASK, norm, maskNote, letterIndices, revealNextHint, checkGuess, scoreForHints, buildRound };
})();
