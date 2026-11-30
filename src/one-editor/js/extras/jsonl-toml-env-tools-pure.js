// JSONL / NDJSON (detect, normalise per line, errors by line, ⇄ JSON array, → table), TOML ⇄ JSON (lib = smol-toml) and the .env key × file matrix (values masked unless asked), pure (node test). Errors carry { code, line, col }.
const JsonlTomlEnv = (() => {
  const MODES = ["auto", "lines", "pretty", "array", "csv", "from-array"];
  const err = (code, msg, at = {}) => Object.assign(new Error(msg), { code, line: at.line || 0, col: at.col || 0 });
  // Offset of the first JSON syntax error: V8 says "Unexpected token '}', …" with no position for some errors.
  function badAt(s) {
    let i = 0;
    const ws = () => { while (i < s.length && " \t\n\r".includes(s[i])) i++; }, fail = () => { throw i; };
    function str() { i++; while (i < s.length && s[i] !== '"') { if (s.charCodeAt(i) < 32) fail(); i += s[i] === "\\" ? 2 : 1; } if (i >= s.length) fail(); i++; }
    function val() {
      ws();
      const c = s[i];
      if (c === "{" || c === "[") {
        const end = c === "{" ? "}" : "]";
        i++; ws();
        if (s[i] === end) { i++; return; }
        for (;;) {
          if (c === "{") { ws(); if (s[i] !== '"') fail(); str(); ws(); if (s[i] !== ":") fail(); i++; }
          val(); ws();
          if (s[i] === ",") { i++; continue; }
          if (s[i] === end) { i++; return; }
          fail();
        }
      }
      if (c === '"') return str();
      const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?|true|false|null)/.exec(s.slice(i, i + 400));
      if (!m) fail();
      i += m[0].length;
    }
    try { val(); ws(); return i < s.length ? i : -1; } catch (p) { return typeof p === "number" ? p : -1; }
  }
  // → 1-based { line, col } of a JSON.parse error (base = lines before this text).
  function jsonErr(e, text, base = 0) {
    const lc = /line (\d+) column (\d+)/.exec(e.message);
    if (lc) return { line: base + +lc[1], col: +lc[2] };
    const at = badAt(text), before = text.slice(0, at < 0 ? text.length : at).split("\n");
    return { line: base + before.length, col: before[before.length - 1].length + 1 };
  }

  // ≥ 2 non-empty lines starting with { / [, and of the first 5 all but one a JSON object / array of its own (a cut sample may end mid-line).
  function isJsonl(text) {
    const ls = String(text).slice(0, 65536).split("\n").map(s => s.trim()).filter(Boolean);
    if (ls.length < 2 || !/^[{[]/.test(ls[0]) || !/^[{[]/.test(ls[1])) return false;
    const head = ls.slice(0, Math.min(5, ls.length - (text.length > 65536 ? 1 : 0)));
    const ok = head.filter(s => { try { const v = JSON.parse(s); return v && typeof v === "object"; } catch { return false; } }).length;
    return ok >= 2 && ok >= head.length - 1;
  }

  function parseLines(text) {
    const out = [];
    text.split("\n").forEach((raw, i) => {
      const s = raw.replace(/\r$/, "");
      if (!s.trim()) return;
      try { out.push({ line: i + 1, raw: s, value: JSON.parse(s) }); } catch (e) { const at = jsonErr(e, s); out.push({ line: i + 1, raw: s, col: at.col, error: e.message }); }
    });
    return out;
  }

  const cleanJsonl = o => ({ mode: MODES.includes(o?.mode) ? o.mode : "auto" });
  function mode(text, o) {
    if (o.mode !== "auto") return o.mode;
    if (/^\s*\[/.test(text)) { try { if (Array.isArray(JSON.parse(text))) return "from-array"; } catch { /* JSONL whose first record is an array */ } }
    return "lines";
  }

  // → { text, mode, n (records), errors: [{ line, col, msg }] }; bad lines stay as they are in "lines" / "pretty", are left out of "array" / "csv".
  function jsonl(text, o, readTable, toCsv) {
    const m = mode(text, o);
    if (m === "from-array") {
      let v;
      try { v = JSON.parse(text); } catch (e) { throw err("json", e.message, jsonErr(e, text)); }
      if (!Array.isArray(v)) throw err("array", "JSON must be an array");
      return { text: v.map(x => JSON.stringify(x)).join("\n") + (v.length ? "\n" : ""), mode: m, n: v.length, errors: [] };
    }
    const ls = parseLines(text), good = ls.filter(l => !l.error), errors = ls.filter(l => l.error).map(l => ({ line: l.line, col: l.col, msg: l.error }));
    if (m === "array") return { text: JSON.stringify(good.map(l => l.value), null, 2) + "\n", mode: m, n: good.length, errors };
    if (m === "csv") {
      const objs = good.filter(l => l.value && typeof l.value === "object" && !Array.isArray(l.value));
      good.filter(l => !objs.includes(l)).forEach(l => errors.push({ line: l.line, col: 1, msg: "not an object" }));
      errors.sort((a, b) => a.line - b.line);
      const t = readTable(JSON.stringify(objs.map(l => l.value)), "JSON");
      return { text: toCsv(t.cols, t.rows), mode: m, n: objs.length, errors };
    }
    const one = l => l.error ? l.raw : m === "pretty" ? JSON.stringify(l.value, null, 2) : JSON.stringify(l.value);
    return { text: ls.map(one).join(m === "pretty" ? "\n\n" : "\n") + (ls.length ? "\n" : ""), mode: m, n: good.length, errors };
  }

  // TOML → JSON (dates as their TOML text) / JSON object → TOML (TOML has no null: the first null path is an error).
  function tomlToJson(text, lib) {
    try { return JSON.stringify(lib.parse(text), null, 2) + "\n"; } catch (e) { throw err("toml", String(e.message).split("\n")[0], { line: e.line, col: e.column }); }
  }
  function nullPath(v, path) {
    if (v === null) return path || "(root)";
    if (typeof v !== "object") return "";
    for (const [k, x] of Object.entries(v)) { const p = nullPath(x, Array.isArray(v) ? path + "[" + k + "]" : path ? path + "." + k : k); if (p) return p; }
    return "";
  }
  function jsonToToml(text, lib) {
    let v;
    try { v = JSON.parse(text); } catch (e) { throw err("json", e.message, jsonErr(e, text)); }
    if (!v || typeof v !== "object" || Array.isArray(v)) throw err("object", "TOML needs an object at the top");
    const p = nullPath(v, "");
    if (p) throw err("null", p);
    try { return lib.stringify(v).replace(/\n?$/, "\n"); } catch (e) { throw err("toml", String(e.message).split("\n")[0]); }
  }

  // KEY=VALUE (also export KEY=, KEY: v), # / ; comments, [sections] skipped; '…' literal, "…" with \n \t \" \\, " #" comment after an unquoted value. The last of a repeated key wins (dotenv).
  function parseEnv(text) {
    const vars = new Map(), dup = [], bad = [];
    String(text).split("\n").forEach((raw, i) => {
      const t = raw.replace(/\r$/, "").trim();
      if (!t || t[0] === "#" || t[0] === ";" || /^\[.*\]$/.test(t)) return;
      const m = /^(?:export\s+)?([A-Za-z_][\w.-]*)\s*[=:]\s?(.*)$/.exec(t);
      if (!m) { bad.push(i + 1); return; }
      let v = m[2].trim(), q;
      if (v[0] === '"' && (q = /^"((?:[^"\\]|\\.)*)"/.exec(v))) v = q[1].replace(/\\(.)/g, (x, c) => c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "\r" : c);
      else if (v[0] === "'" && (q = /^'([^']*)'/.exec(v))) v = q[1];
      else v = v.replace(/\s+#.*$/, "");
      if (vars.has(m[1])) dup.push({ key: m[1], line: i + 1 });
      vars.set(m[1], { value: v, line: i + 1 });
    });
    return { vars, dup, bad };
  }

  // files: [{ name, text }] → keys in first-seen order, each cell { value, line } | null, group = index of the distinct value in that row (same group = same value).
  function envMatrix(files) {
    const parsed = files.map(f => parseEnv(f.text)), order = [], seen = new Set(), st = { same: 0, diff: 0, missing: 0 };
    parsed.forEach(p => { for (const k of p.vars.keys()) if (!seen.has(k)) { seen.add(k); order.push(k); } });
    const keys = order.map(key => {
      const cells = parsed.map(p => p.vars.get(key) || null), vals = [];
      const group = cells.map(c => { if (!c) return -1; let g = vals.indexOf(c.value); if (g < 0) { g = vals.length; vals.push(c.value); } return g; });
      const status = cells.some(c => !c) ? "missing" : vals.length > 1 ? "diff" : "same";
      st[status]++;
      return { key, cells, group, distinct: vals.length, status };
    });
    return { files: files.map(f => f.name), keys, stats: st, dup: parsed.flatMap((p, i) => p.dup.map(d => ({ file: files[i].name, ...d }))), bad: parsed.flatMap((p, i) => p.bad.map(line => ({ file: files[i].name, line }))) };
  }

  const letter = g => g < 26 ? String.fromCharCode(65 + g) : "#" + (g + 1);
  const mdCell = s => String(s).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "\\n");
  // Markdown table; masked: "••••" (+ a letter when the row has 2+ distinct values), never the value. L = { key, status, absent (cell), empty, same, diff, missing (status) }.
  function envMarkdown(m, reveal, L, only = "all") {
    const rows = m.keys.filter(k => only === "all" || k.status !== "same");
    const cell = (k, i) => { const c = k.cells[i]; if (!c) return L.absent; if (reveal) return c.value === "" ? L.empty : "`" + mdCell(c.value).replace(/`/g, "'") + "`"; return c.value === "" ? L.empty : "••••" + (k.distinct > 1 ? " " + letter(k.group[i]) : ""); };
    const head = "| " + [L.key, ...m.files.map(mdCell), L.status].join(" | ") + " |\n|" + " --- |".repeat(m.files.length + 2) + "\n";
    return head + rows.map(k => "| " + [mdCell(k.key), ...m.files.map((f, i) => cell(k, i)), L[k.status]].join(" | ") + " |").join("\n") + (rows.length ? "\n" : "");
  }

  // Same files with every value replaced by <value-N> (equal values ⇒ equal labels across files): a link keeps the comparison, never a value. Comments are dropped.
  function maskEnvTexts(files) {
    const ids = new Map();
    return files.map(f => {
      const lines = [];
      for (const [k, c] of parseEnv(f.text).vars) {
        if (c.value !== "" && !ids.has(c.value)) ids.set(c.value, "<value-" + (ids.size + 1) + ">");
        lines.push(k + "=" + (c.value === "" ? "" : ids.get(c.value)));
      }
      return { name: f.name, text: lines.join("\n") + (lines.length ? "\n" : "") };
    });
  }
  // .env, .env.local, prod.env, config.properties style tabs.
  const isEnvName = name => /(^|[\\/])\.env(\.[\w-]+)*$|\.env$/i.test(String(name || "").replace(/\s*⇢.*$/, ""));

  return { MODES, isJsonl, parseLines, cleanJsonl, mode, jsonl, tomlToJson, jsonToToml, parseEnv, envMatrix, envMarkdown, maskEnvTexts, isEnvName, letter };
})();
