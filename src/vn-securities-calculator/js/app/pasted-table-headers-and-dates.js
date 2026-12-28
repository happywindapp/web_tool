const PasteColumns = (() => {
  const day = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
  const datePart = s => String(s ?? "").trim().replace(/[ T]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/, "");
  const isDate = s => day.test(datePart(s)) || /^\d{4}-\d\d-\d\d$/.test(datePart(s));

  function dates(raws, parse = DayCount.toJd) {
    const cells = raws.map(datePart), parts = cells.map(s => day.exec(s));
    const us = parts.some(m => m && +m[2] > 12);
    const vn = parts.some(m => m && +m[1] > 12);
    const values = cells.map((s, i) => {
      const m = parts[i];
      if (!m || !us) return parse(s);
      return vn ? NaN : parse([m[2], m[1], m[3]].join("/"));
    });
    const note = us && vn ? T("Cột ngày có cả ngày/tháng và tháng/ngày. Hãy dùng cùng một định dạng.")
      : us ? T("Đã đọc cả cột theo tháng/ngày/năm.") : "";
    return { values, note, ambiguous: !us && !vn && parts.some(Boolean) };
  }

  const fold = s => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").trim();
  function table(input, { cols, order, need, min = need.length, optionalFrom, labels = {} }) {
    const ignored = [], keys = Object.keys(cols);
    let header, mapping;
    function align(rows) {
      for (const row of rows) {
        if (row.n > 5) break;
        if (row.cells.some(isDate)) continue;
        const matches = row.cells.map(c => keys.filter(k => cols[k].test(fold(c))));
        if (matches.filter(m => m.length).length < 2) continue;
        header = row;
        mapping = new Map();
        for (const [i, match] of matches.entries()) {
          if (!match.length) { if (row.cells[i]) ignored.push(row.cells[i]); continue; }
          if (match.length > 1 || mapping.has(match[0]))
            row.problem = T("Dòng {n}: cột “{c}” trùng hoặc không rõ nghĩa.", { n: row.n, c: row.cells[i] });
          mapping.set(match[0], i);
        }
        const missing = need.filter(k => !mapping.has(k));
        if (missing.length) row.problem = T("Dòng {n}: thiếu cột {c}.", { n: row.n, c: missing.map(k => T(labels[k] || k)).join(", ") });
        break;
      }
      if (header) {
        rows.splice(0, header.at + 1);
        if (header.problem) rows.splice(0, rows.length, header);
        rows.forEach((r, i) => {
          r.at = i;
          r.first = i === 0;
          if (r.cells.length !== header.cells.length && !r.problem)
            r.problem = T("Dòng {n}: số cột không khớp tiêu đề.", { n: r.n });
          r.cells = order.map(k => r.cells[mapping.get(k)] ?? "");
        });
      }
    }
    const source = PasteTable.read(input, { min, max: order.length, optionalFrom, align });
    const rows = source.rows;
    const named = fn => (row, key, ...rest) => fn(row, order.indexOf(key), ...rest);
    const notes = () => ignored.length ? [T("Bỏ qua cột: {cols}", { cols: ignored.join(", ") }), ...source.notes()] : source.notes();
    return {
      rows, ignored, notes, has: k => mapping ? mapping.has(k) : order.includes(k) && rows.some(r => r.cells.length > order.indexOf(k)),
      header: k => mapping && mapping.has(k) ? header.cells[mapping.get(k)] : "",
      text: (r, k) => r.cells[order.indexOf(k)] ?? "", num: named(source.num), rate: named(source.rate),
      date: named(source.date), price: named(source.price),
    };
  }
  return { table, dates, isDate };
})();
