// Bond day count conventions (Excel basis 0–4: US 30/360, Act/Act ICMA, Act/360, Act/365F, 30E/360) and calendar date helpers.
const DayCount = (() => {
  const NAMES = {
    0: "US (NASD) 30/360",
    1: "Actual/Actual (ICMA)",
    2: "Actual/360",
    3: "Actual/365 Fixed",
    4: "European 30/360",
  };
  const pad = n => String(n).padStart(2, "0");
  const isLeap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const daysInMonth = (y, m) => (m === 2 ? (isLeap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

  function fromParts(y, m, d) {
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return NaN;
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return NaN;
    return LunarCal.jdFromDate(d, m, y);
  }

  const toParts = jd => LunarCal.jdToDate(jd);
  const toIso = jd => { const p = toParts(jd); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; };
  const toVn = jd => { const p = toParts(jd); return `${pad(p.d)}/${pad(p.m)}/${p.y}`; };

  // Accepts JD integer, "YYYY-MM-DD", "dd/mm/yyyy" (or - / .), or { y, m, d }.
  function toJd(input) {
    if (Number.isInteger(input)) return input;
    if (input && typeof input === "object" && Number.isInteger(input.y)) return fromParts(input.y, input.m, input.d);
    const s = String(input ?? "").trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (iso) return fromParts(+iso[1], +iso[2], +iso[3]);
    const vn = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
    if (vn) return fromParts(+vn[3], +vn[2], +vn[1]);
    return NaN;
  }

  const isEndOfMonth = jd => { const p = toParts(jd); return p.d === daysInMonth(p.y, p.m); };

  function addMonths(jd, deltaMonths, keepEom = false) {
    const p = toParts(jd);
    const total = p.y * 12 + (p.m - 1) + deltaMonths;
    const y = Math.floor(total / 12), m = total - y * 12 + 1;
    const dim = daysInMonth(y, m);
    return fromParts(y, m, keepEom ? dim : Math.min(p.d, dim));
  }

  function makeSteps() {
    const steps = [], formula = [];
    return {
      steps, formula,
      step: (vi, params) => { steps.push(T(vi, params)); formula.push(false); },
      raw: s => { steps.push(s); formula.push(true); },
    };
  }

  // Exact Excel US (NASD) 30/360 (basis=0) including February end-of-month rule.
  function days360US(jd1, jd2) {
    const a = toParts(jd1), b = toParts(jd2);
    let d1 = a.d, d2 = b.d;
    const feb1 = a.m === 2 && d1 === daysInMonth(a.y, 2);
    const feb2 = b.m === 2 && d2 === daysInMonth(b.y, 2);
    if (feb1) { if (feb2) d2 = 30; d1 = 30; }
    else if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 >= 30) d2 = 30;
    return (b.y - a.y) * 360 + (b.m - a.m) * 30 + (d2 - d1);
  }

  function days360EU(jd1, jd2) {
    const a = toParts(jd1), b = toParts(jd2);
    return (b.y - a.y) * 360 + (b.m - a.m) * 30 + Math.min(b.d, 30) - Math.min(a.d, 30);
  }

  function dayDiff(start, end, basis = 1) {
    const a = toJd(start), b = toJd(end);
    if (!Number.isInteger(a) || !Number.isInteger(b)) return NaN;
    if (basis === 0) return days360US(a, b);
    if (basis === 4) return days360EU(a, b);
    return b - a;
  }

  // Excel YEARFRAC basis=1 denominator: actual average year length across the span.
  function actActDenom(jd1, jd2) {
    const a = toParts(jd1), b = toParts(jd2);
    const spansMoreThanYear = b.y > a.y + 1 || (b.y === a.y + 1 && (b.m > a.m || (b.m === a.m && b.d > a.d)));
    if (spansMoreThanYear) {
      let total = 0;
      for (let y = a.y; y <= b.y; y++) total += isLeap(y) ? 366 : 365;
      return total / (b.y - a.y + 1);
    }
    if (a.y === b.y) return isLeap(a.y) ? 366 : 365;
    // <= 1 year spanning two calendar years: 366 iff Feb 29 lies within [jd1, jd2].
    const feb29 = isLeap(a.y) ? fromParts(a.y, 2, 29) : isLeap(b.y) ? fromParts(b.y, 2, 29) : NaN;
    return Number.isInteger(feb29) && feb29 >= jd1 && feb29 <= jd2 ? 366 : 365;
  }

  // Matches Excel COUPDAYS(settlement, maturity, frequency, basis) for a period [pcd, ncd].
  function couponDays(pcd, ncd, frequency = 1, basis = 1) {
    const s = makeSteps();
    const a = toJd(pcd), b = toJd(ncd);
    if (!Number.isInteger(a) || !Number.isInteger(b) || b <= a) return { value: null, error: T("Ngày kỳ coupon không hợp lệ."), steps: s.steps, formula: s.formula };
    if (![1, 2, 4, 12].includes(frequency)) return { value: null, error: T("Tần suất trả lãi phải là 1, 2, 4 hoặc 12 lần/năm."), steps: s.steps, formula: s.formula };
    if (!(basis in NAMES)) return { value: null, error: T("Quy ước đếm ngày không hợp lệ (chỉ nhận basis 0–4)."), steps: s.steps, formula: s.formula };
    let val;
    if (basis === 0 || basis === 2 || basis === 4) val = 360 / frequency;
    else if (basis === 3) val = 365 / frequency;
    else val = b - a;
    s.step("Số ngày kỳ coupon ({name}, f = {f}): kỳ {a} → {b}.", { name: NAMES[basis], f: frequency, a: toVn(a), b: toVn(b) });
    s.raw(`E = ${Num.fmt(val, 4)}`);
    return { value: val, error: null, steps: s.steps, formula: s.formula };
  }

  // Year fraction between start and end under Excel basis 0–4 (for Act/Act ICMA inside a coupon period, pass pcd, ncd, frequency).
  function yearFrac(start, end, basis = 1, opts = {}) {
    const s = makeSteps();
    const a = toJd(start), b = toJd(end);
    if (!Number.isInteger(a) || !Number.isInteger(b)) return { value: null, error: T("Ngày đầu vào không hợp lệ."), steps: s.steps, formula: s.formula };
    if (!(basis in NAMES)) return { value: null, error: T("Quy ước đếm ngày không hợp lệ (chỉ nhận basis 0–4)."), steps: s.steps, formula: s.formula };
    const sign = b < a ? -1 : 1;
    const d1 = sign > 0 ? a : b, d2 = sign > 0 ? b : a;
    const num = dayDiff(d1, d2, basis);
    let denom;
    if (basis === 0 || basis === 2 || basis === 4) denom = 360;
    else if (basis === 3) denom = 365;
    else if (opts.pcd != null && opts.ncd != null && opts.frequency) {
      const p1 = toJd(opts.pcd), p2 = toJd(opts.ncd);
      if (!Number.isInteger(p1) || !Number.isInteger(p2) || p2 <= p1) return { value: null, error: T("Ngày kỳ coupon không hợp lệ."), steps: s.steps, formula: s.formula };
      denom = (p2 - p1) * opts.frequency;
    } else denom = actActDenom(d1, d2);
    const val = (sign * num) / denom;
    s.step("Đếm ngày {name} từ {a} đến {b}: tử = {n}, mẫu = {d}.", { name: NAMES[basis], a: toVn(a), b: toVn(b), n: Num.fmt(sign * num, 0), d: Num.fmt(denom, 4) });
    s.raw(`YearFrac = ${Num.fmt(sign * num, 0)} / ${Num.fmt(denom, 4)} = ${Num.fmt(val, 8)}`);
    return { value: val, days: sign * num, denom, error: null, steps: s.steps, formula: s.formula };
  }

  return { NAMES, isLeap, daysInMonth, fromParts, toParts, toIso, toVn, toJd, isEndOfMonth, addMonths, makeSteps, days360US, days360EU, dayDiff, couponDays, yearFrac };
})();
