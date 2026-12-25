// Recipe runner, pure: steps [{ op, on, args }] run in order on the input; stops at the first failing step. Text out (bytes that are not UTF-8 → hex dump).
const RecipeRun = (() => {
  const MAX_IN = 10 * 1024 * 1024, MAX_STEPS = 50, HEX_SHOW = 64 * 1024;

  // Untrusted (link, IndexedDB) → known ops, string / boolean args only; a secret arg (HMAC key) is always blanked, so it never reaches a link, hot exit or a saved recipe.
  function clean(list) {
    return (Array.isArray(list) ? list : []).slice(0, MAX_STEPS).filter(s => s && Object.hasOwn(RecipeOps.OPS, s.op)).map(s => {
      const args = {};
      for (const a of RecipeOps.OPS[s.op].args || []) {
        const v = s.args && s.args[a.k];
        args[a.k] = a.type === "secret" ? "" : a.type === "check" ? (v === undefined ? !!a.def : v === true) : a.type === "select" ? (a.options.includes(v) ? v : a.def) : a.type === "myop" ? (/^my-[a-z0-9]{6,20}$/.test(v) ? v : "") : a.type === "hidden" ? String(typeof v === "string" ? v : "").slice(0, 80) : typeof v === "string" ? v.slice(0, 2000) : a.def;
      }
      return { op: s.op, on: s.on !== false, args };
    });
  }
  const step = op => clean([{ op }])[0];
  // Name of an own operation as it is now; the one kept in the step when it is not on this machine.
  const nameOf = s => (typeof MyOps !== "undefined" && MyOps.get(s.args?.id)?.name) || s.args?.name || "";
  const label = s => T(RecipeOps.OPS[s.op].label) + (s.op === "my-op" && nameOf(s) ? " “" + nameOf(s) + "”" : "");

  const size = v => typeof v === "string" ? v.length : v.length;
  function display(v) {
    if (typeof v === "string") return { text: v, binary: false };
    try { return { text: RecipeOps.text(v), binary: false }; } catch { /* not UTF-8: shown as hex below */ }
    const head = [...v.subarray(0, HEX_SHOW)].map(b => b.toString(16).padStart(2, "0"));
    const rows = [];
    for (let i = 0; i < head.length; i += 16) rows.push(i.toString(16).padStart(8, "0") + "  " + head.slice(i, i + 16).join(" "));
    return { text: rows.join("\n") + "\n", binary: true };
  }

  // → { text, binary, states: [{ state: "ok" | "off" | "error" | "skip", kind, size, ms, error }], error: { i, message } | null }.
  // more: { inner: input is a result between two steps, current / key: for own operations }.
  async function run(input, steps, now = () => performance.now(), strict = false, { inner = false, ...more } = {}) {
    if (!inner && input.length > MAX_IN) throw new Error(T("Đầu vào quá lớn ({mb} MB) — recipe nhận tối đa 10 MB.", { mb: (input.length / 1048576).toFixed(1) }));
    let v = input, error = null;
    const states = [];
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (error) { states.push({ state: "skip" }); continue; }
      if (!s.on) { states.push({ state: "off" }); continue; }
      const t0 = now(), env = { strict, ...more };
      try {
        const next = await RecipeOps.OPS[s.op].run(v, s.args, env);
        if (size(next) > RecipeOps.MAX_OUT) throw new Error(T("Kết quả vượt {mb} MB — dừng (chống zip bomb).", { mb: RecipeOps.MAX_OUT / 1048576 }));
        v = next;
        states.push({ state: "ok", kind: typeof v === "string" ? "text" : "bytes", size: size(v), ms: Math.round(now() - t0), ...(env.fixes && { fixes: env.fixes }) });
      } catch (e) {
        error = { i, message: e.message };
        states.push({ state: "error", error: e.message });
      }
    }
    return { ...(strict ? { raw: v } : display(v)), states, error };
  }

  return { clean, step, label, nameOf, run, display, MAX_IN };
})();
