// Pure: what a pasted text or a dropped file is and which tool opens it. route(text, name) → { label, plain?, secret?, targets: [{ tool, search, payload }] }, best target first.
const ContentRouter = (() => {
  const DIAGRAMS = { Mermaid: "mermaid", PlantUML: "plantuml", DBML: "dbml", D2: "d2", Structurizr: "structurizr", Graphviz: "graphviz" };
  const WORKBENCH = { JSON: "format", XML: "format", HTML: "format", YAML: "convert", TOML: "convert", CSV: "csv", TSV: "csv" };
  // File types where a FIX or SWIFT message is only quoted inside other content.
  const LOGLIKE = new Set(["", "Log", "FIX", "SWIFT MT"]);
  const FIX = /8=FIXT?\.\d\.\d[\s\S]{1,80}?35=\w/g;

  // Anywhere in the text: a key inside JSON or a longer dump, and KEY=value lines (code has spaces around "=").
  const SECRET = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|^[ \t]*(?:export )?[\w.-]*(?:password|passwd|secret|token|api_?key)[\w.-]*=\S/im;
  const ENV_NAME = /\.env(\.[\w-]+)?$/i;

  const count = (text, re) => (text.match(re) || []).length;
  const parses = text => { try { JSON.parse(text); return true; } catch { return false; } };

  const editor = (text, name, lang, run, opts) => ({ tool: "one-editor", search: "", payload: { v: 1, views: [[{ n: name, l: lang || "", t: text }], []], ...(run ? { run } : {}), ...(opts ? { opts } : {}) } });
  const workbench = (tab, text) => ({ tool: "data-workbench", search: "?tab=" + tab, payload: { tab, text } });
  const diagram = (tab, code) => ({ tool: "diagram-editor", search: tab === "mermaid" ? "" : "?tab=" + tab, payload: { tab, code } });
  const fix = text => ({ tool: "fix-message-parser", search: "", payload: { text } });
  const mt = text => { const fin = FinHandoff.finText(text), tab = FinHandoff.tabOf(fin); return { tool: "fin-message-workbench", search: "?tab=" + tab, payload: { tab, mode: "read", text: fin } }; };

  // A secret text only goes to One Editor, never through a link.
  function route(text, name = "") {
    const r = kindOf(text, name);
    return r.secret || SECRET.test(text) || /\.har$/i.test(name) ? { ...r, secret: true, targets: r.targets.filter(t => t.tool === "one-editor") } : r;
  }

  function kindOf(text, name) {
    // ".txt" says nothing about the content.
    const ext = LangDetect.byName(name), byName = ext === LangDetect.PLAIN ? "" : ext, head = TextUtil.stripBom(text).trimStart();
    const found = (label, target, more = {}) => ({ label, ...more, targets: target.tool === "one-editor" ? [target] : [target, editor(text, name, "")] });
    const special = PasteDetect.detect(TextUtil.stripBom(text));

    if (special?.kind === "env" || ENV_NAME.test(name)) return found("biến môi trường .env", editor(text, name, "Properties files", "env-compare"), { secret: true });
    if (special?.kind === "pem") return found(special.label, editor(text, name, "", "x509"));
    if (special?.kind === "har") return found(special.label, editor(text, name, "JSON", "har"), { secret: true });

    const quoted = !LOGLIKE.has(byName) || (/^[[{]\s*["{[\]}]/.test(head) && parses(head));
    if (!quoted) {
      const fins = FinHandoff.isFin(text) ? count(text, /\{1:F[02]1/g) : 0, fixes = count(text, FIX);
      if (fins && fixes) { const both = [mt(text), fix(text)]; return { label: "log có cả điện MT và message FIX", targets: [...(fixes > fins ? both.reverse() : both), editor(text, name, "")] }; }
      if (fins) return found("SWIFT MT (ISO 15022)", mt(text));
      if (fixes) return found("message FIX", fix(text));
    }

    if (/^(?:<\?xml[^>]*>\s*)?<(?:mxfile|mxGraphModel)\b/.test(head)) return found("sơ đồ draw.io", diagram("drawio", text));
    if (special && ["jsonl", "json", "xml"].includes(special.kind)) return found(special.label, workbench(special.kind === "jsonl" ? "convert" : "format", text));
    if (special && !["fix", "swift"].includes(special.kind)) return found(special.label, editor(text, name, special.lang, special.op, special.steps));

    const bracketLog = !byName && /^\[\d{1,4}[-/:.]\d{1,2}[-/:.]\d{1,4}/.test(head);
    let lang = bracketLog ? "Log" : byName || LangDetect.detect("", text).id;
    if (!byName && [LangDetect.PLAIN, "Properties files"].includes(lang) && Detect.data(text) === "toml" && /=\s*["'[{]/.test(text)) lang = "TOML";
    if (Object.hasOwn(DIAGRAMS, lang) && (byName || !text.includes("```"))) return found(lang, diagram(DIAGRAMS[lang], text));
    if (Object.hasOwn(WORKBENCH, lang)) return found(lang, workbench(WORKBENCH[lang], text));
    if (lang === LangDetect.PLAIN) return found("văn bản", editor(text, name, ""), { plain: true });
    return found(lang, editor(text, name, lang));
  }

  // First lines for the preview: control characters become visible, long lines are cut.
  const preview = (text, lines = 3) => TextUtil.stripBom(text).slice(0, 4000).split(/\r\n?|\n/).filter(l => l.trim()).slice(0, lines)
    .map(l => l.replace(/\x01/g, "␁").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "·")).map(l => l.length > 160 ? l.slice(0, 160) + "…" : l).join("\n");

  // Strict UTF-8 without NUL is text the link can carry; anything else (UTF-16, old Vietnamese encodings, binary) goes over as a file. A BOM stays in the text.
  function decode(bytes) {
    try { const t = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); return t.includes("\0") ? null : t; } catch { return null; }
  }

  return { route, preview, decode };
})();
