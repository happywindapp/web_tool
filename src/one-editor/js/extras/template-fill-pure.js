// Template + table → text: {{column|filter|filter:arg}}, {{#}}, {{@today}}, {{header}}…{{/header}}, {{footer}}…{{/footer}}, \{{ = a plain "{{". Only text is replaced: no loops, no eval. Pure.
const TemplateFill = (() => {
  const MAX_ROWS = 50000, MAX_BYTES = 50 * 1024 * 1024, MAX_ISSUES = 100;
  // A cell is null, text, or { raw: "12.50" } — a JSON number / boolean as written in the file.
  const str = v => v == null ? "" : typeof v === "object" ? v.raw : v;
  const isNum = v => v && typeof v === "object" && /^-?[\d.]/.test(v.raw);
  const quote = v => "'" + str(v).replace(/'/g, "''") + "'";
  const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const FILTERS = {
    sql: v => v == null ? "NULL" : isNum(v) ? v.raw : quote(v),
    sqln: v => v == null ? "NULL" : isNum(v) ? v.raw : "N" + quote(v),
    json: v => v == null ? "null" : typeof v === "object" ? v.raw : JSON.stringify(v),
    csv: v => { const s = str(v); return /[",\r\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; },
    html: v => str(v).replace(/[&<>"']/g, c => HTML[c]),
    upper: v => v == null ? v : str(v).toUpperCase(), lower: v => v == null ? v : str(v).toLowerCase(), trim: v => v == null ? v : str(v).trim(),
    default: (v, arg) => v == null || str(v) === "" ? arg : v,
  };

  const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[\s_-]+/g, "");
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
  }
  // The closest known name, "" when nothing is near.
  function nearest(name, list) {
    const n = fold(name.slice(0, 100));
    let best = "", top = Infinity;
    for (const c of list) { const f = fold(c.slice(0, 100)), d = f === n ? 0 : f.startsWith(n) && n.length > 2 ? 1 : distance(n, f); if (d < top) { top = d; best = c; } }
    return top <= Math.max(1, Math.floor(n.length / 3)) ? best : "";
  }

  const lineCol = (text, at) => { const before = text.slice(0, at); return { line: before.split("\n").length, col: at - before.lastIndexOf("\n") }; };

  // The first {{name}}…{{/name}} block, cut out with the line break after each of its tags.
  function block(text, name) {
    const open = "{{" + name + "}}", close = "{{/" + name + "}}";
    let a = text.indexOf(open);
    while (a > 0 && text[a - 1] === "\\") a = text.indexOf(open, a + 1);
    const b = a < 0 ? -1 : text.indexOf(close, a);
    if (b < 0) return null;
    const eat = i => text.startsWith("\r\n", i) ? i + 2 : text[i] === "\n" ? i + 1 : i;
    return { from: a, bodyFrom: eat(a + open.length), bodyTo: b, to: eat(b + close.length) };
  }

  // (text, cols, { sql: warn about {{x}} without sql / sqln }) → { head, row, foot: [part], errors, warnings: [{ line, col, … }], used: [column index] }. A part is text, or { c: index | "#" | "@today", f: [[filter, arg]] }.
  function compile(text, cols, o = {}) {
    const errors = [], warnings = [], used = new Set(), index = new Map(cols.map((c, i) => [c, i])), lower = new Map(cols.map((c, i) => [c.trim().toLowerCase(), i]));
    const issue = (list, at, x) => { if (list.length < MAX_ISSUES) list.push({ ...lineCol(text, at), ...x }); };

    function parts(from, to, once) {
      const out = [];
      let buf = "", i = from;
      while (i < to) {
        const k = text.indexOf("{{", i);
        if (k < 0 || k >= to) { buf += text.slice(i, to); break; }
        if (k > i && text[k - 1] === "\\") { buf += text.slice(i, k - 1) + "{{"; i = k + 2; continue; }
        buf += text.slice(i, k);
        const e = text.indexOf("}}", k + 2), body = e < 0 ? "" : text.slice(k + 2, e);
        if (e < 0 || e > to || body.includes("\n")) { issue(errors, k, { code: "open" }); buf += "{{"; i = k + 2; continue; }
        i = e + 2;
        const [name, ...rest] = body.split("|"), key = name.trim(), f = [];
        for (const r of rest) {
          const c = r.indexOf(":"), fn = (c < 0 ? r : r.slice(0, c)).trim();
          if (!Object.hasOwn(FILTERS, fn)) issue(errors, k, { code: "filter", name: fn, near: nearest(fn, Object.keys(FILTERS)) });
          else f.push([fn, c < 0 ? "" : r.slice(c + 1)]);
        }
        let ref = key === "#" || key === "@today" ? key : index.get(key) ?? lower.get(key.toLowerCase());
        if (ref === undefined) { issue(errors, k, { code: /^\/?(?:header|footer)$/.test(key) ? "block" : "column", name: key, near: nearest(key, cols) }); continue; }
        if (typeof ref === "number") {
          if (once) { issue(errors, k, { code: "once", name: key }); continue; }
          used.add(ref);
          if (o.sql && !f.some(x => x[0] === "sql" || x[0] === "sqln")) issue(warnings, k, { code: "sql", name: key });
        }
        if (buf) out.push(buf);
        buf = "";
        out.push({ c: ref, f });
      }
      if (buf) out.push(buf);
      return out;
    }

    const h = block(text, "header"), t = block(text, "footer"), cuts = [h, t].filter(Boolean).sort((a, b) => a.from - b.from);
    const head = h ? parts(h.bodyFrom, h.bodyTo, true) : [], foot = t ? parts(t.bodyFrom, t.bodyTo, true) : [], row = [];
    let at = 0;
    for (const c of [...cuts, { from: text.length, to: text.length }]) { row.push(...parts(at, Math.max(at, c.from), false)); at = Math.max(at, c.to); }
    // The line break that ends the template file is not part of a row.
    if (typeof row.at(-1) === "string") { row.push(row.pop().replace(/\r?\n$/, "")); if (!row.at(-1)) row.pop(); }
    return { head, row, foot, errors, warnings, used: [...used] };
  }

  const cell = (p, row, n, today) => { let v = p.c === "#" ? { raw: String(n) } : p.c === "@today" ? today : row[p.c] ?? null; for (const [f, arg] of p.f) v = FILTERS[f](v, arg); return str(v); };
  const render = (list, row, n, today) => { let s = ""; for (const p of list) s += typeof p === "string" ? p : cell(p, row, n, today); return s; };
  const bytes = s => { let n = s.length; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 127) n += c > 2047 && (c < 0xd800 || c > 0xdfff) ? 2 : 1; } return n; };
  const todayIso = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const fail = code => Object.assign(new Error(code), { code });

  // Rows with an empty cell in a used column → [{ col: index, n }].
  function empties(tpl, rows) {
    return tpl.used.map(col => { let n = 0; for (const r of rows) if (r[col] == null || str(r[col]) === "") n++; return { col, n }; }).filter(x => x.n);
  }

  // One text: header, the rows joined by sep, footer; in header / footer {{#}} is the number of rows. Throws code "rows" / "bytes" past the limits.
  function fill(tpl, rows, o = {}) {
    if (rows.length > MAX_ROWS) throw fail("rows");
    const today = o.today || todayIso(), sep = o.sep ?? "\n", out = [];
    let size = 0;
    rows.forEach((r, i) => { const s = render(tpl.row, r, (o.first || 0) + i + 1, today); size += bytes(s) + sep.length; if (size > (o.maxBytes || MAX_BYTES)) throw fail("bytes"); out.push(s); });
    const line = s => s && !s.endsWith("\n") ? s + "\n" : s, total = o.total ?? rows.length, head = line(render(tpl.head, [], total, today)), foot = render(tpl.foot, [], total, today), body = out.join(sep);
    return head + (foot ? line(body) + foot : body);
  }

  // A file name from a cell: characters Windows forbids become "_", reserved names get one in front, at most 120 characters (the extension stays).
  function safeName(s, n) {
    let x = s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
    const ext = /\.[A-Za-z0-9]{1,8}$/.exec(x)?.[0] || "", stem = x.slice(0, x.length - ext.length);
    x = [...(stem || "row-" + n)].slice(0, 120 - ext.length).join("") + ext;
    return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(x) ? "_" + x : x;
  }

  // Names given one by one; a repeated one (letter case does not count) gets " (2)".
  function namer() {
    const seen = new Set(), next = new Map();
    return base => {
      const dot = base.lastIndexOf("."), at = dot > 0 ? dot : base.length, key = base.toLowerCase();
      let name = base, k = next.get(key) || 2;
      while (seen.has(name.toLowerCase())) name = base.slice(0, at) + " (" + k++ + ")" + base.slice(at);
      next.set(key, k);
      seen.add(name.toLowerCase());
      return name;
    };
  }

  // One file per row (each with header and footer) → [{ name, text }]; a repeated name gets " (2)".
  function files(tpl, nameTpl, rows, o = {}) {
    if (rows.length > MAX_ROWS) throw fail("rows");
    const today = o.today || todayIso(), unique = namer();
    let size = 0;
    return rows.map((r, i) => {
      const name = unique(safeName(render(nameTpl.row, r, i + 1, today), i + 1));
      const text = fill(tpl, [r], { today, sep: "", first: i });
      size += bytes(text);
      if (size > MAX_BYTES) throw fail("bytes");
      return { name, text: text.endsWith("\n") ? text : text + "\n" };
    });
  }

  // Tables past the limits: the same texts in parts of at most maxRows rows and maxBytes bytes, in order; {{#}} keeps counting, in a part's header / footer it is the rows of that part. A row that alone passes maxBytes is left out and reported.
  // → yields { text, first, rows, bad: [row number] }.
  function* batches(tpl, rows, o = {}) {
    const maxRows = o.maxRows || MAX_ROWS, maxBytes = o.maxBytes || MAX_BYTES, today = o.today || todayIso(), sep = o.sep ?? "\n", line = s => s && !s.endsWith("\n") ? s + "\n" : s, sepB = bytes(sep);
    const ends = n => [line(render(tpl.head, [], n, today)), render(tpl.foot, [], n, today)], room = maxBytes - ends(rows.length).reduce((s, x) => s + bytes(x), 0) - 2;
    let out = [], size = 0, first = 1, bad = [];
    const part = () => { const [head, foot] = ends(out.length), body = out.join(sep), p = { text: head + (foot ? line(body) + foot : body), first, rows: out.length, bad }; out = []; size = 0; bad = []; return p; };
    for (let i = 0; i < rows.length; i++) {
      const s = render(tpl.row, rows[i], i + 1, today), n = bytes(s) + sepB;
      if (n > room) { bad.push(i + 1); continue; }
      if (out.length >= maxRows || size + n > room) yield part();
      if (!out.length) first = i + 1;
      out.push(s);
      size += n;
    }
    if (out.length || bad.length) yield part();
  }

  // One file per row in parts with the same limits; a name taken in an earlier part gets " (2)" too. → yields { files: [{ name, text }], bad }.
  function* fileBatches(tpl, nameTpl, rows, o = {}) {
    const maxRows = o.maxRows || MAX_ROWS, maxBytes = o.maxBytes || MAX_BYTES, today = o.today || todayIso(), name = namer();
    let out = [], size = 0, bad = [];
    for (let i = 0; i < rows.length; i++) {
      const t = fill(tpl, [rows[i]], { today, sep: "", first: i, maxBytes: Infinity }), text = t.endsWith("\n") ? t : t + "\n", n = bytes(text);
      if (n > maxBytes) { bad.push(i + 1); continue; }
      if (out.length >= maxRows || size + n > maxBytes) { yield { files: out, bad }; out = []; size = 0; bad = []; }
      out.push({ name: name(safeName(render(nameTpl.row, rows[i], i + 1, today), i + 1)), text });
      size += n;
    }
    if (out.length || bad.length) yield { files: out, bad };
  }

  return { compile, fill, files, batches, fileBatches, empties, safeName, nearest, todayIso, FILTERS: Object.keys(FILTERS), MAX_ROWS, MAX_BYTES };
})();
