// Shared mode switcher in the header: segmented buttons on desktop (>640px), dropdown on phone (<=640px); shows only registered modes.
const FinModeSwitcher = (() => {
  let onSelect = () => {}, bound = false;

  function init(deps) {
    onSelect = (deps && deps.onSelect) || (() => {});
    if (bound) return;
    bound = true;
    const seg = $("modes"), sel = $("modeSelect");
    if (seg) seg.addEventListener("click", e => { const b = e.target.closest("button[data-mode]"); if (b) onSelect(b.dataset.mode); });
    if (sel) sel.addEventListener("change", e => { if (e.target.value) onSelect(e.target.value); });
  }

  function render(modes, activeId) {
    const wrap = $("modeSwitch"), seg = $("modes"), sel = $("modeSelect");
    const show = modes.size >= 2;
    if (wrap) wrap.hidden = !show;
    if (seg) {
      seg.hidden = !show;
      seg.innerHTML = [...modes].map(([id, d]) =>
        `<button type="button" data-mode="${Dom.esc(id)}" class="${id === activeId ? "on" : ""}" aria-pressed="${id === activeId}">${Dom.esc(T(d.label))}</button>`
      ).join("");
    }
    if (sel) {
      sel.hidden = !show;
      sel.innerHTML = [...modes].map(([id, d]) =>
        `<option value="${Dom.esc(id)}"${id === activeId ? " selected" : ""}>${Dom.esc(T(d.label))}</option>`
      ).join("");
      sel.value = activeId;
    }
  }

  return { init, render };
})();
