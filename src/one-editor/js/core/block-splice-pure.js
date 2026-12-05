// Block-level splice for WYSIWYG edits in View 2: only blocks that changed are rewritten in the source; untouched blocks and the gaps between them stay byte-for-byte.
const BlockSplice = (() => {
  const VOID = new Set("area base br col embed hr img input keygen link meta param source track wbr".split(" "));
  const RAW = new Set(["script", "style", "textarea", "title", "xmp"]);
  const OPEN = /<([A-Za-z][\w:.-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/y;
  const CLOSE = /<\/([A-Za-z][\w:.-]*)\s*>/y;

  // spans[k] = [from, to) of the k-th rendered block in src; entries = current blocks in order: { k, same, get() }.
  // k >= 0 maps an entry to spans[k]; same = unchanged since render (kept verbatim); get() serializes a new / edited block.
  // Returns { text, spans } with spans[i] = new [from, to) of entries[i].
  function patch(src, spans, entries, sep) {
    const n = spans.length, spansOut = new Array(entries.length);
    let out = "", pos = 0, prevK = -1, run = [];
    const emit = list => list.forEach((e, j) => { if (j) out += sep; const s = out.length; out += e.get(); spansOut[e.i] = [s, out.length]; });
    const flush = kB => {
      const d0 = prevK + 1, d1 = kB - 1;
      if (d0 <= d1) {
        out += src.slice(pos, spans[d0][0]);
        pos = spans[d1][1];
        if (run.length) emit(run);
        else {
          pos += /^(?:[ \t]*\r?\n)*/.exec(src.slice(pos))[0].length;
          if (pos >= src.length) out = out.replace(/\s+$/, "") + (/\n$/.test(src) && out.trim() ? "\n" : "");
        }
      } else if (run.length) {
        if (prevK >= 0) { const at = spans[prevK][1]; out += src.slice(pos, at) + sep; pos = at; emit(run); }
        else if (kB < n) { const at = spans[kB][0]; out += src.slice(pos, at); pos = at; emit(run); out += sep; }
        else {
          const head = src.slice(pos).replace(/\s+$/, "");
          out += head + (head ? sep : "");
          pos = src.length;
          emit(run);
          if (/\n$/.test(src) || !src) out += "\n";
        }
      }
      run = [];
    };
    entries.forEach((e, i) => {
      if (e.k >= 0 && e.k < n && e.same && e.k > prevK) {
        flush(e.k);
        out += src.slice(pos, spans[e.k][0]);
        const s = out.length;
        out += src.slice(spans[e.k][0], spans[e.k][1]);
        spansOut[i] = [s, out.length];
        pos = spans[e.k][1];
        prevK = e.k;
      } else run.push({ i, get: e.get });
    });
    flush(n);
    out += src.slice(pos);
    return { text: out, spans: spansOut };
  }

  // Markdown top-level nodes ({ line, end } 1-based, inclusive) → char spans in text (line break excluded); null when a node has no lines.
  function lineSpans(text, nodes) {
    const starts = [0];
    for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
    return nodes.map(n => {
      if (!n || typeof n !== "object" || !(n.line > 0) || !(n.end >= n.line) || n.end > starts.length) return null;
      const from = starts[n.line - 1];
      let to = n.end < starts.length ? starts[n.end] - 1 : text.length;
      if (text[to - 1] === "\r") to--;
      return [from, to];
    });
  }

  // 1-based line of each offset (offsets ascending) in one pass.
  function linesAt(text, offs) {
    let ln = 1, p = 0;
    return offs.map(o => {
      for (let i = text.indexOf("\n", p); i >= 0 && i < o; i = text.indexOf("\n", i + 1)) ln++;
      p = Math.max(p, o);
      return ln;
    });
  }

  // Top-level element and text-run spans of an HTML body fragment (text: true for runs); loose = unclosed / stray tags, i.e. the browser's tree may not match.
  function htmlSpans(s) {
    const items = [], stack = [], low = s.toLowerCase();
    let i = 0, start = -1, tag = "", loose = false;
    while (i < s.length) {
      const lt = s.indexOf("<", i), stop = lt < 0 ? s.length : lt;
      if (!stack.length && start < 0) {
        const run = s.slice(i, stop), a = run.search(/\S/);
        if (a >= 0) items.push({ from: i + a, to: i + run.trimEnd().length, tag: "", text: true });
      }
      if (lt < 0) break;
      i = lt;
      if (s.startsWith("<!--", i)) { const e = s.indexOf("-->", i + 4); i = e < 0 ? s.length : e + 3; continue; }
      if (s[i + 1] === "!" || s[i + 1] === "?") { const e = s.indexOf(">", i); i = e < 0 ? s.length : e + 1; continue; }
      CLOSE.lastIndex = i;
      let m = CLOSE.exec(s);
      if (m) {
        i += m[0].length;
        const name = m[1].toLowerCase(), at = stack.lastIndexOf(name);
        if (at < 0) { loose = true; continue; }
        if (at !== stack.length - 1) loose = true;
        stack.length = at;
        if (!stack.length && start >= 0) { items.push({ from: start, to: i, tag }); start = -1; }
        continue;
      }
      OPEN.lastIndex = i;
      m = OPEN.exec(s);
      if (!m) { if (!stack.length) loose = true; i++; continue; }
      const name = m[1].toLowerCase(), top = !stack.length, from = i;
      i += m[0].length;
      if (top) { start = from; tag = m[1]; }
      if (RAW.has(name)) {
        const e = low.indexOf("</" + name, i);
        i = e < 0 ? s.length : (s.indexOf(">", e) + 1 || s.length);
        if (top) { items.push({ from, to: i, tag }); start = -1; }
      } else if (VOID.has(name) || m[3]) {
        if (top) { items.push({ from, to: i, tag }); start = -1; }
      } else stack.push(name);
    }
    if (stack.length) loose = true;
    return { items, loose };
  }

  return { patch, lineSpans, linesAt, htmlSpans };
})();
