const SecTable = (() => {
  const guard = s => {
    const txt = String(s ?? "");
    return /^[=+@\t\r]/.test(txt) || (/^-/.test(txt) && !/^-\d/.test(txt)) ? "'" + txt : txt;
  };

  function csv(headers, dataRows) {
    const sep = I18n.lang === "en" ? "," : ";";
    return "\uFEFF" + [headers.map(T), ...dataRows].map(row => row.map(c => `"${String(guard(c)).replace(/"/g, '""')}"`).join(sep)).join("\r\n");
  }

  function tsv(headers, dataRows) {
    return [headers.map(T), ...dataRows].map(row => row.map(guard).join("\t")).join("\n");
  }

  function render(headers, dataRows, footer) {
    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
    for (const h of headers) { const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th); }
    for (const row of dataRows) {
      const tr = document.createElement("tr");
      row.forEach((cell, i) => {
        const td = document.createElement("td");
        if (typeof cell === "number" && i > 0) td.textContent = Num.fmt(cell, 0);
        else { td.className = "l"; td.textContent = String(cell); }
        tr.append(td);
      });
      tbl.tBodies[0].append(tr);
    }
    if (footer) tbl.tBodies[0].append(footer);
    wrap.append(tbl);
    return wrap;
  }

  return { guard, render, csv, tsv };
})();
