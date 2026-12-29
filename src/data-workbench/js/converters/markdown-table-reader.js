// GFM Markdown table reader: handles |---| alignments, escaped \|, <br> → newline, missing outer pipes, takes first table + note.
const MarkdownTableReader = (() => {
  const SEP_ROW = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?\s*$|^\s*\|\s*:?-+:?\s*\|\s*$/;

  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|") && !isEscaped(s, s.length - 1)) s = s.slice(0, -1);
    const cells = [];
    let cur = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
      if (c === "|") { cells.push(cur); cur = ""; continue; }
      cur += c;
    }
    cells.push(cur);
    return cells.map(x => x.trim().replace(/<br\s*\/?>/gi, "\n"));
  }

  function isEscaped(s, idx) {
    let n = 0;
    for (let i = idx - 1; i >= 0 && s[i] === "\\"; i--) n++;
    return (n & 1) === 1;
  }

  function looksTable(text) {
    const lines = TextUtil.stripBom(text).split(/\r?\n/);
    for (let i = 0; i < lines.length - 1; i++) {
      if (lines[i].includes("|") && SEP_ROW.test(lines[i + 1])) return true;
    }
    return false;
  }

  function findTables(lines) {
    const tables = [];
    for (let i = 0; i < lines.length - 1; i++) {
      if (!lines[i].includes("|") || !SEP_ROW.test(lines[i + 1])) continue;
      const head = splitRow(lines[i]);
      const body = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && lines[j].includes("|") && !SEP_ROW.test(lines[j])) {
        body.push(splitRow(lines[j]));
        j++;
      }
      tables.push([head, ...body]);
      i = j - 1;
    }
    return tables;
  }

  function parse(text, { infer = true, numStyle = "json" } = {}) {
    const lines = TextUtil.stripBom(text).split(/\r?\n/);
    const tables = findTables(lines);
    if (!tables.length) throw new Error(T("Không tìm thấy bảng Markdown hợp lệ (cần hàng phân cách |---|)."));
    const notes = [];
    if (tables.length > 1) notes.push(T("Tìm thấy {n} bảng Markdown → chỉ lấy bảng đầu tiên", { n: tables.length }));
    const t = TableShape.fromTable(tables[0], { header: true, infer, unflatten: false, numStyle });
    notes.push(...t.notes);
    return { value: t.value, fixes: [], notes };
  }

  return { looksTable, parse };
})();
