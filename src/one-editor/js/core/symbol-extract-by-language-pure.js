// Declarations of one source file by per-line rules (name based, no parser): JS / TS, Go, Java, C#, Python, SQL, CSS classes, Markdown headings. Runs in the page, in node tests and inside a Blob Worker.
function symbolExtractFactory() {
  const CUT = 400;
  const FAMILY = { JavaScript: "js", TypeScript: "js", JSX: "js", TSX: "js", Go: "go", Java: "jvm", "C#": "jvm", Python: "py", SQL: "sql", CSS: "css", SCSS: "css", LESS: "css", Markdown: "md" };
  const words = s => new Set(s.split(" "));
  const NOT_NAME = words("if for while switch catch return function with else do try new throw await yield typeof delete in of case using lock foreach fixed super this constructor synchronized sizeof nameof when");
  const NOT_TYPE = /^(?:return|new|throw|await|yield|else|case|typeof|delete|void 0|goto|using|import|package|from|select|in|is|as|not)\b/;

  const JS_FN = /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/;
  const JS_TYPE = /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:const\s+)?(class|interface|enum|namespace)\s+([\w$]+)/;
  const TS_ALIAS = /^\s*(?:export\s+)?(?:declare\s+)?type\s+([\w$]+)\s*(?:<[^=]*>\s*)?=/;
  const JS_VAR = /^(\s*)(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=]*)?=(?!=)\s*(.*)$/;
  const FN_VALUE = /^(?:async\s*)?(?:function\b|[\w$]+\s*=>|\([^()]*\)\s*(?::[^=]*)?=>|\((?!\().*=>\s*[{(]?\s*$|<[^>]*>\s*\()/;
  const JS_METHOD = /^\s+(?:(?:static|async|get|set|public|private|protected|readonly|override)\s+)*\*?\s?(#?[\w$]+)\s*(?:<[^()]*>)?\(/;
  const JS_PROP_FN = /^\s*([\w$]+)\s*:\s*(?:async\s+)?function\b/;
  function js(line, out) {
    let m;
    if ((m = JS_FN.exec(line))) return out(m[1], "function");
    if ((m = JS_TYPE.exec(line))) return out(m[2], m[1]);
    if ((m = TS_ALIAS.exec(line))) return out(m[1], "type");
    if ((m = JS_VAR.exec(line))) { if (FN_VALUE.test(m[3])) out(m[2], "function"); else if (!m[1]) out(m[2], "const"); return; }
    if ((m = JS_PROP_FN.exec(line))) return out(m[1], "method");
    if ((m = JS_METHOD.exec(line)) && !NOT_NAME.has(m[1])) {
      const rest = line.slice(m[0].length), at = rest.indexOf("{", rest.indexOf(")"));
      if (rest.includes(")") && at > 0 && /\)\s*(?::[^(){]*)?$/.test(rest.slice(0, at)) && !/=>|\bfunction\b/.test(rest.slice(0, at))) out(m[1], "method");
    }
  }

  const GO_FN = /^func\s+(?:\(([^()]*)\)\s*)?(\w+)/, GO_DECL = /^(type|const|var)\s+(\w+)(?:\[[^\]]*\])?\s*(struct\b|interface\b)?/, GO_BLOCK = /^(type|const|var)\s*\(/, GO_IN = /^(?:\t| {2,8})(\w+)\b(?:\[[^\]]*\])?\s*(struct\b|interface\b)?/;
  function go(line, out, st) {
    let m;
    if (st.block) {
      if (/^\)/.test(line)) st.block = "";
      else if ((m = GO_IN.exec(line))) out(m[1], m[2] || st.block);
      return;
    }
    if ((m = GO_BLOCK.exec(line))) { if (!line.includes(")")) st.block = m[1]; return; }
    if ((m = GO_FN.exec(line))) return out(m[2], m[1] == null ? "func" : "method");
    if ((m = GO_DECL.exec(line))) out(m[2], m[3] || m[1]);
  }

  const MODS = /^\s*(?:(?:public|private|protected|internal|static|final|virtual|override|abstract|async|sealed|synchronized|native|default|partial|extern|unsafe|readonly|const|new|required|strictfp)\s+)*/;
  const JVM_TYPE = /^(?:(record)\s+(?:class\s+|struct\s+)?|(class|interface|@interface|enum|struct|delegate)\s+)(\w+)/;
  function jvm(line, out) {
    const mods = MODS.exec(line)[0], rest = line.slice(mods.length);
    let m;
    if (!rest || /^[/*@[{}#]/.test(rest) && !/^@interface/.test(rest)) return;
    if ((m = JVM_TYPE.exec(rest)) && m[2] !== "delegate") return out(m[3], m[1] || m[2].replace("@", ""));
    if (NOT_TYPE.test(rest)) return;
    const paren = rest.indexOf("("), eq = rest.indexOf("="), brace = rest.indexOf("{");
    const cut = Math.min(...[paren, eq, brace].filter(i => i >= 0));
    if (cut === Infinity) return;
    const head = rest.slice(0, cut).trimEnd().replace(/<[\w\s,]*>$/, "");
    m = /(?:^|[\s\]>?])(\w+)$/.exec(head);
    if (!m || NOT_NAME.has(m[1]) || /^\d/.test(m[1])) return;
    const type = head.slice(0, head.length - m[1].length).trim();
    if (!/^[\w\s.,<>[\]?&]*$/.test(type)) return;
    if (cut === paren) {
      // No return type: only a constructor, which always has a modifier here and a body.
      if (type || (/\b(?:public|private|protected|internal)\s/.test(mods) && !/;\s*$/.test(rest))) out(m[1], "method");
    } else if (type && mods.trim() && (cut === brace || rest.startsWith("=>", eq))) out(m[1], "property");
    else if (type && cut === eq && /\b(?:const|static\s+(?:final|readonly))\b/.test(mods)) out(m[1], "const");
  }

  const PY = /^\s*(?:async\s+)?(def|class)\s+(\w+)/, PY_CONST = /^([A-Z][A-Z0-9_]+)\s*(?::[^=]*)?=(?!=)/;
  function py(line, out) {
    const m = PY.exec(line) || null;
    if (m) return out(m[2], m[1] === "def" ? (/^\s/.test(line) ? "method" : "function") : "class");
    const c = PY_CONST.exec(line);
    if (c) out(c[1], "const");
  }

  const SQL_ID = "(?:\\[[^\\]]+\\]|\"[^\"]+\"|`[^`]+`|[\\p{L}_#@][\\p{L}\\p{N}_$#@]*)";
  const SQL_DDL = new RegExp("^\\s*(?:CREATE\\s+(?:OR\\s+(?:REPLACE|ALTER)\\s+)?|ALTER\\s+(?=PROC|FUNCTION|VIEW|TRIGGER))(?:(?:GLOBAL|LOCAL|TEMP|TEMPORARY|UNLOGGED|MATERIALIZED|EXTERNAL|RECURSIVE|FORCE|EDITIONABLE)\\s+)*(TABLE|VIEW|PROC(?:EDURE)?|FUNCTION|TRIGGER|TYPE)\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(" + SQL_ID + "(?:\\s*\\.\\s*" + SQL_ID + "){0,3})", "iu");
  const SQL_LAST = new RegExp(SQL_ID + "$", "u");
  function sql(line, out) {
    const m = SQL_DDL.exec(line);
    if (!m) return;
    const last = SQL_LAST.exec(m[2])[0], kind = m[1].toLowerCase();
    out(/^[["`]/.test(last) ? last.slice(1, -1) : last, kind === "proc" ? "procedure" : kind, m[0].length - last.length);
  }

  function md(line, out, st) {
    const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (f) { if (!st.fence) st.fence = f[1]; else if (f[1][0] === st.fence[0] && f[1].length >= st.fence.length) st.fence = ""; return; }
    if (st.fence) return;
    const m = /^ {0,3}(#{1,6})\s+(\S.*)$/.exec(line);
    if (m) out(m[2].trimEnd().replace(/\s#+$/, "").slice(0, 200), "H" + m[1].length, line.length - m[2].length);
  }

  // Classes of the selectors only (text before "{"), each class once per file. Positions only grow, so the newline pointer never goes back.
  function css(text, push, full) {
    const seen = new Set();
    let from = 0, blank = true, line = 1, lineAt = 0, nl = text.indexOf("\n");
    const goTo = pos => { while (nl >= 0 && nl < pos) { line++; lineAt = nl + 1; nl = text.indexOf("\n", lineAt); } };
    const start = i => { from = i; blank = true; };
    const selector = to => {
      const s = text.slice(from, to);
      if (s.length > 20000 || /^\s*@/.test(s)) return;
      for (const m of s.matchAll(/\.(-?[_a-zA-Z\u00a0-\uffff][\w\u00a0-\uffff-]*)/g)) {
        if (seen.has(m[1])) continue;
        const pos = from + m.index + 1;
        seen.add(m[1]);
        goTo(pos);
        push(m[1], "class", line, pos - lineAt);
      }
    };
    for (let i = 0; i < text.length && !full(); i++) {
      const c = text.charCodeAt(i);
      if (c === 47 && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? text.length : e + 1; if (blank) start(i + 1); }
      else if (c === 34 || c === 39) { blank = false; while (++i < text.length && text.charCodeAt(i) !== c && text[i] !== "\n") if (text[i] === "\\") i++; }
      else if (c === 123) { selector(i); start(i + 1); }
      else if (c === 125 || c === 59) start(i + 1);
      else if (c > 32) blank = false;
    }
  }

  // Blanks what sits inside block comments (and Python docstrings) so commented-out code is not listed; st.open = the closing mark being waited for.
  function visible(line, fam, st) {
    if (st.open) { const e = line.indexOf(st.open); if (e < 0) return ""; line = " ".repeat(e + st.open.length) + line.slice(e + st.open.length); st.open = ""; }
    if (fam === "py") {
      const m = /"""|'''/.exec(line);
      if (m && (line.split(m[0]).length - 1) % 2) { st.open = m[0]; return line.slice(0, m.index); }
      return line;
    }
    const lead = /^\s*\/\*/.exec(line), at = lead ? lead[0].length - 2 : line.lastIndexOf("/*");
    if (at < 0) return line;
    const end = line.indexOf("*/", at + 2);
    if (end >= 0) return lead ? " ".repeat(end + 2) + line.slice(end + 2) : line;
    // "/*" after a quote or //, or inside a regex like /^[/*]/, is text, not a comment.
    if (!lead && (/["'`]|\/\//.test(line.slice(0, at)) || !/[\s;,{}()]/.test(line[at - 1]))) return line;
    st.open = "*/";
    return line.slice(0, at);
  }

  const RULES = { js, go, jvm, py, sql, md };
  const supports = lang => Object.hasOwn(FAMILY, lang);

  // → [[name, kind, line (1-based), column (0-based)]…] in file order, ≤ max.
  function extract(text, lang, max = 20000) {
    const fam = supports(lang) ? FAMILY[lang] : "", res = [], full = () => res.length >= max;
    if (!fam) return res;
    if (fam === "css") { css(text, (name, kind, l, col) => { if (!full()) res.push([name, kind, l, col]); }, full); return res; }
    const rule = RULES[fam], st = { open: "", block: "", fence: "" };
    let raw = "", n = 0;
    const out = (name, kind, from = 0) => { if (name && !full()) res.push([name, kind, n, Math.max(0, raw.indexOf(name, from))]); };
    for (let at = 0; at <= text.length && !full();) {
      let e = text.indexOf("\n", at);
      if (e < 0) e = text.length;
      n++;
      raw = text.slice(at, Math.min(e, at + CUT));
      if (raw.endsWith("\r")) raw = raw.slice(0, -1);
      at = e + 1;
      const line = fam === "md" ? raw : visible(raw, fam, st);
      if (line.trim()) rule(line, out, st);
    }
    return res;
  }

  return { extract, supports, FAMILY };
}
const SymbolExtract = symbolExtractFactory();
