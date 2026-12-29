// Bond tab calculators (1–3): Price from Yield, Yield from Price, and VN Bond Trade Settlement Amount.
const BondCalcsPricing = (() => {
  const { FREQ_OPTS, BASIS_OPTS, SETTLE_MODE_OPTS, TPLUS_OPTS, BOND_TYPE_OPTS, settlementFields, coreBondFields, parseBondCore, failResult, prependTradeStep } = BondPricingFields;

  const ODD_NOTE = "Kỳ trả lãi đầu là kỳ lẻ nhưng Excel không nhận bộ ngày này, hàm bên trên coi mọi kỳ là kỳ chuẩn nên số có thể khác.";

  function onCouponCycle(p, first) {
    const eom = DayCount.isEndOfMonth(p.maturity);
    let d = p.maturity;
    for (let k = 1; d > first; k++) d = DayCount.addMonths(p.maturity, -k * 12 / p.frequency, eom);
    return d === first;
  }

  // First coupon date for Excel ODDF*, which needs issue < settlement < first coupon < maturity on the maturity's cycle.
  function oddFirstDate(p, info) {
    const first = info && info.oddFirst ? info.ncd : NaN;
    return Number.isInteger(p.issue) && p.issue < p.settlement && p.settlement < first && first < p.maturity && onCouponCycle(p, first) ? first : null;
  }

  function accrintItem(p, info, s) {
    const label = "Lãi dồn tích (ACCRINT)";
    const inFirst = Number.isInteger(p.issue) && (p.issue === info.pcd || (Number.isInteger(p.firstCoupon) && p.settlement <= p.firstCoupon));
    const accStart = inFirst ? p.issue : info.pcd;
    const accFirst = inFirst && Number.isInteger(p.firstCoupon) ? p.firstCoupon : info.ncd;
    if (accStart >= p.settlement || p.rate <= 0) {
      return { label, formula: "=0", note: "Lãi dồn tích bằng 0 vì thanh toán đúng ngày đầu kỳ hoặc coupon 0%. Hàm ACCRINT báo #NUM! ở trường hợp này." };
    }
    return {
      label,
      formula: SecExport.fnCall("ACCRINT", [
        SecExport.fmtDate(accStart, s), SecExport.fmtDate(accFirst, s),
        SecExport.fmtDate(p.settlement, s), SecExport.fmtNum(p.rate, 8, s),
        SecExport.fmtNum(p.par, 4, s), String(p.frequency), String(p.basis),
      ], s),
      note: inFirst
        ? "Excel không làm tròn lãi dồn tích đến đồng, không dời ngày nghỉ."
        : "Dùng PCD và NCD của kỳ coupon hiện tại để ra lãi dồn tích 1 kỳ. Excel không làm tròn đến đồng, không dời ngày nghỉ.",
    };
  }

  const priceSpec = {
    id: "bond-price-from-yield",
    title: "Giá từ lợi suất",
    kw: "price yield dirty clean accrued tpcp gg tt107 gia trai phieu loi suat tin phieu t-bill tbill zero coupon",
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
    excel(vals, res, ctx, sep) {
      if (typeof SecExport === "undefined") return [];
      const c = parseBondCore(vals);
      if (!c.ok || typeof vals.yieldRate !== "number" || !Number.isFinite(vals.yieldRate)) return [];
      const p = c.params, f = p.frequency, b = p.basis;
      const s = sep || SecExport.defaultSep();
      const red100 = (p.redemption / p.par) * 100;
      const baseNote = "Excel tính trên 100 mệnh giá, không làm tròn lãi dồn tích đến đồng, không dời ngày nghỉ.";
      const out = [];
      const pr = BondPricing.priceFromYield({ ...p, yieldRate: vals.yieldRate });
      const curInfo = pr.value && pr.value.info, oddFirst = oddFirstDate(p, curInfo);
      if (oddFirst != null) {
        out.push({
          label: "Giá sạch kỳ đầu lẻ (ODDFPRICE)",
          formula: SecExport.fnCall("ODDFPRICE", [
            SecExport.fmtDate(p.settlement, s), SecExport.fmtDate(p.maturity, s),
            SecExport.fmtDate(p.issue, s), SecExport.fmtDate(oddFirst, s),
            SecExport.fmtNum(p.rate, 8, s), SecExport.fmtNum(vals.yieldRate, 8, s),
            SecExport.fmtNum(red100, 6, s), String(f), String(b),
          ], s),
          note: baseNote,
        });
      } else {
        out.push({
          label: "Giá sạch (PRICE)",
          formula: SecExport.fnCall("PRICE", [
            SecExport.fmtDate(p.settlement, s), SecExport.fmtDate(p.maturity, s),
            SecExport.fmtNum(p.rate, 8, s), SecExport.fmtNum(vals.yieldRate, 8, s),
            SecExport.fmtNum(red100, 6, s), String(f), String(b),
          ], s),
          note: curInfo && curInfo.oddFirst ? ODD_NOTE : baseNote,
        });
      }
      if (!pr.error && curInfo) out.push(accrintItem(p, curInfo, s));
      return out;
    },
  };

  const yieldSpec = {
    id: "bond-yield-from-price",
    title: "Lợi suất từ giá",
    kw: "ytm ytc yield current price clean dirty loi suat dao han hien hanh",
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
    excel(vals, res, ctx, sep) {
      if (typeof SecExport === "undefined") return [];
      const c = parseBondCore(vals);
      if (!c.ok || typeof vals.price !== "number" || !Number.isFinite(vals.price) || vals.price <= 0) return [];
      const p = c.params, s = sep || SecExport.defaultSep();
      const yr = BondPricing.yieldFromPrice({ ...p, price: vals.price, priceType: vals.priceType === "dirty" ? "dirty" : "clean" });
      if (yr.error) return [];
      const pr100 = (yr.clean / p.par) * 100;
      const red100 = (p.redemption / p.par) * 100;
      const oddFirst = oddFirstDate(p, yr.info);
      return [{
        label: oddFirst != null ? "Lợi suất đáo hạn kỳ đầu lẻ (ODDFYIELD)" : "Lợi suất đáo hạn (YIELD)",
        formula: SecExport.fnCall(oddFirst != null ? "ODDFYIELD" : "YIELD", [
          SecExport.fmtDate(p.settlement, s), SecExport.fmtDate(p.maturity, s),
          ...(oddFirst != null ? [SecExport.fmtDate(p.issue, s), SecExport.fmtDate(oddFirst, s)] : []),
          SecExport.fmtNum(p.rate, 8, s), SecExport.fmtNum(pr100, 6, s),
          SecExport.fmtNum(red100, 6, s), String(p.frequency), String(p.basis),
        ], s),
        note: oddFirst == null && yr.info.oddFirst ? ODD_NOTE : "Excel tính trên 100 mệnh giá (dùng giá sạch Clean Price), không làm tròn lãi dồn tích đến đồng, không dời ngày nghỉ.",
      }];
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
    excel(vals, res, ctx, sep) {
      if (typeof SecExport === "undefined" || vals.priceMode !== "clean") return [];
      const c = parseBondCore(vals, { needSchedule: true });
      if (!c.ok) return [];
      const p = c.params, s = sep || SecExport.defaultSep();
      const aiRes = BondPricing.accruedInterest(p);
      return aiRes.error || !aiRes.info ? [] : [accrintItem(p, aiRes.info, s)];
    },
  };

  return { FREQ_OPTS, BASIS_OPTS, SETTLE_MODE_OPTS, TPLUS_OPTS, settlementFields, coreBondFields, parseBondCore, failResult, prependTradeStep, specs: [priceSpec, yieldSpec, settlementSpec] };
})();
