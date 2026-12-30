// Dựng thẻ con số cần nhớ (che/mở, bàn phím, aria) và bảng ma trận so sánh cho study-diagram-search-view.js.
const StudyDiagramSearchRender = (() => {
  const S = StudyDiagramSearch;
  const KIND_LABEL = { pct: "%", time: "Thời hạn", money: "Tiền", count: "Số lượng" };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function syncRowMask(row, isMasked) {
    const toggle = row.querySelector(".ds-num-toggle");
    const val = row.querySelector(".ds-num-val");
    const rev = row.classList.contains("ds-rev");
    const hidden = isMasked && !rev;
    if (toggle) {
      if (isMasked) {
        toggle.setAttribute("role", "button");
        toggle.setAttribute("tabindex", "0");
        toggle.setAttribute("aria-expanded", String(rev));
        toggle.setAttribute("aria-label", rev ? "Ẩn con số" : "Hiện con số");
      } else {
        toggle.removeAttribute("role");
        toggle.removeAttribute("tabindex");
        toggle.removeAttribute("aria-expanded");
        toggle.removeAttribute("aria-label");
      }
    }
    if (val) {
      if (hidden) val.setAttribute("aria-hidden", "true");
      else val.removeAttribute("aria-hidden");
    }
    row.querySelectorAll(".ds-mask-inline").forEach(sp => {
      if (hidden) sp.setAttribute("aria-hidden", "true");
      else sp.removeAttribute("aria-hidden");
    });
  }

  function renderNumItem(it, isMaskedFn) {
    const row = el("div", "ds-num-row");
    const toggle = el("div", "ds-num-toggle");
    const val = el("span", "ds-num-val", it.value);
    const meaning = el("div", "ds-num-meaning");
    for (const p of S.maskMeaningParts(it.meaning, it.value)) {
      if (p.masked) meaning.append(el("span", "ds-mask-inline", p.text));
      else meaning.append(document.createTextNode(p.text));
    }
    toggle.append(val, meaning);
    const flip = () => {
      if (!isMaskedFn()) return;
      row.classList.toggle("ds-rev");
      syncRowMask(row, true);
    };
    toggle.addEventListener("click", flip);
    toggle.addEventListener("keydown", e => {
      if (!isMaskedFn() || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      flip();
    });
    const meta = el("div", "ds-num-meta");
    meta.append(el("span", "gs-st is-new", KIND_LABEL[it.kind] || it.kind));
    if (it.topic) meta.append(el("span", "ds-num-topic", it.topic));
    it.codes.forEach(c => {
      const a = el("a", "btn gs-chip", c);
      const r = it.refs?.[c] || {};
      const ref = r.q || r.kw || "";
      a.href = ref ? `study/${c}.html#browse&q=${encodeURIComponent(ref)}` : `study/${c}-flowchart.html`;
      a.title = ref ? `Xem câu gốc trong ${c}` : `Mở sơ đồ ${c}`;
      meta.append(a);
    });
    row.append(toggle, meta);
    syncRowMask(row, isMaskedFn());
    return row;
  }

  function renderMatrixItem(m) {
    const det = el("details", "ds-mat");
    const sum = el("summary", "ds-mat-sum");
    sum.append(el("span", "ds-mat-title", m.label), el("span", "btn gs-chip", m.code));
    if (m.topic) sum.append(el("span", "ds-num-topic", m.topic));
    const wrap = el("div", "ds-mat-wrap");
    const tbl = el("table", "ds-mat-tbl");
    const thead = document.createElement("thead"), htr = document.createElement("tr");
    htr.append(el("th", "", m.rowHead), ...m.cols.map(c => el("th", "", c)));
    thead.append(htr);
    const tbody = document.createElement("tbody");
    const notes = [];
    for (const r of m.rows) {
      const tr = document.createElement("tr");
      tr.append(el("th", "", r.h || ""));
      for (const cell of (r.cells || [])) {
        const td = el("td", "", cell?.t || "");
        if (Array.isArray(cell?.q) && cell.q[0]) {
          const a = el("a", "ds-cell-ref", " ↗");
          a.href = `study/${m.code}.html#browse&q=${encodeURIComponent(cell.q[0])}`;
          a.title = "Xem câu căn cứ";
          td.append(a);
        }
        tr.append(td);
      }
      if (r.note) notes.push(`${r.h ? r.h + ": " : ""}${r.note}`);
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    wrap.append(tbl);
    const fcLink = el("a", "btn sm ds-fc-link", `Mở trong Flowchart ${m.code} →`);
    fcLink.href = `study/${m.code}-flowchart.html`;
    det.append(sum, wrap);
    if (notes.length) {
      const ul = el("ul", "ds-mat-notes");
      notes.forEach(t => ul.append(el("li", "", t)));
      det.append(ul);
    }
    det.append(fcLink);
    return det;
  }

  return { syncRowMask, renderNumItem, renderMatrixItem };
})();
