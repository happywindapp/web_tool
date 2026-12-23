// Extracts SWIFT MT .fin messages wrapped in JSON strings, escaped "\r\n"/"\n" logs, or prefixed log lines (pure, no DOM).
const FinLogExtract = (() => {
  const MAX_LEN = 4_000_000;

  function unescapeStr(s) {
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "\\" && i + 1 < s.length) {
        const n = s[i + 1];
        if (n === "r" && s[i + 2] === "\\" && s[i + 3] === "n") { out += "\r\n"; i += 3; continue; }
        if (n === "n") { out += "\n"; i++; continue; }
        if (n === "r") { out += "\r"; i++; continue; }
        if (n === "t") { out += "\t"; i++; continue; }
        if (n === '"' || n === "\\" || n === "/") { out += n; i++; continue; }
        if (n === "u" && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
          out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
          i += 5;
          continue;
        }
      }
      out += c;
    }
    return out;
  }

  // Matches quoted strings or raw escaped chunks starting with {1:F01 / {1:F21 / {1:A21 and containing literal \n or \r\n (supports escaped \").
  function extractEscaped(src) {
    const out = [];
    const re = /\{1:[FA](?:01|21)(?:\\.|[^\\"\r\n])*(?:\\r\\n|\\n)(?:\\.|[^\\"\r\n])*/g;
    let m;
    while ((m = re.exec(src))) {
      let chunk = m[0];
      // Trim trailing JSON punctuation if not inside a quoted string boundary.
      const endMatch = /(?:-}|(?:\{5:(?:\{[A-Z0-9]{2,4}:[^}]*\})*\}))(?![\s\S]*(?:-}|\{5:))/.exec(chunk);
      if (endMatch) chunk = chunk.slice(0, endMatch.index + endMatch[0].length);
      const clean = unescapeStr(chunk).trim();
      if (clean.includes("{1:") && (clean.includes("\n-}") || /\{4:\{\d{3}:/.test(clean))) out.push(clean);
    }
    return out;
  }

  // Strips common timestamp/level/service log prefixes from lines that hold FIN blocks or tags.
  const LOG_PREFIX = /^(?:\d{4}[-/]\d{2}[-/]\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?|\[\d{2}:\d{2}:\d{2}[^\]]*\])\s*(?:\[?[A-Z]{3,7}\]?\s*)?(?:[\w.-]+:\s*)?/;
  function extractLogLines(src) {
    const lines = src.split(/\r?\n/);
    let stripped = 0;
    const out = [];
    let inB4 = false;
    for (const raw of lines) {
      const m = LOG_PREFIX.exec(raw);
      if (!m || !m[0].trim()) {
        if (inB4) {
          out.push(raw);
          if (/^-}/.test(raw.trim())) inB4 = false;
        }
        continue;
      }
      const rest = raw.slice(m[0].length);
      const b1 = rest.indexOf("{1:");
      if (b1 >= 0 && /^\{1:[FA](?:01|21)/.test(rest.slice(b1))) {
        const tail = rest.slice(b1);
        out.push(tail);
        stripped++;
        if (/\{4:\s*$/.test(tail) || (/\{4:/.test(tail) && !tail.includes("-}") && !/\{4:\{\d{3}:/.test(tail))) inB4 = true;
        continue;
      }
      if (inB4) {
        const trimmed = rest.replace(/^\s+/, "");
        out.push(rest);
        stripped++;
        if (trimmed.startsWith("-}")) inB4 = false;
      }
    }
    if (!stripped || !out.length) return null;
    const joined = out.join("\n");
    const parsed = typeof FinBlocks !== "undefined" ? FinBlocks.parse(joined) : null;
    const count = parsed ? parsed.messages.length : 0;
    return count > 0 ? { kind: "log-prefixed", count, text: joined } : null;
  }

  function detect(raw) {
    if (typeof raw !== "string" || raw.length < 20 || raw.length > MAX_LEN) return null;
    if (/\{1:[FA](?:01|21)/.test(raw) && /\\r\\n|\\n/.test(raw)) {
      const msgs = extractEscaped(raw);
      if (msgs.length) {
        const text = msgs.join("\n");
        const parsed = typeof FinBlocks !== "undefined" ? FinBlocks.parse(text) : null;
        const count = parsed ? parsed.messages.length : msgs.length;
        if (count > 0) return { kind: "escaped", count, text };
      }
    }
    // Only try prefix-stripping when plain parsing finds 0 valid messages or stray-text dominates.
    if (LOG_PREFIX.test(raw) && /\{1:[FA](?:01|21)/.test(raw)) {
      const cur = typeof FinBlocks !== "undefined" ? FinBlocks.parse(raw) : null;
      const hasStray = cur && (cur.messages.length === 0 || cur.issues.some(x => x.ruleId === "fin.stray-text" || x.ruleId === "fin.b4-unterminated"));
      if (hasStray) return extractLogLines(raw);
    }
    return null;
  }

  return { detect, unescapeStr };
})();
