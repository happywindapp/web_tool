// Pure helpers for exam drill: option generation, distractor rules, variant & target selection (expanded in step 2).
const DrillOptions = (() => {
  function fmtValue(target, v = target.v) {
    const d = typeof target.d === "number" ? target.d : 2;
    return target.pct ? Num.pct(v, d) : Num.fmt(v, d) + (target.unit ? " " + T(target.unit) : "");
  }

  return { fmtValue };
})();
