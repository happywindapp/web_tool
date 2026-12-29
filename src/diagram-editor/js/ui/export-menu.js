// Export popover menu on desktop, bottom sheet on mobile; keeps original button/control IDs intact in DOM.
const ExportMenu = (() => {
  const isMobile = () => window.matchMedia("(max-width: 640px)").matches;
  const menu = () => $("exportMenu");
  const trigger = () => $("btnExportMenu");
  const backdrop = () => $("exportBackdrop");

  function focusables() {
    const m = menu();
    if (!m) return [];
    return [...m.querySelectorAll('button[role="menuitem"], select, input[type="checkbox"]')]
      .filter(el => !el.hidden && !el.disabled && el.offsetParent !== null);
  }

  function position() {
    const m = menu(), btn = trigger();
    if (!m || !btn) return;
    if (isMobile()) {
      m.style.top = m.style.left = m.style.right = m.style.maxHeight = "";
      return;
    }
    const r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    const width = Math.min(260, vw - 16);
    const left = Math.max(8, Math.min(vw - width - 8, r.right - width));
    const below = vh - r.bottom - 12, above = r.top - 12;
    m.style.left = `${Math.round(left)}px`;
    m.style.right = "auto";
    if (below >= 220 || below >= above) {
      m.style.top = `${Math.round(r.bottom + 6)}px`;
      m.style.bottom = "auto";
      m.style.maxHeight = `${Math.max(160, below)}px`;
    } else {
      m.style.top = "auto";
      m.style.bottom = `${Math.round(vh - r.top + 6)}px`;
      m.style.maxHeight = `${Math.max(160, above)}px`;
    }
  }

  function close(restoreFocus = false) {
    const m = menu(), btn = trigger(), bd = backdrop();
    if (!m || m.hidden) return;
    m.hidden = true;
    if (bd) bd.hidden = true;
    btn?.setAttribute("aria-expanded", "false");
    if (restoreFocus) btn?.focus();
  }

  function open(focusPos = "first") {
    const m = menu(), btn = trigger(), bd = backdrop();
    if (!m || !btn || engine.external) return;
    m.hidden = false;
    if (bd) bd.hidden = !isMobile();
    btn.setAttribute("aria-expanded", "true");
    position();
    const list = focusables();
    if (!list.length) return;
    const target = focusPos === "last" ? list[list.length - 1]
      : focusPos === "item" ? (m.querySelector('button[role="menuitem"]:not([hidden]):not([disabled])') || list[0])
      : list[0];
    target.focus();
  }

  function toggle() {
    if (menu()?.hidden) open("item");
    else close(true);
  }

  function onMenuKeydown(e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
    const active = document.activeElement;
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
      if (active?.tagName === "SELECT" && (e.key === "ArrowDown" || e.key === "ArrowUp")) return;
      const list = focusables();
      if (!list.length) return;
      e.preventDefault();
      let idx = list.indexOf(active);
      if (e.key === "Home") idx = 0;
      else if (e.key === "End") idx = list.length - 1;
      else idx = idx < 0 ? (e.key === "ArrowDown" ? 0 : list.length - 1) : (idx + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      list[idx].focus();
    }
  }

  function bind() {
    const btn = trigger(), m = menu(), bd = backdrop();
    if (!btn || !m) return;
    btn.onclick = toggle;
    btn.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); open("item"); }
      else if (e.key === "ArrowUp") { e.preventDefault(); open("last"); }
      else if (e.key === "Escape" && !m.hidden) { e.preventDefault(); close(true); }
    });
    if ($("exportClose")) $("exportClose").onclick = () => close(true);
    if (bd) bd.onclick = () => close(true);
    m.addEventListener("keydown", onMenuKeydown);
    m.addEventListener("click", e => {
      const item = e.target.closest('button[role="menuitem"]');
      if (item && !item.disabled) close(false);
    });
    if ($("btnPngMenu")) $("btnPngMenu").onclick = () => $("btnPng").click();
    document.addEventListener("pointerdown", e => {
      if (m.hidden) return;
      if (m.contains(e.target) || btn.contains(e.target)) return;
      close(false);
    }, true);
    window.addEventListener("resize", () => { if (!m.hidden) { if (bd) bd.hidden = !isMobile(); position(); } });
    document.querySelectorAll("[data-engine]").forEach(b => b.addEventListener("click", () => close(false)));
  }

  return { bind, open, close, toggle, isOpen: () => !menu()?.hidden };
})();
