// Bond tab calculators (1–3): Price from Yield, Yield from Price, and VN Bond Trade Settlement Amount.
const BondCalcsPricing = (() => {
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

  const priceSpec = {
    id: "bond-price-from-yield",
    title: "Giá từ lợi suất",
    kw: "price yield dirty clean accrued tpcp gg tt107 gia trai phieu loi suat",
    source: "TT 107/2020/TT-BTC Điều 13 · TT 30/2019/TT-BTC · Excel PRICE",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    hasSettlement: true,
    fields: [
      ...coreBondFields(),
      { k: "yieldRate", label: "Lợi suất đáo hạn (YTM)", type: "pct", def: 5.5 },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, priceSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(priceSpec, raw),
    run(vals) {
      const c = parseBondCore(vals);
      const y = vals.yieldRate;
      if (typeof y !== "number" || !Number.isFinite(y) || y <= -Number(vals.frequency || 1)) {
        const msg = T("✖ Lợi suất không hợp lệ (phải lớn hơn -f).");
        c.badFields.push("yieldRate"); c.fieldErrors.yieldRate = msg; c.errors.push(msg); c.ok = false;
      }
      if (!c.ok) return failResult(c.badFields, c.fieldErrors, c.errors, c.warnings);
      const pr = BondPricing.priceFromYield({ ...c.params, yieldRate: y });
      if (pr.error) return failResult(["yieldRate"], { yieldRate: "✖ " + pr.error }, ["✖ " + pr.error], c.warnings);
      const { clean, dirty, accrued, accruedRounded, ggFloor, exInterest, info } = pr.value;
      const isVnd = c.params.par >= 1000, dec = isVnd ? 2 : 6, u = isVnd ? "đ" : "";
      if (exInterest) c.warnings.push(T("Ngày thanh toán sau ngày ĐKCC — vùng không hưởng lãi (lãi dồn tích âm)."));
      const steps = [...pr.steps], formula = [...pr.formula];
      prependTradeStep(steps, formula, c.settle);
      if (isVnd) steps.push(T("Giá gộp lãi TPCP làm tròn xuống đơn vị đồng (GG, TT 107/2020): {g} đ.", { g: Num.fmt(ggFloor, 0) })), formula.push(false);
      const results = [
        R("Giá gộp lãi (Dirty Price)", dirty, dec, u),
        R("Giá sạch (Clean Price)", clean, dec, u),
        ...(isVnd ? [R("Giá gộp TPCP làm tròn xuống (GG)", ggFloor, 0, "đ")] : []),
        R("Lãi dồn tích (AI)", accrued, dec, u),
        ...(isVnd ? [R("Lãi dồn tích làm tròn (VSDC)", accruedRounded, 0, "đ")] : []),
        RT("Kỳ coupon (PCD → NCD)", `${DayCount.toVn(info.pcd)} → ${DayCount.toVn(info.ncd)}`),
        RT("Số ngày (A / E / DSC) · N kỳ", `${Num.fmt(info.coupDayBs, 0)} / ${Num.fmt(info.coupDays, 2)} / ${Num.fmt(info.coupDaysNc, 2)} · ${info.coupNum}`),
      ];
      return { results, steps, formula, errors: [], warnings: c.warnings, badFields: [], fieldErrors: {}, meta: T("✔ Còn {n} kỳ", { n: info.coupNum }) };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(priceSpec, res.badFields, res.fieldErrors, res.meta);
      BondForm.renderWarningsAndSource(box, res, priceSpec);
    },
  };

  const yieldSpec = {
    id: "bond-yield-from-price",
    title: "Lợi suất từ giá",
    kw: "ytm yield current price clean dirty loi suat dao han hien hanh",
    source: "Excel YIELD · TT 107/2020/TT-BTC Điều 13",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    hasSettlement: true,
    fields: [
      ...coreBondFields({ rate: 8, freq: "2", issue: "15/03/2025", maturity: "15/03/2028", settlement: "15/09/2026", tradeDate: "14/09/2026", tPlus: "1", basis: "1" }),
      { k: "priceType", label: "Loại giá nhập", type: "sel", options: [["clean", "Giá sạch (Clean Price)"], ["dirty", "Giá gộp lãi (Dirty Price)"]], def: "clean" },
      { k: "price", label: "Giá trái phiếu", type: "num", unit: "đ", def: 101500 },
      { k: "couponTaxRate", label: "Thuế lãi coupon (so sánh sau thuế)", type: "sel", options: [["0", "0% — TPCP (miễn thuế lãi)"], ["0.05", "5% — TPDN / TPRL (thuế đầu tư vốn)"]], def: "0.05" },
      { k: "callDate", label: "Ngày mua lại trước hạn Call/Put (tuỳ chọn)", type: "date", opt: true, def: "" },
      { k: "callPrice", label: "Giá mua lại trước hạn (tuỳ chọn, trống = Mệnh giá)", type: "num", unit: "đ", opt: true, def: "", showWhen: v => String(v.callDate ?? "").trim() !== "" },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, yieldSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(yieldSpec, raw),
    run(vals) {
      const c = parseBondCore(vals);
      const p = vals.price;
      if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) {
        const msg = T("✖ Giá trái phiếu phải lớn hơn 0.");
        c.badFields.push("price"); c.fieldErrors.price = msg; c.errors.push(msg); c.ok = false;
      }
      const callP = BondForm.parseDate(vals.callDate);
      if (!callP.empty && !Number.isInteger(callP.jd)) {
        const msg = T("✖ Ngày mua lại trước hạn chưa đúng định dạng dd/mm/yyyy.");
        c.badFields.push("callDate"); c.fieldErrors.callDate = msg; c.errors.push(msg); c.ok = false;
      }
      if (!c.ok) return failResult(c.badFields, c.fieldErrors, c.errors, c.warnings);
      const pType = vals.priceType === "dirty" ? "dirty" : "clean";
      const yr = BondPricing.yieldFromPrice({ ...c.params, price: p, priceType: pType });
      if (yr.error) return failResult(["price"], { price: "✖ " + yr.error }, ["✖ " + yr.error], c.warnings);
      const { value: ytm, clean, dirty, accrued, info } = yr;
      const isVnd = c.params.par >= 1000, dec = isVnd ? 2 : 6, u = isVnd ? "đ" : "";
      const currentYield = clean > 0 ? (c.params.par * c.params.rate) / clean : NaN;
      if (info.exInterest) c.warnings.push(T("Ngày thanh toán sau ngày ĐKCC — vùng không hưởng lãi (lãi dồn tích âm)."));
      const steps = [...yr.steps], formula = [...yr.formula];
      prependTradeStep(steps, formula, c.settle);
      if (Number.isFinite(currentYield)) {
        steps.push(T("Lợi suất hiện hành = Coupon năm / Giá sạch = {c} / {p} = {cy}.", {
          c: Num.fmt(c.params.par * c.params.rate, 2), p: Num.fmt(clean, dec), cy: Num.pct(currentYield, 4),
        }));
        formula.push(false);
      }
      const cTax = Number(vals.couponTaxRate);
      let afterTax = null;
      if (Number.isFinite(cTax) && cTax > 0) {
        const at = BondPricing.afterTaxYield({ ...c.params, price: p, priceType: pType, couponTaxRate: cTax });
        if (!at.error && Number.isFinite(at.value)) {
          afterTax = at.value;
          steps.push(T("YTM sau thuế lãi coupon {t} (coupon ròng {r}): {y} (chênh {d} bps so với trước thuế).", {
            t: Num.pct(cTax, 0), r: Num.pct(at.netRate, 4), y: Num.pct(afterTax, 4), d: Num.fmt((afterTax - ytm) * 10000, 1),
          }));
          formula.push(false);
        }
      }
      let ytc = null, ytw = null;
      if (Number.isInteger(callP.jd)) {
        if (callP.jd <= c.params.settlement || callP.jd >= c.params.maturity) {
          c.warnings.push(T("Ngày mua lại trước hạn cần nằm giữa ngày thanh toán và ngày đáo hạn để tính YTC."));
        } else {
          const callRed = typeof vals.callPrice === "number" && vals.callPrice > 0 ? vals.callPrice : c.params.par;
          const cr = BondPricing.yieldFromPrice({ ...c.params, maturity: callP.jd, redemption: callRed, price: p, priceType: pType });
          if (!cr.error && Number.isFinite(cr.value)) {
            ytc = cr.value;
            ytw = Math.min(ytm, ytc);
            steps.push(T("Lợi suất đến ngày mua lại {d} (giá hoàn trả {r}): YTC = {ytc}; Yield-to-Worst (YTW) = {ytw}.", {
              d: DayCount.toVn(callP.jd), r: Num.fmt(callRed, dec), ytc: Num.pct(ytc, 4), ytw: Num.pct(ytw, 4),
            }));
            formula.push(false);
          }
        }
      }
      const results = [
        RP("Lợi suất đáo hạn (YTM)", ytm, 4),
        ...(afterTax != null ? [RP("YTM sau thuế coupon", afterTax, 4)] : []),
        ...(ytc != null ? [RP("Lợi suất mua lại trước hạn (YTC/YTP)", ytc, 4), RP("Lợi suất thấp nhất (YTW)", ytw, 4)] : []),
        Number.isFinite(currentYield) ? RP("Lợi suất hiện hành (Current Yield)", currentYield, 4) : RT("Lợi suất hiện hành (Current Yield)", "—"),
        R("Giá sạch (Clean Price)", clean, dec, u),
        R("Giá gộp lãi (Dirty Price)", dirty, dec, u),
        R("Lãi dồn tích (AI)", accrued, dec, u),
        RT("Số ngày (A / E / DSC) · N kỳ", `${Num.fmt(info.coupDayBs, 0)} / ${Num.fmt(info.coupDays, 2)} / ${Num.fmt(info.coupDaysNc, 2)} · ${info.coupNum}`),
      ];
      return { results, steps, formula, errors: [], warnings: c.warnings, badFields: [], fieldErrors: {}, meta: T("✔ YTM {y}", { y: Num.pct(ytm, 4) }) };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(yieldSpec, res.badFields, res.fieldErrors, res.meta);
      BondForm.renderWarningsAndSource(box, res, yieldSpec);
    },
  };

  const settlementSpec = {
    id: "bond-settlement",
    title: "Tiền thanh toán giao dịch",
    kw: "settlement fee tax qd1541 nd253 tprl tpcp tpdn phi so thue tien thanh toan",
    source: "QĐ 1541/QĐ-BTC · TT 83/2024/TT-BTC · NĐ 253/2026/NĐ-CP Điều 54",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    hasSettlement: true,
    fields: [
      { k: "bondType", label: "Loại trái phiếu", type: "sel", options: BOND_TYPE_OPTS, def: "tprl" },
      { k: "side", label: "Chiều giao dịch", type: "sel", options: [["buy", "Mua (bên mua trả)"], ["sell", "Bán (bên bán nhận)"]], def: "sell" },
      { k: "quantity", label: "Khối lượng trái phiếu", type: "num", unit: "TP", def: 10 },
      { k: "priceMode", label: "Cách xác định đơn giá", type: "sel", options: [["clean", "Giá sạch + tự tính lãi dồn tích"], ["dirty", "Nhập thẳng giá gộp lãi"], ["yield", "Tính đơn giá từ lợi suất YTM"], ["target-net", "Tính ngược từ tổng tiền thanh toán mục tiêu"]], def: "clean" },
      { k: "price", label: "Đơn giá giao dịch", type: "num", unit: "đ", def: 100500000, showWhen: v => v.priceMode !== "yield" && v.priceMode !== "target-net" },
      { k: "yieldRate", label: "Lợi suất đáo hạn (YTM)", type: "pct", def: 5.5, showWhen: v => v.priceMode === "yield" },
      { k: "targetNet", label: "Tổng tiền thanh toán ròng mục tiêu", type: "num", unit: "đ", def: 1030000000, showWhen: v => v.priceMode === "target-net" },
      { k: "brokerFeeRate", label: "Phí môi giới CTCK (tham số)", type: "pct", def: 0.02 },
      { k: "includeExchangeInBroker", label: "Gộp phí Sở vào phí môi giới", type: "sel", options: [["no", "Cộng thêm phí Sở riêng"], ["yes", "Phí môi giới đã gồm phí Sở"]], def: "no" },
      ...coreBondFields({
        noRedemption: true, par: 100000000, rate: 9.5, freq: "2",
        issue: "15/03/2025", maturity: "15/09/2028", settlement: "19/06/2026", tradeDate: "19/06/2026", tPlus: "0", basis: "3",
        showWhen: v => v.priceMode !== "dirty",
      }),
    ],
    defaults(ctx) {
      const d = Calc.defaults(settlementSpec);
      if (ctx && ctx.profile && Number.isFinite(ctx.profile.bondBrokerFeeRate)) d.brokerFeeRate = ctx.profile.bondBrokerFeeRate;
      return d;
    },
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, settlementSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(settlementSpec, raw),
    run(vals) {
      const mode = ["dirty", "yield", "target-net"].includes(vals.priceMode) ? vals.priceMode : "clean";
      const c = parseBondCore(vals, { needSchedule: mode !== "dirty" });
      if (typeof vals.quantity !== "number" || !Number.isFinite(vals.quantity) || vals.quantity <= 0) {
        const msg = T("✖ Khối lượng trái phiếu phải lớn hơn 0.");
        c.badFields.push("quantity"); c.fieldErrors.quantity = msg; c.errors.push(msg); c.ok = false;
      }
      if (typeof vals.brokerFeeRate !== "number" || !Number.isFinite(vals.brokerFeeRate) || vals.brokerFeeRate < 0) {
        const msg = T("✖ Phí môi giới phải lớn hơn hoặc bằng 0.");
        c.badFields.push("brokerFeeRate"); c.fieldErrors.brokerFeeRate = msg; c.errors.push(msg); c.ok = false;
      }
      if ((mode === "clean" || mode === "dirty") && (typeof vals.price !== "number" || !Number.isFinite(vals.price) || vals.price <= 0)) {
        const msg = T("✖ Đơn giá giao dịch phải lớn hơn 0.");
        c.badFields.push("price"); c.fieldErrors.price = msg; c.errors.push(msg); c.ok = false;
      }
      if (mode === "yield" && (typeof vals.yieldRate !== "number" || !Number.isFinite(vals.yieldRate) || vals.yieldRate <= -Number(vals.frequency || 1))) {
        const msg = T("✖ Lợi suất không hợp lệ (phải lớn hơn -f).");
        c.badFields.push("yieldRate"); c.fieldErrors.yieldRate = msg; c.errors.push(msg); c.ok = false;
      }
      if (mode === "target-net" && (typeof vals.targetNet !== "number" || !Number.isFinite(vals.targetNet) || vals.targetNet <= 0)) {
        const msg = T("✖ Tổng tiền thanh toán mục tiêu phải lớn hơn 0.");
        c.badFields.push("targetNet"); c.fieldErrors.targetNet = msg; c.errors.push(msg); c.ok = false;
      }
      if (!c.ok) return failResult(c.badFields, c.fieldErrors, c.errors, c.warnings);

      const steps = [], formula = [];
      prependTradeStep(steps, formula, c.settle);
      if (mode === "target-net") {
        const rev = BondPricing.solveFromTargetNet({
          ...c.params, targetNet: vals.targetNet, quantity: vals.quantity,
          side: vals.side === "sell" ? "sell" : "buy", bondType: vals.bondType,
          brokerFeeRate: vals.brokerFeeRate, includeExchangeInBroker: vals.includeExchangeInBroker === "yes",
        });
        if (rev.error) return failResult(["targetNet"], { targetNet: "✖ " + rev.error }, ["✖ " + rev.error], c.warnings);
        steps.push(...rev.steps); formula.push(...rev.formula);
        if (rev.value.exInterest) c.warnings.push(T("Ngày thanh toán sau ngày ĐKCC — vùng không hưởng lãi (lãi dồn tích âm)."));
        const { dirtyPerBond, cleanPerBond, accruedRounded, ytm, settlement: stVal } = rev.value;
        const results = [
          R("Đơn giá sạch suy ngược (Clean / TP)", cleanPerBond, 0, "đ"),
          R("Đơn giá thanh toán (Dirty / TP)", dirtyPerBond, 0, "đ"),
          ...(ytm != null ? [RP("Lợi suất đáo hạn tương ứng (YTM)", ytm, 4)] : []),
          R("Lãi dồn tích làm tròn / TP", accruedRounded, 0, "đ"),
          R(vals.side === "sell" ? "Tiền thực nhận kiểm chứng" : "Tiền phải trả kiểm chứng", stVal.net, 0, "đ"),
          R("Tổng giá trị giao dịch gộp", stVal.gross, 0, "đ"),
          R("Tổng phí giao dịch", stVal.totalFee, 0, "đ"),
          R("Thuế TNCN bán (0,1%)", stVal.tax, 0, "đ"),
        ];
        return { results, steps, formula, errors: [], warnings: c.warnings, badFields: [], fieldErrors: {}, meta: T("✔ {d}", { d: DayCount.toVn(c.settle.jd) }) };
      }
      let dirtyPerBond = vals.price, aiShown = null;
      if (mode === "yield") {
        const pr = BondPricing.priceFromYield({ ...c.params, yieldRate: vals.yieldRate });
        if (pr.error) return failResult(["yieldRate"], { yieldRate: "✖ " + pr.error }, ["✖ " + pr.error], c.warnings);
        steps.push(...pr.steps); formula.push(...pr.formula);
        aiShown = pr.value.accruedRounded;
        dirtyPerBond = vals.bondType === "tpcp" ? pr.value.ggFloor : BondPricing.roundHalfUp(pr.value.dirty);
        if (pr.value.exInterest) c.warnings.push(T("Ngày thanh toán sau ngày ĐKCC — vùng không hưởng lãi (lãi dồn tích âm)."));
      } else if (mode === "clean") {
        const aiRes = BondPricing.accruedInterest(c.params);
        if (aiRes.error) { const sk = c.settle.mode === "trade" ? "tradeDate" : "settlement"; return failResult([sk], { [sk]: "✖ " + aiRes.error }, ["✖ " + aiRes.error], c.warnings); }
        steps.push(...aiRes.steps); formula.push(...aiRes.formula);
        aiShown = aiRes.rounded;
        dirtyPerBond = vals.price + aiRes.rounded;
        steps.push(T("Đơn giá thanh toán = Giá sạch {c} + Lãi dồn tích làm tròn {a} = {d} đ.", {
          c: Num.fmt(vals.price, 0), a: Num.fmt(aiRes.rounded, 0), d: Num.fmt(dirtyPerBond, 0),
        }));
        formula.push(false);
        if (aiRes.exInterest) c.warnings.push(T("Ngày thanh toán sau ngày ĐKCC — vùng không hưởng lãi (lãi dồn tích âm)."));
      }

      const st = BondPricing.settlementAmount({
        dirtyPerBond, quantity: vals.quantity, side: vals.side === "sell" ? "sell" : "buy",
        bondType: vals.bondType, brokerFeeRate: vals.brokerFeeRate, includeExchangeInBroker: vals.includeExchangeInBroker === "yes",
      });
      if (st.error) return failResult(["price"], { price: "✖ " + st.error }, ["✖ " + st.error], c.warnings);
      steps.push(...st.steps); formula.push(...st.formula);
      const { gross, exchangeFee, brokerFee, totalFee, tax, net } = st.value;
      const results = [
        R(vals.side === "sell" ? "Tiền bên bán thực nhận" : "Tiền bên mua phải trả", net, 0, "đ"),
        R("Tổng giá trị giao dịch gộp", gross, 0, "đ"),
        R("Đơn giá thanh toán (Dirty / TP)", dirtyPerBond, 0, "đ"),
        ...(aiShown != null ? [R("Lãi dồn tích làm tròn / TP", aiShown, 0, "đ")] : []),
        R("Phí giao dịch Sở", exchangeFee, 0, "đ"),
        R("Phí môi giới CTCK", brokerFee, 0, "đ"),
        R("Tổng phí giao dịch", totalFee, 0, "đ"),
        R("Thuế TNCN bán (0,1%)", tax, 0, "đ"),
      ];
      return { results, steps, formula, errors: [], warnings: c.warnings, badFields: [], fieldErrors: {}, meta: T("✔ {d}", { d: DayCount.toVn(c.settle.jd) }) };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(settlementSpec, res.badFields, res.fieldErrors, res.meta);
      BondForm.renderWarningsAndSource(box, res, settlementSpec);
    },
  };

  return { FREQ_OPTS, BASIS_OPTS, SETTLE_MODE_OPTS, TPLUS_OPTS, settlementFields, coreBondFields, parseBondCore, failResult, prependTradeStep, specs: [priceSpec, yieldSpec, settlementSpec] };
})();
