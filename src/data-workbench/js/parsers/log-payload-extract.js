// Log lines → the JSON / XML payloads inside them. Text around a payload is blanked, not cut, so line:col still match the source.
const LogPayload = (() => {
  const MAX = 2e6, MAX_TRIES = 500;
  const STAMP = /^\[?\d{1,4}[-\/:.]\d{1,2}[-\/:.]\d/, EPOCH = /^\d{9,}\s+[A-Za-z\[]/, LABEL = /^\[[A-Za-z][\w .:\/-]*\][ \t]*[^\s,\]}]/;
  const WORD = /^(?!(?:true|false|null)\b)[A-Za-z_]/;

  const looksLog = text => { const t = TextUtil.stripBom(text).trimStart().slice(0, 300); return STAMP.test(t) || EPOCH.test(t) || LABEL.test(t) || WORD.test(t); };

  // End offset of the bracket opened at i, -1 when it never closes.
  function closeAt(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (c === '"') { for (j++; j < s.length && s[j] !== '"' && s[j] !== "\n"; j++) if (s[j] === "\\") j++; }
      else if (c === "{" || c === "[") depth++;
      else if ((c === "}" || c === "]") && --depth === 0) return j + 1;
    }
    return -1;
  }

  // "[42]" (thread id), "{}" and "[]" are log decoration, not payloads.
  const worth = t => t[0] === "{" ? /"/.test(t) : /[{",]/.test(t);

  function jsonRanges(s) {
    const out = [];
    let tries = 0;
    for (let i = 0; i < s.length && tries < MAX_TRIES; i++) {
      if (s[i] !== "{" && s[i] !== "[") continue;
      const e = closeAt(s, i);
      if (e < 0) { tries += 20; continue; }
      const t = s.slice(i, e);
      if (!worth(t)) continue;
      try { JSON.parse(t); out.push([i, e]); i = e - 1; } catch { tries++; }
    }
    return out;
  }

  function xmlRanges(s) {
    const out = [], open = /<([A-Za-z_][\w.:-]*)(?:\s[^<>]*)?>/g;
    let m, tries = 0;
    while (tries < MAX_TRIES && (m = open.exec(s))) {
      if (m[0].endsWith("/>")) continue;
      const tag = new RegExp(`<(/?)${m[1].replace(/[.]/g, "\\.")}(?=[\\s>/])[^<>]*>`, "g");
      tag.lastIndex = m.index;
      let depth = 0, end = -1, x;
      while ((x = tag.exec(s))) {
        if (x[0].endsWith("/>")) continue;
        depth += x[1] ? -1 : 1;
        if (!depth) { end = tag.lastIndex; break; }
      }
      if (end < 0) { tries += 20; continue; }
      out.push([m.index, end]); open.lastIndex = end;
    }
    return out;
  }

  // How many of list are not inside a range of mine; both are sorted and do not overlap themselves.
  function outside(list, mine) {
    let k = 0, n = 0;
    for (const [a, b] of list) {
      while (k < mine.length && mine[k][1] < b) k++;
      if (!(k < mine.length && mine[k][0] <= a)) n++;
    }
    return n;
  }

  function mask(s, ranges) {
    const blank = t => t.replace(/[^\r\n]/g, " ");
    let out = "", at = 0;
    for (const [a, b] of ranges) { out += blank(s.slice(at, a)) + s.slice(a, b); at = b; }
    return out + blank(s.slice(at));
  }

  // null = not a log, or nothing found. broken = no complete payload, the text from the first {" on goes to the tolerant parser.
  function extract(text) {
    if (text.length > MAX || !looksLog(text)) return null;
    const s = TextUtil.stripBom(text);
    const json = jsonRanges(s), xml = xmlRanges(s);
    const kind = json.length && (!xml.length || json[0][0] < xml[0][0]) ? "json" : xml.length ? "xml" : "";
    if (kind) {
      const mine = kind === "json" ? json : xml;
      const other = outside(kind === "json" ? xml : json, mine);
      return { kind, text: mask(s, mine), count: mine.length, other, broken: false, ...TextUtil.lineCol(s, mine[0][0]) };
    }
    const at = s.search(/\{\s*"[^"\n]*"\s*:/);
    if (at < 0) return null;
    return { kind: "json", text: mask(s, [[at, s.length]]), count: 1, other: 0, broken: true, ...TextUtil.lineCol(s, at) };
  }

  return { looksLog, extract };
})();
