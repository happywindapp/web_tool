// Đổi giao diện Sáng / Tối dùng chung toàn bộ khu vực study/ (study.hub.theme, kế thừa web_tool.theme).
const StudyTheme = (() => {
  const KEY = "study.hub.theme", HOME_KEY = "web_tool.theme";
  const valid = v => (v === "dark" || v === "light" ? v : "");

  function readStore(k) {
    try { return valid(localStorage.getItem(k)); } catch { return ""; }
  }

  function resolve(legacyKey) {
    const cur = readStore(KEY);
    if (cur) return cur;
    const legacy = legacyKey ? readStore(legacyKey) : "";
    if (legacy) {
      try { localStorage.setItem(KEY, legacy); } catch { /* ignore */ }
      return legacy;
    }
    return readStore(HOME_KEY);
  }

  function isDark(theme) {
    const t = valid(theme);
    if (t) return t === "dark";
    return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function apply(theme, btn) {
    const t = valid(theme);
    if (typeof document !== "undefined" && document.documentElement) {
      if (t) document.documentElement.dataset.theme = t;
      else delete document.documentElement.dataset.theme;
    }
    if (btn) {
      const dark = isDark(t);
      btn.textContent = dark ? "☀ Sáng" : "🌙 Tối";
      btn.setAttribute("aria-label", dark ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối");
    }
    return t;
  }

  function toggle(btn) {
    const cur = typeof document !== "undefined" ? document.documentElement.dataset.theme : readStore(KEY);
    const next = isDark(cur) ? "light" : "dark";
    try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
    apply(next, btn);
    return next;
  }

  function init(btn, legacyKey) {
    const elBtn = typeof btn === "string" ? document.getElementById(btn) : btn;
    apply(resolve(legacyKey), elBtn);
    if (elBtn) elBtn.onclick = () => toggle(elBtn);
    if (typeof window !== "undefined") {
      window.addEventListener("storage", e => {
        if (!e.key || e.key === KEY || e.key === HOME_KEY) apply(resolve(legacyKey), elBtn);
      });
    }
  }

  return { KEY, HOME_KEY, resolve, isDark, apply, toggle, init };
})();
