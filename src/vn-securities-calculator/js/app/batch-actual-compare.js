const BatchActual = (() => {
  const columns = {
    totalFee: /^(phi (tt|thuc te)|actual fee)$/,
    tax: /^(thue (tt|thuc te)|actual tax)$/,
    net: /^(tien (tt|thuc te)|actual (net|cash|amount))$/,
  };
  const keys = Object.keys(columns);
  const isNote = (parts, i) => parts.length === i + 1 && /^(khớp |ghi chú|note |partial fill)/i.test(parts[i]);
  function read(tbl, row, bond, extraStart = bond ? 14 : 10, noteAt = 10) {
    if (row.cells.slice(extraStart).some(Boolean)) return null;
    const actual = {};
    if (bond && isNote(row.cells, noteAt)) return actual;
    for (const k of bond ? ["ai", ...keys] : keys) {
      if (!tbl.text(row, k)) continue;
      const v = tbl.num(row, k).value;
      if (!Number.isFinite(v) || (v < 0 && k !== "net")) return null;
      actual[k] = v;
    }
    return actual;
  }

  function compare(calc, actual, tol = 1) {
    const diffs = [];
    for (const [k, value] of Object.entries(actual)) {
      if (!Number.isFinite(value)) continue;
      const amount = k === "net" && calc.side === "BUY" ? Math.abs(value) : value;
      diffs.push({ k, calc: calc[k], actual: value, delta: amount - calc[k] });
    }
    const status = !diffs.length ? "missing" : diffs.some(d => Math.abs(d.delta) > tol) ? "different" : "match";
    return { status, diffs };
  }
  return { columns, keys, isNote, read, compare };
})();
