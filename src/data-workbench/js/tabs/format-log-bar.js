// Subbar for picking individual JSON/XML/escaped-JSON payloads inside a pasted log (Format tab).
const FmtLogBar = (() => {
  const esc = Dom.esc;
  let state = { items: [], truncated: false, total: 0, selected: null, filter: "" };
  let onChange = () => {};

  function selectedItems() {
    if (!state.items.length) return [];
    if (state.selected !== null) {
      const hit = state.items.find(x => x.start === state.selected);
      if (hit) return [hit];
    }
    const kind = state.items[0].kind;
    return state.items.filter(x => x.kind === kind);
  }

  function render() {
    const bar = $("fmt-log-bar");
    if (!bar) return;
    bar.hidden = !state.items.length;
    if (!state.items.length) return;
    const q = state.filter.trim().toLowerCase();
    const shown = q ? state.items.filter(it => it.preview.toLowerCase().includes(q) || it.prefix.toLowerCase().includes(q) || it.kind.includes(q) || String(it.line).includes(q)) : state.items;
    $("fmt-log-count").textContent = state.truncated
      ? T("{n}+ payload (chỉ hiện {max} mục đầu)", { n: LogPayload.MAX_ITEMS, max: LogPayload.MAX_ITEMS })
      : T("{n} payload", { n: state.items.length });
    $("fmt-log-all").classList.toggle("on", state.selected === null);
    const listEl = $("fmt-log-list");
    if (!shown.length) {
      listEl.innerHTML = `<div class="muted">${esc(T("Không có payload nào khớp bộ lọc."))}</div>`;
      return;
    }
    listEl.innerHTML = shown.map(it => {
      const tag = it.broken ? "JSON?" : it.escaped ? 'JSON \\"' : it.kind.toUpperCase();
      const on = state.selected === it.start ? " on" : "";
      return `<button type="button" class="log-item${on}" data-start="${it.start}" data-line="${it.line}" title="${esc(it.prefix || it.preview)}">`
        + `<span class="log-pos">${esc(T("D{n}", { n: it.line }))}</span>`
        + `<span class="log-tag log-${it.kind}">${esc(tag)}</span>`
        + `<span class="log-prev" data-i18n-skip>${esc(it.preview)}</span></button>`;
    }).join("");
  }

  function update(scan, resetSelection = false) {
    if (resetSelection) state.selected = null;
    state.items = scan ? scan.items : [];
    state.truncated = scan ? scan.truncated : false;
    state.total = scan ? scan.total : 0;
    if (state.selected !== null && !state.items.some(x => x.start === state.selected)) state.selected = null;
    render();
  }

  function syncActive() {
    $("fmt-log-all").classList.toggle("on", state.selected === null);
    $("fmt-log-list").querySelectorAll(".log-item").forEach(el => el.classList.toggle("on", +el.dataset.start === state.selected));
  }

  function bind(cb) {
    onChange = cb;
    $("fmt-log-q").oninput = Dom.debounce(() => { state.filter = $("fmt-log-q").value; render(); }, 120);
    $("fmt-log-all").onclick = () => { state.selected = null; syncActive(); onChange({ jumpLine: 0 }); };
    $("fmt-log-prefix").onchange = () => onChange({ jumpLine: 0 });
    $("fmt-log-list").addEventListener("click", e => {
      const b = e.target.closest("button[data-start]");
      if (!b) return;
      state.selected = +b.dataset.start;
      syncActive();
      onChange({ jumpLine: +b.dataset.line });
    });
  }

  return {
    bind, update, render, selectedItems,
    withLog: () => $("fmt-log-prefix").checked,
    isSingle: () => state.selected !== null,
    isTruncated: () => state.truncated,
    clearSelection: () => { state.selected = null; render(); },
    relang: () => render(),
  };
})();
