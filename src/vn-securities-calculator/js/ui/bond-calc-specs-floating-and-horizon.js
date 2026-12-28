// Bond tab calculators (6–7): Floating-Rate Note schedule & estimated price (+ CSV) and Horizon Return with coupon reinvestment.
const BondCalcsFloatHorizon = (() => {
  function renderFloatingTable(box, extra) {
    if (!extra || !extra.rows || !extra.rows.length) return;
    const { rows, totals, hasPv } = extra;
    const bar = document.createElement("div"); bar.className = "bond-tbl-bar";
    const h = document.createElement("h3"); h.textContent = T("Lịch trả lãi thả nổi ({n} kỳ)", { n: rows.length });
    const btn = document.createElement("button"); btn.type = "button"; btn.textContent = T("⬇ Tải CSV");
    btn.onclick = () => {
      const headers = [
        T("Kỳ"), T("Từ ngày"), T("Đến ngày"), T("Ngày trả thực tế"), T("Số ngày"),
        T("Lãi suất (%)"), T("Nguồn lãi suất"), T("Coupon làm tròn"), T("Gốc"), T("Tổng dòng tiền"),
        ...(hasPv ? [T("Hiện giá (PV)")] : []),
      ];
      const csvRows = rows.map(r => [
        r.index, DayCount.toVn(r.accrualStart), DayCount.toVn(r.accrualEnd), DayCount.toVn(r.payDate), r.days,
        Number((r.rate * 100).toFixed(4)), r.assumed ? T("Giả định") : T("Đã chốt"),
        r.couponRounded, r.principal, r.totalCashflow,
        ...(hasPv ? [Number.isFinite(r.pv) ? Number(r.pv.toFixed(2)) : ""] : []),
      ]);
      BondForm.downloadCsv("bond-floating-schedule.csv", headers, csvRows);
    };
    bar.append(h, btn);

    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const c of [T("Kỳ"), T("Từ ngày"), T("Đến ngày"), T("Ngày trả"), T("Số ngày"), T("Lãi suất"), T("Coupon"), T("Gốc"), T("Tổng CF"), ...(hasPv ? [T("PV")] : [])]) {
      const th = document.createElement("th"); th.textContent = c; hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = document.createElement("tr");
      const addCell = (txt, cls, badge) => {
        const td = document.createElement("td"); if (cls) td.className = cls;
        td.textContent = txt;
        if (badge) {
          const sp = document.createElement("span"); sp.className = "bond-tag " + badge.cls;
          sp.textContent = badge.text; if (badge.title) sp.title = badge.title;
          td.append(sp);
        }
        tr.append(td);
      };
      addCell(String(r.index), "l");
      addCell(DayCount.toVn(r.accrualStart), "l");
      addCell(DayCount.toVn(r.accrualEnd), "l");
      addCell(DayCount.toVn(r.payDate), "l", r.rolled ? { cls: "rolled", text: "↻", title: T("Dời ngày nghỉ từ {d}", { d: DayCount.toVn(r.unadjustedEnd) }) } : null);
      addCell(Num.fmt(r.days, 0));
      addCell(Num.pct(r.rate, 3), null, r.assumed ? { cls: "", text: T("Giả định") } : { cls: "fixed", text: T("Đã chốt") });
      addCell(Num.fmt(r.couponRounded, 0));
      addCell(Num.fmt(r.principal, 0));
      addCell(Num.fmt(r.totalCashflow, 0));
      if (hasPv) addCell(Number.isFinite(r.pv) ? Num.fmt(r.pv, 0) : "—");
      tbody.append(tr);
    }
    const totTr = document.createElement("tr"); totTr.className = "tot-row";
    const td0 = document.createElement("td"); td0.colSpan = 4; td0.className = "l"; td0.textContent = T("Tổng cộng");
    totTr.append(td0);
    for (const val of [Num.fmt(totals.days, 0), "", Num.fmt(totals.coupon, 0), Num.fmt(totals.principal, 0), Num.fmt(totals.cf, 0), ...(hasPv ? [Num.fmt(totals.pv, 0)] : [])]) {
      const td = document.createElement("td"); td.textContent = val; totTr.append(td);
    }
    tbody.append(totTr);
    tbl.append(thead, tbody); wrap.append(tbl); box.append(bar, wrap);
  }

  const floatingSpec = {
    id: "bond-floating",
    title: "Trái phiếu thả nổi",
    kw: "floating frn ref spread tprl tha noi lai tham chieu bien do",
    source: "Phương án phát hành TPDN/TPRL · Thông lệ chi trả lãi VSDC",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    hasSettlement: true,
    fields: [
      { k: "par", label: "Mệnh giá", type: "num", unit: "đ", def: 100000000 },
      { k: "issue", label: "Ngày phát hành", type: "date", def: "15/02/2026" },
      { k: "firstCoupon", label: "Ngày trả lãi đầu (kỳ lẻ, tuỳ chọn)", type: "date", opt: true, def: "" },
      { k: "maturity", label: "Ngày đáo hạn", type: "date", def: "15/02/2027" },
      { k: "frequency", label: "Tần suất trả lãi", type: "sel", options: BondCalcsPricing.FREQ_OPTS, def: "2" },
      { k: "basis", label: "Quy ước đếm ngày (basis)", type: "sel", options: BondCalcsPricing.BASIS_OPTS, def: "3" },
      { k: "refRate", label: "Lãi suất tham chiếu (giả định)", type: "pct", def: 6.5 },
      { k: "spread", label: "Biên độ (Spread)", type: "pct", def: 2.5 },
      { k: "periodRates", label: "Lãi suất các kỳ đã chốt (%, tuỳ chọn)", type: "list", opt: true, def: "", placeholder: "Vd: 9,2  8,8 (để trống = dùng tham chiếu + biên độ)" },
      { k: "adjustRule", label: "Quy tắc ngày nghỉ trả lãi", type: "sel", options: BondCalcsRiskFlow.ADJUST_OPTS, def: "following" },
      { k: "adjusted", label: "Điều chỉnh lãi theo ngày trả", type: "sel", options: BondCalcsRiskFlow.ADJ_INT_OPTS, def: "no" },
      ...BondCalcsPricing.settlementFields("15/02/2026", "13/02/2026", "0"),
      { k: "discountYield", label: "Lợi suất chiết khấu ước tính giá (tuỳ chọn)", type: "pct", opt: true, def: 9 },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, floatingSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(floatingSpec, raw),
    run(vals) {
      const errors = [], badFields = [], fieldErrors = {}, warnings = [];
      const addErr = (k, m) => { if (!badFields.includes(k)) badFields.push(k); if (!fieldErrors[k]) fieldErrors[k] = m; errors.push(m); };
      const par = vals.par, refRate = vals.refRate, spread = vals.spread;
      const frequency = Number(vals.frequency), basis = Number(vals.basis);
      if (typeof par !== "number" || !Number.isFinite(par) || par <= 0) addErr("par", T("✖ Mệnh giá phải lớn hơn 0."));
      if (typeof refRate !== "number" || !Number.isFinite(refRate)) addErr("refRate", T("✖ Lãi suất tham chiếu phải là số hợp lệ."));
      if (typeof spread !== "number" || !Number.isFinite(spread)) addErr("spread", T("✖ Biên độ phải là số hợp lệ."));
      const issP = BondForm.parseDate(vals.issue), matP = BondForm.parseDate(vals.maturity), fcP = BondForm.parseDate(vals.firstCoupon);
      if (issP.empty || !Number.isInteger(issP.jd)) addErr("issue", T("✖ Ngày phát hành chưa đúng định dạng dd/mm/yyyy."));
      if (matP.empty || !Number.isInteger(matP.jd)) addErr("maturity", T("✖ Ngày đáo hạn chưa đúng định dạng dd/mm/yyyy."));
      if (!fcP.empty && !Number.isInteger(fcP.jd)) addErr("firstCoupon", T("✖ Ngày trả lãi đầu chưa đúng định dạng dd/mm/yyyy."));
      if (!errors.length && issP.jd >= matP.jd) { const m = T("✖ Ngày phát hành phải nhỏ hơn ngày đáo hạn."); addErr("issue", m); if (!badFields.includes("maturity")) badFields.push("maturity"); fieldErrors.maturity = m; }
      if (!errors.length && Number.isInteger(fcP.jd) && (fcP.jd > matP.jd || fcP.jd <= issP.jd)) addErr("firstCoupon", T("✖ Ngày trả lãi đầu tiên phải nằm giữa ngày phát hành và ngày đáo hạn."));
      if (!errors.length && refRate + spread < 0) { const m = T("✖ Lãi suất thả nổi giả định không được âm."); addErr("refRate", m); if (!badFields.includes("spread")) badFields.push("spread"); fieldErrors.spread = m; }
      let periodRates = [];
      if (vals.periodRates !== "" && vals.periodRates != null) {
        if (!Array.isArray(vals.periodRates) || vals.periodRates.some(x => !Number.isFinite(x) || x < 0)) addErr("periodRates", T("✖ Danh sách lãi suất đã chốt phải là các số ≥ 0 (%)."));
        else periodRates = vals.periodRates.map(x => x / 100);
      }
      const hasDisc = vals.discountYield !== "" && vals.discountYield != null;
      let rs = null;
      if (hasDisc) {
        if (typeof vals.discountYield !== "number" || !Number.isFinite(vals.discountYield) || vals.discountYield <= -frequency) addErr("discountYield", T("✖ Lợi suất chiết khấu phải lớn hơn -f."));
        rs = BondForm.resolveSettlement(vals);
        warnings.push(...rs.warnings);
        if (rs.error) rs.badFields.forEach(k => addErr(k, rs.error));
        else if (Number.isInteger(matP.jd) && rs.jd >= matP.jd) addErr(rs.mode === "trade" ? "tradeDate" : "settlement", T("✖ Ngày thanh toán phải nhỏ hơn ngày đáo hạn."));
      }
      if (errors.length) return BondCalcsPricing.failResult(badFields, fieldErrors, errors, warnings);

      const fr = BondRisk.floatingSchedule({
        par, issue: issP.jd, maturity: matP.jd, firstCoupon: Number.isInteger(fcP.jd) ? fcP.jd : undefined,
        frequency, basis, refRate, spread, periodRates, adjustRule: vals.adjustRule || "following", adjusted: vals.adjusted === "yes",
      });
      if (fr.error) return BondCalcsPricing.failResult(["refRate"], { refRate: "✖ " + fr.error }, ["✖ " + fr.error], warnings);

      const steps = [...fr.steps], formula = [...fr.formula];
      if (rs) BondCalcsPricing.prependTradeStep(steps, formula, rs);
      let dirtyEst = NaN, aiEst = 0, cleanEst = NaN, rolledCount = 0;
      const rows = fr.value.rows.map(r => ({ ...r, pv: NaN }));
      for (const r of rows) if (r.rolled) rolledCount++;
      if (rolledCount > 0) warnings.push(T("Có {n} kỳ trả lãi rơi vào cuối tuần / ngày nghỉ và đã dời ngày chi trả theo quy tắc {r}.", { n: rolledCount, r: vals.adjustRule || "following" }));

      if (hasDisc && rs && Number.isInteger(rs.jd)) {
        const y = vals.discountYield;
        dirtyEst = 0;
        for (const r of rows) {
          if (r.accrualEnd <= rs.jd) continue;
          if (rs.jd >= r.accrualStart && rs.jd < r.accrualEnd) {
            const elapsed = DayCount.dayDiff(r.accrualStart, rs.jd, basis);
            aiEst = r.coupon * (elapsed / Math.max(1, r.days));
          }
          const yf = DayCount.yearFrac(rs.jd, r.accrualEnd, basis).value;
          const pv = (r.coupon + r.principal) / (1 + y / frequency) ** (Math.max(0, yf) * frequency);
          r.pv = pv; dirtyEst += pv;
        }
        cleanEst = dirtyEst - aiEst;
        steps.push(T("Ước tính giá tại {d} với lợi suất chiết khấu {y}: Dirty = {dt}, AI = {ai}, Clean = {cl}.", {
          d: DayCount.toVn(rs.jd), y: Num.pct(y, 4), dt: Num.fmt(dirtyEst, 0), ai: Num.fmt(aiEst, 0), cl: Num.fmt(cleanEst, 0),
        }));
        formula.push(false);
      }

      const first = fr.value.firstPeriod;
      const totDays = rows.reduce((a, r) => a + r.days, 0);
      const results = [
        first ? R("Coupon kỳ đầu (làm tròn)", first.couponRounded, 0, "đ") : RT("Coupon kỳ đầu (làm tròn)", "—"),
        RP("Lãi suất giả định (tham chiếu + spread)", refRate + spread, 3),
        ...(Number.isFinite(dirtyEst) ? [R("Giá gộp ước tính (Dirty)", dirtyEst, 0, "đ"), R("Giá sạch ước tính (Clean)", cleanEst, 0, "đ")] : []),
        R("Tổng tiền lãi mọi kỳ", fr.value.totalInterestRounded, 0, "đ"),
        R("Tổng dòng tiền (gốc + lãi)", fr.value.totalCashflow, 0, "đ"),
      ];
      return {
        results, steps, formula, errors: [], warnings, badFields: [], fieldErrors: {},
        meta: T("✔ {n} kỳ", { n: rows.length }),
        extra: { rows, totals: { days: totDays, coupon: fr.value.totalInterestRounded, principal: par, cf: fr.value.totalCashflow, pv: dirtyEst }, hasPv: Number.isFinite(dirtyEst) },
      };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(floatingSpec, res.badFields, res.fieldErrors, res.meta);
      renderFloatingTable(box, res.extra);
      BondForm.renderWarningsAndSource(box, res, floatingSpec);
    },
  };

  function parseCouponLines(text, buyDirty) {
    const out = [], errors = [], hits = [];
    const lines = String(text ?? "").split(/\r?\n/);
    lines.forEach((raw, idx) => {
      const line = raw.trim();
      if (!line) return;
      const m = /^(\S+?)(?:\s*[:;|\t]\s*|\s+)(.+)$/.exec(line);
      if (!m) { errors.push(T("✖ Dòng {n}: nhập theo dạng dd/mm/yyyy số_tiền.", { n: idx + 1 })); return; }
      hits.push({ n: idx + 1, day: m[1], amount: m[2] });
    });
    const { values, notes } = PasteTable.column(hits.map(h => h.amount), buyDirty >= 1000 ? "big" : "rate");
    const dates = PasteTable.dates(hits.map(h => h.day));
    if (dates.note) notes.set("date", dates.note);
    hits.forEach(({ n, day }, k) => {
      const jd = dates.values[k], amt = values[k].value;
      if (!Number.isInteger(jd)) { errors.push(T("✖ Dòng {n}: ngày “{d}” không hợp lệ.", { n, d: day })); return; }
      if (!Number.isFinite(amt) || amt < 0) { errors.push(T("✖ Dòng {n}: số tiền coupon không hợp lệ.", { n })); return; }
      out.push({ jd, date: DayCount.toIso(jd), amount: amt });
    });
    return { coupons: out, errors, notes: [...notes.values()] };
  }

  function renderHorizonTable(box, extra) {
    if (!extra || !extra.rows || !extra.rows.length) return;
    const bar = document.createElement("div"); bar.className = "bond-tbl-bar";
    const h = document.createElement("h3"); h.textContent = T("Chi tiết tái đầu tư coupon ({n} đợt)", { n: extra.rows.length });
    bar.append(h);
    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const c of [T("Ngày nhận"), T("Coupon"), T("Thời gian tái ĐT (năm)"), T("Giá trị cuối kỳ (FV)"), T("Ghi chú")]) {
      const th = document.createElement("th"); th.textContent = c; hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const r of extra.rows) {
      const tr = document.createElement("tr");
      [DayCount.toVn(r.jd), Num.fmt(r.amount, 2), r.inSpan ? Num.fmt(r.remYears, 4) : "—", r.inSpan ? Num.fmt(r.fv, 2) : "0", r.inSpan ? T("Tính vào kỳ nắm giữ") : T("Ngoài khoảng mua–bán")]
        .forEach((txt, i) => { const td = document.createElement("td"); if (i === 0 || i === 4) td.className = "l"; td.textContent = txt; tr.append(td); });
      tbody.append(tr);
    }
    tbl.append(thead, tbody); wrap.append(tbl); box.append(bar, wrap);
  }

  const horizonSpec = {
    id: "bond-horizon",
    title: "Lợi suất nắm giữ (Horizon)",
    kw: "horizon holding return reinvest coupon loi suat nam giu tai dau tu",
    source: "Chuẩn Fixed Income (Horizon Return theo ngày thực tế)",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    fields: [
      { k: "buyDate", label: "Ngày mua (thanh toán)", type: "date", def: "01/01/2026" },
      { k: "buyDirty", label: "Giá mua gộp lãi (Dirty)", type: "num", unit: "đ", def: 100000 },
      { k: "sellDate", label: "Ngày bán (thanh toán)", type: "date", def: "01/01/2027" },
      { k: "sellDirty", label: "Giá bán gộp lãi (Dirty)", type: "num", unit: "đ", def: 102000 },
      { k: "reinvestRate", label: "Lãi suất tái đầu tư coupon (/năm)", type: "pct", def: 5 },
      { k: "basis", label: "Quy ước đếm ngày (basis)", type: "sel", options: BondCalcsPricing.BASIS_OPTS, def: "3" },
      { k: "couponsText", label: "Coupon nhận trong kỳ (tuỳ chọn)", type: "lines", rows: 3, opt: true, def: "01/07/2026  3000", placeholder: "Mỗi dòng: dd/mm/yyyy  số_tiền (vd: 01/07/2026  3000)" },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, horizonSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(horizonSpec, raw),
    run(vals) {
      const errors = [], badFields = [], fieldErrors = {}, warnings = [];
      const addErr = (k, m) => { if (!badFields.includes(k)) badFields.push(k); if (!fieldErrors[k]) fieldErrors[k] = m; errors.push(m); };
      const bp = BondForm.parseDate(vals.buyDate), sp = BondForm.parseDate(vals.sellDate);
      if (bp.empty || !Number.isInteger(bp.jd)) addErr("buyDate", T("✖ Ngày mua chưa đúng định dạng dd/mm/yyyy."));
      if (sp.empty || !Number.isInteger(sp.jd)) addErr("sellDate", T("✖ Ngày bán chưa đúng định dạng dd/mm/yyyy."));
      if (typeof vals.buyDirty !== "number" || !Number.isFinite(vals.buyDirty) || vals.buyDirty <= 0) addErr("buyDirty", T("✖ Giá mua gộp lãi phải lớn hơn 0."));
      if (typeof vals.sellDirty !== "number" || !Number.isFinite(vals.sellDirty) || vals.sellDirty < 0) addErr("sellDirty", T("✖ Giá bán gộp lãi không được âm."));
      if (typeof vals.reinvestRate !== "number" || !Number.isFinite(vals.reinvestRate) || vals.reinvestRate <= -1) addErr("reinvestRate", T("✖ Lãi suất tái đầu tư phải lớn hơn -100%."));
      if (!errors.length && sp.jd <= bp.jd) { const m = T("✖ Ngày bán phải lớn hơn ngày mua."); addErr("sellDate", m); if (!badFields.includes("buyDate")) badFields.push("buyDate"); fieldErrors.buyDate = m; }
      const parsedC = parseCouponLines(vals.couponsText, vals.buyDirty);
      warnings.push(...parsedC.notes);
      if (parsedC.errors.length) parsedC.errors.forEach(m => addErr("couponsText", m));
      if (errors.length) return BondCalcsPricing.failResult(badFields, fieldErrors, errors, warnings);

      const basis = Number(vals.basis);
      const bSt = BondForm.dateStatus(bp.jd), sSt = BondForm.dateStatus(sp.jd);
      if (bSt && bSt.warn) warnings.push(T("Ngày mua {d} rơi vào ngày nghỉ ({reason}).", { d: DayCount.toVn(bp.jd), reason: T(bSt.td.label || "Ngày nghỉ") }));
      if (sSt && sSt.warn) warnings.push(T("Ngày bán {d} rơi vào ngày nghỉ ({reason}).", { d: DayCount.toVn(sp.jd), reason: T(sSt.td.label || "Ngày nghỉ") }));

      const hr = BondRisk.horizonReturn({ buyDirty: vals.buyDirty, sellDirty: vals.sellDirty, buyDate: bp.jd, sellDate: sp.jd, coupons: parsedC.coupons, reinvestRate: vals.reinvestRate, basis });
      if (hr.error) return BondCalcsPricing.failResult(["sellDate"], { sellDate: "✖ " + hr.error }, ["✖ " + hr.error], warnings);
      const { fvCoupons, fvTotal, totalReturn, annualizedReturn, holdingYears } = hr.value;
      const rows = parsedC.coupons.map(c => {
        const inSpan = c.jd > bp.jd && c.jd <= sp.jd;
        const remYears = inSpan ? DayCount.yearFrac(c.jd, sp.jd, basis).value : 0;
        return { ...c, inSpan, remYears, fv: inSpan ? c.amount * (1 + vals.reinvestRate) ** remYears : 0 };
      });
      if (rows.some(r => !r.inSpan)) warnings.push(T("Một số dòng coupon nằm ngoài khoảng (ngày mua, ngày bán] nên không tính vào lợi suất nắm giữ."));
      const dec = vals.buyDirty >= 1000 ? 2 : 6, u = vals.buyDirty >= 1000 ? "đ" : "";
      const results = [
        RP("Lợi suất nắm giữ năm hoá", annualizedReturn, 4),
        RP("Tổng lợi suất kỳ nắm giữ", totalReturn, 4),
        R("Tổng giá trị cuối kỳ (FV)", fvTotal, dec, u),
        R("Giá trị coupon tái đầu tư", fvCoupons, dec, u),
        RT("Thời gian nắm giữ", T("{y} năm ({d} ngày lịch)", { y: Num.fmt(holdingYears, 4), d: Num.fmt(sp.jd - bp.jd, 0) })),
      ];
      return { results, steps: hr.steps, formula: hr.formula, errors: [], warnings, badFields: [], fieldErrors: {}, meta: T("✔ {r}/năm", { r: Num.pct(annualizedReturn, 2) }), extra: { rows } };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(horizonSpec, res.badFields, res.fieldErrors, res.meta);
      renderHorizonTable(box, res.extra);
      BondForm.renderWarningsAndSource(box, res, horizonSpec);
    },
  };

  return { parseCouponLines, specs: [floatingSpec, horizonSpec] };
})();
