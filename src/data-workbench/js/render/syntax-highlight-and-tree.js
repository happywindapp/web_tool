// Syntax highlighting (output panes) and collapsible tree view for JSON AST / markup tree.
const ViewRender = (() => {
  const esc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const span = (c, t) => `<span class="${c}">${esc(t)}</span>`;

  function json(code) {
    return code.replace(/("(?:\\.|[^"\\])*")(\s*:)?|(-?\d[\d.eE+\-]*)|\b(true|false|null)\b|([{}\[\],])|([^"\d{}\[\],tfn-]+|.)/g,
      (m, str, colon, num, lit, punc) =>
        str ? span(colon ? "k" : "s", str) + (colon ? esc(colon) : "") : num ? span("n", num) : lit ? span("l", lit) : punc ? span("p", punc) : esc(m));
  }

  function attrs(a) {
    return a.replace(/([^\s=]+)(\s*=\s*)?("[^"]*"|'[^']*'|[^\s"']+)?|(\s+)/g, (m, n, eq, v, w) =>
      w ? w : span("an", n) + (eq ? esc(eq) : "") + (v ? span("av", v) : ""));
  }
  function markup(code) {
    return code.replace(/(<!--[\s\S]*?-->)|(<!\[CDATA\[[\s\S]*?\]\]>)|(<[?!][\s\S]*?>)|(<\/?)([^\s>\/]+)([^>]*?)(\/?>)|([^<]+|<)/g,
      (m, com, cdata, decl, open, name, at, close) =>
        com ? span("c", com) : cdata ? span("cd", cdata) : decl ? span("d", decl)
          : open ? span("t", open) + span("tn", name) + attrs(at) + span("t", close) : esc(m));
  }

  const JS_KW = new Set(("async await break case catch class const continue debugger default delete do else export extends finally for from function "
    + "if import in instanceof let new of return static super switch this throw try typeof var void while with yield").split(" "));
  const JS_LIT = new Set(["true", "false", "null", "undefined", "NaN", "Infinity"]);
  // Regex literals are not recognised; unterminated strings/comments stop at end of line/input so typing stays readable.
  function script(code) {
    return code.replace(/(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\[\s\S]|[^`\\])*`?)|([A-Za-z_$][\w$]*)|(\d[\w.]*)|([^\w$"'`\/]+|[\s\S])/g,
      (m, com, str, id, num) => com ? span("c", com) : str ? span("s", str)
        : id ? (JS_KW.has(id) ? span("k", id) : JS_LIT.has(id) ? span("l", id) : esc(id)) : num ? span("n", num) : esc(m));
  }
  // "name:" counts as a property only when ; or } comes before the next { (so a:hover { … } stays a selector).
  function css(code) {
    return code.replace(/(\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(@[\w-]+)|(#[\da-fA-F]{3,8}\b|-?\.?\d[\d.]*(?:%|[a-zA-Z]+)?)|([\w-]+)(\s*:(?=[^;{}]*[;}]))?|([^\w"'\/#@.-]+|[\s\S])/g,
      (m, com, str, at, num, word, colon) => com ? span("c", com) : str ? span("s", str) : at ? span("k", at) : num ? span("n", num)
        : word ? (colon ? span("an", word) + esc(colon) : esc(word)) : esc(m));
  }

  // One color per column (cycling); quoted fields may span lines, so the column only resets on a newline outside quotes.
  const COL_CLS = ["k", "s", "n", "l"];
  function csv(code, kind) {
    const d = kind === "tsv" ? "\t" : CsvTool.sniff(code), de = d === "|" ? "\\|" : d;
    let col = 0;
    return code.replace(new RegExp(`("(?:[^"]|"")*"?|[^"\\n${d}]+)|(${de})|(\\n)`, "g"), (m, val, sep) =>
      val ? span(COL_CLS[col % COL_CLS.length], val) : sep ? (col++, span("p", sep)) : (col = 0, m));
  }

  // Line-based: "indent/- " prefix, optional "key:", then one scalar (typed by its text) and an optional " # comment".
  function yamlValue(v) {
    const q = /^\s*("(?:\\.|[^"\\])*"|'(?:''|[^'])*')/.exec(v), from = q ? q[0].length : 0;
    const c = /(^|\s)#/.exec(v.slice(from)), end = c ? from + c.index + c[1].length : v.length;
    const body = v.slice(0, end), t = body.trim(), lead = body.slice(0, body.length - body.trimStart().length);
    const cls = !t || /^[\[{]/.test(t) ? "" : q ? "s" : /^[-+]?(\d[\d_]*\.?\d*([eE][-+]?\d+)?|\.inf|\.nan)$/i.test(t) ? "n"
      : /^(true|false|null|~|yes|no|on|off)$/i.test(t) ? "l" : /^([|>][-+]?\d*|---|\.\.\.|[&*!]\S*)$/.test(t) ? "p" : "s";
    return esc(lead) + (cls ? span(cls, t) : esc(t)) + esc(body.slice(lead.length + t.length)) + (c ? span("c", v.slice(end)) : "");
  }
  function yaml(code) {
    return code.split("\n").map(line => {
      const pre = /^\s*(?:-(?=\s|$)\s*)*/.exec(line)[0], rest = line.slice(pre.length);
      const k = /^("(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^\s#'"[{][^:#]*?)(\s*:)(?=\s|$)/.exec(rest);
      return (pre ? span("p", pre) : "") + (k ? span("k", k[1]) + esc(k[2]) + yamlValue(rest.slice(k[0].length)) : yamlValue(rest));
    }).join("\n");
  }

  function sql(code) {
    return code.replace(/(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)|([^\w'"`/-]+|[\s\S])/g,
      (m, com, str, num, word) => com ? span("c", com) : str ? span("s", str) : num ? span("n", num)
        : word ? (typeof SqlFormat !== "undefined" && SqlFormat.KW.has(word.toUpperCase()) ? span("k", word) : esc(word)) : esc(m));
  }

  function toml(code) {
    return code.split("\n").map(line => {
      if (/^\s*#/.test(line)) return span("c", line);
      if (/^\s*\[/.test(line)) return span("tn", line);
      const eq = line.indexOf("=");
      if (eq > 0) return span("k", line.slice(0, eq)) + span("p", "=") + yamlValue(line.slice(eq + 1));
      return esc(line);
    }).join("\n");
  }

  const highlight = (code, kind) => code.length > 1500000 ? esc(code)
    : kind === "json" || kind === "jsonl" || kind === "jsonschema" ? json(code)
    : kind === "xml" || kind === "html" ? markup(code)
    : kind === "js" || kind === "ts" || kind === "go" || kind === "cs" || kind === "java" || kind === "cpp" ? script(code)
    : kind === "css" ? css(code) : kind === "sql" || kind === "sqlddl" || kind === "sqlupd" ? sql(code)
    : kind === "csv" || kind === "tsv" ? csv(code, kind) : kind === "yaml" ? yaml(code)
    : kind === "toml" || kind === "env" ? toml(code) : esc(code);

  // leaves (optional array) collects editable leaf nodes; paths (optional array) stores { path, node } for Copy Path / Copy Subtree.
  function tree(model, kind, limit = 4000, leaves = null, paths = null) {
    let count = 0;
    const more = () => `<div class="muted">${T("… còn nữa (cây chỉ hiển thị {n} nút đầu tiên)", { n: limit })}</div>`;
    const pBtn = (path, node) => {
      if (!paths) return "";
      paths.push({ path, node });
      const i = paths.length - 1, tip = esc(T("Chép đường dẫn: {p}", { p: path }));
      return ` <button type="button" class="tv-act" data-cp="${i}" title="${tip}">#</button>`;
    };
    const leaf = (k, v, cls, node, path = "") => {
      const act = path ? pBtn(path, node) : "";
      if (!leaves || !node) return `<div class="leaf" data-path="${esc(path)}">${k}${span(cls, v)}${act}</div>`;
      leaves.push(node);
      return `<div class="leaf" data-path="${esc(path)}">${k}<span class="${cls} tv-edit" data-lf="${leaves.length - 1}">${esc(v)}</span>${act}</div>`;
    };
    const jSeg = (p, k) => typeof k === "number" ? `${p}[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `${p}.${k}` : `${p}[${JSON.stringify(k)}]`;
    function jnode(n, key, path = "$") {
      if (++count > limit) return count === limit + 1 ? more() : "";
      const k = key === undefined ? "" : `${span("k", key)}: `;
      if (n.t === "str") return leaf(k, JSON.stringify(n.v), "s", n, path);
      if (n.t === "num") return leaf(k, n.raw, "n", n, path);
      if (n.t === "lit") return leaf(k, n.v, "l", n, path);
      const sum = n.t === "obj" ? `{ ${T("{n} khóa", { n: n.items.length })} }` : `[ ${T("{n} phần tử", { n: n.items.length })} ]`;
      const inner = n.items.map((it, i) => n.t === "obj" ? jnode(it.v, JSON.stringify(it.k), jSeg(path, it.k)) : jnode(it, String(i), jSeg(path, i))).join("");
      return `<details ${count < 60 ? "open" : ""} data-path="${esc(path)}"><summary>${k}<span class="muted">${sum}</span>${pBtn(path, n)}</summary>${inner}</details>`;
    }
    function mnode(n, parentPath = "", idx = 0) {
      if (++count > limit) return count === limit + 1 ? more() : "";
      if (n.text !== undefined) return n.text.trim() ? leaf("", n.text.trim().slice(0, 300), "s", n, parentPath + "/text()") : "";
      if (n.comment) return leaf("", n.comment.slice(0, 200), "c");
      if (n.cdata || n.pi || n.doctype) return leaf("", (n.cdata || n.pi || n.doctype).slice(0, 200), "d");
      const curPath = `${parentPath}/${n.name}${idx ? `[${idx}]` : ""}`;
      const at = n.attrs.map(a => ` ${span("an", a.n)}${a.v === null ? "" : "=" + span("av", '"' + a.v + '"')}`).join("");
      const counts = new Map(), seen = new Map();
      if (n.children) n.children.forEach(c => { if (c.name) counts.set(c.name, (counts.get(c.name) || 0) + 1); });
      const kids = n.raw !== undefined ? (n.raw.trim() ? leaf("", n.raw.trim().slice(0, 300), "s") : "")
        : n.children.map(c => {
          if (!c.name) return mnode(c, curPath, 0);
          const k = (seen.get(c.name) || 0) + 1; seen.set(c.name, k);
          return mnode(c, curPath, counts.get(c.name) > 1 ? k : 0);
        }).join("");
      const head = `${span("t", "<")}${span("tn", n.name)}${at}${span("t", ">")}`;
      return kids ? `<details ${count < 80 ? "open" : ""} data-path="${esc(curPath)}"><summary>${head}${pBtn(curPath, n)}</summary>${kids}</details>` : `<div class="leaf" data-path="${esc(curPath)}">${head}${pBtn(curPath, n)}</div>`;
    }
    return kind === "json" ? jnode(model) : model.children.map(c => mnode(c, "", 0)).join("");
  }

  return { highlight, tree, esc };
})();
