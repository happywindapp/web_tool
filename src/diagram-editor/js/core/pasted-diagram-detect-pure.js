// Detects whether pasted text is plain text, a single diagram (fenced or raw), or multiple fenced diagrams.
const PasteDetect = (() => {
  const MERMAID_UNIQUE = /^(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gitGraph|quadrantChart|xychart-beta|sankey-beta|block-beta|architecture-beta|requirementDiagram|packet-beta|radar-beta|treemap-beta|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment)(?:\s|$)/;
  const MERMAID_DIR = /^(?:flowchart|graph)\s+(?:TB|TD|BT|RL|LR)(?:\s|;|$)/;
  const MERMAID_SOLO = /^(?:pie(?:\s+showData)?(?:\s+title\s+.+)?|gantt|journey|mindmap|timeline|kanban|xychart|sankey|block|architecture|packet)\s*$/;

  function skipComments(text) {
    let s = text.replace(/^\uFEFF/, "");
    // Strip leading // line comments and /* ... */ block comments for DOT / DBML / Structurizr.
    for (;;) {
      const m = /^(?:\s+|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)/.exec(s);
      if (!m) break;
      s = s.slice(m[0].length);
    }
    return s;
  }

  function firstMermaidContent(lines) {
    let i = 0;
    if (i < lines.length && /^-{3}\s*$/.test(lines[i])) {
      const end = lines.findIndex((l, k) => k > 0 && /^-{3}\s*$/.test(l));
      if (end > 0) i = end + 1;
    }
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t || /^%%/.test(t)) { i++; continue; }
      const rest = lines.slice(i + 1).some(l => l.trim() && !/^%%/.test(l.trim()));
      return { head: t, hasMore: rest };
    }
    return { head: "", hasMore: false };
  }

  function detectRaw(text) {
    const trimmed = text.trim();
    if (!trimmed) return "";

    if (/^@start(?:uml|mindmap|gantt|wbs|salt|json)\b/i.test(trimmed)) return "plantuml";
    if (/^(?:<\?xml[\s\S]*?\?>\s*)?<(?:mxfile|mxGraphModel)\b/i.test(trimmed)) return "drawio";

    const clean = skipComments(trimmed);
    if (/^(?:strict\s+)?(?:di)?graph\s+(?:[A-Za-z_]\w*|"[^"]*")?\s*\{/i.test(clean)) return "graphviz";
    if (/^workspace\s*(?:"[^"]*"\s*){0,2}\{/.test(clean)) return "structurizr";
    if (/^(?:Project|Enum|TableGroup|Table)\s+(?:[\w"`']+\.)?[\w"`']+(?:\s+as\s+\w+)?(?:\s+\[[^\]]*\])?\s*\{/i.test(clean) &&
        /(?:^|\n)\s*Table\s+(?:[\w"`']+\.)?[\w"`']+(?:\s+as\s+\w+)?(?:\s+\[[^\]]*\])?\s*\{/i.test(clean) &&
        (clean.includes("\n") || /\{\s*[\w"`']+\s+[\w"(`']+(?:\s*\[[^\]]*\])?\s*\}/.test(clean))) {
      return "dbml";
    }

    const { head, hasMore } = firstMermaidContent(trimmed.split(/\r?\n/));
    if (head && (MERMAID_UNIQUE.test(head) || MERMAID_DIR.test(head) || (hasMore && MERMAID_SOLO.test(head)))) {
      return "mermaid";
    }
    return "";
  }

  function read(text) {
    const raw = String(text ?? "");
    const blocks = typeof MdBlocks !== "undefined" ? MdBlocks.extract(raw) : [];
    if (blocks.length > 1) return { kind: "many", tab: "", code: "", blocks };
    if (blocks.length === 1) return { kind: "one", tab: blocks[0].engine, code: blocks[0].code, blocks };

    const tab = detectRaw(raw);
    if (tab) {
      const code = raw.replace(/\r\n?/g, "\n").replace(/^\s*\n/, "").replace(/\s+$/, "");
      return { kind: "one", tab, code, blocks: [] };
    }
    return { kind: "plain", tab: "", code: raw, blocks: [] };
  }

  return { read };
})();
if (typeof module !== "undefined") module.exports = { PasteDetect };
