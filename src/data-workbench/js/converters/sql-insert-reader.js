// Text-only SQL INSERT parser (never executes or connects to any DB). Keeps big numbers raw, skips non-INSERT statements with line numbers.
const SqlInsertReader = (() => {
  function unescEscape(raw) {
    let out = "";
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === "'" && raw[i + 1] === "'") { out += "'"; i++; continue; }
      if (c !== "\\") { out += c; continue; }
      const n = raw[++i];
      if (n === undefined) { out += "\\"; break; }
      out += ({ n: "\n", r: "\r", t: "\t", b: "\b", "0": "\0", "\\": "\\", "'": "'", '"': '"' }[n] ?? n);
    }
    return out;
  }

  const isWord = (tk, w) => tk && tk.t === "word" && tk.v.toUpperCase() === w;
  const isSym = (tk, s) => tk && tk.t === "sym" && tk.v === s;

  const isName = tk => !!tk && (tk.t === "id" || tk.t === "word" || !!tk.dq);

  function tokenize(src, dialect) {
    const toks = [], len = src.length, isMysql = dialect === "mysql";
    let i = 0, line = 1;
    const readQuoted = (q, allowBs) => {
      const startLine = line, start = i++;
      let raw = "";
      while (i < len) {
        const c = src[i];
        if (c === "\n") line++;
        if (allowBs && c === "\\") { raw += c + (src[++i] ?? ""); if (src[i] === "\n") line++; i++; continue; }
        if (c === q) {
          if (src[i + 1] === q) { raw += q + q; i += 2; continue; }
          i++;
          return { t: "str", raw, start, end: i, line: startLine };
        }
        raw += c; i++;
      }
      return { t: "str", raw, start, end: i, line: startLine };
    };
    while (i < len) {
      const c = src[i];
      if (c === " " || c === "\t" || c === "\r") { i++; continue; }
      if (c === "\n") { line++; i++; continue; }
      if (c === "-" && src[i + 1] === "-") { while (i < len && src[i] !== "\n") i++; continue; }
      if (isMysql && c === "#") { while (i < len && src[i] !== "\n") i++; continue; }
      if (c === "/" && src[i + 1] === "*") {
        i += 2;
        while (i < len && !(src[i] === "*" && src[i + 1] === "/")) { if (src[i] === "\n") line++; i++; }
        i += 2; continue;
      }
      if (c === "(" || c === ")" || c === "," || c === ";" || c === "." || c === "-") {
        toks.push({ t: "sym", v: c, start: i, end: i + 1, line }); i++; continue;
      }
      if ((c === '"' && !isMysql) || c === "`" || c === "[") {
        const close = c === "[" ? "]" : c, startLine = line, start = i++;
        let v = "";
        while (i < len) {
          if (src[i] === "\n") line++;
          if (src[i] === close) {
            if (src[i + 1] === close) { v += close; i += 2; continue; }
            i++; break;
          }
          v += src[i++];
        }
        toks.push({ t: "id", v, start, end: i, line: startLine }); continue;
      }
      if ((c === "N" || c === "n" || c === "E" || c === "e") && src[i + 1] === "'") {
        const prefix = c.toUpperCase(), start = i++;
        const tok = readQuoted("'", prefix === "E" || (isMysql && prefix !== "N"));
        tok.v = (prefix === "E" || (isMysql && prefix !== "N")) ? unescEscape(tok.raw) : tok.raw.replace(/''/g, "'");
        tok.start = start; toks.push(tok); continue;
      }
      if (c === "'" || (isMysql && c === '"')) {
        const tok = readQuoted(c, isMysql);
        tok.v = c === '"' ? unescEscape(tok.raw.replace(/""/g, '"')) : isMysql ? unescEscape(tok.raw) : tok.raw.replace(/''/g, "'");
        tok.dq = c === '"';
        toks.push(tok); continue;
      }
      if (c >= "0" && c <= "9") {
        const start = i;
        while (i < len && src[i] >= "0" && src[i] <= "9") i++;
        if (src[i] === "." && src[i + 1] >= "0" && src[i + 1] <= "9") { i++; while (i < len && src[i] >= "0" && src[i] <= "9") i++; }
        if ((src[i] === "e" || src[i] === "E") && (/[0-9]/.test(src[i + 1] || "") || ((src[i + 1] === "+" || src[i + 1] === "-") && /[0-9]/.test(src[i + 2] || "")))) {
          i++; if (src[i] === "+" || src[i] === "-") i++;
          while (i < len && src[i] >= "0" && src[i] <= "9") i++;
        }
        toks.push({ t: "num", v: src.slice(start, i), start, end: i, line }); continue;
      }
      if (/[\p{L}_$]/u.test(c)) {
        const start = i;
        while (i < len && /[\w$\p{L}\p{M}]/u.test(src[i])) i++;
        toks.push({ t: "word", v: src.slice(start, i), start, end: i, line }); continue;
      }
      toks.push({ t: "other", v: c, start: i, end: i + 1, line }); i++;
    }
    return toks;
  }

  // Scripts from SSMS have no ";": a GO line or an INSERT after a tuple / on a new line also starts a statement.
  function splitStatements(toks) {
    const out = [];
    let cur = [], depth = 0;
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i], prev = toks[i - 1], next = toks[i + 1];
      const newLine = !prev || prev.line < tk.line;
      if (depth === 0 && newLine && isWord(tk, "GO") && (!next || next.line > tk.line || next.t === "num")) {
        if (cur.length) { out.push(cur); cur = []; }
        if (next?.t === "num" && next.line === tk.line) i++;
        continue;
      }
      if (depth === 0 && cur.length && isWord(tk, "INSERT") && (newLine || isSym(prev, ")")) && (next?.t === "word" || next?.t === "id")) { out.push(cur); cur = []; }
      if (tk.t === "sym" && tk.v === "(") depth++;
      else if (tk.t === "sym" && tk.v === ")" && depth > 0) depth--;
      if (tk.t === "sym" && tk.v === ";" && depth === 0) {
        if (cur.length) { out.push(cur); cur = []; }
        continue;
      }
      cur.push(tk);
    }
    if (cur.length) out.push(cur);
    return out;
  }

  function parseValueSlice(src, slice, exprInfo) {
    if (!slice.length) return null;
    if (slice.length === 1) {
      const tk = slice[0];
      if (tk.t === "str") return tk.v;
      if (tk.t === "num") return new Val.Num(tk.v);
      if (isWord(tk, "NULL")) return null;
      if (isWord(tk, "TRUE")) return true;
      if (isWord(tk, "FALSE")) return false;
    } else if (slice.length === 2 && isSym(slice[0], "-") && slice[1].t === "num") {
      return new Val.Num("-" + slice[1].v);
    }
    const raw = src.slice(slice[0].start, slice[slice.length - 1].end).trim();
    const num = /^([+-]?)(\d*)(\.\d*)?(e[+-]?\d+)?$/i.exec(raw);
    if (num && /\d/.test(num[2] + (num[3] || ""))) return new Val.Num((num[1] === "-" ? "-" : "") + (num[2] || "0") + (num[3] && num[3] !== "." ? num[3] : "") + (num[4] || ""));
    exprInfo.count++;
    if (!exprInfo.example) exprInfo.example = raw.slice(0, 60);
    return raw;
  }

  function parseTuple(src, st, pos, exprInfo) {
    if (!isSym(st[pos], "(")) return null;
    pos++;
    const vals = [];
    let start = pos, depth = 0;
    while (pos < st.length) {
      const tk = st[pos];
      if (isSym(tk, "(")) depth++;
      else if (isSym(tk, ")")) {
        if (depth === 0) { vals.push(parseValueSlice(src, st.slice(start, pos), exprInfo)); return { vals, next: pos + 1 }; }
        depth--;
      } else if (isSym(tk, ",") && depth === 0) {
        vals.push(parseValueSlice(src, st.slice(start, pos), exprInfo));
        start = pos + 1;
      }
      pos++;
    }
    return null;
  }

  function parse(text, { dialect = "postgresql" } = {}) {
    const src = TextUtil.stripBom(text);
    const stmts = splitStatements(tokenize(src, dialect));
    const tables = new Map(), fixes = [], notes = [], exprInfo = { count: 0, example: "" };
    for (const st of stmts) {
      const line = st[0].line;
      let p = 0;
      if (!isWord(st[p], "INSERT")) {
        const head = src.slice(st[0].start, st[Math.min(2, st.length - 1)].end).replace(/\s+/g, " ").slice(0, 40);
        fixes.push({ line, col: 1, msg: T("Bỏ qua câu SQL không phải INSERT: {head}", { head }) });
        continue;
      }
      p++;
      if (isWord(st[p], "OR") && (isWord(st[p + 1], "REPLACE") || isWord(st[p + 1], "IGNORE"))) p += 2;
      while (["IGNORE", "LOW_PRIORITY", "HIGH_PRIORITY", "DELAYED"].includes(st[p]?.t === "word" ? st[p].v.toUpperCase() : "")) p++;
      if (isWord(st[p], "INTO")) p++;
      const parts = [];
      while (isName(st[p])) {
        parts.push(st[p].v); p++;
        if (isSym(st[p], ".")) p++; else break;
      }
      if (!parts.length) { fixes.push({ line, col: 1, msg: T("Bỏ qua câu INSERT thiếu tên bảng") }); continue; }
      const tableName = parts.join(".");
      let cols = null;
      if (isSym(st[p], "(") && !isWord(st[p + 1], "SELECT")) {
        p++; cols = [];
        while (p < st.length && !isSym(st[p], ")")) {
          if (isName(st[p])) cols.push(st[p].v);
          p++;
          if (isSym(st[p], ",")) p++;
        }
        if (isSym(st[p], ")")) p++;
      }
      if (isWord(st[p], "SELECT") || isWord(st[p], "WITH") || (isSym(st[p], "(") && isWord(st[p + 1], "SELECT"))) {
        fixes.push({ line, col: 1, msg: T("Bỏ qua câu INSERT … SELECT (chỉ hỗ trợ VALUES)") });
        continue;
      }
      if (!isWord(st[p], "VALUES") && !isWord(st[p], "VALUE")) {
        fixes.push({ line, col: 1, msg: T("Bỏ qua câu INSERT không có mệnh đề VALUES") });
        continue;
      }
      p++;
      if (!tables.has(tableName)) tables.set(tableName, []);
      const rows = tables.get(tableName);
      while (p < st.length && isSym(st[p], "(")) {
        const tup = parseTuple(src, st, p, exprInfo);
        if (!tup) { fixes.push({ line: st[p].line, col: 1, msg: T("Tuple VALUES bị thiếu dấu đóng ngoặc )") }); break; }
        const tupAt = p;
        p = tup.next;
        if (cols && tup.vals.length < cols.length) fixes.push({ line: st[tupAt].line, col: 1, msg: T("Hàng có {a} giá trị cho {b} cột → cột thiếu để null", { a: tup.vals.length, b: cols.length }) });
        const rowCols = cols || tup.vals.map((_, i) => `col${i + 1}`);
        const obj = {};
        rowCols.forEach((c, i) => Val.put(obj, c, i < tup.vals.length ? tup.vals[i] : null));
        for (let i = rowCols.length; i < tup.vals.length; i++) Val.put(obj, `col${i + 1}`, tup.vals[i]);
        rows.push(obj);
        if (isSym(st[p], ",")) p++; else break;
      }
      if (st[p] && !["ON", "RETURNING", "AS"].includes(st[p].t === "word" ? st[p].v.toUpperCase() : "")) {
        const rest = src.slice(st[p].start, st[Math.min(p + 2, st.length - 1)].end).replace(/\s+/g, " ").slice(0, 40);
        fixes.push({ line: st[p].line, col: 1, msg: T("Bỏ qua phần không đọc được sau VALUES: {rest}", { rest }) });
      }
    }
    if (!tables.size) throw new Error(T("Không tìm thấy câu INSERT … VALUES nào."));
    if (exprInfo.count) notes.push(T("Giữ nguyên văn {n} biểu thức/hàm SQL dạng chuỗi (vd: {ex})", { n: exprInfo.count, ex: exprInfo.example }));
    if (tables.size === 1) return { value: [...tables.values()][0], fixes, notes };
    notes.push(T("Có {n} bảng trong SQL → gom thành object theo tên bảng", { n: tables.size }));
    const out = {};
    for (const [k, v] of tables.entries()) Val.put(out, k, v);
    return { value: out, fixes, notes };
  }

  return { parse };
})();
