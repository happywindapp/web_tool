// Full-fidelity edits on CSV / TSV / JSON table sources: works on the real source text (rows / cells beyond QuickTable's display cap are never lost) and splices only what changed (CsvSpan / JsonSpan).
const TableEditPure = (() => {
  const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const S = JsonSpan;

  function keysOf(arr) {
    const keys = new Set();
    for (const o of arr) if (isObj(o)) for (const k in o) if (Object.hasOwn(o, k)) keys.add(k);
    return [...keys];
  }

  function readCsv(srcText, lang) {
    const p = CsvTool.parse(srcText, lang === "TSV" ? "\t" : undefined);
    const width = Math.max(1, p.rows.reduce((w, r) => Math.max(w, r.length), 0));
    const rows = p.rows.map(r => Array.from({ length: width }, (_, i) => r[i] ?? ""));
    return { rows, delim: p.delimiter };
  }

  // Columns / rows as QuickTable shows them (JSON.parse order), each mapped to its node in the span tree.
  function jsonModel(srcText) {
    const root = S.parse(srcText), data = JSON.parse(srcText);
    return { root, data, cols: Array.isArray(data) ? keysOf(data) : [], entries: isObj(data) ? Object.keys(data) : [] };
  }

  // Returns the full uncut string of a cell (rowIdx: -1 = header, >=0 = body row; colIdx: 0-based data column excluding "#").
  function readCell(srcText, lang, shape, rowIdx, colIdx) {
    if (lang !== "JSON") {
      const { rows } = readCsv(srcText, lang);
      const r = rows[rowIdx + 1];
      return r ? (r[colIdx] ?? "") : "";
    }
    const { root, cols, entries } = jsonModel(srcText);
    const show = n => n ? S.display(srcText, n) : "";
    if (shape === "objects" && root.t === "arr") {
      if (rowIdx < 0) return cols[colIdx] ?? "";
      const row = root.items[rowIdx];
      return show(row?.t === "obj" ? S.member(row, cols[colIdx])?.value : colIdx === 0 ? row : null);
    }
    if (shape === "values" && root.t === "arr") return show(root.items[rowIdx]);
    if (shape === "object" && root.t === "obj") {
      const key = entries[rowIdx];
      return key === undefined ? "" : colIdx === 0 ? key : show(S.member(root, key)?.value);
    }
    return show(root);
  }

  function editCsv(srcText, lang, op) {
    const exact = CsvSpan.apply(srcText, lang, op);
    if (exact !== undefined) return exact;
    const { rows, delim } = readCsv(srcText, lang);
    if (!rows.length) rows.push(["col1"]);
    const cols = rows[0].length;
    if (op.type === "cell") {
      const r = op.row + 1;
      if (r < 0 || r >= rows.length || op.col < 0 || op.col >= cols) return null;
      rows[r][op.col] = String(op.value ?? "");
    } else if (op.type === "header") {
      if (op.col < 0 || op.col >= cols) return null;
      rows[0][op.col] = String(op.value ?? "");
    } else if (op.type === "addRow") {
      const at = Number.isInteger(op.row) && op.row >= 0 ? Math.min(op.row + 2, rows.length) : rows.length;
      rows.splice(at, 0, Array(cols).fill(""));
    } else if (op.type === "delRow") {
      const r = op.row + 1;
      if (r < 1 || r >= rows.length) return null;
      rows.splice(r, 1);
    } else if (op.type === "addCol") {
      const name = String(op.name || "").trim() || ("col" + (cols + 1));
      rows[0].push(name);
      for (let i = 1; i < rows.length; i++) rows[i].push("");
    } else if (op.type === "delCol") {
      if (cols <= 1 || op.col < 0 || op.col >= cols) return null;
      for (const r of rows) r.splice(op.col, 1);
    } else return null;
    return CsvTool.stringify(rows, delim) + "\n";
  }

  function editJson(src, shape, op) {
    const { root, cols, entries } = jsonModel(src);
    const setNode = (n, raw) => n ? S.splice(src, n.from, n.to, S.valueText(raw, S.typeOf(n))) : null;
    if (shape === "objects" && root.t === "arr") {
      const rows = root.items;
      if (op.type === "cell") {
        const row = rows[op.row], key = cols[op.col];
        if (!key || row?.t !== "obj") return null;
        const m = S.member(row, key);
        return m ? setNode(m.value, op.value) : S.insertAt(src, row, row.members.length, JSON.stringify(key) + S.colonOf(src, row) + S.valueText(op.value));
      }
      let out = src;
      if (op.type === "header") {
        const oldKey = cols[op.col], newKey = String(op.value ?? "").trim();
        if (!oldKey || !newKey || oldKey === newKey || cols.includes(newKey)) return null;
        for (const row of [...rows].reverse()) {
          if (row.t !== "obj" || S.member(row, newKey)) continue;
          for (const m of [...row.members].reverse()) if (m.key === oldKey) out = S.splice(out, m.kfrom, m.kto, JSON.stringify(newKey));
        }
        return out;
      }
      if (op.type === "addRow") {
        const at = Number.isInteger(op.row) && op.row >= 0 ? Math.min(op.row + 1, rows.length) : rows.length, ref = rows[at - 1] || rows[at];
        const full = ref?.t === "obj" && ref.members.length === cols.length && cols.every(k => S.member(ref, k));
        const blank = full ? S.blankLike(src, ref) : "{" + cols.map(k => JSON.stringify(k) + ': ""').join(", ") + "}";
        return S.insertAt(src, root, at, blank);
      }
      if (op.type === "delRow") return rows[op.row] ? S.removeAt(src, root, op.row) : null;
      if (op.type === "addCol") {
        const name = String(op.name || "").trim() || ("col" + (cols.length + 1));
        for (const row of [...rows].reverse()) if (row.t === "obj" && !S.member(row, name)) out = S.insertAt(out, row, row.members.length, JSON.stringify(name) + S.colonOf(src, row) + '""');
        return out;
      }
      if (op.type === "delCol") {
        const key = cols[op.col];
        if (!key || cols.length <= 1) return null;
        for (const row of [...rows].reverse()) {
          const idx = row.t === "obj" ? row.members.findLastIndex(m => m.key === key) : -1;
          if (idx >= 0) out = S.removeAt(out, row, idx);
        }
        return out;
      }
      return null;
    }
    if (shape === "values" && root.t === "arr") {
      if (op.type === "cell") return setNode(root.items[op.row], op.value);
      if (op.type === "addRow") return S.insertAt(src, root, root.items.length, '""');
      if (op.type === "delRow") return root.items[op.row] ? S.removeAt(src, root, op.row) : null;
      return null;
    }
    if (shape === "object" && root.t === "obj") {
      const key = entries[op.row], m = key === undefined ? null : S.member(root, key);
      if (op.type === "cell" && m) {
        if (op.col === 1) return setNode(m.value, op.value);
        const newKey = String(op.value ?? "").trim();
        return !newKey || newKey === key || S.member(root, newKey) ? null : S.splice(src, m.kfrom, m.kto, JSON.stringify(newKey));
      }
      if (op.type === "addRow") {
        let name = "key", n = 1;
        while (S.member(root, name)) name = "key" + (++n);
        return S.insertAt(src, root, root.members.length, JSON.stringify(name) + S.colonOf(src, root) + '""');
      }
      if (op.type === "delRow" && m) return S.removeAt(src, root, root.members.lastIndexOf(m));
      return null;
    }
    if (shape === "value" && op.type === "cell") return setNode(root, op.value);
    return null;
  }

  function apply(srcText, lang, shape, op) {
    return lang === "JSON" ? editJson(srcText, shape, op) : editCsv(srcText, lang, op);
  }

  return { readCell, apply };
})();
