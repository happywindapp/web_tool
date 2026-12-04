// Pure matching helpers for two-way selection highlight sync between View 1 and View 2 (handles Markdown syntax stripping, context scoring, line proximity, and flexible inline markup matching).
const SelectionSyncPure = (() => {
  const MAX_HITS = 400;
  const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Strips common Markdown syntax so a selection in raw Markdown matches rendered text in View 2.
  function stripMdSyntax(raw) {
    return String(raw || "")
      .replace(/^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?|(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/gm, "")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<\/?(?:span|mark|u|sub|sup|details|summary|div|strong|em|del|code)(?:\s+[^>]*)?>/gi, "")
      .replace(/(\*\*|__|~~|`)/g, "")
      .replace(/(^|[\s(])\*([^*]+)\*(?=[\s).,!?:;]|$)/g, "$1$2")
      .replace(/[ \t]*\r?\n[ \t]*/g, " ")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }

  // Candidate query strings ordered from most exact to normalized fallbacks.
  function buildCandidates(raw) {
    const out = [], add = s => { if (s && s.trim() && !out.includes(s)) out.push(s); };
    const s = String(raw || "");
    add(s);
    const trimmed = s.trim();
    add(trimmed);
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      add(trimmed.slice(1, -1));
    }
    const stripped = stripMdSyntax(s);
    add(stripped);
    const collapsed = trimmed.replace(/\s+/g, " ");
    add(collapsed);
    return out;
  }

  function commonSuffixLen(a, b) {
    let n = 0, i = a.length - 1, j = b.length - 1;
    while (i >= 0 && j >= 0 && a.charCodeAt(i) === b.charCodeAt(j)) { n++; i--; j--; }
    return n;
  }
  function commonPrefixLen(a, b) {
    let n = 0, len = Math.min(a.length, b.length);
    while (n < len && a.charCodeAt(n) === b.charCodeAt(n)) n++;
    return n;
  }

  function lineStarts(text) {
    const starts = [0];
    for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
    return starts;
  }

  function lineOfOffset(starts, pos) {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= pos) lo = m; else hi = m - 1; }
    return lo + 1;
  }

  function lineWindow(text, lineNo, radius = 8) {
    const starts = lineStarts(text), n = starts.length;
    const fromLine = Math.max(1, (lineNo | 0) - radius), toLine = Math.min(n, (lineNo | 0) + radius);
    const from = starts[fromLine - 1];
    const to = toLine < n ? starts[toLine] : text.length;
    return { from, to, starts };
  }

  // Matches rendered prose against Markdown source even when inline markers (** * ` <u> <mark> <span>) wrap words.
  function matchFlexibleMd(slice, baseOffset, query) {
    const clean = String(query || "").trim();
    if (!clean || clean.length > 260) return null;
    const tokens = clean.split(/\s+/).filter(Boolean);
    if (!tokens.length || tokens.length > 40) return null;
    const sep = "(?:[\\s*_~`]|</?(?:u|sub|sup|mark|span|strong|em|del|code)(?:\\s+[^>]*)?>){1,40}";
    const re = new RegExp(tokens.map(escRe).join(sep), "u");
    const m = re.exec(slice);
    return m ? { from: baseOffset + m.index, to: baseOffset + m.index + m[0].length } : null;
  }

  // Finds the best { from, to } match in targetText using exact/normalized queries, context prefix/suffix, line proximity, and ratio.
  function findBestMatch(targetText, rawQuery, hint = {}) {
    const text = String(targetText ?? "");
    if (!text) return null;
    const qRaw = String(rawQuery ?? "");
    if (!qRaw.trim()) return null;
    if (text.length > 1e6 && qRaw.trim().length < 2) return null;

    // Fast path for identical clone tabs at the same offset.
    if (Number.isInteger(hint.preferStart) && Number.isInteger(hint.preferEnd) && hint.preferStart >= 0 && hint.preferEnd <= text.length) {
      if (text.slice(hint.preferStart, hint.preferEnd) === qRaw) return { from: hint.preferStart, to: hint.preferEnd };
    }

    const candidates = buildCandidates(qRaw);
    const prefix = String(hint.prefix || "").slice(-32), suffix = String(hint.suffix || "").slice(0, 32);
    const ratio = Number.isFinite(hint.ratio) ? hint.ratio : null;
    const preferLine = Number.isInteger(hint.preferLine) && hint.preferLine > 0 ? hint.preferLine : 0;
    const starts = preferLine ? lineStarts(text) : null;

    for (const q of candidates) {
      const hits = [];
      for (let pos = text.indexOf(q); pos >= 0 && hits.length < MAX_HITS; pos = text.indexOf(q, pos + Math.max(1, q.length))) {
        hits.push(pos);
      }
      if (!hits.length) continue;
      if (hits.length === 1) return { from: hits[0], to: hits[0] + q.length };

      let best = hits[0], bestScore = -Infinity;
      const denom = Math.max(1, text.length);
      for (const pos of hits) {
        let score = 0;
        if (preferLine && starts) {
          const dist = Math.abs(lineOfOffset(starts, pos) - preferLine);
          score += 140 / (1 + dist);
        }
        if (prefix) score += commonSuffixLen(text.slice(Math.max(0, pos - 32), pos), prefix) * 4;
        if (suffix) score += commonPrefixLen(text.slice(pos + q.length, pos + q.length + 32), suffix) * 4;
        if (ratio !== null) score -= Math.abs(pos / denom - ratio) * 25;
        if (score > bestScore) { bestScore = score; best = pos; }
      }
      return { from: best, to: best + q.length };
    }

    // Flexible fallback: rendered Markdown text → Markdown source with inline markers around words.
    if (hint.flexibleMd) {
      const clean = stripMdSyntax(qRaw) || qRaw.trim();
      if (preferLine) {
        const win = lineWindow(text, preferLine, 10);
        const near = matchFlexibleMd(text.slice(win.from, win.to), win.from, clean);
        if (near) return near;
      }
      if (text.length <= 200000) return matchFlexibleMd(text, 0, clean);
    }

    return null;
  }

  return { stripMdSyntax, buildCandidates, findBestMatch, lineWindow };
})();
