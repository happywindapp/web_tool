// View "Ma trận so sánh" dùng chung cho 11 trang Study Flowchart.
const MatrixView = (() => {
  const CSS = `
  .mx-stage{min-width:0}
  .mx-wrap{overflow-x:auto;max-width:100%;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
  .mx-table{width:100%;border-collapse:separate;border-spacing:0;font-size:13.5px}
  .mx-table th,.mx-table td{padding:9px 11px;border-bottom:1px solid var(--line);border-right:1px solid var(--line);text-align:left;vertical-align:top}
  .mx-table th:last-child,.mx-table td:last-child{border-right:none}
  .mx-table tbody tr:last-child td,.mx-table tbody tr:last-child th{border-bottom:none}
  .mx-table thead th{background:color-mix(in srgb,var(--acc) 11%,var(--panel));color:var(--acc-text);font-weight:700;font-size:13px;white-space:nowrap}
  .mx-table th:first-child,.mx-table td:first-child{position:sticky;left:0;z-index:2;min-width:130px;max-width:210px;border-right:1.5px solid var(--line-strong)}
  .mx-table thead th:first-child{z-index:3;background:color-mix(in srgb,var(--acc) 16%,var(--panel))}
  .mx-table tbody th{background:var(--soft);color:var(--ink);font-weight:700}
  .mx-cell{cursor:pointer;min-width:118px;background:var(--panel);color:var(--ink);transition:background .12s}
  .mx-cell.mx-sel{background:var(--acc-soft);color:var(--ink);box-shadow:inset 0 0 0 2px var(--acc);font-weight:600}
  .mx-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
  .mx-ref-link{display:inline-flex;align-items:center;gap:4px;text-decoration:none;font-size:13px;font-weight:600;min-height:30px;padding:4px 10px;border-radius:7px;background:var(--acc-soft);color:var(--acc-text);border:1px solid var(--acc-line);white-space:nowrap}
  .mx-doc{font-size:12.5px;color:var(--muted);margin:6px 0 0}
  .mx-note{font-size:13.5px;padding:8px 10px;border-radius:8px;background:var(--panel);border:1px solid var(--line);margin:8px 0}
  .mx-print-all{display:none}
  .mx-print-block{margin-bottom:18px;break-inside:avoid}
  .mx-print-block h3{margin:0 0 6px;font-size:15px;color:var(--acc-text)}
  .mx-print-notes{margin:6px 0 0;padding-left:18px;font-size:12.5px;color:var(--muted)}
  @media (hover:hover){
    .mx-cell:hover{background:color-mix(in srgb,var(--acc) 10%,var(--panel))}
    .mx-cell.mx-sel:hover{background:var(--acc-soft)}
    .mx-ref-link:hover{background:color-mix(in srgb,var(--acc) 22%,var(--panel));border-color:var(--acc)}
  }
  @media print{
    .mx-screen{display:none !important}
    .mx-print-all{display:block !important}
    .mx-wrap{overflow:visible;border-color:#cbd5e1}
    .mx-table th:first-child,.mx-table td:first-child{position:static;min-width:0;max-width:none}
    .mx-table thead th{white-space:normal}
    .mx-cell{min-width:0}
  }`;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function injectStyle() {
    if (document.getElementById("mx-style")) return;
    const s = document.createElement("style");
    s.id = "mx-style";
    s.textContent = CSS;
    document.head.append(s);
  }

  function buildTable(m, selR, selC, onPick) {
    const wrap = el("div", "mx-wrap");
    const tbl = el("table", "mx-table");
    const thead = el("thead"), trh = el("tr");
    trh.append(el("th", null, m.rowHead || "Tiêu chí"));
    m.cols.forEach(c => trh.append(el("th", null, c)));
    thead.append(trh);

    const tbody = el("tbody");
    m.rows.forEach((row, ri) => {
      const tr = el("tr");
      const rh = el("th", null, row.h);
      rh.scope = "row";
      tr.append(rh);
      row.cells.forEach((cell, ci) => {
        const td = el("td", onPick ? "mx-cell" + (ri === selR && ci === selC ? " mx-sel" : "") : "", cell.t);
        if (onPick) {
          td.tabIndex = 0;
          td.setAttribute("role", "button");
          td.setAttribute("aria-label", `${row.h} — ${m.cols[ci]}: ${cell.t}`);
          td.onclick = () => onPick(ri, ci);
          td.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(ri, ci); } };
        }
        tr.append(td);
      });
      tbody.append(tr);
    });
    tbl.append(thead, tbody);
    wrap.append(tbl);
    return wrap;
  }

  function create(opts) {
    const list = Array.isArray(opts.matrices) ? opts.matrices : [];
    const tabBtn = opts.tabBtn, section = opts.section;
    const hasData = list.length > 0;
    if (tabBtn) tabBtn.hidden = !hasData;
    if (!hasData) {
      if (section) section.hidden = true;
      return { hasData: false, render() {}, select() {}, searchEntries() { return []; } };
    }
    injectStyle();

    const state = { mId: list[0].id, r: 0, c: 0 };
    const tabsBox = opts.tabsBox, stageBox = opts.stageBox, inspId = opts.inspId, printBox = opts.printBox;
    const examFile = opts.examFile, renderInspector = opts.renderInspector;

    function buildPrintAll() {
      if (!printBox || printBox.dataset.built) return;
      printBox.dataset.built = "1";
      printBox.replaceChildren(...list.map(m => {
        const blk = el("div", "mx-print-block");
        blk.append(el("h3", null, `${m.label} (${m.topic})`), buildTable(m, -1, -1, null));
        const notes = m.rows.filter(r => r.note);
        if (notes.length) {
          const ul = el("ul", "mx-print-notes");
          notes.forEach(r => ul.append(el("li", null, `${r.h}: ${r.note}`)));
          blk.append(ul);
        }
        return blk;
      }));
    }

    function renderCellInspector(m, ri, ci) {
      const row = m.rows[ri] || m.rows[0];
      const cell = row.cells[ci] || row.cells[0];
      const extra = document.createDocumentFragment();
      if (row.note) extra.append(el("div", "mx-note", row.note));
      if (cell.doc) extra.append(el("p", "mx-doc", "Căn cứ tài liệu: " + cell.doc));

      const acts = el("div", "mx-actions");
      const practiceLink = el("a", "practice-link", "🎯 Luyện 20 câu →");
      practiceLink.href = examFile + "#practice&topic=" + encodeURIComponent(m.topic);
      const topicLink = el("a", "mx-ref-link", "Xem câu chủ đề");
      topicLink.href = examFile + "#browse&topic=" + encodeURIComponent(m.topic);
      acts.append(practiceLink, topicLink);

      const qs = Array.isArray(cell.q) ? cell.q : [];
      qs.forEach((qh, idx) => {
        const a = el("a", "mx-ref-link", qs.length > 1 ? `Xem câu căn cứ #${idx + 1}` : "Xem câu căn cứ");
        a.href = examFile + "#browse&q=" + encodeURIComponent(qh);
        acts.append(a);
      });
      extra.append(acts);

      renderInspector(inspId, {
        title: `${row.h} · ${m.cols[ci]}`,
        badge: m.label,
        desc: cell.t
      }, extra);
    }

    function render() {
      const m = list.find(x => x.id === state.mId) || list[0];
      state.mId = m.id;
      if (state.r >= m.rows.length) state.r = 0;
      if (state.c >= m.cols.length) state.c = 0;

      tabsBox.replaceChildren(...list.map(x => {
        const b = el("button", x.id === m.id ? "on" : "", x.label);
        b.onclick = () => { state.mId = x.id; state.r = 0; state.c = 0; render(); };
        return b;
      }));
      stageBox.replaceChildren(buildTable(m, state.r, state.c, (ri, ci) => {
        state.r = ri; state.c = ci; render();
      }));
      renderCellInspector(m, state.r, state.c);
      buildPrintAll();
    }

    function select(mId, r = 0, c = 0) {
      state.mId = mId; state.r = r; state.c = c;
      render();
    }

    function searchEntries(onJump) {
      const out = [];
      list.forEach(m => {
        m.rows.forEach((row, ri) => {
          const vals = row.cells.map((cell, ci) => `${m.cols[ci]}: ${cell.t}`).join(" · ");
          out.push({
            view: "matrix",
            viewName: "Ma trận so sánh",
            title: `${m.label} › ${row.h}`,
            snippet: vals,
            hay: [m.label, m.topic, m.rowHead || "", row.h, row.note || "", vals].join(" "),
            action: () => onJump(m.id, ri, 0)
          });
        });
      });
      return out;
    }

    return { hasData: true, render, select, searchEntries };
  }

  return { create };
})();
