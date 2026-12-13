// Logic thuần cho Game #11 (Ô ma trận): chọn ma trận, che ô và kiểm tra thẻ/hàng/cột.
const GameMatrixGridLogic = (() => {
  const MAX_HIDDEN = 12, LARGE_THRESHOLD = 16;
  const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

  function selectMatrices(data, topic) {
    const all = (data?.diagram?.matrices || []).filter(m =>
      m && Array.isArray(m.cols) && m.cols.length > 0 && Array.isArray(m.rows) && m.rows.length > 0
    );
    const q = norm(topic);
    if (!q) return all;
    const filtered = all.filter(m => norm(m.topic).includes(q) || norm(m.label).includes(q));
    return filtered.length ? filtered : all;
  }

  function buildRound(matrix, rng) {
    const coords = [];
    const rows = matrix.rows || [];
    const cols = matrix.cols || [];
    for (let r = 0; r < rows.length; r++) {
      const cells = rows[r].cells || [];
      for (let c = 0; c < cols.length; c++) {
        const cell = cells[c];
        if (cell && cell.t != null && String(cell.t).trim() !== "") {
          coords.push({ key: r + ":" + c, r, c, t: String(cell.t), q: Array.isArray(cell.q) ? cell.q.filter(Boolean) : [] });
        }
      }
    }
    const hideCount = coords.length >= LARGE_THRESHOLD ? Math.min(MAX_HIDDEN, coords.length) : coords.length;
    const hiddenList = rng.shuffle(coords).slice(0, hideCount);
    const hiddenSet = new Set(hiddenList.map(x => x.key));
    const cellsByKey = new Map(coords.map(x => [x.key, { ...x, hidden: hiddenSet.has(x.key) }]));
    const cards = rng.shuffle(hiddenList.map((x, i) => ({ id: "mc-" + (i + 1), text: x.t, origKey: x.key })));
    return { matrix, rowsCount: rows.length, colsCount: cols.length, hiddenKeys: hiddenSet, cellsByKey, cards };
  }

  function canPlace(round, cardText, cellKey, filledMap) {
    const cell = round.cellsByKey.get(cellKey);
    if (!cell || !cell.hidden || filledMap.has(cellKey)) return false;
    return cell.t === cardText;
  }

  function completedLines(round, filledMap, doneRows, doneCols) {
    const newRows = [], newCols = [];
    for (let r = 0; r < round.rowsCount; r++) {
      if (doneRows.has(r)) continue;
      let total = 0, filled = 0;
      for (let c = 0; c < round.colsCount; c++) {
        const k = r + ":" + c;
        if (round.hiddenKeys.has(k)) { total++; if (filledMap.has(k)) filled++; }
      }
      if (total > 0 && total === filled) { doneRows.add(r); newRows.push(r); }
    }
    for (let c = 0; c < round.colsCount; c++) {
      if (doneCols.has(c)) continue;
      let total = 0, filled = 0;
      for (let r = 0; r < round.rowsCount; r++) {
        const k = r + ":" + c;
        if (round.hiddenKeys.has(k)) { total++; if (filledMap.has(k)) filled++; }
      }
      if (total > 0 && total === filled) { doneCols.add(c); newCols.push(c); }
    }
    return { newRows, newCols };
  }

  function collectRefQuestions(matrix) {
    const seen = new Set(), out = [];
    for (const row of (matrix?.rows || [])) {
      for (const cell of (row?.cells || [])) {
        for (const q of (cell?.q || [])) {
          if (q && !seen.has(q)) { seen.add(q); out.push({ q, label: row.h + " · " + cell.t }); }
        }
      }
    }
    return out;
  }

  return { MAX_HIDDEN, LARGE_THRESHOLD, selectMatrices, buildRound, canPlace, completedLines, collectRefQuestions };
})();
