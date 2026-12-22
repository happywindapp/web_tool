// Field search box in the Read toolbar: free text or KEY=value (SEME=..., 35B=..., MT=..., rule=...), debounced live input + instant Enter/clear.
const FinSearchBox = (() => {
  let input = null, clearBtn = null, timer = null, onChange = () => {};

  const syncClear = () => { if (clearBtn && input) clearBtn.hidden = !input.value; };

  function fire(now) {
    clearTimeout(timer);
    if (now) { onChange(input ? input.value : ""); return; }
    timer = setTimeout(() => onChange(input ? input.value : ""), 120);
  }

  function setValue(v) {
    if (!input) return;
    clearTimeout(timer);
    input.value = v || "";
    syncClear();
  }

  function init(deps) {
    onChange = (deps && deps.onChange) || (() => {});
    input = $("searchQ");
    clearBtn = $("searchClear");
    if (!input) return;
    syncClear();
    input.addEventListener("input", () => { syncClear(); fire(false); });
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); fire(true); }
      else if (e.key === "Escape" && input.value) { e.preventDefault(); setValue(""); onChange(""); }
    });
    if (clearBtn) clearBtn.addEventListener("click", () => { setValue(""); onChange(""); if (innerWidth > 640) input.focus(); });
  }

  return { init, setValue, value: () => (input ? input.value : "") };
})();
