// Exact-offset CSV / TSV editing: cells, rows and columns are spliced in place so quoting, line endings and untouched rows stay as written.
const CsvSpan = (() => {
  const needsQuote = (v, d) => v.includes(d) || /["\r\n]/.test(v) || /^\s|\s$/.test(v);
  const quote = (v, d, was) => was || needsQuote(v, d) ? `"${v.replace(/"/g, '""')}"` : v;

  // Same state machine as CsvTool.parse, with offsets: rows [{ from, to (before EOL), next (after EOL), cells: [{ from, to, quoted, value }] }].
  function scan(s, d) {
    const rows = [];
    let i = s.charCodeAt(0) === 0xfeff ? 1 : 0, row = { from: i, cells: [] }, cell = { from: i, quoted: false }, field = "", quoted = false;
    const endCell = to => { row.cells.push({ from: cell.from, to, quoted: cell.quoted, value: field }); field = ""; };
    const endRow = (to, next) => {
      endCell(to);
      Object.assign(row, { to, next });
      if (!(row.cells.length === 1 && row.cells[0].value === "")) rows.push(row);
      row = { from: next, cells: [] }; cell = { from: next, quoted: false };
    };
    while (i < s.length) {
      const c = s[i];
      if (quoted) {
        if (c === '"' && s[i + 1] === '"') { field += '"'; i += 2; continue; }
        if (c === '"') quoted = false; else field += c;
        i++; continue;
      }
      if (c === '"' && field === "") { quoted = cell.quoted = true; i++; continue; }
      if (c === d) { endCell(i); cell = { from: i + 1, quoted: false }; i++; continue; }
      if (c === "\r" || c === "\n") { const n = c === "\r" && s[i + 1] === "\n" ? 2 : 1; endRow(i, i + n); i += n; continue; }
      field += c; i++;
    }
    if (field !== "" || row.cells.length) endRow(s.length, s.length);
    return rows;
  }

  const splice = (text, from, to, ins) => text.slice(0, from) + ins + text.slice(to);

  // op as in TableEditPure (row -1 = header); returns new text, null for an invalid op, undefined when offsets can't be trusted (caller re-serializes).
  function apply(text, lang, op) {
    const p = CsvTool.parse(text, lang === "TSV" ? "\t" : undefined), d = p.delimiter, rows = scan(text, d);
    if (rows.length !== p.rows.length || rows.some((r, k) => r.cells.length !== p.rows[k].length || r.cells.some((c, j) => c.value !== p.rows[k][j]))) return undefined;
    if (!rows.length) return undefined;
    const cols = Math.max(1, ...rows.map(r => r.cells.length)), withEol = rows.find(r => r.next > r.to), eol = withEol ? text.slice(withEol.to, withEol.next) : "\n";
    const setCell = (r, c, v) => {
      const row = rows[r];
      if (!row || c < 0 || c >= cols) return null;
      const cell = row.cells[c];
      return cell ? splice(text, cell.from, cell.to, quote(v, d, cell.quoted)) : splice(text, row.to, row.to, d.repeat(c - row.cells.length + 1) + quote(v, d, false));
    };
    if (op.type === "cell") return op.row < 0 ? null : setCell(op.row + 1, op.col, String(op.value ?? ""));
    if (op.type === "header") return setCell(0, op.col, String(op.value ?? ""));
    if (op.type === "addRow") {
      if (cols < 2) return null;
      const after = rows[Number.isInteger(op.row) && op.row >= 0 ? Math.min(op.row + 1, rows.length - 1) : rows.length - 1], blank = d.repeat(cols - 1);
      return after.next > after.to ? splice(text, after.next, after.next, blank + eol) : splice(text, after.to, after.to, eol + blank);
    }
    if (op.type === "delRow") {
      const r = op.row + 1, row = rows[r];
      if (r < 1 || !row) return null;
      return row.next > row.to ? splice(text, row.from, row.next, "") : splice(text, rows[r - 1].to, row.to, "");
    }
    let out = text;
    if (op.type === "addCol") {
      const name = String(op.name || "").trim() || "col" + (cols + 1);
      for (let r = rows.length - 1; r >= 0; r--) out = splice(out, rows[r].to, rows[r].to, d.repeat(cols - rows[r].cells.length + 1) + (r ? "" : quote(name, d, false)));
      return out;
    }
    if (op.type === "delCol") {
      if (cols <= 1 || op.col < 0 || op.col >= cols) return null;
      for (let r = rows.length - 1; r >= 0; r--) {
        const cs = rows[r].cells, c = op.col;
        if (c >= cs.length) continue;
        out = c < cs.length - 1 ? splice(out, cs[c].from, cs[c + 1].from, "") : cs.length > 1 ? splice(out, cs[c - 1].to, cs[c].to, "") : splice(out, cs[c].from, cs[c].to, "");
      }
      return out;
    }
    return null;
  }

  return { scan, apply };
})();
