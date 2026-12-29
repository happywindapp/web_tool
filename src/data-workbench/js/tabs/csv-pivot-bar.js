// UI controller for the CSV Grid "Tổng hợp" (group-by / pivot) bar and separate result panel (never overwrites original table).
const CsvPivotBar = (() => {
  const esc = Dom.esc;
  let last = null, lastColsKey = "";

  // Keeps the user's column across redraws (filter, sort, edit); falls back when the columns themselves changed.
  const pickCol = (prev, count, colsChanged, fallback) => !colsChanged && prev !== "" && +prev < count ? +prev : fallback;

  function fillSelect(sel, head, { withNone = false, pick = -1, colsChanged = false } = {}) {
    const prev = sel.value;
    sel.innerHTML = (withNone ? `<option value="-1">${esc(T("Không"))}</option>` : "")
      + head.map((h, i) => `<option value="${i}">${esc(h || T("Cột {n}", { n: i + 1 }))}</option>`).join("");
    sel.value = String(pickCol(prev, head.length, colsChanged, pick));
  }

  function renderResult(res) {
    const wrap = $("csv-pv-out");
    wrap.hidden = false;
    const stats = [
      T("{n} hàng nguồn → {g} nhóm", { n: I18n.num(res.sourceRows), g: I18n.num(res.groupCount) }),
      res.colCount ? T("{c} cột ngang", { c: res.colCount }) : "",
      res.emptyCount ? T("{n} ô trống", { n: I18n.num(res.emptyCount) }) : "",
      res.nonNumCount ? T("{n} ô không phải số", { n: I18n.num(res.nonNumCount) }) : "",
      ...res.warnings,
    ].filter(Boolean).join(" · ");
    $("csv-pv-info").textContent = stats;
    const MAX = 500;
    const th = res.head.map(h => `<th>${esc(h)}</th>`).join("");
    const body = res.rows.slice(0, MAX).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("");
    const more = res.rows.length > MAX ? `<tr><td colspan="${res.head.length}" class="muted">${esc(T("… hiển thị {n}/{total} nhóm đầu tiên", { n: MAX, total: res.rows.length }))}</td></tr>` : "";
    const grand = `<tr class="pv-grand">${res.grandRow.map(v => `<td><b>${esc(v)}</b></td>`).join("")}</tr>`;
    $("csv-pv-table").innerHTML = `<thead><tr>${th}</tr></thead><tbody>${body}${more}${grand}</tbody>`;
  }

  function bind(ctx) {
    const syncCols = () => {
      const head = ctx.head(), key = head.join("\u0001");
      const box = $("csv-pv-rows");
      const colsChanged = key !== lastColsKey;
      const prev = !colsChanged ? new Set([...box.querySelectorAll("input:checked")].map(x => +x.dataset.col)) : null;
      lastColsKey = key;
      box.innerHTML = head.length ? "" : `<span class="muted">${esc(T("Chưa có cột nào."))}</span>`;
      head.forEach((h, c) => {
        const lb = document.createElement("label");
        lb.className = "chk";
        const ck = document.createElement("input");
        ck.type = "checkbox"; ck.dataset.col = String(c);
        ck.checked = prev ? prev.has(c) : c === 0;
        lb.append(ck, document.createTextNode(h || T("Cột {n}", { n: c + 1 })));
        box.append(lb);
      });
      fillSelect($("csv-pv-col"), head, { withNone: true, colsChanged });
      fillSelect($("csv-pv-val"), head, { colsChanged, pick: head.length > 1 ? head.length - 1 : 0 });
    };

    const runPivot = () => {
      const head = ctx.head();
      if (!head.length) return ctx.report(T("Chưa có dữ liệu."), "muted");
      const rowCols = [...$("csv-pv-rows").querySelectorAll("input:checked")].map(x => +x.dataset.col);
      try {
        last = CsvPivot.run(head, ctx.activeRows(), {
          rowCols, colCol: +$("csv-pv-col").value, valCol: +$("csv-pv-val").value,
          op: $("csv-pv-op").value, style: $("csv-pv-style").value,
        });
        renderResult(last);
        ctx.report(T("✔ Đã tổng hợp {n} hàng thành {g} nhóm (không ghi đè bảng gốc).", { n: I18n.num(last.sourceRows), g: I18n.num(last.groupCount) }),
          last.warnings.length || last.nonNumCount ? "warn" : "good");
      } catch (e) {
        ctx.report(`✖ ${e.message}`, "bad");
      }
    };

    $("csv-pivot-toggle").onclick = () => { $("csv-pivot-bar").hidden = !$("csv-pivot-bar").hidden; if (!$("csv-pivot-bar").hidden) syncCols(); };
    $("csv-pv-close").onclick = () => { $("csv-pivot-bar").hidden = true; };
    $("csv-pv-out-close").onclick = () => { $("csv-pv-out").hidden = true; };
    $("csv-pv-run").onclick = runPivot;
    $("csv-pv-copy").onclick = () => {
      if (!last) return;
      const tsv = CsvTool.stringify([last.head, ...last.rows, last.grandRow], "\t");
      Dom.copy(tsv).then(ok => ctx.report(ok ? T("Đã sao chép bảng tổng hợp (TSV — dán được vào Excel).") : T("Trình duyệt chặn sao chép — hãy bôi đen kết quả rồi nhấn Ctrl+C."), ok ? "good" : "warn"));
    };
    $("csv-pv-save").onclick = () => {
      if (!last) return;
      const csv = CsvTool.stringify([last.head, ...last.rows, last.grandRow], ",");
      Dom.download(($("csv-bom").checked ? "\uFEFF" : "") + csv, `${Dom.baseName(ctx.fileName())}.pivot.csv`, "text/csv;charset=utf-8");
    };
    $("csv-pv-open").onclick = () => {
      if (!last) return;
      ctx.openAsTable(last.head, [...last.rows, last.grandRow]);
      $("csv-pv-out").hidden = true;
      ctx.report(T("✔ Đã mở bảng tổng hợp thành bảng hiện tại (nhấn Ctrl+Z để quay lại bảng gốc)."), "good");
    };

    return { syncCols, relang: () => { syncCols(); if (last && !$("csv-pv-out").hidden) renderResult(last); } };
  }

  return { bind, pickCol };
})();
