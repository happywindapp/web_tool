// Pure text / Markdown formatting edits (bold, italic, color, headings, lists, links, tables, code blocks, callouts, plain-text / speech cleaning).
const TextFmt = (() => {
  const COLORS_TEXT = [
    ["#dc2626", "Đỏ"], ["#ea580c", "Cam"], ["#ca8a04", "Vàng đậm"], ["#16a34a", "Xanh lá"], ["#0e7490", "Xanh ngọc"],
    ["#2563eb", "Xanh dương"], ["#7c3aed", "Tím"], ["#db2777", "Hồng"], ["#64748b", "Xám"], ["#111827", "Đen"],
  ];
  const COLORS_BG = [
    ["#fef08a", "Vàng nhạt"], ["#fed7aa", "Cam nhạt"], ["#fecaca", "Đỏ nhạt"], ["#bbf7d0", "Xanh lá nhạt"], ["#a5f3fc", "Xanh ngọc nhạt"],
    ["#bfdbfe", "Xanh dương nhạt"], ["#e9d5ff", "Tím nhạt"], ["#fbcfe8", "Hồng nhạt"], ["#e2e8f0", "Xám nhạt"], ["#fde68a", "Hổ phách"],
  ];
  const CODE_LANGS = ["", "text", "javascript", "typescript", "python", "go", "sql", "json", "html", "css", "bash", "yaml", "xml", "mermaid"];
  const CALLOUTS = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"];
  const COLOR_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|rgb\(\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*\)|[a-z]{3,20})$/i;

  const safeColor = s => { const v = String(s || "").trim(); return COLOR_RE.test(v) ? v : ""; };
  const lineBounds = (doc, from, to) => {
    const start = doc.lastIndexOf("\n", Math.max(0, from) - 1) + 1;
    const endIdx = doc.indexOf("\n", Math.max(from, to));
    return { start, end: endIdx < 0 ? doc.length : endIdx };
  };

  // Wraps [from, to) in open/close, or unwraps when already wrapped inside or directly around the selection.
  function wrap(doc, from, to, open, close = open, placeholder = "text") {
    const sel = doc.slice(from, to), ol = open.length, cl = close.length;
    if (sel.length >= ol + cl && sel.startsWith(open) && sel.endsWith(close)) {
      const inner = sel.slice(ol, sel.length - cl);
      return { from, to, insert: inner, selFrom: from, selTo: from + inner.length };
    }
    if (from >= ol && doc.slice(from - ol, from) === open && doc.slice(to, to + cl) === close) {
      return { from: from - ol, to: to + cl, insert: sel, selFrom: from - ol, selTo: from - ol + sel.length };
    }
    const inner = sel || placeholder;
    return { from, to, insert: open + inner + close, selFrom: from + ol, selTo: from + ol + inner.length };
  }

  // Applies / updates / clears inline font color (<span style="color:…">) or background color (<mark style="background-color:…">).
  function applyColor(doc, from, to, kind, rawColor, placeholder = "text") {
    const isBg = kind === "bg", tag = isBg ? "mark" : "span", prop = isBg ? "background-color" : "color";
    const color = safeColor(rawColor), sel = doc.slice(from, to);
    const rx = isBg ? /^<mark(?:\s+style="background(?:-color)?:\s*[^"]+")?>([\s\S]*)<\/mark>$/i : /^<span\s+style="color:\s*[^"]+">([\s\S]*)<\/span>$/i;
    const openRe = isBg ? /<mark(?:\s+style="background(?:-color)?:\s*[^"]+")?>$/i : /<span\s+style="color:\s*[^"]+">$/i;
    const closeTag = `</${tag}>`;
    const m = rx.exec(sel);
    // Also detect the same tag immediately enclosing [from, to) so picking a second color updates instead of nesting.
    const preSlice = doc.slice(Math.max(0, from - 64), from);
    const preM = !m && doc.slice(to, to + closeTag.length).toLowerCase() === closeTag ? openRe.exec(preSlice) : null;
    const repFrom = preM ? from - preM[0].length : from, repTo = preM ? to + closeTag.length : to;
    if (!color) {
      if (m) return { from, to, insert: m[1], selFrom: from, selTo: from + m[1].length };
      if (preM) return { from: repFrom, to: repTo, insert: sel, selFrom: repFrom, selTo: repFrom + sel.length };
      const clean = sel.replace(isBg ? /<\/?mark(?:\s+style="[^"]*")?>/gi : /<\/?span(?:\s+style="[^"]*")?>/gi, "");
      return { from, to, insert: clean, selFrom: from, selTo: from + clean.length };
    }
    const open = `<${tag} style="${prop}:${color}">`;
    const inner = m ? m[1] : (sel || placeholder);
    return { from: repFrom, to: repTo, insert: open + inner + closeTag, selFrom: repFrom + open.length, selTo: repFrom + open.length + inner.length };
  }

  function setHeading(doc, from, to, level) {
    const { start, end } = lineBounds(doc, from, to);
    const lines = doc.slice(start, end).split("\n"), lv = Math.max(0, Math.min(6, level | 0));
    const prefix = lv ? "#".repeat(lv) + " " : "";
    const nonEmpty = lines.filter(l => l.trim());
    const allSame = lv > 0 && nonEmpty.length > 0 && nonEmpty.every(l => new RegExp(`^#{${lv}}\\s+`).test(l));
    const out = lines.map(l => {
      const stripped = l.replace(/^#{1,6}\s+/, "");
      if (!stripped.trim() && lines.length > 1) return l;
      return allSame || !lv ? stripped : prefix + stripped;
    }).join("\n");
    return { from: start, to: end, insert: out, selFrom: start, selTo: start + out.length };
  }

  const STRIP_LIST = /^([ \t]*)(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/;
  function toggleLinePrefix(doc, from, to, kind) {
    const { start, end } = lineBounds(doc, from, to), lines = doc.slice(start, end).split("\n");
    const nonEmpty = lines.filter(l => l.trim());
    if (kind === "taskToggle") {
      const out = lines.map(l => {
        if (/^[ \t]*[-*+]\s+\[ \]\s+/.test(l)) return l.replace(/^([ \t]*[-*+]\s+)\[ \]/, "$1[x]");
        if (/^[ \t]*[-*+]\s+\[[xX]\]\s+/.test(l)) return l.replace(/^([ \t]*[-*+]\s+)\[[xX]\]/, "$1[ ]");
        return l.trim() ? l.replace(/^([ \t]*)/, "$1- [x] ") : l;
      }).join("\n");
      return { from: start, to: end, insert: out, selFrom: start, selTo: start + out.length };
    }
    if (kind === "quote") {
      const all = nonEmpty.length > 0 && nonEmpty.every(l => /^\s*>\s?/.test(l));
      const out = lines.map(l => all ? l.replace(/^(\s*)>\s?/, "$1") : (l.trim() || lines.length === 1 ? "> " + l : l)).join("\n");
      return { from: start, to: end, insert: out, selFrom: start, selTo: start + out.length };
    }
    const matchRe = kind === "task" ? /^[ \t]*[-*+]\s+\[[ xX]\]\s+/ : kind === "ol" ? /^[ \t]*\d+[.)]\s+/ : /^[ \t]*[-*+]\s+(?!\[[ xX]\]\s+)/;
    const all = nonEmpty.length > 0 && nonEmpty.every(l => matchRe.test(l));
    let n = 1;
    const out = lines.map(l => {
      if (!l.trim() && lines.length > 1) return l;
      if (all) return l.replace(STRIP_LIST, "$1");
      const base = l.replace(STRIP_LIST, "$1");
      const m = /^([ \t]*)(.*)$/.exec(base);
      const p = kind === "task" ? "- [ ] " : kind === "ol" ? `${n++}. ` : "- ";
      return m[1] + p + m[2];
    }).join("\n");
    return { from: start, to: end, insert: out, selFrom: start, selTo: start + out.length };
  }

  function indentLines(doc, from, to, outdent = false) {
    const { start, end } = lineBounds(doc, from, to), lines = doc.slice(start, end).split("\n");
    const out = lines.map(l => outdent ? l.replace(/^(?: {1,2}|\t)/, "") : "  " + l).join("\n");
    return { from: start, to: end, insert: out, selFrom: start, selTo: start + out.length };
  }

  function insertLink(doc, from, to, labelPlaceholder = "link text") {
    const sel = doc.slice(from, to).trim();
    if (/^https?:\/\/\S+$/i.test(sel)) {
      const insert = `[${labelPlaceholder}](${sel})`;
      return { from, to, insert, selFrom: from + 1, selTo: from + 1 + labelPlaceholder.length };
    }
    const label = doc.slice(from, to) || labelPlaceholder, url = "https://";
    const insert = `[${label}](${url})`;
    const uStart = from + label.length + 3;
    return { from, to, insert, selFrom: uStart, selTo: uStart + url.length };
  }

  function insertTable(rows = 2, cols = 3) {
    const r = Math.max(1, Math.min(50, rows | 0)), c = Math.max(1, Math.min(20, cols | 0));
    const head = "| " + Array.from({ length: c }, (_, i) => `Column ${i + 1}`).join(" | ") + " |";
    const sep = "| " + Array.from({ length: c }, () => "---").join(" | ") + " |";
    const body = Array.from({ length: r }, (_, ri) => "| " + Array.from({ length: c }, (_, ci) => `Cell ${ri + 1}.${ci + 1}`).join(" | ") + " |");
    return [head, sep, ...body].join("\n");
  }

  function insertCodeBlock(doc, from, to, lang = "") {
    const sel = doc.slice(from, to), safe = String(lang || "").replace(/[^\w+#.-]/g, "");
    const pre = from > 0 && doc[from - 1] !== "\n" ? "\n" : "", post = to < doc.length && doc[to] !== "\n" ? "\n" : "";
    const open = `${pre}\`\`\`${safe}\n`, body = sel || "code", close = `\n\`\`\`${post}`;
    return { from, to, insert: open + body + close, selFrom: from + open.length, selTo: from + open.length + body.length };
  }

  function insertCallout(doc, from, to, type = "NOTE", placeholder = "Note content") {
    const kind = CALLOUTS.includes(type) ? type : "NOTE";
    const sel = doc.slice(from, to) || placeholder;
    const pre = from > 0 && doc[from - 1] !== "\n" ? "\n" : "", post = to < doc.length && doc[to] !== "\n" ? "\n" : "";
    const quoted = sel.split("\n").map(l => "> " + l).join("\n");
    const head = `${pre}> [!${kind}]\n`, insert = head + quoted + post;
    return { from, to, insert, selFrom: from + head.length + 2, selTo: from + head.length + quoted.length };
  }

  function insertHr(doc, from, to) {
    const pre = from > 0 && doc[from - 1] !== "\n" ? "\n\n" : from > 1 && doc[from - 2] !== "\n" ? "\n" : "";
    const insert = `${pre}---\n`;
    return { from, to, insert, selFrom: from + insert.length, selTo: from + insert.length };
  }

  const insertImageMd = (alt, src) => `![${String(alt || "image").replace(/[[\]]/g, "")}](${src})`;
  const formatDateTime = (d = new Date(), withTime = true) => {
    const p = n => String(n).padStart(2, "0");
    const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return withTime ? `${day} ${p(d.getHours())}:${p(d.getMinutes())}` : day;
  };

  function clearFormat(text) {
    return String(text || "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<\/?(?:span|mark|u|sub|sup|details|summary|div)(?:\s+[^>]*)?>/gi, "")
      .replace(/(\*\*|__|~~)([\s\S]*?)\1/g, "$2")
      .replace(/(?<!\w)(\*|_)([^\s*_](?:[\s\S]*?[^\s*_])?)\1(?!\w)/g, "$2")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/^[ \t]*#{1,6}\s+/gm, "")
      .replace(/^[ \t]*>\s?(?:\[![A-Z]+\]\s*)?/gm, "")
      .replace(/^[ \t]*(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/gm, "");
  }

  // Cleans Markdown / inline HTML / data-URL images into natural speakable text for Read Aloud (TTS).
  function plainForSpeech(text) {
    return clearFormat(String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/!\[([^\]]*)\]\(data:[^)]*\)/gi, "$1")
      .replace(/^\|?[-:\s|]+\|?$/gm, " ")
      .replace(/\|/g, ", ")
      .replace(/^[-*_]{3,}\s*$/gm, " "))
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  return {
    COLORS_TEXT, COLORS_BG, CODE_LANGS, CALLOUTS, safeColor,
    wrap, applyColor, setHeading, toggleLinePrefix, indentLines,
    insertLink, insertTable, insertCodeBlock, insertCallout, insertHr,
    insertImageMd, formatDateTime, clearFormat, plainForSpeech,
  };
})();
