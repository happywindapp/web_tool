// Data masking on / off, off until switched on: one localStorage key shared by every tool; html[data-masking] shows or hides .mask-only controls, every input.masking-pick is bound.
const DataMasking = (() => {
  const KEY = "web-tool.data-masking", listeners = [];
  let now = false;
  const saved = () => { try { return localStorage.getItem(KEY) === "on"; } catch { return now; } };
  const picks = () => document.querySelectorAll("input.masking-pick");
  function apply(v) {
    const changed = v !== now;
    now = v;
    document.documentElement.dataset.masking = v ? "on" : "off";
    picks().forEach(c => { c.checked = v; });
    if (changed) listeners.forEach(fn => fn(v));
  }
  function set(v) {
    try { localStorage.setItem(KEY, v ? "on" : "off"); } catch { /* private mode: the choice lasts this page only */ }
    apply(!!v);
  }
  const sync = () => apply(saved());
  sync();
  picks().forEach(c => c.addEventListener("change", () => set(c.checked)));
  addEventListener("storage", e => { if (e.key === KEY || e.key === null) sync(); });
  return { on: () => now, set, sync, onChange: fn => listeners.push(fn) };
})();
