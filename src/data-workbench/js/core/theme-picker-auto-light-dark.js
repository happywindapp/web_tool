// UI theme: one ☀/☾ button flips light ↔ dark, remembered per tool; "auto" (follows the OS) until the first click. Colours come from the :root[data-theme] overrides in the tool's CSS.
const ThemePicker = (() => {
  const known = v => v === "light" || v === "dark" ? v : "auto";
  const apply = v => { if (known(v) !== "auto") document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; };
  // Nothing chosen in the tool yet ⇒ the choice made on the home page.
  const home = () => { try { return known(localStorage.getItem("web_tool.theme")); } catch { return "auto"; } };
  // store: the tool's prefixed localStorage wrapper ({ get, set }). button.value holds auto / light / dark; set it and fire "change" to switch from code.
  function bind(button, store) {
    const os = matchMedia("(prefers-color-scheme: dark)");
    const dark = () => button.value === "auto" ? os.matches : button.value === "dark";
    const paint = () => { button.textContent = dark() ? "☀" : "☾"; button.setAttribute("aria-label", T("Đổi giao diện sáng/tối")); };
    button.value = known(store.get("theme", home()));
    apply(button.value);
    paint();
    button.addEventListener("change", () => { apply(button.value); store.set("theme", button.value); paint(); });
    button.addEventListener("click", () => { button.value = dark() ? "light" : "dark"; button.dispatchEvent(new Event("change")); });
    os.addEventListener("change", paint);
    I18n.onChange(paint);
  }
  return { bind, apply };
})();
