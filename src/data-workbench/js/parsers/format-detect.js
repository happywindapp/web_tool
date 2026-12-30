// Format detection: by file extension first, then by content sniffing (per tab: markup, data, code).
const Detect = (() => {
  const EXT = {
    json: "json jsonc json5 geojson har ipynb webmanifest map babelrc eslintrc",
    xml: "xml cdm pdm ldm oom bpm svg xsd xsl xslt wsdl config csproj vbproj props targets plist kml gpx rss atom xaml resx pom nuspec dtsx",
    html: "html htm xhtml shtml",
    csv: "csv", tsv: "tsv tab", yaml: "yaml yml",
    toml: "toml", env: "env", jsonl: "jsonl ndjson", query: "qs",
    css: "css scss less", js: "js mjs cjs jsx ts tsx", sql: "sql ddl", markdown: "md markdown",
  };

  function byExt(name, allowed) {
    if (!name) return "";
    if (/(^|[\\/])\.env(\.[\w-]+)*$/i.test(name) && allowed.includes("env")) return "env";
    if (!name.includes(".")) return "";
    const ext = name.split(".").pop().toLowerCase();
    return allowed.find(k => EXT[k].split(" ").includes(ext)) || "";
  }

  const head = text => TextUtil.stripBom(text).trimStart();

  function markup(text, name = "") {
    const k = byExt(name, ["json", "xml", "html"]);
    if (k) return k;
    const t = head(text);
    if (/^[\[{]/.test(t)) return "json";
    if (/^</.test(t)) return /^(<!doctype html|<html|<head|<body)|<(div|p|span|table|script|a)[\s>]/i.test(t) ? "html" : "xml";
    return /^["\d\-]|^(true|false|null)\b/.test(t) ? "json" : "xml";
  }

  function data(text, name = "") {
    const k = byExt(name, ["json", "xml", "csv", "tsv", "yaml", "toml", "env", "jsonl", "query", "sql", "markdown"]);
    if (k) return k;
    const t = head(text);
    const lines = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (lines.length >= 2 && /^[\[{]/.test(lines[0]) && /^[\[{]/.test(lines[1])) {
      try { JSON.parse(lines[0]); JSON.parse(lines[1]); return "jsonl"; } catch { /* normal JSON */ }
    }
    const first = lines[0] || "";
    const sql = t.slice(0, 4000).replace(/^(?:(?:--[^\n]*|(?:SET|USE|GO|BEGIN|START|PRINT|LOCK)\b[^\n]*)\n\s*|\/\*[\s\S]*?\*\/;?\s*)+/i, "");
    // SQL INSERT check runs before CSV/YAML; requires leading INSERT (optionally after SQL comments).
    if (/^INSERT\s+(?:INTO\s+)?[\w.$"`[\]]+(?:\s+[\w$"`[\]]+)?\s*(?:\([^)]*\)\s*)?VALUES?\s*\(/i.test(sql) || /^INSERT\s+(?:OR\s+(?:REPLACE|IGNORE)\s+|IGNORE\s+|LOW_PRIORITY\s+|HIGH_PRIORITY\s+|DELAYED\s+)?INTO\s+/i.test(sql)) return "sql";
    // A script may create / clear the table first: SQL keyword at the top and an INSERT at the start of some line.
    const top = t.replace(/^(?:--[^\n]*(?:\n|$)\s*|\/\*[\s\S]*?\*\/;?\s*)+/, "");
    if (/^(?:CREATE|ALTER|DROP|DELETE|TRUNCATE|UPDATE|SET|USE|BEGIN|START|COMMIT|LOCK|IF|SELECT|DECLARE|EXEC|PRINT|GO|COMMENT)\b(?!\s*[:,;=|\t])/i.test(top)
      && /^[ \t]*INSERT\s+(?:INTO\s+)?[^\s(,]+\s*(?:\(|VALUES?\b|SELECT\b)/im.test(t.slice(0, 500000))) return "sql";
    // GFM Markdown table requires a header containing "|" immediately followed by a |---| separator row.
    for (let i = 0; i < Math.min(lines.length - 1, 20); i++) {
      if (lines[i].includes("|") && /^\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?$|^\|\s*:?-+:?\s*\|$/.test(lines[i + 1])) return "markdown";
    }
    // "[1]" / ["a"] on the first line is also a JSON array, so a section needs a key = value or another section below it.
    if (/^\[{1,2}[A-Za-z0-9_."' -]+\]{1,2}\s*(#.*)?$/.test(first) && lines.slice(1).filter(l => !/^[#;]/.test(l)).slice(0, 1).some(l => /^[^\s=\[{][^=]*=/.test(l) || /^\[{1,2}[A-Za-z_][^,{}]*\]{1,2}\s*(#.*)?$/.test(l))) return "toml";
    if (/^[\[{]/.test(t)) return "json";
    if (/^</.test(t)) return "xml";
    if (/^(\?|https?:\/\/[^?\s]+\?)/.test(first) || (!lines[1] && /^[^=\s,&]+=[^&]*(&[^=\s,&]+=[^&]*)+$/.test(first))) return "query";
    if (lines.slice(0, 5).some(l => /^[A-Za-z0-9_-]+\s*=\s*(?:["'\[\{]|true$|false$|-?\d)/.test(l) && !/^[A-Z0-9_]+=/.test(l))) return "toml";
    if (lines.slice(0, 5).every(l => l.startsWith("#") || /^(?:export\s+)?[A-Z_][A-Z0-9_]*=/.test(l)) && lines.some(l => /^(?:export\s+)?[A-Z_][A-Z0-9_]*=/.test(l))) return "env";
    if (first.includes("\t")) return "tsv";
    if (/^(---|- |#)/.test(t) || /^[^,;|"]+:(\s|$)/.test(first)) return "yaml";
    return "csv";
  }

  function code(text, name = "") {
    const k = byExt(name, ["css", "js", "sql"]);
    if (k) return k;
    const t = head(text).slice(0, 5000);
    if (/^(--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*(SELECT|WITH|INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|CREATE\s+(?:TABLE|VIEW|INDEX)|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(t)) return "sql";
    // CSS also contains var(--x) and @import, so those only count as JS in their keyword form.
    if (/^(\/\*[\s\S]*?\*\/\s*)*@(import|media|charset|font-face|keyframes|supports|layer)\b/.test(t)) return "css";
    if (/\b(function|const|let|return|export)\b|(?<!@)\bimport\b|\bvar\s+[A-Za-z_$]|\bclass\s+[A-Za-z_$][\w$]*\s*(extends\b|\{)|=>|console\.|\bif\s*\(/.test(t)) return "js";
    return /[^{}]+\{[^{}]*:[^{}]*\}/.test(t) ? "css" : "js";
  }

  return { markup, data, code };
})();
