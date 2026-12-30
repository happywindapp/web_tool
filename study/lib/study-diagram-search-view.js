// Giao diện 2 tab "Con số cần nhớ" và "Ma trận so sánh" trên study.html (nạp lười *-diagram.js).
const StudyDiagramSearchView = (() => {
  const S = StudyDiagramSearch;
  const KINDS = [["all", "Tất cả"], ["pct", "% Tỷ lệ"], ["time", "Thời hạn"], ["money", "Tiền / Vốn"], ["count", "Số lượng"]];
  const KIND_LABEL = { pct: "%", time: "Thời hạn", money: "Tiền", count: "Số lượng" };
  const PAGE_SIZE = 60;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function loadOne(code) {
    const ready = () => Boolean(window.STUDY_DATA && window.STUDY_DATA[code] && window.STUDY_DATA[code].diagram);
    if (ready()) return Promise.resolve({ code, ok: true });
    return new Promise(resolve => {
      const s = document.createElement("script");
      s.src = `study/data/${code}-diagram.js`;
      s.async = true;
      s.onload = () => resolve({ code, ok: ready() });
      s.onerror = () => resolve({ code, ok: false });
      document.head.append(s);
    });
  }

  function mount(cfg) {
    const { panel, status, errorBox, input, codes, paths = [] } = cfg;
    let mode = "questions", loadPromise = null, numbers = null, matrices = null;
    let kind = "all", codeFilter = "", codesFilter = null, masked = false, shown = 0, matches = [];

    const head = el("div", "ds-head");
    const summary = el("p", "gs-summary");
    const tools = el("div", "ds-tools");
    const kindWrap = el("div", "ds-kinds");
    KINDS.forEach(([k, label]) => {
      const b = el("button", "chip-btn" + (k === "all" ? " is-active" : ""), label);
      b.type = "button";
      b.dataset.kind = k;
      b.onclick = () => {
        kind = k;
        kindWrap.querySelectorAll("button").forEach(x => x.classList.toggle("is-active", x.dataset.kind === k));
        render();
      };
      kindWrap.append(b);
    });

    const sel = el("select");
    sel.setAttribute("aria-label", "Lọc theo môn hoặc lộ trình");
    sel.append(new Option("Tất cả môn", ""));
    if (paths.length) {
      const og = document.createElement("optgroup");
      og.label = "Theo lộ trình";
      paths.forEach(p => og.append(new Option(p.label, "path:" + p.id)));
      sel.append(og);
    }
    const ogCode = document.createElement("optgroup");
    ogCode.label = "Theo môn";
    codes.forEach(c => ogCode.append(new Option(c, c)));
    sel.append(ogCode);
    sel.onchange = () => {
      const v = sel.value;
      if (v.startsWith("path:")) {
        const p = paths.find(x => "path:" + x.id === v);
        codeFilter = ""; codesFilter = p ? p.codes : null;
      } else { codeFilter = v; codesFilter = null; }
      render();
    };

    const maskBtn = el("button", "btn sm ds-mask-btn", "🙈 Che con số");
    maskBtn.type = "button";
    maskBtn.onclick = () => {
      masked = !masked;
      maskBtn.classList.toggle("is-on", masked);
      maskBtn.textContent = masked ? "👁 Hiện tất cả số" : "🙈 Che con số";
      list.classList.toggle("ds-masked", masked);
      if (!masked) list.querySelectorAll(".ds-rev").forEach(n => n.classList.remove("ds-rev"));
    };

    tools.append(kindWrap, sel, maskBtn);
    head.append(summary, tools);
    const list = el("div", "ds-list");
    const moreWrap = el("div", "gs-more-wrap");
    const moreBtn = el("button", "btn", "Xem thêm");
    moreBtn.type = "button";
    moreBtn.hidden = true;
    moreBtn.onclick = appendMore;
    moreWrap.append(moreBtn);
    panel.replaceChildren(head, list, moreWrap);

    function ensureLoaded() {
      if (numbers && matrices) return Promise.resolve();
      if (loadPromise) return loadPromise;
      status.hidden = false;
      let done = 0;
      status.textContent = `Đang tải dữ liệu sơ đồ 0/${codes.length} môn…`;
      loadPromise = Promise.all(codes.map(c => loadOne(c).then(r => {
        done++;
        status.textContent = `Đang tải dữ liệu sơ đồ ${done}/${codes.length} môn…`;
        return r;
      }))).then(results => {
        const okMap = {}, failed = [];
        for (const r of results) {
          if (r.ok) okMap[r.code] = window.STUDY_DATA[r.code];
          else failed.push(r.code);
        }
        numbers = S.buildNumbersIndex(okMap);
        matrices = S.buildMatricesIndex(okMap);
        errorBox.hidden = !failed.length;
        if (failed.length) errorBox.textContent = `Không tải được sơ đồ: ${failed.join(", ")}.`;
        status.hidden = true;
        render();
      });
      return loadPromise;
    }

    function renderNumItem(it) {
      const row = el("div", "ds-num-row");
      const val = el("span", "ds-num-val", it.value);
      const body = el("div", "ds-num-body");
      body.append(el("div", "ds-num-meaning", it.meaning));
      const meta = el("div", "ds-num-meta");
      meta.append(el("span", "gs-st is-new", KIND_LABEL[it.kind] || it.kind));
      if (it.topic) meta.append(el("span", "ds-num-topic", it.topic));
      it.codes.forEach(c => {
        const a = el("a", "btn gs-chip", c);
        const ref = it.q || it.kw;
        a.href = ref ? `study/${c}.html#browse&q=${encodeURIComponent(ref)}` : `study/${c}-flowchart.html`;
        a.title = ref ? `Xem câu gốc trong ${c}` : `Mở sơ đồ ${c}`;
        meta.append(a);
      });
      body.append(meta);
      row.append(val, body);
      row.addEventListener("click", e => {
        if (!masked || e.target.closest("a")) return;
        row.classList.toggle("ds-rev");
      });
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

    function appendMore() {
      const next = matches.slice(shown, shown + PAGE_SIZE);
      const frag = document.createDocumentFragment();
      for (const it of next) frag.append(mode === "numbers" ? renderNumItem(it) : renderMatrixItem(it));
      list.append(frag);
      shown += next.length;
      const rem = matches.length - shown;
      moreBtn.hidden = rem <= 0;
      if (rem > 0) moreBtn.textContent = `Xem thêm (${Math.min(PAGE_SIZE, rem)} / còn ${rem})`;
    }

    function render() {
      if (mode === "questions") { panel.hidden = true; return; }
      panel.hidden = false;
      kindWrap.hidden = maskBtn.hidden = mode !== "numbers";
      list.classList.toggle("ds-masked", mode === "numbers" && masked);
      if (!numbers || !matrices) { ensureLoaded(); return; }
      const q = input.value.trim();
      const f = { code: codeFilter, codes: codesFilter, kind };
      matches = mode === "numbers" ? S.filterNumbers(numbers, q, f) : S.filterMatrices(matrices, q, f);
      shown = 0;
      list.replaceChildren();
      summary.textContent = mode === "numbers"
        ? `Tìm thấy ${matches.length} con số cần nhớ (gộp trùng từ ${numbers.length} mục)`
        : `Tìm thấy ${matches.length} ma trận so sánh (tổng ${matrices.length} bảng)`;
      appendMore();
    }

    function setMode(next) {
      mode = next;
      if (mode === "questions") { panel.hidden = true; status.hidden = true; }
      else render();
    }

    return { setMode, render, getMode: () => mode };
  }

  return { mount };
})();
