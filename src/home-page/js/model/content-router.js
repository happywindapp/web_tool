// Pure: what pasted text, a file, or multiple files are and which tool opens them.
// route(text, name) → { label, plain?, secret?, hint?, targets: [{ tool, search, payload, action? }] }, best target first.
const ContentRouter = (() => {
  const DIAGRAMS = { Mermaid: "mermaid", PlantUML: "plantuml", DBML: "dbml", D2: "d2", Structurizr: "structurizr", Graphviz: "graphviz" };
  const WORKBENCH = { JSON: "format", XML: "format", HTML: "format", YAML: "convert", TOML: "convert", CSV: "csv", TSV: "csv" };
  // File types where a FIX or SWIFT message is only quoted inside other content.
  const LOGLIKE = new Set(["", "Log", "FIX", "SWIFT MT"]);
  const FIX = /8=FIXT?\.\d\.\d[\s\S]{1,80}?35=\w/g;

  // Anywhere in the text: a private key header or KEY=value lines (code has spaces around "=").
  const SECRET = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|^[ \t]*(?:export )?[\w.-]*(?:password|passwd|secret|token|api_?key)[\w.-]*=\S/im;
  const SENS_NAME = /(?:password|passwd|secret|token|api[_-]?key)|(?:^|[_.-])pwd$/i;
  const JSON_KEY_OPEN = /"([^"\\\r\n]{1,80})"[ \t]*:[ \t]*"/g;
  const YAML_KV = /^[ \t]*(?:-[ \t]+)?(["']?)([\w.-]{1,80})\1[ \t]*:[ \t]*([^\r\n]*)/gm;
  const CONN_SECRET = /;\s*(?:password|passwd|pwd)\s*=\s*("[^"\r\n]*"|'[^'\r\n]*'|[^;\r\n"']+)/gi;
  const ENV_NAME = /\.env(\.[\w-]+)?$/i;
  const CREATE_TABLE = /(?:^|[\s;])create\s+(?:or\s+replace\s+)?(?:temp(?:orary)?\s+)?table\s+(?:if\s+not\s+exists\s+)?[\w"`[\].]+\s*\(/i;
  const SQL_LEAD = /^(?:CREATE\s+(?:OR\s+REPLACE\s+|TEMP(?:ORARY)?\s+|UNIQUE\s+)?(?:TABLE|VIEW|INDEX|SCHEMA|DATABASE|TYPE|FUNCTION|PROCEDURE|TRIGGER|SEQUENCE|EXTENSION|DOMAIN)\b|DROP\s+(?:TABLE|VIEW|INDEX|SCHEMA|DATABASE|TYPE|FUNCTION|PROCEDURE|TRIGGER|SEQUENCE|IF)\b|ALTER\s+(?:TABLE|VIEW|INDEX|SCHEMA|DATABASE|TYPE|SEQUENCE)\b|INSERT\s+(?:INTO|OR\s+|IGNORE\s+)|TRUNCATE\s+TABLE\b|DELETE\s+FROM\b|UPDATE\s+[\w"`[\].]+\s+SET\b|USE\s+[\w"`[\]]+\s*;|SET\s+(?:[@\w"']+\s*=|(?:NAMES|SEARCH_PATH|CHARACTER|FOREIGN_KEY_CHECKS|SQL_MODE|NOCOUNT|ANSI_NULLS|QUOTED_IDENTIFIER|TRANSACTION|TIME\s+ZONE)\b)|BEGIN\s*(?:;|TRANSACTION|WORK|$)|START\s+TRANSACTION\b|COMMENT\s+ON\b|PRAGMA\b|DECLARE\s+@|EXEC(?:UTE)?\s+)/i;
  const SQL_INSERT = /(?:^|[\s;])insert\s+into\s+[\w"`[\].]+[\s\S]{0,240}\bvalues\s*\(/i;
  const MD_TABLE = /^\|.+\|\r?\n\|[\s:|-]+\|(?:\r?\n\|.+\|)/m;
  const PLAIN_URL = /^https?:\/\/[^\s<>"{}|\\^`[\]]+$/i;

  const stripSqlComments = s => s.replace(/^(?:\s+|(?:--[^\n]*(?:\n|$))|\/\*[\s\S]*?\*\/)+/, "");
  const looksLikeSql = s => SQL_LEAD.test(stripSqlComments(s));

  function isRealSecretValue(raw) {
    if (typeof raw !== "string") return false;
    let v = raw.trim();
    if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) v = v.slice(1, -1).trim();
    if (!v || /^null$/i.test(v) || v === "~") return false;
    if (/^\$\{[^}\r\n]+\}$/.test(v) || /^\{\{[^}\r\n]+\}\}$/.test(v) || /^\*+$/.test(v)) return false;
    return true;
  }

  function hasSecretUrl(text) {
    const u = text.trim();
    if (!u || /[\r\n]/.test(u) || !PLAIN_URL.test(u)) return false;
    let parsed;
    try { parsed = new URL(u); } catch { return false; }
    const check = qs => {
      if (!qs) return false;
      for (const [k, v] of new URLSearchParams(qs)) if (SENS_NAME.test(k) && isRealSecretValue(v)) return true;
      return false;
    };
    if (check(parsed.search.slice(1))) return true;
    const h = parsed.hash.slice(1);
    if (!h) return false;
    const qAt = h.indexOf("?");
    return check(qAt >= 0 ? h.slice(qAt + 1) : h);
  }

  function hasJsonSecret(text) {
    JSON_KEY_OPEN.lastIndex = 0;
    let m;
    while ((m = JSON_KEY_OPEN.exec(text))) {
      if (!SENS_NAME.test(m[1])) continue;
      let i = JSON_KEY_OPEN.lastIndex;
      while (i < text.length) {
        const ch = text[i];
        if (ch === "\\") { i += 2; continue; }
        if (ch === '"' || ch === "\n" || ch === "\r") break;
        i++;
      }
      if (text[i] === '"' && isRealSecretValue(text.slice(JSON_KEY_OPEN.lastIndex, i))) return true;
    }
    return false;
  }

  function hasYamlSecret(text) {
    YAML_KV.lastIndex = 0;
    let m;
    while ((m = YAML_KV.exec(text))) {
      if (!SENS_NAME.test(m[2])) continue;
      let v = m[3].trim();
      if (v && v[0] !== '"' && v[0] !== "'") v = v.replace(/[ \t]+#.*$/, "").trim();
      if (isRealSecretValue(v)) return true;
    }
    return false;
  }

  function hasConnSecret(text) {
    CONN_SECRET.lastIndex = 0;
    let m;
    while ((m = CONN_SECRET.exec(text))) if (isRealSecretValue(m[1])) return true;
    return false;
  }

  const count = (text, re) => (text.match(re) || []).length;
  const parses = text => { try { JSON.parse(text); return true; } catch { return false; } };

  const editor = (text, name, lang, run, opts, action) => ({ tool: "one-editor", search: "", ...(action ? { action } : {}), payload: { v: 1, views: [[{ n: name, l: lang || "", t: text }], []], ...(run ? { run } : {}), ...(opts ? { opts } : {}) } });
  const editorCompare = (a, b) => ({ tool: "one-editor", search: "", action: "So sánh 2 cột bằng {tool}", payload: { v: 1, layout: "2col", compare: true, views: [[{ n: a.name, l: a.lang || "", t: a.text }], [{ n: b.name, l: b.lang || "", t: b.text }]] } });
  const editorMany = items => ({ tool: "one-editor", search: "", action: "Mở nhiều tab bằng {tool}", payload: { v: 1, views: [items.map(x => ({ n: x.name, l: x.lang || "", t: x.text })), []] } });
  const workbench = (tab, text, action) => ({ tool: "data-workbench", search: "?tab=" + tab, ...(action ? { action } : {}), payload: { tab, text } });
  const workbenchDiff = (a, b, table = false) => ({ tool: "data-workbench", search: "?tab=diff", action: table ? "So sánh bảng bằng {tool}" : "So sánh bằng {tool}", payload: { tab: "diff", text: a, text2: b, ...(table ? { opts: { "df-mode": "table" } } : {}) } });
  const diagram = (tab, code, extra = {}, action) => ({ tool: "diagram-editor", search: tab === "mermaid" ? "" : "?tab=" + tab, ...(action ? { action } : {}), payload: { tab, code, ...extra } });
  const fix = (text, action) => ({ tool: "fix-message-parser", search: "", ...(action ? { action } : {}), payload: { text } });
  const mt = (text, action) => { const fin = FinHandoff.finText(text), tab = FinHandoff.tabOf(fin); return { tool: "fin-message-workbench", search: "?tab=" + tab, ...(action ? { action } : {}), payload: { tab, mode: "read", text: fin } }; };
  const mtDiff = (a, b) => { const fa = FinHandoff.finText(a), fb = FinHandoff.finText(b), tab = FinHandoff.tabOf(fa) || FinHandoff.tabOf(fb); return { tool: "fin-message-workbench", search: `?tab=${tab}&mode=diff`, action: "So sánh bằng {tool}", payload: { tab, mode: "diff", a: fa, b: fb } }; };

  const hasSecret = (text, name = "") => SECRET.test(text) || ENV_NAME.test(name) || /\.har$/i.test(name);
  const hasExtraSecret = (text, r, specialKind) => {
    // cURL, JWT and OpenAPI schemas keep their previous rules (ADR #42 / user spec).
    if (specialKind === "curl" || specialKind === "jwt" || specialKind === "openapi") return false;
    const isYaml = r.label === "YAML" || (!!r.plain && Detect.data(text) === "yaml");
    return hasSecretUrl(text) || hasConnSecret(text) || hasJsonSecret(text) || (isYaml && hasYamlSecret(text));
  };

  // A secret text only goes to One Editor, never through a link.
  function route(text, name = "") {
    const specialKind = PasteDetect.detect(TextUtil.stripBom(text))?.kind || "";
    const r = kindOf(text, name);
    return r.secret || hasSecret(text, name) || hasExtraSecret(text, r, specialKind) ? { ...r, secret: true, targets: r.targets.filter(t => t.tool === "one-editor") } : r;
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

    if (!byName && !/\r|\n/.test(head.trim()) && PLAIN_URL.test(head.trim())) {
      return found("địa chỉ web (URL)", editor(text, name, ""), { hint: "Trong One Editor: bấm 🌐 Dịch để dịch trang web, hoặc mở API Test Studio." });
    }

    const bracketLog = !byName && /^\[\d{1,4}[-/:.]\d{1,2}[-/:.]\d{1,4}/.test(head);
    let lang = bracketLog ? "Log" : byName || LangDetect.detect("", text).id;
    if (!byName && [LangDetect.PLAIN, "Properties files"].includes(lang) && Detect.data(text) === "toml" && /=\s*["'[{]/.test(text)) lang = "TOML";
    if (Object.hasOwn(DIAGRAMS, lang) && (byName || !text.includes("```"))) return found(lang, diagram(DIAGRAMS[lang], text));
    if (Object.hasOwn(WORKBENCH, lang)) return found(lang, workbench(WORKBENCH[lang], text));
    if ((byName ? lang === "SQL" : !head.includes("```") && looksLikeSql(head)) && CREATE_TABLE.test(head.slice(0, 8000))) {
      return { label: "SQL DDL (CREATE TABLE)", targets: [diagram("dbml", text, { fromSql: true }, "Vẽ ERD bằng {tool}"), editor(text, name, "SQL")] };
    }
    if ((lang === "SQL" || (!byName && SQL_INSERT.test(head.slice(0, 4000)))) && SQL_INSERT.test(head.slice(0, 4000))) {
      return { label: "SQL INSERT", targets: [workbench("convert", text), editor(text, name, "SQL")] };
    }
    if ((!byName || lang === "Markdown") && MD_TABLE.test(head.slice(0, 4000)) && !head.includes("```")) {
      return { label: "bảng Markdown", targets: [workbench("convert", text), editor(text, name, "Markdown")] };
    }
    if (lang === LangDetect.PLAIN) return found("văn bản", editor(text, name, ""), { plain: true });
    return found(lang, editor(text, name, lang));
  }

  // Binary / large / non-UTF-8 file classification by extension.
  function routeFile(name = "") {
    const ext = (name.match(/\.([^./\\]+)$/) || [])[1]?.toLowerCase() || "";
    if (ext === "pdf") return { label: "tài liệu PDF", kind: "pdf", hint: "Trong One Editor có thể xem, gộp, tách, nén, ký và khoá PDF offline." };
    if (ext === "xlsx" || ext === "xlsm") return { label: "bảng tính Excel", kind: "xlsx", dwXlsx: true, hint: "Data Workbench mở dạng bảng CSV / Pivot; One Editor xem bảng và chạy SQL." };
    if (ext === "xls") return { label: "bảng tính Excel cũ (.xls)", kind: "xls", unsupported: true, hint: "Định dạng .xls nhị phân cũ chưa được hỗ trợ — hãy lưu thành .xlsx hoặc .csv rồi mở lại." };
    if (ext === "docx") return { label: "tài liệu Word", kind: "docx", hint: "One Editor xem và chuyển văn bản Word offline." };
    if (["png", "jpg", "jpeg", "webp", "gif", "bmp", "ico", "avif"].includes(ext)) return { label: "hình ảnh", kind: "image", hint: "One Editor hỗ trợ xem ảnh, nhận chữ OCR và đổi định dạng offline." };
    if (["db", "sqlite", "sqlite3"].includes(ext)) return { label: "cơ sở dữ liệu SQLite", kind: "sqlite", hint: "One Editor mở cơ sở dữ liệu SQLite và chạy truy vấn SQL offline." };
    if (["zip", "tar", "gz", "tgz"].includes(ext)) return { label: "file nén", kind: "archive" };
    if (ext === "eml") return { label: "email (.eml)", kind: "eml" };
    if (ext === "sqlplan") return { label: "execution plan", kind: "sqlplan" };
    return { label: "file", kind: "file" };
  }

  // Classify a group of >= 2 text files for diff / merge / multi-tab opening.
  function routeMany(items) {
    const tagged = items.map(it => {
      const r = route(it.text, it.name), top = r.targets[0];
      return { ...it, r, tool: top?.tool || "one-editor", tab: top?.payload?.tab || "", lang: top?.payload?.views?.[0]?.[0]?.l || "" };
    });
    const secret = tagged.some(x => x.r.secret);
    const allMt = tagged.every(x => x.tool === "fin-message-workbench");
    const allFix = tagged.every(x => x.tool === "fix-message-parser");
    const allCsv = tagged.every(x => x.tool === "data-workbench" && x.tab === "csv");
    const allData = tagged.every(x => x.tool === "data-workbench" && x.tab === "format");
    const joinLogs = list => list.map(x => (x.name ? `// === ${x.name} ===\n` : "") + x.text).join("\n\n");

    let label, targets;
    if (tagged.length === 2) {
      const [a, b] = tagged;
      if (allMt) { label = "2 điện SWIFT MT"; targets = [mtDiff(a.text, b.text), mt(a.text + "\n\n" + b.text, "Đọc chung bằng {tool}"), editorCompare(a, b)]; }
      else if (allFix) { label = "2 log FIX"; targets = [fix(joinLogs(tagged), "Gộp log bằng {tool}"), editorCompare(a, b)]; }
      else if (allCsv) { label = "2 file bảng dữ liệu"; targets = [workbenchDiff(a.text, b.text, true), editorCompare(a, b)]; }
      else if (allData) { label = "2 file dữ liệu"; targets = [workbenchDiff(a.text, b.text, false), editorCompare(a, b)]; }
      else { label = "2 file văn bản"; targets = [editorCompare(a, b), workbenchDiff(a.text, b.text, false)]; }
    } else {
      if (allMt) { label = "{n} điện SWIFT MT"; targets = [mt(tagged.map(x => x.text).join("\n\n"), "Đọc chung bằng {tool}"), editorMany(tagged)]; }
      else if (allFix) { label = "{n} log FIX"; targets = [fix(joinLogs(tagged), "Gộp log bằng {tool}"), editorMany(tagged)]; }
      else { label = "{n} file văn bản"; targets = [editorMany(tagged)]; }
    }
    return secret ? { label, count: tagged.length, secret: true, targets: targets.filter(t => t.tool === "one-editor") } : { label, count: tagged.length, targets };
  }

  // Classify >= 2 binary / mixed files for One Editor multi-handle handoff.
  function routeManyFiles(names) {
    const kinds = names.map(n => routeFile(n).kind);
    if (kinds.every(k => k === "pdf")) return { label: "{n} tài liệu PDF", hint: "Mở trong One Editor để xem hoặc gộp các file PDF offline." };
    if (kinds.every(k => k === "image")) return { label: "{n} hình ảnh", hint: "Mở trong One Editor để xem, OCR hoặc đổi định dạng." };
    if (kinds.every(k => k === "xlsx")) return { label: "{n} bảng tính Excel", hint: "Mở nhiều tab trong One Editor; hoặc thả từng file vào Data Workbench để sửa bảng & Pivot." };
    return { label: "{n} mục", hint: "Các mục sẽ được chuyển sang One Editor." };
  }

  // First lines for the preview: control characters become visible, long lines are cut.
  const preview = (text, lines = 3) => TextUtil.stripBom(text).slice(0, 4000).split(/\r\n?|\n/).filter(l => l.trim()).slice(0, lines)
    .map(l => l.replace(/\x01/g, "␁").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "·")).map(l => l.length > 160 ? l.slice(0, 160) + "…" : l).join("\n");

  // Strict UTF-8 without NUL is text the link can carry; anything else (UTF-16, old Vietnamese encodings, binary) goes over as a file. A BOM stays in the text.
  function decode(bytes) {
    try { const t = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); return t.includes("\0") ? null : t; } catch { return null; }
  }

  return { route, routeFile, routeMany, routeManyFiles, preview, decode };
})();
