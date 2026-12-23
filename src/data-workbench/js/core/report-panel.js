// Status line + clickable message list ({line, col, msg}); clicking an item jumps the linked editor or invokes onClick(item).
function ReportPanel(statusEl, listEl, editor = null, onClick = null) {
  const MAX = 500;
  let lastItems = [];
  listEl.addEventListener("click", e => {
    const li = e.target.closest("li[data-idx]");
    if (!li) return;
    const item = lastItems[+li.dataset.idx];
    if (!item) return;
    if (onClick && onClick(item) === true) return;
    if (item.line && editor) editor.jump(item.line);
  });
  const where = x => x.line ? `<b>${x.col ? T("Dòng {line}, cột {col}", x) : T("Dòng {line}", x)}</b> · ` : "";
  return {
    show(status, cls, items = []) {
      lastItems = items.slice(0, MAX);
      statusEl.className = "status " + cls;
      statusEl.textContent = status;
      listEl.innerHTML = lastItems.map((x, i) => `<li${x.line || x.jump ? ` data-line="${x.line || 1}" data-idx="${i}"` : ""}>${where(x)}${Dom.esc(x.msg)}</li>`).join("")
        + (items.length > MAX ? `<li class="muted">${T("… và {n} mục nữa", { n: items.length - MAX })}</li>` : "");
      if (editor) editor.mark(items.map(x => x.line));
    },
  };
}
