// Extracts all fenced diagram blocks from Markdown across every supported engine.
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

  function extract(markdown) {
    const out = [], lines = String(markdown || "").split(/\r?\n/);
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!cur) {
        const m = /^(`{3,}|~{3,})\s*([A-Za-z0-9_-]+)/.exec(line.trim());
        const eng = m && ALIAS[m[2].toLowerCase()];
        if (eng) cur = { fence: m[1][0], len: m[1].length, lang: m[2].toLowerCase(), engine: eng, line: i + 1, body: [] };
      } else {
        const close = new RegExp(`^\\s*${cur.fence}{${cur.len},}\\s*$`);
        if (close.test(line)) {
          const code = cur.body.join("\n").replace(/\n+$/, "");
          const preview = cur.body.find(l => l.trim() && !/^(---|%%|\/\/|'|--|#)/.test(l.trim())) || "";
          if (code.trim()) out.push({ engine: cur.engine, lang: cur.lang, line: cur.line, code, preview: preview.trim().slice(0, 80) });
          cur = null;
        } else cur.body.push(line);
      }
    }
    return out;
  }

  return { extract, ALIAS };
})();
if (typeof module !== "undefined") module.exports = { MdBlocks };
