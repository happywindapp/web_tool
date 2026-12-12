// View "Con số cần nhớ" dùng chung cho 11 trang Study Flowchart.
const NumbersView = (() => {
  const KINDS = [["all", "Tất cả"], ["pct", "% Tỷ lệ"], ["time", "Thời hạn"], ["money", "Tiền / Vốn"], ["count", "Số lượng"]];
  const KIND_LABEL = { pct: "%", time: "Thời hạn", money: "Tiền", count: "Số lượng" };
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

  const CSS = `
  .nm-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:4px 0 12px}
  .nm-kinds{display:flex;flex-wrap:wrap;gap:6px}
  .nm-kinds button{min-height:32px;padding:4px 10px;font-size:13px;border-radius:8px}
  .nm-kinds button.on{background:var(--acc);color:#fff;border-color:var(--acc)}
  .nm-search{flex:1 1 210px;min-width:0;min-height:36px;padding:5px 11px;font:inherit;font-size:14px;color:var(--ink);background:var(--soft);border:1px solid var(--line-strong);border-radius:9px}
  .nm-mask-btn{min-height:34px;padding:4px 12px;font-size:13px;border-radius:8px;white-space:nowrap}
  .nm-mask-btn.on{background:var(--warn-bg);border-color:var(--warn-solid);color:var(--warn)}
  .nm-meta{font-size:13px;color:var(--muted);margin:0 0 10px}
  .nm-group{margin:0 0 14px;border:1px solid var(--line);border-radius:11px;background:var(--panel);overflow:hidden}
  .nm-ghead{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:9px 13px;background:color-mix(in srgb,var(--acc) 10%,var(--panel));border-bottom:1px solid var(--line)}
  .nm-ghead h3{margin:0;font-size:14.5px;color:var(--acc-text)}
  .nm-list{display:flex;flex-direction:column}
  .nm-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:9px 13px;border-bottom:1px solid var(--line);min-width:0;transition:background .12s}
  .nm-row:last-child{border-bottom:none}
  .nm-row.nm-hi{background:var(--acc-soft);box-shadow:inset 3px 0 0 var(--acc)}
  .nm-val{position:relative;display:inline-flex;align-items:center;justify-content:center;min-width:92px;padding:4px 10px;border-radius:8px;background:var(--acc-soft);border:1px solid var(--acc-line);color:var(--acc-text);font-weight:700;font-size:14px;text-align:center;flex-shrink:0}
  .nm-masked .nm-row:not(.nm-rev) .nm-val{color:transparent;background:var(--soft);border-style:dashed;user-select:none}
  .nm-masked .nm-row:not(.nm-rev) .nm-val::after{content:"? ? ?";position:absolute;inset:0;display:grid;place-items:center;color:var(--muted);font-weight:600}
  .nm-masked .nm-row{cursor:pointer}
  .nm-meaning{flex:1 1 200px;min-width:0;font-size:14px;color:var(--ink);overflow-wrap:anywhere}
  .nm-kchip{font-size:11.5px;font-weight:600;padding:2px 7px;border-radius:999px;background:var(--soft);border:1px solid var(--line);color:var(--muted);white-space:nowrap}
  .nm-acts{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-left:auto}
  .nm-ref{display:inline-flex;align-items:center;text-decoration:none;font-size:12.5px;font-weight:600;min-height:28px;padding:3px 9px;border-radius:7px;background:var(--acc-soft);color:var(--acc-text);border:1px solid var(--acc-line);white-space:nowrap}
  .nm-acts .practice-link{font-size:12.5px;min-height:28px;padding:3px 9px}
  .nm-empty{padding:16px;text-align:center;color:var(--muted);font-size:14px}
  @media (hover:hover){
    .nm-masked .nm-row:hover{background:color-mix(in srgb,var(--acc) 7%,var(--panel))}
    .nm-ref:hover{background:color-mix(in srgb,var(--acc) 20%,var(--panel));border-color:var(--acc)}
  }
  @media print{
    .nm-tools,.nm-meta,.nm-acts{display:none !important}
    .nm-group,.nm-group[hidden]{display:block !important;break-inside:avoid;border-color:#cbd5e1}
    .nm-row,.nm-row[hidden]{display:flex !important}
    .nm-masked .nm-row:not(.nm-rev) .nm-val{color:#0e6178 !important;background:#ecf7fa !important;border-style:solid !important}
    .nm-masked .nm-row:not(.nm-rev) .nm-val::after{content:none !important}
  }`;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function injectStyle() {
    if (document.getElementById("nm-style")) return;
    const s = document.createElement("style");
    s.id = "nm-style";
    s.textContent = CSS;
    document.head.append(s);
  }

  function create(opts) {
    const list = Array.isArray(opts.numbers) ? opts.numbers : [];
    const { tabBtn, section, root, examFile } = opts;
    const hasData = list.length > 0;
    if (tabBtn) tabBtn.hidden = !hasData;
    if (!hasData) {
      if (section) section.hidden = true;
      return { hasData: false, render() {}, focus() {}, searchEntries() { return []; } };
    }
    injectStyle();

    const state = { kind: "all", q: "", masked: false, hi: -1, built: false };
    const groups = [], byTopic = new Map();
    list.forEach((it, idx) => {
      let g = byTopic.get(it.topic);
      if (!g) { g = { topic: it.topic, items: [] }; byTopic.set(it.topic, g); groups.push(g); }
      g.items.push({ it, idx, hay: norm([it.topic, it.value, it.meaning].join(" ")) });
    });

    const rowEls = new Array(list.length);
    let groupEls = [], kindBtns = {}, searchInput = null, maskBtn = null, metaEl = null, bodyEl = null, emptyEl = null;

    function buildDom() {
      if (state.built) return;
      state.built = true;
      const tools = el("div", "nm-tools no-print");
      const kinds = el("div", "nm-kinds");
      const counts = { all: list.length, pct: 0, time: 0, money: 0, count: 0 };
      list.forEach(x => { if (counts[x.kind] != null) counts[x.kind]++; });
      KINDS.forEach(([k, lbl]) => {
        if (k !== "all" && !counts[k]) return;
        const b = el("button", k === "all" ? "on" : "", `${lbl} (${counts[k]})`);
        b.type = "button";
        b.dataset.kind = k;
        b.onclick = () => { state.kind = k; applyFilter(); };
        kindBtns[k] = b;
        kinds.append(b);
      });
      searchInput = el("input", "nm-search");
      searchInput.type = "search";
      searchInput.placeholder = "Lọc con số, ý nghĩa, chủ đề (không dấu)…";
      searchInput.setAttribute("aria-label", "Lọc danh sách con số cần nhớ");
      searchInput.oninput = () => { state.q = searchInput.value; applyFilter(); };

      maskBtn = el("button", "nm-mask-btn", "Che con số");
      maskBtn.type = "button";
      maskBtn.onclick = () => {
        state.masked = !state.masked;
        maskBtn.classList.toggle("on", state.masked);
        maskBtn.textContent = state.masked ? "Hiện tất cả con số" : "Che con số";
        bodyEl.classList.toggle("nm-masked", state.masked);
        if (!state.masked) rowEls.forEach(r => r && r.classList.remove("nm-rev"));
        applyFilter();
      };
      tools.append(kinds, searchInput, maskBtn);

      metaEl = el("p", "nm-meta no-print");
      bodyEl = el("div", "nm-body");
      groupEls = groups.map(g => {
        const box = el("div", "nm-group");
        const hd = el("div", "nm-ghead");
        hd.append(el("h3", null, `${g.topic} (${g.items.length})`));
        const ul = el("div", "nm-list");
        g.items.forEach(({ it, idx }) => {
          const row = el("div", "nm-row");
          row.dataset.idx = String(idx);
          const acts = el("div", "nm-acts no-print");
          const aSrc = el("a", "nm-ref", "Xem câu gốc");
          aSrc.href = examFile + "#browse&q=" + encodeURIComponent(it.kw);
          const aTop = el("a", "practice-link", "Luyện câu chủ đề này →");
          aTop.href = examFile + "#browse&topic=" + encodeURIComponent(it.topic);
          acts.append(aSrc, aTop);
          row.append(el("span", "nm-val", it.value), el("span", "nm-meaning", it.meaning), el("span", "nm-kchip", KIND_LABEL[it.kind] || it.kind), acts);
          row.onclick = e => { if (state.masked && !e.target.closest("a")) row.classList.toggle("nm-rev"); };
          rowEls[idx] = row;
          ul.append(row);
        });
        box.append(hd, ul);
        bodyEl.append(box);
        return { box, g };
      });
      emptyEl = el("p", "nm-empty no-print", "Không có con số nào khớp bộ lọc.");
      emptyEl.hidden = true;
      root.replaceChildren(tools, metaEl, bodyEl, emptyEl);
    }

    function applyFilter() {
      Object.entries(kindBtns).forEach(([k, b]) => b.classList.toggle("on", k === state.kind));
      const words = norm(state.q).split(/\s+/).filter(Boolean);
      let shown = 0;
      groupEls.forEach(({ box, g }) => {
        let gShown = 0;
        g.items.forEach(({ it, idx, hay }) => {
          const ok = (state.kind === "all" || it.kind === state.kind) && words.every(w => hay.includes(w));
          rowEls[idx].hidden = !ok;
          if (ok) { gShown++; shown++; }
        });
        box.hidden = gShown === 0;
      });
      emptyEl.hidden = shown > 0;
      metaEl.textContent = `Hiển thị ${shown}/${list.length} con số` + (state.masked ? " · Bấm từng dòng để lật xem con số" : "");
    }

    function render() { buildDom(); applyFilter(); }

    function focus(idx) {
      buildDom();
      state.kind = "all"; state.q = "";
      if (searchInput) searchInput.value = "";
      applyFilter();
      if (state.hi >= 0 && rowEls[state.hi]) rowEls[state.hi].classList.remove("nm-hi");
      state.hi = idx;
      const row = rowEls[idx];
      if (row) { row.classList.add("nm-hi", "nm-rev"); row.scrollIntoView({ behavior: "smooth", block: "center" }); }
    }

    function searchEntries(onJump) {
      return list.map((it, idx) => ({
        view: "numbers", viewName: "Con số cần nhớ",
        title: `${it.value} — ${it.meaning}`, snippet: it.topic,
        hay: [it.topic, it.value, it.meaning].join(" "),
        action: () => onJump(idx)
      }));
    }

    return { hasData: true, render, focus, searchEntries };
  }

  return { create };
})();
