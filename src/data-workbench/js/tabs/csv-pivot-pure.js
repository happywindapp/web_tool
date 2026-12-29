// Pure multi-column group-by / pivot aggregator using NumStyle (phase 05) with exact BigInt decimal math.
// Totals (row, column, grand) always recompute avg from raw values, never avg-of-avg.
const CsvPivot = (() => {
  const OPS = ["sum", "count", "countd", "avg", "min", "max"];
  const NUM_OPS = new Set(["sum", "avg", "min", "max"]);
  const MAX_COL_KEYS = 200;
  const SEP = "\u0001";

  const pow10 = k => 10n ** BigInt(k);
  function addDec(acc, d) {
    if (d.s === acc.s) { acc.n += d.n; return; }
    if (d.s > acc.s) { acc.n = acc.n * pow10(d.s - acc.s) + d.n; acc.s = d.s; }
    else acc.n += d.n * pow10(acc.s - d.s);
  }
  function avgDec(sum, count) {
    if (!count) return null;
    const scale = Math.max(sum.s, 6);
    const num = sum.n * pow10(scale - sum.s);
    const c = BigInt(count), q = num / c, rem = num % c;
    const absRem = rem < 0n ? -rem : rem;
    const rounded = absRem * 2n >= c ? (num < 0n ? q - 1n : q + 1n) : q;
    return { n: rounded, s: scale };
  }
  function newAcc(trackDistinct) {
    return { count: 0, distinct: trackDistinct ? new Set() : null, numCount: 0, sum: { n: 0n, s: 0 }, min: null, max: null };
  }
  function pushAcc(acc, raw, dec, isEmpty) {
    if (!isEmpty) {
      acc.count++;
      if (acc.distinct) acc.distinct.add(raw);
    }
    if (dec) {
      acc.numCount++;
      addDec(acc.sum, dec);
      if (!acc.min || NumStyle.compareDec(dec, acc.min) < 0) acc.min = dec;
      if (!acc.max || NumStyle.compareDec(dec, acc.max) > 0) acc.max = dec;
    }
  }
  function readAcc(acc, op) {
    if (!acc) return "";
    if (op === "count") return String(acc.count);
    if (op === "countd") return String(acc.distinct ? acc.distinct.size : 0);
    if (!acc.numCount) return "";
    if (op === "sum") return NumStyle.formatDec(acc.sum);
    if (op === "avg") return NumStyle.formatDec(avgDec(acc.sum, acc.numCount));
    if (op === "min") return NumStyle.formatDec(acc.min);
    if (op === "max") return NumStyle.formatDec(acc.max);
    return "";
  }

  function run(head, rows, cfg = {}) {
    const rowCols = (Array.isArray(cfg.rowCols) ? cfg.rowCols : []).filter(c => c >= 0 && c < head.length);
    const colCol = typeof cfg.colCol === "number" && cfg.colCol >= 0 && cfg.colCol < head.length ? cfg.colCol : -1;
    const valCol = typeof cfg.valCol === "number" && cfg.valCol >= 0 && cfg.valCol < head.length ? cfg.valCol : 0;
    const op = OPS.includes(cfg.op) ? cfg.op : "sum";
    const needNum = NUM_OPS.has(op);
    const trackDistinct = op === "countd";
    if (!rowCols.length && colCol < 0) throw new Error(T("Hãy chọn ít nhất 1 cột nhóm theo hoặc cột ngang."));

    let style = cfg.style && cfg.style !== "auto" ? cfg.style : "en";
    let ambiguous = false;
    if (needNum && (!cfg.style || cfg.style === "auto")) {
      const sample = [];
      for (let i = 0; i < rows.length; i++) {
        const v = String(rows[i][valCol] ?? "").trim();
        if (v) sample.push(v);
      }
      const g = NumStyle.guess(sample);
      style = g.style;
      ambiguous = g.ambiguous;
    }

    const rowMap = new Map(), colSet = new Map(), colTotals = new Map(), grand = newAcc(trackDistinct);
    let emptyCount = 0, nonNumCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rawVal = String(r[valCol] ?? "").trim();
      const isEmpty = rawVal === "";
      let dec = null;
      if (isEmpty) emptyCount++;
      else if (needNum) {
        dec = NumStyle.parseDecimal(rawVal, style);
        if (!dec) nonNumCount++;
      }

      let rk = "";
      let parts;
      if (rowCols.length) {
        parts = new Array(rowCols.length);
        for (let k = 0; k < rowCols.length; k++) {
          const p = String(r[rowCols[k]] ?? "").trim();
          parts[k] = p;
          rk += (k ? SEP : "") + p;
        }
      } else {
        parts = [T("Tổng")];
        rk = "__all__";
      }
      let grp = rowMap.get(rk);
      if (!grp) { grp = { parts, total: newAcc(trackDistinct), cols: colCol >= 0 ? new Map() : null }; rowMap.set(rk, grp); }
      pushAcc(grp.total, rawVal, dec, isEmpty);
      pushAcc(grand, rawVal, dec, isEmpty);

      if (colCol >= 0) {
        const ck = String(r[colCol] ?? "").trim() || T("(trống)");
        if (!colSet.has(ck)) {
          if (colSet.size >= MAX_COL_KEYS) {
            throw new Error(T("Cột ngang có hơn {max} giá trị khác nhau — hãy lọc bớt dữ liệu hoặc chọn cột khác.", { max: MAX_COL_KEYS }));
          }
          colSet.set(ck, colSet.size);
          colTotals.set(ck, newAcc(trackDistinct));
        }
        let ca = grp.cols.get(ck);
        if (!ca) { ca = newAcc(trackDistinct); grp.cols.set(ck, ca); }
        pushAcc(ca, rawVal, dec, isEmpty);
        pushAcc(colTotals.get(ck), rawVal, dec, isEmpty);
      }
    }

    const colKeys = [...colSet.keys()].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
    const rowLabels = rowCols.length ? rowCols.map(c => head[c] || T("Cột {n}", { n: c + 1 })) : [T("Nhóm")];
    const totalLabel = T("Tổng");
    const outHead = colCol >= 0 ? [...rowLabels, ...colKeys, totalLabel] : [...rowLabels, `${head[valCol] || T("Giá trị")} (${op})`];
    const outRows = [];
    for (const grp of rowMap.values()) {
      const cells = colCol >= 0
        ? [...colKeys.map(ck => readAcc(grp.cols.get(ck), op)), readAcc(grp.total, op)]
        : [readAcc(grp.total, op)];
      outRows.push([...grp.parts, ...cells]);
    }
    const grandPrefix = rowLabels.map((_, i) => i === 0 ? totalLabel : "");
    const grandCells = colCol >= 0
      ? [...colKeys.map(ck => readAcc(colTotals.get(ck), op)), readAcc(grand, op)]
      : [readAcc(grand, op)];
    const grandRow = [...grandPrefix, ...grandCells];

    const warnings = [];
    if (ambiguous && needNum) warnings.push(T("Cột giá trị có số đọc được theo cả 2 kiểu VN/EN — đang tạm đọc theo kiểu EN, hãy kiểm tra lại."));
    return {
      head: outHead, rows: outRows, grandRow, op, style, ambiguous,
      emptyCount, nonNumCount, groupCount: outRows.length, colCount: colKeys.length,
      sourceRows: rows.length, warnings,
    };
  }

  return { OPS, MAX_COL_KEYS, run };
})();
