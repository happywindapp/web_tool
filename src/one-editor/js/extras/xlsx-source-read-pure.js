// What goes into a workbook, pure (node test + worker): CSV / TSV / JSON / JSONL text → { name, cols, rows, typed }. JSON values keep their own type (typed), CSV text is read by the cell rules of XlsxWrite.
function xlsxSourceFactory(P) {
  const fail = code => Object.assign(new Error(code), { code });

  // A broken line of a .jsonl file is named; line 0 = the message of a whole .json file.
  const parse = (s, line) => { try { return JSON.parse(s); } catch (e) { throw fail("syntax:" + line + ":" + e.message); } };

  // JSON.parse rounds numbers past 15 digits: those tokens are quoted first, so they reach the sheet as text.
  function quoteLong(text) {
    if (!/[\d.]{16}/.test(text)) return text;
    const re = /"|-?\d[\d.eE+-]*/g;
    let out = "", from = 0, m;
    while ((m = re.exec(text))) {
      if (m[0] === '"') {
        let i = m.index + 1;
        for (;; i++) {
          i = text.indexOf('"', i);
          if (i < 0) return text;
          let b = i;
          while (text[b - 1] === "\\") b--;
          if ((i - b) % 2 === 0) break;
        }
        re.lastIndex = i + 1;
      } else if (m[0].replace(/[eE].*$/, "").replace(/\D/g, "").length > 15 && String(Number(m[0])) !== m[0]) {
        out += text.slice(from, m.index) + '"' + m[0] + '"';
        from = re.lastIndex;
      }
    }
    return out + text.slice(from);
  }

  function objects(list, first = []) {
    const cols = [...first], at = new Map(cols.map((c, i) => [c, i]));
    const rows = list.map(o => {
      if (!o || typeof o !== "object" || Array.isArray(o)) throw fail("json");
      const r = [];
      for (const k of Object.keys(o)) { if (!at.has(k)) { at.set(k, cols.length); cols.push(k); } r[at.get(k)] = o[k]; }
      return r;
    });
    return { cols, rows };
  }

  // FIX Parser writes ="007" and a ' before = + - @ for Excel's CSV reader; a workbook needs neither.
  const unguard = v => { const m = /^="([^"]*)"$/.exec(v); return m ? m[1] : /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v; };

  // d: { name, text, lang: CSV | TSV | JSON | JSONL | TABLE ({cols, rows} as JSON), cols?, typed?, unguard? } → a sheet; open = line of a quote that never closes.
  function read(d) {
    const t = d.text.charCodeAt(0) === 0xfeff ? d.text.slice(1) : d.text, sheet = x => ({ name: d.name, typed: d.typed !== false, ...x });
    if (d.lang === "TABLE") return sheet(JSON.parse(t));
    if (d.lang === "JSONL") return sheet(objects(quoteLong(t).split("\n").flatMap((l, i) => l.trim() ? [parse(l, i + 1)] : []), d.cols));
    if (d.lang === "JSON") { const list = parse(quoteLong(t), 0); if (!Array.isArray(list)) throw fail("json"); return sheet(objects(list)); }
    const all = P.parseCsv(t, d.unguard ? "," : P.sniff(t, d.lang)), rows = all.slice(1).filter(r => r.length > 1 || r[0] !== "");
    let n = all[0]?.length || 0;
    for (const r of rows) for (let i = r.length; i > n; i--) if (r[i - 1] !== "") { n = i; break; }
    const cols = Array.from({ length: n }, (_, i) => (all[0][i] ?? "").trim() || "col" + (i + 1));
    return { name: d.name, typed: false, cols, rows: d.unguard ? rows.map(r => r.map(unguard)) : rows, open: all.open || 0 };
  }

  return { read, quoteLong };
}
