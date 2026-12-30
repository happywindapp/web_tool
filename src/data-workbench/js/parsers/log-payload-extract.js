// Log lines → JSON / XML / escaped-JSON payloads with exact source line:col (text around a payload is blanked, not cut).
const LogPayload = (() => {
  const MAX = 2e6, MAX_ITEMS = 500, MAX_TRIES = 500, MAX_FAIL_CHARS = 3e6;
  const STAMP = /^\[?\d{1,4}[-\/:.]\d{1,2}[-\/:.]\d/, EPOCH = /^\d{9,}\s+[A-Za-z\[]/, SYSLOG = /^[A-Z][a-z]{2} {1,2}\d{1,2} \d{2}:\d{2}:\d{2}\b/, LABEL = /^\[[A-Za-z][\w .:\/-]*\][ \t]*[^\s,\]}]/;
  const WORD = /^(?!(?:true|false|null)\b)[A-Za-z_]/;

  const opensLikeLog = text => { const t = TextUtil.stripBom(text).trimStart().slice(0, 300); return STAMP.test(t) || SYSLOG.test(t) || EPOCH.test(t) || LABEL.test(t); };
  const looksLog = text => { const t = TextUtil.stripBom(text).trimStart().slice(0, 300); return STAMP.test(t) || EPOCH.test(t) || LABEL.test(t) || WORD.test(t); };

  function buildLineStarts(s) {
    const starts = [0];
    let pos = s.indexOf("\n");
    while (pos >= 0) { starts.push(pos + 1); pos = s.indexOf("\n", pos + 1); }
    return starts;
  }

  function locate(starts, offset) {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return { line: lo + 1, col: offset - starts[lo] + 1, lineStart: starts[lo] };
  }

  // End offset of the bracket opened at i, -1 when it never closes. Supports multi-line JSON.
  function closeAt(s, i) {
    let depth = 0, scanned = 0;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (c === '"') { for (j++; j < s.length && s[j] !== '"' && s[j] !== "\n"; j++) if (s[j] === "\\") j++; }
      else if (c === "{" || c === "[") depth++;
      else if ((c === "}" || c === "]") && --depth === 0) return { end: j + 1, scanned: j - i + 1 };
      scanned = j - i + 1;
    }
    return { end: -1, scanned };
  }

  // End offset of a JSON-escaped string literal starting at quote index i.
  function closeQuote(s, i) {
    for (let j = i + 1; j < s.length; j++) {
      const c = s[j];
      if (c === "\\") { j++; continue; }
      if (c === "\n" || c === "\r") return -1;
      if (c === '"') return j + 1;
    }
    return -1;
  }

  // "[42]" (thread id), "{}" and "[]" are log decoration, not payloads.
  const worth = t => t[0] === "{" ? /"/.test(t) : /[{",]/.test(t);

  function jsonRanges(s, maxCount) {
    const out = [];
    let tries = 0, failChars = 0;
    for (let i = 0; i < s.length && out.length < maxCount; i++) {
      const ch = s[i];
      if (ch === '"' && tries < MAX_TRIES && failChars < MAX_FAIL_CHARS) {
        const nx = s.slice(i + 1, i + 8).trimStart();
        if (nx.startsWith('{\\"') || nx.startsWith("[{") || nx.startsWith('[\\"') || nx.startsWith('{"')) {
          const e = closeQuote(s, i);
          if (e > 0) {
            try {
              const inner = JSON.parse(s.slice(i, e));
              if (typeof inner === "string") {
                const tr = inner.trim();
                if ((tr[0] === "{" || tr[0] === "[") && worth(tr)) {
                  JSON.parse(tr);
                  out.push({ kind: "json", start: i, end: e, escaped: true, decoded: tr });
                  i = e - 1;
                  continue;
                }
              }
            } catch { tries++; failChars += e - i; }
          } else { tries += 20; }
        }
        continue;
      }
      if (ch !== "{" && ch !== "[") continue;
      if (tries >= MAX_TRIES || failChars >= MAX_FAIL_CHARS) continue;
      const res = closeAt(s, i);
      if (res.end < 0) { tries += 20; failChars += res.scanned; continue; }
      const t = s.slice(i, res.end);
      if (!worth(t)) continue;
      try { JSON.parse(t); out.push({ kind: "json", start: i, end: res.end, escaped: false }); i = res.end - 1; }
      catch { tries++; failChars += res.scanned; }
    }
    return out;
  }

  function xmlRanges(s, maxCount) {
    const out = [], noClose = new Set(), open = /<([A-Za-z_][\w.:-]*)(?:\s[^<>]*)?>/g;
    let m, tries = 0, failChars = 0;
    while (out.length < maxCount && tries < MAX_TRIES && failChars < MAX_FAIL_CHARS && (m = open.exec(s))) {
      if (m[0].endsWith("/>")) continue;
      const name = m[1];
      if (noClose.has(name)) continue;
      if (s.indexOf("</" + name, m.index) < 0) { noClose.add(name); tries++; continue; }
      const tag = new RegExp(`<(/?)${name.replace(/[.]/g, "\\.")}(?=[\\s>/])[^<>]*>`, "g");
      tag.lastIndex = m.index;
      let depth = 0, end = -1, x;
      while ((x = tag.exec(s))) {
        if (x[0].endsWith("/>")) continue;
        depth += x[1] ? -1 : 1;
        if (!depth) { end = tag.lastIndex; break; }
      }
      if (end < 0) { tries += 20; failChars += s.length - m.index; continue; }
      out.push({ kind: "xml", start: m.index, end, escaped: false });
      open.lastIndex = end;
    }
    return out;
  }

  // Merge JSON + XML ranges by start offset; nested ranges inside an already accepted range are dropped.
  function mergeNonOverlapping(a, b, maxCount) {
    const all = [...a, ...b].sort((x, y) => x.start - y.start || (y.end - y.start) - (x.end - x.start));
    const kept = [];
    let end = -1;
    for (const r of all) {
      if (r.start < end) continue;
      kept.push(r);
      end = r.end;
      if (kept.length >= maxCount) break;
    }
    return kept;
  }

  const makePreview = raw => raw.replace(/\s+/g, " ").trim().slice(0, 80);

  function scanRanges(text, limit = MAX_ITEMS) {
    if (text.length > MAX || !looksLog(text)) return { items: [], total: 0, truncated: false, s: "" };
    const s = TextUtil.stripBom(text);
    const cap = limit + 1;
    const json = jsonRanges(s, cap), xml = xmlRanges(s, cap);
    const merged = mergeNonOverlapping(json, xml, cap);
    const truncated = merged.length > limit;
    const slice = truncated ? merged.slice(0, limit) : merged;
    if (!slice.length) {
      const at = s.search(/\{\s*"[^"\n]*"\s*:/);
      if (at < 0) return { items: [], total: 0, truncated: false, s };
      const starts = buildLineStarts(s);
      const loc = locate(starts, at);
      const raw = s.slice(at);
      return {
        items: [{ kind: "json", start: at, end: s.length, line: loc.line, col: loc.col, broken: true, preview: makePreview(raw), prefix: s.slice(loc.lineStart, at).trim().slice(0, 160), escaped: false }],
        total: 1, truncated: false, s,
      };
    }
    const starts = buildLineStarts(s);
    let prevLine = -1, prevEnd = 0;
    const items = slice.map(r => {
      const loc = locate(starts, r.start);
      const pStart = loc.line === prevLine ? prevEnd : loc.lineStart;
      const prefix = s.slice(pStart, r.start).trim().slice(0, 160);
      prevLine = loc.line; prevEnd = r.end;
      const raw = r.escaped ? r.decoded : s.slice(r.start, r.end);
      return { kind: r.kind, start: r.start, end: r.end, line: loc.line, col: loc.col, broken: false, preview: makePreview(raw), prefix, escaped: !!r.escaped };
    });
    return { items, total: merged.length, truncated, s };
  }

  function list(text, limit = MAX_ITEMS) {
    return scanRanges(text, limit).items;
  }

  function mask(s, ranges) {
    const blank = t => t.replace(/[^\r\n]/g, " ");
    let out = "", at = 0;
    for (const r of ranges) { out += blank(s.slice(at, r.start)) + (r.decoded ?? s.slice(r.start, r.end)); at = r.end; }
    return out + blank(s.slice(at));
  }

  // Finds top-level keys of a JSON object string without parsing numbers through Number().
  function topLevelKeys(jsonText) {
    const keys = new Set();
    let i = jsonText.indexOf("{") + 1, depth = 0, expectKey = true;
    while (i < jsonText.length) {
      const c = jsonText[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '"') {
        const e = closeQuote(jsonText, i);
        if (e < 0) break;
        if (depth === 0 && expectKey) { try { keys.add(JSON.parse(jsonText.slice(i, e))); } catch {} expectKey = false; }
        i = e; continue;
      }
      if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") { if (depth === 0) break; depth--; }
      else if (depth === 0 && c === ",") expectKey = true;
      i++;
    }
    return keys;
  }

  function attachLog(jsonText, prefix) {
    const t = jsonText.trim();
    if (!prefix) return { text: t, key: null };
    if (t[0] === "{") {
      const keys = topLevelKeys(t);
      let key = "_log", n = 2;
      while (keys.has(key)) key = `_log_${n++}`;
      const empty = /^\{\s*\}$/.test(t);
      return { text: "{" + JSON.stringify(key) + ":" + JSON.stringify(prefix) + (empty ? "" : ",") + t.slice(1), key };
    }
    if (t[0] === "[") return { text: `{"_log":${JSON.stringify(prefix)},"payload":${t}}`, key: "_log" };
    return { text: t, key: null };
  }

  function payloadRaw(s, item) {
    if (!item.escaped) return s.slice(item.start, item.end);
    try { const v = JSON.parse(s.slice(item.start, item.end)); return typeof v === "string" ? v.trim() : s.slice(item.start, item.end); }
    catch { return s.slice(item.start, item.end); }
  }

  // Formats one selected item or merges items of one kind; withLog injects "_log" (collision-safe) preserving big numbers.
  function buildText(text, items, { withLog = false } = {}) {
    const s = TextUtil.stripBom(text);
    const arr = Array.isArray(items) ? items : [items];
    if (!arr.length) return { text: "", kind: "", renamed: false };
    const kind = arr[0].kind;
    if (withLog && kind === "json" && !arr[0].broken) {
      let renamed = false;
      const parts = arr.map(it => {
        const res = attachLog(payloadRaw(s, it), it.prefix);
        if (res.key && res.key !== "_log") renamed = true;
        return res.text;
      });
      return { text: parts.length === 1 ? parts[0] : "[\n" + parts.join(",\n") + "\n]", kind, renamed };
    }
    const ranges = arr.map(it => ({ start: it.start, end: it.end, decoded: it.escaped ? payloadRaw(s, it) : undefined }));
    return { text: mask(s, ranges), kind, renamed: false };
  }

  // null = not a log, or nothing found. Uses list(text) so extract & picker share one source of truth.
  function extract(text, opts = {}) {
    const { items, truncated } = scanRanges(text, opts.limit ?? MAX_ITEMS);
    if (!items.length) return null;
    const s = TextUtil.stripBom(text);
    if (items[0].broken) {
      const built = buildText(s, items[0], opts);
      return { kind: "json", text: built.text, count: 1, other: 0, broken: true, line: items[0].line, col: items[0].col, items };
    }
    const kind = items[0].kind;
    const mine = items.filter(x => x.kind === kind);
    const other = items.length - mine.length;
    const built = buildText(s, mine, opts);
    return { kind, text: built.text, count: mine.length, other, broken: false, line: mine[0].line, col: mine[0].col, items, truncated, renamed: built.renamed };
  }

  return { MAX_ITEMS, looksLog, opensLikeLog, scanRanges, list, buildText, attachLog, extract };
})();
