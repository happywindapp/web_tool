// Bond tab calculator (8): Bond price by holding term (simple /365 default matching D-Bond 2022, optional compound /365, multi-term table + CSV).
const BondCalcsHoldingTerm = (() => {
  const DIRECTION_OPTS = [
    ["sell", "Biết giá mua → tính giá bán lại"],
    ["buy", "Biết giá bán lại → tính giá mua"],
  ];
  const TERM_MODE_OPTS = [
    ["days", "Theo số ngày"],
    ["months", "Theo số tháng"],
    ["date", "Đến một ngày cụ thể"],
  ];
  const INTEREST_OPTS = [
    ["simple", "Lãi đơn /365 (không tái ĐT coupon)"],
    ["compound", "Lãi kép /365 (tái ĐT coupon cùng lợi suất)"],
  ];

  const holdingTermSpec = {
    id: "bond-holding-term",
    title: "Giá trái phiếu theo kỳ hạn nắm giữ",
    kw: "holding term price d-bond ky han nam giu gia ban lai loi suat sau thue phi coupon",
    source: "Quy ước sản phẩm trái phiếu kỳ hạn cá nhân (lãi đơn /365, không tái ĐT) · NĐ 253/2026/NĐ-CP",
    docRef: "docs/tools/vn-securities-calculator.md#3.1.2",
    fields: [
      { k: "par", label: "Mệnh giá", type: "num", unit: "đ", def: 100000 },
      { k: "rate", label: "Lãi suất coupon (/năm)", type: "pct", def: 10.5 },
      { k: "frequency", label: "Tần suất trả lãi", type: "sel", options: BondPricingFields.FREQ_OPTS, def: "1" },
      { k: "issue", label: "Ngày phát hành (tuỳ chọn)", type: "date", opt: true, def: "30/03/2022" },
      { k: "firstCoupon", label: "Ngày trả lãi đầu (kỳ lẻ, tuỳ chọn)", type: "date", opt: true, def: "" },
      { k: "maturity", label: "Ngày đáo hạn", type: "date", def: "30/03/2025" },
      { k: "basis", label: "Quy ước đếm ngày coupon (basis)", type: "sel", options: BondPricingFields.BASIS_OPTS, def: "3" },
      { k: "recordDaysBefore", label: "Số phiên trước ngày ĐKCC (tuỳ chọn)", type: "num", opt: true, def: 0, hint: "0 = chốt quyền tại ngày trả lãi; >0 = lùi số phiên giao dịch trước ngày trả (theo VSDC)." },
      { k: "direction", label: "Chiều tính toán", type: "sel", options: DIRECTION_OPTS, def: "sell" },
      { k: "buyDate", label: "Ngày mua (thanh toán)", type: "date", def: "08/06/2022" },
      { k: "quantity", label: "Số lượng trái phiếu", type: "num", unit: "TP", def: 5000 },
      { k: "buyPrice", label: "Giá mua (gộp lãi, đ/TP)", type: "num", unit: "đ", def: 102249, showWhen: v => v.direction !== "buy" },
      { k: "sellPrice", label: "Giá bán lại (gộp lãi, đ/TP)", type: "num", unit: "đ", def: 101373, showWhen: v => v.direction === "buy" },
      { k: "termMode", label: "Cách nhập kỳ hạn", type: "sel", options: TERM_MODE_OPTS, def: "days" },
      { k: "termDays", label: "Số ngày nắm giữ", type: "num", integer: true, unit: "ngày", def: 365, showWhen: v => v.termMode === "days" },
      { k: "termMonths", label: "Số tháng nắm giữ", type: "num", integer: true, unit: "tháng", def: 12, showWhen: v => v.termMode === "months" },
      { k: "sellDate", label: "Ngày bán (thanh toán)", type: "date", def: "08/06/2023", showWhen: v => v.termMode === "date" },
      { k: "targetYield", label: "Lợi suất mong muốn sau thuế phí (/năm)", type: "pct", def: 8.8 },
      { k: "buyFeeRate", label: "Phí mua", type: "pct", def: 0 },
      { k: "sellFeeRate", label: "Phí bán", type: "pct", def: 0 },
      { k: "sellTaxRate", label: "Thuế bán trái phiếu", type: "pct", def: 0.1 },
      { k: "couponTaxRate", label: "Thuế coupon", type: "pct", def: 5 },
      { k: "interestMode", label: "Cách tính lãi", type: "sel", options: INTEREST_OPTS, def: "simple" },
      { k: "termGrid", label: "Bảng nhiều kỳ hạn (tuỳ chọn)", type: "lines", rows: 4, opt: true, def: "90; 7,20\n180; 8,20\n270; 8,50\n365; 8,80", placeholder: "Mỗi dòng: số ngày; lợi suất% (vd: 180; 8,20)" },
    ],
    renderInput: (box, vals, onChange) => BondForm.renderForm(box, holdingTermSpec, vals, onChange),
    sanitize: raw => BondForm.sanitize(holdingTermSpec, raw),
    run(vals) {
      const errors = [], badFields = [], fieldErrors = {}, warnings = [];
      const addErr = (k, m) => { if (!badFields.includes(k)) badFields.push(k); if (!fieldErrors[k]) fieldErrors[k] = m; errors.push(m); };

      const buyP = BondForm.parseDate(vals.buyDate);
      const matP = BondForm.parseDate(vals.maturity);
      const issP = BondForm.parseDate(vals.issue);
      const fcP = BondForm.parseDate(vals.firstCoupon);
      if (buyP.empty || !Number.isInteger(buyP.jd)) addErr("buyDate", T("✖ Ngày mua chưa đúng định dạng dd/mm/yyyy."));
      if (matP.empty || !Number.isInteger(matP.jd)) addErr("maturity", T("✖ Ngày đáo hạn chưa đúng định dạng dd/mm/yyyy."));
      if (!issP.empty && !Number.isInteger(issP.jd)) addErr("issue", T("✖ Ngày phát hành chưa đúng định dạng dd/mm/yyyy."));
      if (!fcP.empty && !Number.isInteger(fcP.jd)) addErr("firstCoupon", T("✖ Ngày trả lãi đầu chưa đúng định dạng dd/mm/yyyy."));

      const recDaysRaw = vals.recordDaysBefore === "" || vals.recordDaysBefore == null ? 0 : vals.recordDaysBefore;
      if (typeof recDaysRaw !== "number" || !Number.isInteger(recDaysRaw) || recDaysRaw < 0 || recDaysRaw > 30) {
        addErr("recordDaysBefore", T("✖ Số phiên trước ngày ĐKCC phải là số nguyên từ 0 đến 30."));
      }

      const direction = vals.direction === "buy" ? "buy" : "sell";
      const termMode = vals.termMode === "months" || vals.termMode === "date" ? vals.termMode : "days";
      const sellP = termMode === "date" ? BondForm.parseDate(vals.sellDate) : null;
      if (termMode === "date" && (sellP.empty || !Number.isInteger(sellP.jd))) {
        addErr("sellDate", T("✖ Ngày bán chưa đúng định dạng dd/mm/yyyy."));
      }
      if (typeof vals.par !== "number" || !Number.isFinite(vals.par) || vals.par <= 0) addErr("par", T("✖ Mệnh giá phải lớn hơn 0."));
      if (typeof vals.rate !== "number" || !Number.isFinite(vals.rate) || vals.rate < 0) addErr("rate", T("✖ Lãi suất coupon phải lớn hơn hoặc bằng 0."));
      if (typeof vals.quantity !== "number" || !Number.isFinite(vals.quantity) || vals.quantity <= 0) addErr("quantity", T("✖ Số lượng trái phiếu phải lớn hơn 0."));
      if (direction === "buy" && (typeof vals.sellPrice !== "number" || !Number.isFinite(vals.sellPrice) || vals.sellPrice <= 0)) {
        addErr("sellPrice", T("✖ Giá bán phải lớn hơn 0."));
      }
      if (direction !== "buy" && (typeof vals.buyPrice !== "number" || !Number.isFinite(vals.buyPrice) || vals.buyPrice <= 0)) {
        addErr("buyPrice", T("✖ Giá mua phải lớn hơn 0."));
      }
      if (termMode === "days" && (typeof vals.termDays !== "number" || !Number.isInteger(vals.termDays) || vals.termDays <= 0)) {
        addErr("termDays", T("✖ Số ngày nắm giữ phải là số nguyên lớn hơn 0."));
      }
      if (termMode === "months" && (typeof vals.termMonths !== "number" || !Number.isInteger(vals.termMonths) || vals.termMonths <= 0)) {
        addErr("termMonths", T("✖ Số tháng nắm giữ phải là số nguyên lớn hơn 0."));
      }
      if (typeof vals.targetYield !== "number" || !Number.isFinite(vals.targetYield) || vals.targetYield <= -0.99) {
        addErr("targetYield", T("✖ Lợi suất mong muốn phải lớn hơn -99%."));
      }
      if (typeof vals.buyFeeRate !== "number" || !Number.isFinite(vals.buyFeeRate) || vals.buyFeeRate < 0) addErr("buyFeeRate", T("✖ Phí mua không được âm."));
      if (typeof vals.sellFeeRate !== "number" || !Number.isFinite(vals.sellFeeRate) || vals.sellFeeRate < 0) addErr("sellFeeRate", T("✖ Phí bán không được âm."));
      if (typeof vals.sellTaxRate !== "number" || !Number.isFinite(vals.sellTaxRate) || vals.sellTaxRate < 0 || vals.sellTaxRate >= 1) {
        addErr("sellTaxRate", T("✖ Thuế bán phải từ 0% đến dưới 100%."));
      }
      if (typeof vals.couponTaxRate !== "number" || !Number.isFinite(vals.couponTaxRate) || vals.couponTaxRate < 0 || vals.couponTaxRate >= 1) {
        addErr("couponTaxRate", T("✖ Thuế coupon phải từ 0% đến dưới 100%."));
      }
      if (errors.length) return BondPricingFields.failResult(badFields, fieldErrors, errors, warnings);

      const baseParams = {
        direction,
        par: vals.par,
        rate: vals.rate,
        frequency: Number(vals.frequency),
        basis: Number(vals.basis),
        issue: Number.isInteger(issP.jd) ? issP.jd : undefined,
        firstCoupon: Number.isInteger(fcP.jd) ? fcP.jd : undefined,
        maturity: matP.jd,
        adjustRule: "following",
        adjusted: false,
        recordDaysBefore: recDaysRaw,
        buyDate: buyP.jd,
        termMode,
        termDays: vals.termDays,
        termMonths: vals.termMonths,
        sellDate: termMode === "date" ? sellP.jd : undefined,
        adjustSell: true,
        quantity: vals.quantity,
        buyPrice: vals.buyPrice,
        sellPrice: vals.sellPrice,
        targetYield: vals.targetYield,
        buyFeeRate: vals.buyFeeRate,
        sellFeeRate: vals.sellFeeRate,
        sellTaxRate: vals.sellTaxRate,
        couponTaxRate: vals.couponTaxRate,
        interestMode: vals.interestMode === "compound" ? "compound" : "simple",
      };

      const res = BondHoldingTerm.compute(baseParams);
      if (res.error) {
        const bad = res.badField || "buyDate";
        return BondPricingFields.failResult([bad], { [bad]: "✖ " + res.error }, ["✖ " + res.error], warnings);
      }
      warnings.push(...res.warnings);

      const gridParsed = BondHoldingTerm.parseTermGrid(vals.termGrid);
      warnings.push(...gridParsed.notes);
      let gridRows = [];
      if (gridParsed.errors.length) {
        for (const e of gridParsed.errors) addErr("termGrid", "✖ " + e);
      } else if (gridParsed.rows.length) {
        const gRes = BondHoldingTerm.computeScheduleGrid(baseParams, gridParsed.rows);
        gridRows = gRes.rows;
        for (const e of gRes.errors) warnings.push(e);
      }

      const v = res.value;
      const results = direction === "buy"
        ? [
          R("Giá mua tối đa (làm tròn xuống)", v.roundedPrice, 0, "đ/TP"),
          R("Giá mua chưa làm tròn", v.rawPrice, 3, "đ/TP"),
          RP("Lợi suất thật (sau làm tròn)", v.actualYield, 4),
          RP("Lợi suất mong muốn", v.targetYield, 4),
          R("Tiền vào (gồm phí mua)", v.cashIn, 0, "đ"),
          R("Tiền bán thực nhận", v.actualSellNet, 0, "đ"),
          R("Coupon ròng trong kỳ", v.couponNetTotal, 0, "đ"),
          R("Số ngày nắm giữ (d)", v.days, 0, "ngày"),
        ]
        : [
          R("Giá bán lại (làm tròn xuống)", v.roundedPrice, 0, "đ/TP"),
          R("Giá bán chưa làm tròn", v.rawPrice, 3, "đ/TP"),
          RP("Lợi suất thật (sau làm tròn)", v.actualYield, 4),
          RP("Lợi suất mong muốn", v.targetYield, 4),
          R("Tiền bán thực nhận", v.actualSellNet, 0, "đ"),
          R("Tiền bán cần nhận", v.neededSellNet, 0, "đ"),
          R("Tiền vào (gồm phí mua)", v.cashIn, 0, "đ"),
          R("Coupon ròng trong kỳ", v.couponNetTotal, 0, "đ"),
          R("Số ngày nắm giữ (d)", v.days, 0, "ngày"),
        ];

      return {
        results,
        steps: res.steps,
        formula: res.formula,
        errors,
        warnings,
        badFields,
        fieldErrors,
        meta: T("✔ {p} đ/TP · {y}/năm", {
          p: Num.fmt(v.roundedPrice, 0),
          y: Number.isFinite(v.actualYield) ? Num.pct(v.actualYield, 2) : "—",
        }),
        extra: { main: v, coupons: v.coupons, gridRows, direction },
      };
    },
    renderExtra(box, res) {
      BondForm.syncBadFields(holdingTermSpec, res.badFields, res.fieldErrors, res.meta);
      const extra = res.extra || {};
      if (extra.coupons && extra.coupons.length) {
        const bar = document.createElement("div"); bar.className = "bond-tbl-bar";
        const h = document.createElement("h3"); h.textContent = T("Coupon nhận trong kỳ ({n} đợt)", { n: extra.coupons.length });
        bar.append(h);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        const hr = document.createElement("tr");
        for (const c of [T("Kỳ"), T("Ngày ĐKCC"), T("Ngày trả"), T("Trước thuế"), T("Thuế"), T("Sau thuế"), T("Ghi chú")]) {
          const th = document.createElement("th"); th.textContent = c; hr.append(th);
        }
        const thead = document.createElement("thead"); thead.append(hr);
        const tbody = document.createElement("tbody");
        for (const c of extra.coupons) {
          const tr = document.createElement("tr");
          const note = c.paidAfterSell ? T("Trả sau ngày bán (đã chốt quyền)") : c.rolled ? T("Dời ngày nghỉ từ {d}", { d: DayCount.toVn(c.unadjustedEnd) }) : T("Đã nhận trong kỳ");
          [String(c.index), DayCount.toVn(c.recordDate), DayCount.toVn(c.payDate), Num.fmt(c.gross, 0), Num.fmt(c.tax, 0), Num.fmt(c.net, 0), note]
            .forEach((txt, i) => { const td = document.createElement("td"); if (i <= 2 || i === 6) td.className = "l"; td.textContent = txt; tr.append(td); });
          tbody.append(tr);
        }
        tbl.append(thead, tbody); wrap.append(tbl); box.append(bar, wrap);
      }

      if (extra.gridRows && extra.gridRows.length) {
        const isBuy = extra.direction === "buy";
        const bar = document.createElement("div"); bar.className = "bond-tbl-bar";
        const h = document.createElement("h3"); h.textContent = T("Bảng nhiều kỳ hạn ({n} mốc)", { n: extra.gridRows.length });
        const btn = document.createElement("button"); btn.type = "button"; btn.textContent = T("⬇ Tải CSV");
        btn.onclick = () => {
          const headers = [
            T("Ngày bán"), T("Số ngày"), T("Coupon ròng"),
            isBuy ? T("Giá mua") : T("Giá bán"),
            isBuy ? T("Tiền vào") : T("Tiền nhận"),
            T("Lợi suất thật (%)"), T("Lợi suất mong muốn (%)"),
          ];
          const csvRows = extra.gridRows.map(r => [
            DayCount.toVn(r.sellJd), r.days, Math.round(r.couponNetTotal), r.roundedPrice,
            Math.round(isBuy ? r.cashIn : r.actualSellNet),
            Number.isFinite(r.actualYield) ? Number((r.actualYield * 100).toFixed(4)) : "",
            Number((r.targetYield * 100).toFixed(4)),
          ]);
          BondForm.downloadCsv("bond-holding-term.csv", headers, csvRows);
        };
        bar.append(h, btn);

        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        const hr = document.createElement("tr");
        for (const c of [T("Ngày bán"), T("Số ngày"), T("Coupon ròng"), isBuy ? T("Giá mua") : T("Giá bán"), isBuy ? T("Tiền vào") : T("Tiền nhận"), T("Lợi suất thật"), T("Lợi suất mong muốn")]) {
          const th = document.createElement("th"); th.textContent = c; hr.append(th);
        }
        const thead = document.createElement("thead"); thead.append(hr);
        const tbody = document.createElement("tbody");
        for (const r of extra.gridRows) {
          const tr = document.createElement("tr");
          const sellTd = document.createElement("td"); sellTd.className = "l"; sellTd.textContent = DayCount.toVn(r.sellJd);
          if (r.rolled) {
            const sp = document.createElement("span"); sp.className = "bond-tag rolled"; sp.textContent = "↻";
            sp.title = T("Dời ngày nghỉ từ {d}", { d: DayCount.toVn(r.rawSellJd) }); sellTd.append(sp);
          }
          tr.append(sellTd);
          [
            Num.fmt(r.days, 0),
            Num.fmt(r.couponNetTotal, 0),
            Num.fmt(r.roundedPrice, 0),
            Num.fmt(isBuy ? r.cashIn : r.actualSellNet, 0),
            Number.isFinite(r.actualYield) ? Num.pct(r.actualYield, 2) : "—",
            Num.pct(r.targetYield, 2),
          ].forEach(txt => { const td = document.createElement("td"); td.textContent = txt; tr.append(td); });
          tbody.append(tr);
        }
        tbl.append(thead, tbody); wrap.append(tbl); box.append(bar, wrap);
      }

      BondForm.renderWarningsAndSource(box, res, holdingTermSpec);
    },
  };

  return { specs: [holdingTermSpec] };
})();
