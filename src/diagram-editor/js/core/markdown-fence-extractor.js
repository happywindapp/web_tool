// Extracts all fenced diagram blocks from Markdown across every supported engine, with exact offsets for in-place write-back.
const MdBlocks = (() => {
  const ALIAS = {
    mermaid: "mermaid", mmd: "mermaid",
    plantuml: "plantuml", puml: "plantuml",
    dbml: "dbml",
    d2: "d2",
    structurizr: "structurizr", dsl: "structurizr",
    dot: "graphviz", graphviz: "graphviz", gv: "graphviz",
    drawio: "drawio",
  };

  function splitLines(text) {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const start = i;
      let end = i;
      while (end < text.length && text[end] !== "\r" && text[end] !== "\n") end++;
      let eol = "";
      if (text[end] === "\r") eol = text[end + 1] === "\n" ? "\r\n" : "\r";
      else if (text[end] === "\n") eol = "\n";
      out.push({ start, end, eol, text: text.slice(start, end) });
      i = end + eol.length;
    }
    return out;
  }

  function dominantEol(eols, fallback) {
    let crlf = 0, lf = 0, cr = 0;
    for (const e of eols) {
      if (e === "\r\n") crlf++;
      else if (e === "\n") lf++;
      else if (e === "\r") cr++;
    }
    if (crlf > lf && crlf >= cr) return "\r\n";
    if (cr > lf && cr > crlf) return "\r";
    if (lf > 0) return "\n";
    return fallback || "\n";
  }

  function extract(markdown) {
    const src = String(markdown || ""), out = [], lines = splitLines(src);
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!cur) {
        const m = /^([ \t]*)(`{3,}|~{3,})\s*([A-Za-z0-9_-]+)/.exec(ln.text);
        const eng = m && ALIAS[m[3].toLowerCase()];
        if (eng) {
          cur = {
            indent: m[1],
            fence: m[2][0],
            len: m[2].length,
            lang: m[3].toLowerCase(),
            engine: eng,
            line: i + 1,
            openStart: ln.start,
            openEol: ln.eol,
            bodyStart: ln.end + ln.eol.length,
            body: [],
            eols: [],
          };
        }
      } else {
        const close = new RegExp(`^\\s*${cur.fence}{${cur.len},}\\s*$`);
        if (close.test(ln.text)) {
          const code = cur.body.join("\n").replace(/\n+$/, "");
          const preview = cur.body.find(l => l.trim() && !/^(---|%%|\/\/|'|--|#)/.test(l.trim())) || "";
          if (code.trim()) {
            const rawBody = src.slice(cur.bodyStart, ln.start);
            const trailingMatch = /(?:\r\n|\r|\n)*$/.exec(rawBody);
            const trailingEols = trailingMatch ? trailingMatch[0] : "";
            out.push({
              engine: cur.engine,
              lang: cur.lang,
              line: cur.line,
              closeLine: i + 1,
              code,
              preview: preview.trim().slice(0, 80),
              indent: cur.indent,
              fence: cur.fence,
              fenceLen: cur.len,
              openStart: cur.openStart,
              bodyStart: cur.bodyStart,
              bodyEnd: ln.start,
              rawBody,
              bodyEol: dominantEol(cur.eols, cur.openEol),
              trailingEols,
            });
          }
          cur = null;
        } else {
          cur.body.push(ln.text);
          if (ln.eol) cur.eols.push(ln.eol);
        }
      }
    }
    return out;
  }

  return { extract, ALIAS };
})();
if (typeof module !== "undefined") module.exports = { MdBlocks };
