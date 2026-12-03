// Pure GFM Markdown table manipulation (add/move/duplicate/delete rows & cols, align, sort, transpose, CSV/TSV export, Tab/Shift+Tab cell navigation).
const MdTableOps = (() => {
  const splitCells = line => {
    const trimmed = line.trim();
    if (!trimmed.includes("|")) return null;
    const inner = trimmed.replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
    return inner.split(/(?<!\\)\|/).map(c => c.trim());
  };
  const isSepLine = line => {
    if (!line || !/^[ \t|:-]+$/.test(line) || !line.includes("-")) return false;
    const cs = splitCells(line);
    return !!cs && cs.length > 0 && cs.every(c => /^:?-+:?$/.test(c));
  };
  const parseAlign = c => c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : "";
  const isTableRow = line => !!line && line.trim().includes("|") && !/^\s*```/.test(line);

  // Computes the 0-based column index of character offset `colOffset` inside a Markdown table line.
  function colAtOffset(line, colOffset, maxCols) {
    let idx = 0, seenFirstPipe = false;
    const lead = line.match(/^\s*/)[0].length;
    for (let i = lead; i < Math.min(colOffset, line.length); i++) {
      if (line[i] === "|" && line[i - 1] !== "\\") {
        if (!seenFirstPipe && i === lead) { seenFirstPipe = true; continue; }
        idx++;
      }
    }
    return Math.max(0, Math.min(idx, Math.max(0, maxCols - 1)));
  }

  function locate(doc, pos) {
    const text = String(doc || ""), lines = text.split("\n");
    const offsets = [];
    let off = 0;
    for (const l of lines) { offsets.push(off); off += l.length + 1; }
    let curLine = 0;
    for (let i = 0; i < lines.length; i++) {
      if (pos <= offsets[i] + lines[i].length) { curLine = i; break; }
      curLine = i;
    }
    if (!isTableRow(lines[curLine])) return null;
    let first = curLine, last = curLine;
    while (first > 0 && isTableRow(lines[first - 1])) first--;
    while (last + 1 < lines.length && isTableRow(lines[last + 1])) last++;
    if (last - first < 1 || !isSepLine(lines[first + 1])) return null;

    const aligns = splitCells(lines[first + 1]).map(parseAlign);
    const cols = aligns.length;
    const normRow = cs => Array.from({ length: cols }, (_, i) => (cs && cs[i] != null ? cs[i] : ""));
    const header = normRow(splitCells(lines[first]));
    const body = [];
    for (let i = first + 2; i <= last; i++) body.push(normRow(splitCells(lines[i])));
    const rows = [header, ...body];
    const relLine = curLine - first;
    // rowIdx: 0 = header, -1 = separator, 1..N = body rows
    const rowIdx = relLine === 0 ? 0 : relLine === 1 ? -1 : relLine - 1;
    const colIdx = colAtOffset(lines[curLine], pos - offsets[curLine], cols);
    const start = offsets[first], end = offsets[last] + lines[last].length;
    return { start, end, rows, aligns, rowIdx, colIdx, cols };
  }

  function formatTable(rows, aligns) {
    const cols = Math.max(1, aligns.length, ...rows.map(r => r.length));
    const normA = Array.from({ length: cols }, (_, i) => aligns[i] || "");
    const normR = rows.map(r => Array.from({ length: cols }, (_, i) => String(r[i] ?? "").trim()));
    const widths = Array.from({ length: cols }, (_, c) => Math.max(3, ...normR.map(r => r[c].length)));
    const fmtRow = r => "| " + r.map((cell, c) => cell.padEnd(widths[c], " ")).join(" | ") + " |";
    const sep = "| " + widths.map((w, c) => {
      const a = normA[c];
      if (a === "center") return ":" + "-".repeat(Math.max(1, w - 2)) + ":";
      if (a === "right") return "-".repeat(Math.max(2, w - 1)) + ":";
      if (a === "left") return ":" + "-".repeat(Math.max(2, w - 1));
      return "-".repeat(w);
    }).join(" | ") + " |";
    return { text: [fmtRow(normR[0]), sep, ...normR.slice(1).map(fmtRow)].join("\n"), widths, normR };
  }

  // Finds [selFrom, selTo] for a specific (rowIdx: 0=header, 1..=body; colIdx) in formatted table text.
  function cellSelection(formattedText, startOffset, rowIdx, colIdx) {
    const lines = formattedText.split("\n");
    const targetLineIdx = rowIdx === 0 ? 0 : Math.min(lines.length - 1, Math.max(0, rowIdx + 1));
    let lineOff = startOffset;
    for (let i = 0; i < targetLineIdx; i++) lineOff += lines[i].length + 1;
    const line = lines[targetLineIdx];
    let seen = -1, cellStart = 0, cellEnd = line.length;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === "|" && line[i - 1] !== "\\") {
        if (seen === colIdx) { cellEnd = i; break; }
        seen++;
        if (seen === colIdx) cellStart = i + 1;
      }
    }
    const raw = line.slice(cellStart, cellEnd), trimmed = raw.trim();
    if (!trimmed) {
      const mid = lineOff + cellStart + (raw.startsWith(" ") ? 1 : 0);
      return { selFrom: mid, selTo: mid };
    }
    const lead = raw.indexOf(trimmed);
    return { selFrom: lineOff + cellStart + lead, selTo: lineOff + cellStart + lead + trimmed.length };
  }

  const numVal = s => {
    const clean = String(s || "").trim().replace(/^[$€£¥₫+\s]+|[%\s]+$/g, "").replace(/,/g, "");
    return clean !== "" && /^-?\d+(?:\.\d+)?$/.test(clean) ? Number(clean) : NaN;
  };
  const compareCells = (a, b) => {
    const na = numVal(a), nb = numVal(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
  };

  function edit(doc, pos, action, arg) {
    const t = locate(doc, pos);
    if (!t) return null;
    let rows = t.rows.map(r => [...r]), aligns = [...t.aligns];
    let targetRow = Math.max(0, t.rowIdx), targetCol = t.colIdx;
    const emptyRow = () => Array(aligns.length).fill("");

    if (action === "addRowAbove") {
      const at = t.rowIdx <= 0 ? 1 : t.rowIdx;
      rows.splice(at, 0, emptyRow());
      targetRow = at;
    } else if (action === "addRowBelow") {
      const at = t.rowIdx <= 0 ? 1 : t.rowIdx + 1;
      rows.splice(at, 0, emptyRow());
      targetRow = at;
    } else if (action === "dupRow") {
      const at = t.rowIdx <= 0 ? 1 : t.rowIdx + 1;
      rows.splice(at, 0, t.rowIdx <= 0 ? emptyRow() : [...rows[t.rowIdx]]);
      targetRow = at;
    } else if (action === "moveRowUp") {
      if (t.rowIdx <= 1) return null;
      [rows[t.rowIdx - 1], rows[t.rowIdx]] = [rows[t.rowIdx], rows[t.rowIdx - 1]];
      targetRow = t.rowIdx - 1;
    } else if (action === "moveRowDown") {
      if (t.rowIdx < 1 || t.rowIdx >= rows.length - 1) return null;
      [rows[t.rowIdx + 1], rows[t.rowIdx]] = [rows[t.rowIdx], rows[t.rowIdx + 1]];
      targetRow = t.rowIdx + 1;
    } else if (action === "delRow") {
      if (t.rowIdx < 1 || rows.length <= 1) return null;
      rows.splice(t.rowIdx, 1);
      targetRow = Math.min(t.rowIdx, rows.length - 1);
    } else if (action === "addColLeft" || action === "addColRight") {
      const at = action === "addColLeft" ? t.colIdx : t.colIdx + 1;
      aligns.splice(at, 0, "");
      rows.forEach((r, ri) => r.splice(at, 0, ri === 0 ? `Column ${at + 1}` : ""));
      targetCol = at;
    } else if (action === "moveColLeft") {
      if (t.colIdx <= 0) return null;
      const c = t.colIdx;
      [aligns[c - 1], aligns[c]] = [aligns[c], aligns[c - 1]];
      rows.forEach(r => { [r[c - 1], r[c]] = [r[c], r[c - 1]]; });
      targetCol = c - 1;
    } else if (action === "moveColRight") {
      if (t.colIdx >= aligns.length - 1) return null;
      const c = t.colIdx;
      [aligns[c + 1], aligns[c]] = [aligns[c], aligns[c + 1]];
      rows.forEach(r => { [r[c + 1], r[c]] = [r[c], r[c + 1]]; });
      targetCol = c + 1;
    } else if (action === "delCol") {
      if (aligns.length <= 1) return null;
      aligns.splice(t.colIdx, 1);
      rows.forEach(r => r.splice(t.colIdx, 1));
      targetCol = Math.min(t.colIdx, aligns.length - 1);
    } else if (action === "alignCol") {
      aligns[t.colIdx] = ["left", "center", "right"].includes(arg) ? arg : "";
    } else if (action === "sortCol") {
      if (rows.length <= 2) return null;
      const dir = arg === "desc" ? -1 : 1, c = t.colIdx;
      const body = rows.slice(1).sort((a, b) => dir * compareCells(a[c], b[c]));
      rows = [rows[0], ...body];
    } else if (action === "transpose") {
      const nr = rows.length, nc = aligns.length;
      rows = Array.from({ length: nc }, (_, c) => Array.from({ length: nr }, (_, r) => rows[r][c] ?? ""));
      aligns = Array(nr).fill("");
      targetRow = Math.min(t.colIdx, rows.length - 1);
      targetCol = Math.min(Math.max(0, t.rowIdx), aligns.length - 1);
    } else return null;

    const { text: insert } = formatTable(rows, aligns);
    const sel = cellSelection(insert, t.start, targetRow, targetCol);
    return { from: t.start, to: t.end, insert, ...sel };
  }

  function toDelimited(doc, pos, sep = ",") {
    const t = locate(doc, pos);
    if (!t) return null;
    const esc = v => {
      const s = String(v ?? "").replace(/\\\|/g, "|");
      return sep === "\t" ? s.replace(/[\t\r\n]+/g, " ") : /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return t.rows.map(r => r.map(esc).join(sep)).join("\n");
  }

  function tabNav(doc, pos, shift = false) {
    const t = locate(doc, pos);
    if (!t) return null;
    let rows = t.rows.map(r => [...r]), row = t.rowIdx < 0 ? 1 : t.rowIdx, col = t.colIdx;
    if (shift) {
      if (col > 0) col--;
      else if (row > 0) { row--; col = t.cols - 1; }
    } else {
      if (t.rowIdx < 0) { row = 1; col = 0; if (rows.length < 2) rows.push(Array(t.cols).fill("")); }
      else if (col + 1 < t.cols) col++;
      else {
        row++; col = 0;
        if (row >= rows.length) rows.push(Array(t.cols).fill(""));
      }
    }
    const { text: insert } = formatTable(rows, t.aligns);
    const sel = cellSelection(insert, t.start, row, col);
    return { from: t.start, to: t.end, insert, ...sel };
  }

  return { locate, formatTable, edit, toDelimited, tabNav };
})();
