// Tab "Bảng CSV": view/edit CSV-TSV in a grid — encoding, delimiter sniffing, sort, extended column filters, column stats, undo/redo, dedupe/trim/transpose/find-replace, export (all or filtered).
(() => {
  const PAGE = 500, DECIMAL = /^-?\d+(\.\d+)?$/, NUMERIC_CELL = /^-?\d+(?:[.,]\d+)*$/;
  const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });
  const hist = CsvExtras.History(30);
  let report, head = [], rows = [], sort = { col: -1, dir: 1 }, page = 0, editBefore = "", colFilters = [], dragCol = -1, dirty = false;
  let lastFile = null, lastText = "", fileName = "", delimUsed = ",", lastShow = () => {}, csvRed = null, csvPivot = null;

  const delimSel = () => ({ auto: "", tab: "\t" }[$("csv-delim").value] ?? $("csv-delim").value);
  const genHead = n => Array.from({ length: n }, (_, i) => T("Cột {n}", { n: i + 1 }));
  const cmp = (a = "", b = "") => DECIMAL.test(a.trim()) && DECIMAL.test(b.trim()) ? a - b : collator.compare(a, b);
  const syncUndoBtns = () => { $("csv-undo").disabled = !hist.canUndo; $("csv-redo").disabled = !hist.canRedo; };
  const snap = () => { hist.push({ head, rows }); dirty = true; syncUndoBtns(); };

  function syncToolCols() {
    const sel = $("csv-tool-col"), cur = sel.value;
    sel.innerHTML = `<option value="-1">${Dom.esc(T("Tất cả cột"))}</option>` + head.map((h, i) => `<option value="${i}">${Dom.esc(h || T("Cột {n}", { n: i + 1 }))}</option>`).join("");
    if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
    if (csvRed) csvRed.syncCols();
    if (csvPivot) csvPivot.syncCols();
  }

  function loadText(text, name = "", extra = () => []) {
    fileName = name; lastText = text; dirty = false; hist.clear(); syncUndoBtns();
    const p = CsvTool.parse(text, delimSel());
    delimUsed = p.delimiter;
    const all = p.rows.map(r => r.length < p.width ? [...r, ...new Array(p.width - r.length).fill("")] : r);
    if ($("csv-header").checked && all.length) { head = all[0]; rows = all.slice(1); } else { head = genHead(p.width); rows = all; }
    sort = { col: -1, dir: 1 }; page = 0; $("csv-filter").value = ""; colFilters = [];
    render();
    const n = rows.length, cols = head.length, delimiter = delimSel();
    lastShow = (q = CsvTool.parse(text, delimiter), ex = extra(true)) => {
      if (!text.trim()) return report.show(T("Chưa có dữ liệu."), "muted");
      report.show(T("✔ Đã nạp {n} hàng × {cols} cột · {delim}", { n: I18n.num(n), cols, delim: T(q.delimiterName) }) + (name ? " · " + name : "") + "."
        + (q.fixes.length ? " " + T("Có {n} chỗ không chuẩn, xem bên dưới.", { n: q.fixes.length }) : ""), q.fixes.length || ex.length ? "warn" : "good", [...ex, ...q.fixes]);
    };
    lastShow(p, extra(false));
  }

  function viewIdx() {
    const f = $("csv-filter").value.trim().toLowerCase();
    const colStyle = new Map();
    const styleOf = c => {
      if (!colStyle.has(c)) colStyle.set(c, NumStyle.guess(rows.map(r => r[c])).style);
      return colStyle.get(c);
    };
    let idx = rows.map((_, i) => i);
    if (f) idx = idx.filter(i => rows[i].some(v => v.toLowerCase().includes(f)));
    if (colFilters.length) idx = idx.filter(i => CsvExtras.matchAll(colFilters, c => rows[i][c], styleOf));
    if (sort.col >= 0) {
      const st = styleOf(sort.col);
      idx.sort((a, b) => {
        const nc = NumStyle.compareCell(rows[a][sort.col], rows[b][sort.col], st);
        return sort.dir * (nc !== null ? nc : cmp(rows[a][sort.col], rows[b][sort.col]));
      });
    }
    return idx;
  }

  function render() {
    $("csv-empty").hidden = head.length > 0;
    const idx = viewIdx(), pages = Math.max(1, Math.ceil(idx.length / PAGE));
    page = Math.min(page, pages - 1);
    const shown = idx.slice(page * PAGE, (page + 1) * PAGE);
    const numCol = head.map((_, c) => shown.some(r => rows[r][c]) && shown.every(r => !rows[r][c] || NUMERIC_CELL.test(rows[r][c].trim())));
    const arrow = c => sort.col !== c ? "⇅" : sort.dir > 0 ? "▲" : "▼";
    const tip = { sort: T("Sắp xếp"), delCol: T("Xoá cột"), delRow: T("Xoá hàng"), filter: T("Lọc cột"), stat: T("Thống kê cột"), grip: T("Kéo để đổi chỗ cột") };
    const th = (h, c) => `<th data-col="${c}"><div class="th"><span class="grip" draggable="true" data-grip="${c}" title="${tip.grip}">⠿</span><span class="hname" contenteditable="true" data-h="${c}">${Dom.esc(h)}</span>`
      + `<button class="mini" data-stat="${c}" title="${tip.stat}">Σ</button><button class="mini" data-filt="${c}" title="${tip.filter}">⏷</button><button class="mini" data-sort="${c}" title="${tip.sort}">${arrow(c)}</button><button class="mini del" data-delc="${c}" title="${tip.delCol}">×</button></div></th>`;
    const tr = r => `<tr><td class="rn"><button class="mini del" data-delr="${r}" title="${tip.delRow}">×</button>${r + 1}</td>`
      + head.map((_, c) => `<td contenteditable="true" data-r="${r}" data-c="${c}"${numCol[c] ? ' class="num"' : ""}>${Dom.esc(rows[r][c] ?? "")}</td>`).join("") + "</tr>";
    $("csv-table").innerHTML = head.length ? `<thead><tr><th class="rn">#</th>${head.map(th).join("")}</tr></thead><tbody>${shown.map(tr).join("")}</tbody>` : "";
    $("csv-page").textContent = T("Trang {n}/{total}", { n: page + 1, total: pages });
    $("csv-prev").disabled = page === 0;
    $("csv-next").disabled = page >= pages - 1;
    $("csv-info").textContent = head.length ? T("{n} hàng × {cols} cột", { n: I18n.num(rows.length), cols: head.length })
      + (idx.length !== rows.length ? " · " + T("lọc còn {n}", { n: I18n.num(idx.length) }) : "") : "";
    CsvPopovers.chips($("csv-chips"), colFilters, c => head[c] || T("Cột {n}", { n: c + 1 }), k => { colFilters.splice(k, 1); page = 0; render(); });
    syncToolCols();
  }

  function addFilter(c, f) {
    colFilters = colFilters.filter(x => !(x.col === c && x.op === f.op));
    colFilters.push({ col: c, op: f.op, v: f.v || "", v2: f.v2 || "" });
    page = 0; render();
  }

  function moveCol(from, to) {
    snap();
    const order = head.map((_, i) => i).filter(i => i !== from);
    order.splice(order.indexOf(to), 0, from);
    const at = old => order.indexOf(old);
    head = order.map(i => head[i]);
    rows = rows.map(r => order.map(i => r[i] ?? ""));
    if (sort.col >= 0) sort = { col: at(sort.col), dir: sort.dir };
    colFilters = colFilters.map(f => ({ ...f, col: at(f.col) }));
    render();
  }

  const outDelim = () => delimSel() || delimUsed;
  const csvText = (eol = "\n", exact = false, onlyFiltered = false) => {
    const srcRows = onlyFiltered ? viewIdx().map(i => rows[i]) : rows;
    const body = exact ? srcRows.map(r => r.map(v => TextUtil.excelExact(v) ? `="${v}"` : v)) : srcRows;
    return CsvTool.stringify($("csv-header").checked ? [head, ...body] : body, outDelim(), eol);
  };

  function doUndo() { const s = hist.undo({ head, rows }); if (!s) return; head = s.head; rows = s.rows; syncUndoBtns(); render(); }
  function doRedo() { const s = hist.redo({ head, rows }); if (!s) return; head = s.head; rows = s.rows; syncUndoBtns(); render(); }

  function readCurrentFile() {
    if (!lastFile) return;
    Dom.readFile(lastFile, (name, text) => text === null ? report.show(T("✖ Không đọc được file {name}", { name }), "bad") : loadText(text, name), $("csv-enc").value);
  }
  const onFile = f => {
    if (XlsxOpen.isXlsx(f) || XlsxOpen.isOldXls(f)) {
      lastFile = null;
      return XlsxOpen.openFile(f, {
        onSheet: res => {
          $("csv-delim").value = "auto";
          loadText(res.csv, `${f.name} · ${res.name}`, () => res.warnings.map(msg => ({ line: 0, msg })));
          lastText = ""; // a sheet has no delimiter to re-read, later changes only affect the export
        },
        onError: msg => report.show(`✖ ${msg}`, "bad"),
      });
    }
    lastFile = f; readCurrentFile();
  };

  function receive(text, meta) {
    if (meta.kind === "csv" || meta.kind === "tsv") return loadText(text);
    if (!Convert.FROM.includes(meta.kind)) return report.show(T("✖ Bảng CSV chỉ nhận JSON, XML, YAML, CSV hoặc TSV (đang gửi: {kind}).", { kind: meta.kind || T("không rõ") }), "bad");
    try {
      $("csv-header").checked = true;
      const r = Convert.run(text, meta.kind, "csv");
      const notes = again => {
        const x = again ? Convert.run(text, meta.kind, "csv") : r;
        return [...x.fixes.map(f => ({ ...f, line: 0, msg: T("Dữ liệu nguồn: {msg}", f) })), ...x.notes.map(msg => ({ line: 0, msg }))];
      };
      loadText(r.out, "", notes);
    } catch (e) { report.show(T("✖ Không chuyển được sang bảng: {msg}", { msg: e.message }), "bad"); }
  }

  function bindTable() {
    const table = $("csv-table");
    table.addEventListener("focusin", e => { editBefore = e.target.textContent; });
    table.addEventListener("keydown", e => {
      if (!e.target.isContentEditable) return;
      if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); e.target.blur(); }
      else if (e.key === "Escape") { e.target.textContent = editBefore; e.target.blur(); }
    });
    table.addEventListener("focusout", e => {
      const el = e.target;
      if (el.dataset.r !== undefined && rows[+el.dataset.r][+el.dataset.c] !== el.textContent) { snap(); rows[+el.dataset.r][+el.dataset.c] = el.textContent; }
      else if (el.dataset.h !== undefined && head[+el.dataset.h] !== el.textContent) { snap(); head[+el.dataset.h] = el.textContent; syncToolCols(); }
    });
    table.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.sort !== undefined) {
        const c = +b.dataset.sort;
        sort = sort.col !== c ? { col: c, dir: 1 } : sort.dir > 0 ? { col: c, dir: -1 } : { col: -1, dir: 1 };
      } else if (b.dataset.filt !== undefined) {
        const c = +b.dataset.filt, r = b.getBoundingClientRect();
        return CsvPopovers.filterEditor(r.left, r.bottom + 4, head[c] || T("Cột {n}", { n: c + 1 }), f => addFilter(c, f));
      } else if (b.dataset.stat !== undefined) {
        const c = +b.dataset.stat, r = b.getBoundingClientRect(), activeRows = viewIdx().map(i => rows[i]);
        return CsvPopovers.stats(r.left, r.bottom + 4, head[c] || T("Cột {n}", { n: c + 1 }), style => CsvExtras.colStats(activeRows, c, style));
      } else if (b.dataset.delc !== undefined) {
        snap();
        const c = +b.dataset.delc;
        head.splice(c, 1); rows.forEach(r => r.splice(c, 1));
        sort = sort.col === c ? { col: -1, dir: 1 } : { col: sort.col > c ? sort.col - 1 : sort.col, dir: sort.dir };
        colFilters = colFilters.filter(f => f.col !== c).map(f => ({ ...f, col: f.col > c ? f.col - 1 : f.col }));
      } else if (b.dataset.delr !== undefined) { snap(); rows.splice(+b.dataset.delr, 1); }
      render();
    });
  }

  function bindTools() {
    $("csv-clean-toggle").onclick = () => { $("csv-tools-bar").hidden = !$("csv-tools-bar").hidden; };
    $("csv-tools-close").onclick = () => { $("csv-tools-bar").hidden = true; };
    $("csv-undo").onclick = doUndo;
    $("csv-redo").onclick = doRedo;
    $("csv-dedupe").onclick = () => {
      const c = +$("csv-tool-col").value, r = CsvExtras.dedupe(rows, c);
      if (!r.dropped) return report.show(T("Không có dòng trùng nào."), "muted");
      snap(); rows = r.rows; render();
      report.show(T("✔ Đã xoá {n} dòng trùng.", { n: r.dropped }), "good");
    };
    $("csv-trim").onclick = () => {
      const r = CsvExtras.trimAll(head, rows);
      if (!r.changed) return report.show(T("Không có khoảng trắng thừa nào."), "muted");
      snap(); head = r.head; rows = r.rows; render();
      report.show(T("✔ Đã cắt khoảng trắng ở {n} ô.", { n: r.changed }), "good");
    };
    $("csv-transpose").onclick = () => {
      if (!head.length) return;
      snap();
      const r = CsvExtras.transpose(head, rows);
      head = r.head; rows = r.rows; colFilters = []; sort = { col: -1, dir: 1 }; page = 0; render();
      report.show(T("✔ Đã chuyển vị bảng thành {r} hàng × {c} cột.", { r: rows.length, c: head.length }), "good");
    };
    $("csv-fr-go").onclick = () => {
      const find = $("csv-fr-find").value, rep = $("csv-fr-rep").value, c = +$("csv-tool-col").value;
      if (!find) return;
      try {
        const r = CsvExtras.findReplace(rows, c, find, rep, $("csv-fr-re").checked);
        if (!r.count) return report.show(T("Không tìm thấy giá trị cần thay."), "muted");
        snap(); rows = r.rows; render();
        report.show(T("✔ Đã thay {n} vị trí.", { n: r.count }), "good");
      } catch (e) { report.show(T("✖ Regex lỗi: {msg}", { msg: e.message }), "bad"); }
    };
  }

  function init() {
    report = ReportPanel($("csv-status"), $("csv-msgs"));
    bindTable();
    bindTools();
    csvRed = RedactUi.bindCsv({ head: () => head, rows: () => rows, apply: next => { snap(); rows = next; render(); }, report: (msg, cls) => report.show(msg, cls) });
    csvPivot = CsvPivotBar.bind({
      head: () => head, activeRows: () => viewIdx().map(i => rows[i]), fileName: () => fileName,
      report: (msg, cls) => report.show(msg, cls),
      openAsTable: (h, rs) => { snap(); head = h.slice(); rows = rs.map(r => r.slice()); colFilters = []; sort = { col: -1, dir: 1 }; page = 0; render(); },
    });
    const table = $("csv-table");
    table.addEventListener("contextmenu", e => {
      const td = e.target.closest("td[data-c]");
      if (!td) return;
      e.preventDefault();
      const c = +td.dataset.c;
      ColFilter.menu(e.clientX, e.clientY, rows[+td.dataset.r][c] ?? "", op => addFilter(c, { op, v: rows[+td.dataset.r][c] ?? "" }));
    });
    table.addEventListener("dragstart", e => { const g = e.target.closest("[data-grip]"); if (g) { dragCol = +g.dataset.grip; e.dataTransfer.effectAllowed = "move"; } });
    table.addEventListener("dragover", e => { if (dragCol >= 0 && e.target.closest("th[data-col]")) e.preventDefault(); });
    table.addEventListener("drop", e => {
      const th = e.target.closest("th[data-col]");
      if (dragCol < 0 || !th) return;
      e.preventDefault();
      const to = +th.dataset.col, from = dragCol;
      dragCol = -1;
      if (to !== from) moveCol(from, to);
    });
    table.addEventListener("dragend", () => { dragCol = -1; });
    document.addEventListener("keydown", e => {
      const panel = document.querySelector('[data-wb-panel="csv"]');
      if (!panel || panel.hidden) return;
      if (document.activeElement?.isContentEditable || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); doRedo(); }
    });
    window.addEventListener("beforeunload", e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
    $("csv-file").onchange = e => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; };
    $("csv-enc").onchange = readCurrentFile;
    $("csv-delim").onchange = () => { if (lastText) loadText(lastText, fileName); };
    $("csv-header").onchange = () => { snap(); if ($("csv-header").checked) head = rows.shift() || []; else { rows.unshift(head); head = genHead(head.length); } render(); };
    $("csv-filter").oninput = Dom.debounce(() => { page = 0; render(); }, 200);
    $("csv-prev").onclick = () => { page--; render(); };
    $("csv-next").onclick = () => { page++; render(); };
    $("csv-add-col").onclick = () => { snap(); head.push(T("Cột {n}", { n: head.length + 1 })); rows.forEach(r => r.push("")); render(); };
    $("csv-add-row").onclick = () => {
      snap();
      if (!head.length) head = genHead(1);
      rows.push(head.map(() => ""));
      $("csv-filter").value = ""; sort = { col: -1, dir: 1 }; page = Infinity; render();
      const cell = document.querySelector(`#csv-table td[data-r="${rows.length - 1}"]`);
      if (cell) cell.focus();
    };
    $("csv-paste-toggle").onclick = () => { $("csv-paste").hidden = !$("csv-paste").hidden; if (!$("csv-paste").hidden) $("csv-paste-text").focus(); };
    $("csv-paste-load").onclick = () => { lastFile = null; loadText($("csv-paste-text").value); $("csv-paste").hidden = true; };
    $("csv-save").onclick = () => {
      if (!head.length) return;
      const d = outDelim(), only = $("csv-filtered-only").checked;
      dirty = false;
      Dom.download(($("csv-bom").checked ? "\uFEFF" : "") + csvText($("csv-eol").value === "crlf" ? "\r\n" : "\n", $("csv-exact").checked, only),
        `${Dom.baseName(fileName)}.edited.${d === "\t" ? "tsv" : "csv"}`, "text/csv;charset=utf-8");
    };
    $("csv-clear").onclick = () => { lastFile = null; head = []; rows = []; loadText(""); };
    $("csv-demo").onchange = e => { Workbench.demo("csv", e.target.value); e.target.value = ""; };
    Workbench.bindSendTo($("csv-send"), "csv", () => head.length ? { text: csvText("\n", false, $("csv-filtered-only").checked), kind: outDelim() === "\t" ? "tsv" : "csv" } : null);
    demo("csv");
  }

  function demo(name) { const d = DEMOS.csv[name]; if (d) { lastFile = null; loadText(d.text, d.name); } }

  Workbench.register("csv", {
    label: "Bảng CSV", init, onFile, receive, demo, relang: () => { render(); if (csvRed) csvRed.relang(); if (csvPivot) csvPivot.relang(); lastShow(); },
    snapshot: () => ({ text: head.length ? csvText() : "" }),
    open: p => { lastFile = null; loadText(p.text); },
  });
})();
