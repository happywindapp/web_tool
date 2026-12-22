// Pure quick-fix edits for whitelisted .fin issues: issue + raw text ⇒ { from, to, insert, line, col, ruleId, msg } or null; never guesses outside the whitelist.
const FinQuickFix = (() => {
  const WS = new Set([" ", "\t", "\r", "\n"]);
  const ZERO_WIDTH = new Set([0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF]);

  // Whitelisted ruleId → Vietnamese action label (matched by i18n-coverage.test.js regex).
  const MSG = new Map([
    ["fin.brace-extra", "Xoá dấu } thừa"],
    ["fin.trailing-space", "Xoá khoảng trắng cuối dòng"],
    ["fin.trailing-tab", "Xoá tab cuối dòng"],
    ["fin.tab-inside", "Đổi tab thành khoảng trắng"],
    ["fin.tag-indent", "Bỏ thụt đầu dòng trước tag"],
    ["fin.zero-width", "Xoá ký tự vô hình"],
    ["fin.b5-no-tng", "Thêm {TNG:} cuối block 5"],
    ["fin.subfield-gap", "Xoá khoảng trắng giữa sub-field"],
    ["fin.block-gap", "Xoá khoảng trắng giữa các block"],
    ["fin.nfd", "Chuẩn hoá NFC dòng"],
    ["fin.mixed-eol", "Chuẩn hoá kiểu xuống dòng"],
  ]);

  const canFix = issue => !!(issue && MSG.has(issue.ruleId));

  function lineSpan(text, line, idx) {
    if (!Number.isInteger(line) || line < 1 || line > idx.starts.length) return null;
    const start = idx.starts[line - 1];
    const rawEnd = line < idx.starts.length ? idx.starts[line] - 1 : text.length;
    const end = rawEnd > start && text[rawEnd - 1] === "\r" ? rawEnd - 1 : rawEnd;
    return { start, end };
  }

  function offsetOf(text, pos, idx) {
    if (!pos || !Number.isInteger(pos.line) || !Number.isInteger(pos.col) || pos.line < 1 || pos.line > idx.starts.length || pos.col < 1) return -1;
    const off = idx.starts[pos.line - 1] + pos.col - 1;
    return off >= 0 && off <= text.length ? off : -1;
  }

  function subfieldGapEdit(text, off) {
    let runEnd = off;
    while (runEnd < text.length && WS.has(text[runEnd])) runEnd++;
    if (runEnd === off) return null;
    // Strip every gap at block-body level until the closing "}", keeping sub-field values verbatim; fall back to this gap only if malformed.
    let j = off, kept = "", valid = false;
    while (j < text.length) {
      if (WS.has(text[j])) {
        while (j < text.length && WS.has(text[j])) j++;
        continue;
      }
      if (text[j] === "}") { valid = true; break; }
      if (text[j] !== "{") break;
      const close = text.indexOf("}", j);
      if (close < 0 || text.slice(j + 1, close).includes("{")) break;
      kept += text.slice(j, close + 1);
      j = close + 1;
    }
    if (valid) return { from: off, to: j, insert: kept };
    return { from: off, to: runEnd, insert: "" };
  }

  function block5Close(text, off) {
    if (text.slice(off, off + 3) !== "{5:") return -1;
    let depth = 0;
    for (let j = off; j < text.length; j++) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}") {
        depth--;
        if (depth === 0) return text.slice(off, j).includes("{TNG:") ? -1 : j;
      }
    }
    return -1;
  }

  function mixedEolEdit(text) {
    let crlf = 0, lf = 0;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) {
        if (i > 0 && text.charCodeAt(i - 1) === 13) crlf++;
        else lf++;
      }
    }
    if (!crlf || !lf) return null;
    const eol = crlf >= lf ? "\r\n" : "\n";
    return { from: 0, to: text.length, insert: text.replace(/\r\n|\n/g, eol) };
  }

  // Returns { from, to, insert, line, col, ruleId, level, msg } or null when outside the whitelist or the source no longer matches.
  function edit(text, issue, idx) {
    if (!canFix(issue) || typeof text !== "string") return null;
    const index = idx || FinSplit.lineIndex(text);
    const id = issue.ruleId;
    const wrap = r => r ? { from: r.from, to: r.to, insert: r.insert, line: issue.line, col: issue.col, ruleId: id, level: issue.level || "warn", msg: MSG.get(id) } : null;
    if (id === "fin.mixed-eol") return wrap(mixedEolEdit(text));
    const off = offsetOf(text, issue, index);
    if (off < 0) return null;
    const span = lineSpan(text, issue.line, index);
    if (!span) return null;

    if (id === "fin.brace-extra") return text[off] === "}" ? wrap({ from: off, to: off + 1, insert: "" }) : null;
    if (id === "fin.zero-width") return off < text.length && ZERO_WIDTH.has(text.charCodeAt(off)) ? wrap({ from: off, to: off + 1, insert: "" }) : null;
    if (id === "fin.tab-inside") return text[off] === "\t" ? wrap({ from: off, to: off + 1, insert: " " }) : null;
    if (id === "fin.trailing-space") {
      const tail = text.slice(off, span.end);
      return tail.length && /^[ \t]+$/.test(tail) ? wrap({ from: off, to: span.end, insert: "" }) : null;
    }
    if (id === "fin.trailing-tab") {
      if (text[off] !== "\t") return null;
      let from = off;
      if (off + 1 === span.end) while (from > span.start && (text[from - 1] === "\t" || text[from - 1] === " ")) from--;
      return wrap({ from, to: off + 1, insert: "" });
    }
    if (id === "fin.tag-indent") {
      let to = off;
      while (to < span.end && (text[to] === " " || text[to] === "\t")) to++;
      return to > off && text[to] === ":" ? wrap({ from: off, to, insert: "" }) : null;
    }
    if (id === "fin.b5-no-tng") {
      const close = block5Close(text, off);
      return close >= 0 ? wrap({ from: close, to: close, insert: "{TNG:}" }) : null;
    }
    if (id === "fin.subfield-gap") return wrap(subfieldGapEdit(text, off));
    if (id === "fin.block-gap") {
      let to = off;
      while (to < text.length && WS.has(text[to])) to++;
      return to > off && text[to] === "{" ? wrap({ from: off, to, insert: "" }) : null;
    }
    if (id === "fin.nfd") {
      const rawLine = text.slice(span.start, span.end), nfc = rawLine.normalize("NFC");
      return nfc !== rawLine ? wrap({ from: span.start, to: span.end, insert: nfc }) : null;
    }
    return null;
  }

  // Drops overlapping edits (error beats warn, wider span beats narrower at the same start) so one pass never corrupts offsets.
  function resolve(edits) {
    const prio = e => (e.level === "error" ? 0 : 1);
    const ordered = edits.slice().sort((a, b) => a.from - b.from || prio(a) - prio(b) || (b.to - b.from) - (a.to - a.from));
    const kept = [];
    for (const e of ordered) {
      const prev = kept[kept.length - 1];
      if (!prev) { kept.push(e); continue; }
      if (e.from < prev.to) continue;
      if (e.from === prev.from && e.to === prev.to) continue;
      kept.push(e);
    }
    return kept;
  }

  function collectEdits(text, issues) {
    if (!issues || !issues.length) return [];
    const idx = FinSplit.lineIndex(text);
    const raw = [];
    for (const x of issues) { const e = edit(text, x, idx); if (e) raw.push(e); }
    return resolve(raw);
  }

  // Applies non-overlapping edits from end to start so earlier offsets stay valid.
  function apply(text, edits) {
    const list = resolve(edits);
    let out = text;
    for (const e of list.slice().sort((a, b) => b.from - a.from || b.to - a.to)) {
      out = out.slice(0, e.from) + e.insert + out.slice(e.to);
    }
    const fixes = list.map(({ line, col, msg, ruleId, from, to, insert }) => ({ line, col, msg, ruleId, from, to, insert }));
    return { text: out, fixes };
  }

  // Re-parses after each pass (capped at maxRounds) until no whitelisted issue remains.
  function fixAll(text, collect, maxRounds = 5) {
    let cur = text, rounds = 0;
    const fixes = [];
    for (let r = 0; r < maxRounds; r++) {
      const edits = collectEdits(cur, collect(cur));
      if (!edits.length) break;
      const res = apply(cur, edits);
      if (res.text === cur) break;
      cur = res.text;
      fixes.push(...res.fixes);
      rounds++;
    }
    return { text: cur, fixes, rounds };
  }

  return { canFix, edit, collectEdits, apply, fixAll };
})();
