// Extra converter formats: TOML, .env, JSONL/NDJSON, and URL Query String — pure JS with no external library.
const ExtraFormats = (() => {
  const err = (msg, line = 0) => Object.assign(new Error(msg), { line, col: 1 });
  const BARE = /^[A-Za-z0-9_-]+$/;
  const NUM = /^[+-]?(?:0|[1-9]\d*(?:_\d+)*)(?:\.\d+(?:_\d+)*)?(?:[eE][+-]?\d+(?:_\d+)*)?$/;

  function splitPath(s) {
    const out = [];
    for (let i = 0; i < s.length;) {
      while (s[i] === " " || s[i] === "\t") i++;
      if (s[i] === '"' || s[i] === "'") {
        const q = s[i++]; let k = "";
        while (i < s.length && s[i] !== q) k += s[i] === "\\" && q === '"' ? s[++i] : s[i++];
        if (i < s.length) i++;
        out.push(k);
      } else {
        let j = i;
        while (j < s.length && s[j] !== ".") j++;
        out.push(s.slice(i, j).trim());
        i = j;
      }
      while (s[i] === " " || s[i] === "\t" || s[i] === ".") i++;
    }
    return out.filter(Boolean);
  }

  function stripTomlComment(s) {
    let q = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === "\\" && q === '"') { i++; continue; } if (c === q) q = ""; }
      else if (c === '"' || c === "'") q = c;
      else if (c === "#") return s.slice(0, i).trim();
    }
    return s.trim();
  }

  function splitTop(s, sep = ",") {
    const parts = []; let cur = "", q = "", d = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { cur += c; if (c === "\\" && q === '"') cur += s[++i] || ""; else if (c === q) q = ""; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === "[" || c === "{") d++; else if (c === "]" || c === "}") d--;
      if (c === sep && d === 0) { parts.push(cur.trim()); cur = ""; } else cur += c;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  }

  function parseTomlVal(raw, line) {
    const s = raw.trim();
    if (!s) return "";
    if (s.startsWith('"') && s.endsWith('"')) return JSON.parse(s);
    if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1);
    if (s === "true") return true;
    if (s === "false") return false;
    if (s.startsWith("[") && s.endsWith("]")) return splitTop(s.slice(1, -1)).map(x => parseTomlVal(x, line));
    if (s.startsWith("{") && s.endsWith("}")) {
      const o = {};
      for (const pair of splitTop(s.slice(1, -1))) {
        const eq = pair.indexOf("=");
        if (eq < 0) throw err(T("TOML lỗi inline table ở dòng {line}", { line }), line);
        Val.put(o, splitPath(pair.slice(0, eq))[0], parseTomlVal(pair.slice(eq + 1), line));
      }
      return o;
    }
    if (NUM.test(s)) return new Val.Num(s.replace(/_/g, "").replace(/^\+/, ""));
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
    throw err(T("TOML không hiểu giá trị “{v}” ở dòng {line}", { v: s.slice(0, 30), line }), line);
  }

  function ensurePath(root, path, arrayTable = false) {
    let cur = root;
    for (let i = 0; i < path.length; i++) {
      const k = path[i], last = i === path.length - 1;
      if (last && arrayTable) {
        if (!Array.isArray(cur[k])) Val.put(cur, k, []);
        const item = {}; cur[k].push(item); return item;
      }
      if (!Object.hasOwn(cur, k)) Val.put(cur, k, {});
      cur = Array.isArray(cur[k]) ? cur[k][cur[k].length - 1] : cur[k];
    }
    return cur;
  }

  function tomlParse(text) {
    const root = {}, lines = TextUtil.stripBom(text).split(/\r?\n/);
    let cur = root;
    for (let i = 0; i < lines.length; i++) {
      let line = stripTomlComment(lines[i]);
      if (!line) continue;
      if (line.startsWith("[[") && line.endsWith("]]")) { cur = ensurePath(root, splitPath(line.slice(2, -2)), true); continue; }
      if (line.startsWith("[") && line.endsWith("]")) { cur = ensurePath(root, splitPath(line.slice(1, -1)), false); continue; }
      const eq = line.indexOf("=");
      if (eq < 0) throw err(T("TOML thiếu dấu = ở dòng {line}", { line: i + 1 }), i + 1);
      let rhs = line.slice(eq + 1).trim();
      // Multi-line [...] arrays: join following lines until brackets balance.
      let depth = (rhs.match(/\[/g) || []).length - (rhs.match(/\]/g) || []).length;
      while (depth > 0 && i + 1 < lines.length) {
        const nxt = stripTomlComment(lines[++i]);
        rhs += " " + nxt;
        depth += (nxt.match(/\[/g) || []).length - (nxt.match(/\]/g) || []).length;
      }
      const path = splitPath(line.slice(0, eq));
      const target = path.length > 1 ? ensurePath(cur, path.slice(0, -1), false) : cur;
      Val.put(target, path[path.length - 1], parseTomlVal(rhs, i + 1));
    }
    return { value: root, fixes: [], notes: [] };
  }

  const tomlKey = k => BARE.test(k) ? k : JSON.stringify(k);
  const tomlScalar = v => Val.isNum(v) ? v.raw : typeof v === "boolean" ? String(v) : JSON.stringify(String(v));

  function tomlStringify(val, notes = []) {
    if (!Val.isObj(val)) throw new Error(T("TOML yêu cầu dữ liệu gốc là object."));
    const out = [];
    let skippedNull = 0;
    function emit(obj, prefix) {
      const scalars = [], tables = [], arrTables = [];
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (v === null || v === undefined) { skippedNull++; continue; }
        if (Val.isObj(v)) tables.push([k, v]);
        else if (Array.isArray(v) && v.length && v.every(Val.isObj)) arrTables.push([k, v]);
        else scalars.push([k, v]);
      }
      if (prefix && (scalars.length || (!tables.length && !arrTables.length))) out.push(`[${prefix}]`);
      for (const [k, v] of scalars) {
        const fmt = x => Array.isArray(x) ? "[" + x.filter(e => e !== null).map(fmt).join(", ") + "]" : Val.isObj(x)
          ? "{ " + Object.keys(x).filter(ck => x[ck] !== null).map(ck => `${tomlKey(ck)} = ${fmt(x[ck])}`).join(", ") + " }" : tomlScalar(x);
        out.push(`${tomlKey(k)} = ${fmt(v)}`);
      }
      if (scalars.length && (tables.length || arrTables.length)) out.push("");
      for (const [k, v] of tables) { emit(v, prefix ? `${prefix}.${tomlKey(k)}` : tomlKey(k)); out.push(""); }
      for (const [k, arr] of arrTables) {
        const full = prefix ? `${prefix}.${tomlKey(k)}` : tomlKey(k);
        for (const item of arr) { out.push(`[[${full}]]`); emit(item, ""); out.push(""); }
      }
    }
    emit(val, "");
    if (skippedNull) notes.push(T("TOML không có giá trị null → đã bỏ qua {n} khóa null", { n: skippedNull }));
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  }

  function envParse(text, infer = true) {
    const out = {}, fixes = [];
    TextUtil.stripBom(text).split(/\r?\n/).forEach((raw, i) => {
      const t = raw.trim();
      if (!t || t.startsWith("#") || t.startsWith(";")) return;
      const m = /^(?:export\s+)?([A-Za-z_][\w.-]*)\s*=\s?(.*)$/.exec(t);
      if (!m) { fixes.push({ line: i + 1, col: 1, msg: T("Bỏ qua dòng .env không hợp lệ") }); return; }
      let v = m[2].trim();
      if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1).replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      else if (v.startsWith("'") && v.endsWith("'")) v = v.slice(1, -1);
      else v = v.replace(/\s+#.*$/, "");
      Val.put(out, m[1], infer ? Val.infer(v) : v);
    });
    return { value: out, fixes, notes: [] };
  }

  function envStringify(val, notes = []) {
    const obj = Array.isArray(val) && val.length === 1 && Val.isObj(val[0]) ? val[0] : val;
    if (!Val.isObj(obj)) throw new Error(T(".env yêu cầu dữ liệu gốc là object."));
    const lines = [];
    const walk = (o, pre) => {
      for (const k of Object.keys(o)) {
        const v = o[k], key = pre ? `${pre}_${k}` : k;
        if (Val.isObj(v)) walk(v, key);
        else {
          const s = v === null || v === undefined ? "" : Array.isArray(v) ? JsonTool.stringify(Val.toAst(v), "") : Val.text(v);
          const q = /[\s"'#=\r\n]/.test(s) ? JSON.stringify(s) : s;
          lines.push(`${key.replace(/[^A-Za-z0-9_.-]/g, "_")}=${q}`);
        }
      }
    };
    walk(obj, "");
    if (!lines.length) notes.push(T("Object rỗng — không có biến môi trường nào"));
    return lines.join("\n");
  }

  function jsonlParse(text) {
    const items = [], fixes = [], notes = [];
    TextUtil.stripBom(text).split(/\r?\n/).forEach((raw, i) => {
      if (!raw.trim()) return;
      const r = JsonTool.parse(raw);
      r.fixes.forEach(f => fixes.push({ line: i + 1, col: f.col, msg: f.msg }));
      items.push(Val.fromAst(r.ast, notes));
    });
    notes.push(T("Đọc {n} dòng JSONL thành mảng JSON", { n: items.length }));
    return { value: items, fixes, notes };
  }

  function jsonlStringify(val, notes = []) {
    const arr = Array.isArray(val) ? val : [val];
    if (!Array.isArray(val)) notes.push(T("Gói 1 bản ghi thành 1 dòng JSONL"));
    return arr.map(x => JsonTool.stringify(Val.toAst(x), "")).join("\n");
  }

  const safeDec = s => { try { return decodeURIComponent(s.replace(/\+/g, " ")); } catch { return s.replace(/\+/g, " "); } };

  function queryParse(text, infer = true) {
    const raw = TextUtil.stripBom(text).trim().replace(/^[^?]*\?/, "").replace(/#.*$/, "");
    const out = {}, notes = [];
    for (const pair of raw.split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      const k = safeDec(eq < 0 ? pair : pair.slice(0, eq));
      const vRaw = eq < 0 ? "" : safeDec(pair.slice(eq + 1));
      const v = infer ? Val.infer(vRaw) : vRaw;
      const isArr = k.endsWith("[]"), key = isArr ? k.slice(0, -2) : k;
      if (isArr) { if (!Array.isArray(out[key])) Val.put(out, key, []); out[key].push(v); }
      else if (Object.hasOwn(out, key)) { Val.put(out, key, Array.isArray(out[key]) ? [...out[key], v] : [out[key], v]); }
      else Val.put(out, key, v);
    }
    return { value: out, fixes: [], notes };
  }

  function queryStringify(val) {
    const obj = Array.isArray(val) && val.length === 1 && Val.isObj(val[0]) ? val[0] : val;
    if (!Val.isObj(obj)) throw new Error(T("Query String yêu cầu dữ liệu gốc là object."));
    const pairs = [];
    const walk = (o, pre) => {
      for (const k of Object.keys(o)) {
        const v = o[k], key = pre ? `${pre}.${k}` : k;
        if (v === null || v === undefined) continue;
        if (Array.isArray(v)) v.forEach(x => pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(Val.isScalar(x) ? Val.text(x) : JsonTool.stringify(Val.toAst(x), ""))}`));
        else if (Val.isObj(v)) walk(v, key);
        else pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(Val.text(v))}`);
      }
    };
    walk(obj, "");
    return pairs.join("&");
  }

  return { tomlParse, tomlStringify, envParse, envStringify, jsonlParse, jsonlStringify, queryParse, queryStringify };
})();
