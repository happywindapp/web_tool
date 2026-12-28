const BondPricingFields = (() => {
  const FREQ_OPTS = [["1", "1 lần/năm (hằng năm)"], ["2", "2 lần/năm (bán niên)"], ["4", "4 lần/năm (hằng quý)"], ["12", "12 lần/năm (hằng tháng)"]];
  const BASIS_OPTS = [
    ["1", "Actual/Actual (ICMA) — TPCP ≥ 1 năm"],
    ["3", "Actual/365 Fixed — TPDN / TPRL / < 1 năm"],
    ["0", "US (NASD) 30/360 — Excel basis 0"],
    ["2", "Actual/360 — Excel basis 2"],
    ["4", "European 30/360 — Excel basis 4"],
  ];
  const SETTLE_MODE_OPTS = [["direct", "Nhập thẳng ngày thanh toán"], ["trade", "Ngày giao dịch + T+n"]];
  const TPLUS_OPTS = [["0", "T+0 (TPRL)"], ["1", "T+1 (TPCP / TPDN)"], ["2", "T+2"], ["3", "T+3"]];
  const BOND_TYPE_OPTS = [
    ["tpcp", "TPCP / công cụ nợ (phí Sở 0,0042%)"],
    ["tpdn", "TPDN niêm yết (phí Sở 0,0054%)"],
    ["tprl", "TPRL trên HNX (phí Sở 0,0054%)"],
    ["tprl-otc", "TPRL chuyển quyền ngoài sàn (0,0050%)"],
  ];

  const settlementFields = (defSettle = "15/09/2026", defTrade = "14/09/2026", defTPlus = "1") => [
    { k: "settleMode", label: "Cách nhập ngày thanh toán", type: "sel", options: SETTLE_MODE_OPTS, def: "direct" },
    { k: "settlement", label: "Ngày thanh toán", type: "date", def: defSettle, showWhen: v => v.settleMode !== "trade" },
    { k: "tradeDate", label: "Ngày giao dịch", type: "date", def: defTrade, showWhen: v => v.settleMode === "trade" },
    { k: "tPlus", label: "Chu kỳ thanh toán (T+n)", type: "sel", options: TPLUS_OPTS, def: defTPlus, showWhen: v => v.settleMode === "trade" },
  ];

  const coreBondFields = (opts = {}) => {
    const show = opts.showWhen;
    const tag = f => (show ? { ...f, showWhen: show } : f);
    return [
      tag({ k: "par", label: "Mệnh giá", type: "num", unit: "đ", def: opts.par ?? 100000 }),
      ...(opts.noRedemption ? [] : [tag({ k: "redemption", label: "Giá trị hoàn trả (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "", placeholder: "Để trống = Mệnh giá" })]),
      tag({ k: "rate", label: "Lãi suất coupon (/năm)", type: "pct", def: opts.rate ?? 6 }),
      tag({ k: "frequency", label: "Tần suất trả lãi", type: "sel", options: FREQ_OPTS, def: opts.freq ?? "1" }),
      tag({ k: "issue", label: "Ngày phát hành (tuỳ chọn)", type: "date", opt: true, def: opts.issue ?? "15/06/2024" }),
      tag({ k: "firstCoupon", label: "Ngày trả lãi đầu (kỳ lẻ, tuỳ chọn)", type: "date", opt: true, def: opts.firstCoupon ?? "" }),
      tag({ k: "maturity", label: "Ngày đáo hạn", type: "date", def: opts.maturity ?? "15/06/2029" }),
      ...settlementFields(opts.settlement ?? "15/09/2026", opts.tradeDate ?? "14/09/2026", opts.tPlus ?? "1"),
      tag({ k: "basis", label: "Quy ước đếm ngày (basis)", type: "sel", options: BASIS_OPTS, def: opts.basis ?? "1" }),
      tag({ k: "recordDate", label: "Ngày ĐKCC (tuỳ chọn)", type: "date", opt: true, def: "" }),
    ];
  };

  function failResult(badFields, fieldErrors, errors, warnings = []) {
    return { results: [], steps: [], formula: [], errors, warnings, badFields, fieldErrors };
  }

  function parseBondCore(vals, { needSchedule = true } = {}) {
    const errors = [], badFields = [], fieldErrors = {}, warnings = [];
    const addErr = (k, msg) => { if (k && !badFields.includes(k)) badFields.push(k); if (k && !fieldErrors[k]) fieldErrors[k] = msg; errors.push(msg); };
    const rs = BondForm.resolveSettlement(vals);
    warnings.push(...rs.warnings);
    if (rs.error) { rs.badFields.forEach(k => addErr(k, rs.error)); }
    if (!needSchedule) return { ok: !errors.length, settle: rs, errors, badFields, fieldErrors, warnings };

    const par = vals.par, rate = vals.rate;
    const redRaw = vals.redemption;
    const redemption = redRaw === "" || redRaw == null ? par : redRaw;
    const frequency = Number(vals.frequency), basis = Number(vals.basis);
    if (typeof par !== "number" || !Number.isFinite(par) || par <= 0) addErr("par", T("✖ Mệnh giá phải lớn hơn 0."));
    if (typeof redemption !== "number" || !Number.isFinite(redemption) || redemption <= 0) addErr("redemption", T("✖ Giá trị hoàn trả phải lớn hơn 0."));
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0) addErr("rate", T("✖ Lãi suất coupon phải lớn hơn hoặc bằng 0."));

    const matP = BondForm.parseDate(vals.maturity);
    if (matP.empty || !Number.isInteger(matP.jd)) addErr("maturity", T("✖ Ngày đáo hạn chưa đúng định dạng dd/mm/yyyy."));
    const issP = BondForm.parseDate(vals.issue);
    if (!issP.empty && !Number.isInteger(issP.jd)) addErr("issue", T("✖ Ngày phát hành chưa đúng định dạng dd/mm/yyyy."));
    const fcP = BondForm.parseDate(vals.firstCoupon);
    if (!fcP.empty && !Number.isInteger(fcP.jd)) addErr("firstCoupon", T("✖ Ngày trả lãi đầu chưa đúng định dạng dd/mm/yyyy."));
    const recP = BondForm.parseDate(vals.recordDate);
    if (!recP.empty && !Number.isInteger(recP.jd)) addErr("recordDate", T("✖ Ngày ĐKCC chưa đúng định dạng dd/mm/yyyy."));

    if (!errors.length && rs.jd >= matP.jd) {
      const sk = rs.mode === "trade" ? "tradeDate" : "settlement";
      const m = T("✖ Ngày thanh toán phải nhỏ hơn ngày đáo hạn.");
      addErr(sk, m); if (!badFields.includes("maturity")) badFields.push("maturity"); fieldErrors.maturity = m;
    }
    if (!errors.length && Number.isInteger(issP.jd) && issP.jd >= matP.jd) addErr("issue", T("✖ Ngày phát hành phải nhỏ hơn ngày đáo hạn."));
    if (!errors.length && Number.isInteger(issP.jd) && rs.jd < issP.jd) {
      const sk = rs.mode === "trade" ? "tradeDate" : "settlement";
      addErr(sk, T("✖ Ngày thanh toán nằm trước ngày phát hành."));
    }
    if (!errors.length && Number.isInteger(fcP.jd) && (fcP.jd > matP.jd || (Number.isInteger(issP.jd) && fcP.jd <= issP.jd))) {
      addErr("firstCoupon", T("✖ Ngày trả lãi đầu tiên phải nằm giữa ngày phát hành và ngày đáo hạn."));
    }

    return {
      ok: !errors.length,
      settle: rs,
      params: {
        par, redemption, rate, frequency, basis,
        settlement: rs.jd,
        maturity: matP.jd,
        issue: Number.isInteger(issP.jd) ? issP.jd : undefined,
        firstCoupon: Number.isInteger(fcP.jd) ? fcP.jd : undefined,
        recordDate: Number.isInteger(recP.jd) ? recP.jd : undefined,
      },
      errors, badFields, fieldErrors, warnings,
    };
  }

  function prependTradeStep(steps, formula, settle) {
    if (settle.mode !== "trade") return;
    steps.unshift(T("Ngày thanh toán từ ngày GD {t} + T+{n} phiên = {s}.", {
      t: DayCount.toVn(settle.tradeJd), n: settle.tPlus, s: DayCount.toVn(settle.jd),
    }));
    formula.unshift(false);
  }

  return { FREQ_OPTS, BASIS_OPTS, SETTLE_MODE_OPTS, TPLUS_OPTS, BOND_TYPE_OPTS, settlementFields, coreBondFields, parseBondCore, failResult, prependTradeStep };
})();
