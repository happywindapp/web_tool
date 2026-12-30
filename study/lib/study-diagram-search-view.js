// Giao diện 2 tab "Con số cần nhớ" và "Ma trận so sánh" trên study.html (nạp lười *-diagram.js).
const StudyDiagramSearchView = (() => {
  const S = StudyDiagramSearch, R = StudyDiagramSearchRender;
  const KINDS = [["all", "Tất cả"], ["pct", "% Tỷ lệ"], ["time", "Thời hạn"], ["money", "Tiền / Vốn"], ["count", "Số lượng"]];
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
    let mode = "questions", loadPromise = null, loadFailed = [], numbers = null, matrices = null;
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
      list.querySelectorAll(".ds-num-row").forEach(row => {
        if (!masked) row.classList.remove("ds-rev");
        R.syncRowMask(row, masked);
      });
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

    function syncError() {
      errorBox.hidden = !loadFailed.length;
      if (loadFailed.length) errorBox.textContent = `Không tải được sơ đồ: ${loadFailed.join(", ")}.`;
    }

    function ensureLoaded() {
      if (numbers && matrices) return Promise.resolve();
      if (loadPromise) { if (mode !== "questions") status.hidden = false; return loadPromise; }
      if (mode !== "questions") status.hidden = false;
      let done = 0;
      if (mode !== "questions") status.textContent = `Đang tải dữ liệu sơ đồ 0/${codes.length} môn…`;
      loadPromise = Promise.all(codes.map(c => loadOne(c).then(r => {
        done++;
        if (mode !== "questions") status.textContent = `Đang tải dữ liệu sơ đồ ${done}/${codes.length} môn…`;
        return r;
      }))).then(results => {
        const okMap = {}, failed = [];
        for (const r of results) {
          if (r.ok) okMap[r.code] = window.STUDY_DATA[r.code];
          else failed.push(r.code);
        }
        numbers = S.buildNumbersIndex(okMap);
        matrices = S.buildMatricesIndex(okMap);
        loadFailed = failed;
        if (mode === "questions") return;
        syncError();
        status.hidden = true;
        render();
      });
      return loadPromise;
    }

    function appendMore() {
      const next = matches.slice(shown, shown + PAGE_SIZE);
      const frag = document.createDocumentFragment();
      for (const it of next) frag.append(mode === "numbers" ? R.renderNumItem(it, () => masked) : R.renderMatrixItem(it));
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
      syncError();
      status.hidden = true;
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
      if (mode === "questions") { panel.hidden = true; return; }
      render();
    }

    return { setMode, render, getMode: () => mode };
  }

  return { mount };
})();
