// Unified pure calculator runner and input/output inspector shared by Results, Goal Seek, Sensitivity, and Batch modes.
const CalcRunner = (() => {
  const INT_KEYS = new Set([
    "quantity", "contracts", "heldQty", "holdDays", "overdueDays",
    "days", "daysToDelivery", "recordDaysBefore", "couponDays",
    "divDays", "splitOld", "splitNew", "unitsPerLot",
  ]);

  const isVisible = (field, vals) => {
    if (!field || typeof field.showWhen !== "function") return true;
    try { return Boolean(field.showWhen(vals || {})); } catch { return false; }
  };

  const isIntegerField = field => Boolean(field && (field.integer === true || INT_KEYS.has(field.k)));

  const defaults = (spec, ctx) => {
    if (!spec) return {};
    return typeof spec.defaults === "function" ? spec.defaults(ctx) : Calc.defaults(spec);
  };

  function failResult(msg) {
    return {
      results: [], steps: [], formula: [],
      errors: [String(msg || "Calculation error")],
      warnings: [], badFields: [], fieldErrors: {}, thrown: true,
    };
  }

  function cloneVals(vals) {
    try { return structuredClone(vals || {}); }
    catch { return { ...(vals || {}) }; }
  }

  function run(spec, vals, ctx) {
    if (!spec) return failResult("No calculator selected.");
    const copy = cloneVals(vals);
    try {
      const res = typeof spec.run === "function"
        ? spec.run(copy, ctx)
        : Calc.run({ ...spec, solve: (v, S) => spec.solve(v, S, ctx) }, copy);
      if (!res || typeof res !== "object") return failResult("Invalid calculation result.");
      if (!Array.isArray(res.errors)) res.errors = [];
      if (!Array.isArray(res.results)) res.results = [];
      return res;
    } catch (e) {
      return failResult(e && e.message ? e.message : String(e));
    }
  }

  function inputs(spec, vals) {
    if (!spec || !Array.isArray(spec.fields)) return [];
    const v = vals || {};
    return spec.fields.filter(f =>
      (f.type === "num" || f.type === "pct") &&
      isVisible(f, v) &&
      typeof v[f.k] === "number" &&
      Number.isFinite(v[f.k])
    );
  }

  function outputs(res) {
    if (!res || (Array.isArray(res.errors) && res.errors.length)) return [];
    return (res.results || []).filter(r =>
      r && r.text == null && typeof r.v === "number" && Number.isFinite(r.v)
    );
  }

  function outputByLabel(res, label) {
    return outputs(res).find(r => r.label === label) || null;
  }

  function outputValue(res, label) {
    const r = outputByLabel(res, label);
    return r ? r.v : NaN;
  }

  function fmtOutput(r) {
    if (!r) return "—";
    if (r.text != null) return String(r.text);
    if (r.pct) return Num.pct(r.v, r.d);
    return Num.fmt(r.v, r.d) + (r.unit ? " " + T(r.unit) : "");
  }

  function fmtInput(field, x) {
    if (typeof x !== "number" || !Number.isFinite(x)) return "—";
    if (field && field.type === "pct") return Num.pct(x, 6);
    const dec = isIntegerField(field) ? 0 : 6;
    const u = field && field.unit ? " " + T(field.unit) : "";
    return Num.fmt(x, dec) + u;
  }

  return { isVisible, isIntegerField, defaults, run, inputs, outputs, outputByLabel, outputValue, fmtOutput, fmtInput };
})();
