// Derivatives tab calculators (4–6): CW Breakeven/Leverage/Limits, CW Maturity Settlement (5-session average + PIT), and CW Black-Scholes-Merton + Greeks.
const DerivCalcsCw = (() => {
  const { defaults, renderForm, syncBadFields, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = DerivForm;
  const CW_TYPE_OPTS = [["call", "Chứng quyền mua (Call)"], ["put", "Chứng quyền bán (Put)"]];

  const metricsSpec = {
    id: "dv-cw-metrics",
    title: "CW: Hoà vốn, đòn bẩy & trần/sàn",
    kw: "cw chung quyen hoa von breakeven don bay leverage premium tran san hose ty le chuyen doi",
    source: "Thông tư 107/2016/TT-BTC · Quy chế giao dịch HOSE/VNX (KRX 05/05/2025)",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.2",
    fields: [
      { k: "type", label: "Loại chứng quyền", type: "sel", options: CW_TYPE_OPTS, def: "call" },
      { k: "underlyingPrice", label: "Giá cổ phiếu cơ sở (S)", type: "num", unit: "đ", def: 56000 },
      { k: "strike", label: "Giá thực hiện (K)", type: "num", unit: "đ", def: 50000, link: { text: "Cổ phiếu vừa qua ngày GDKHQ? Dùng K và tỷ lệ mới.", label: "Mở Điều chỉnh GDKHQ →", calc: "eq-ex-rights" } },
      { k: "ratio", label: "Tỷ lệ chuyển đổi (k CW : 1 CP)", type: "num", rate: true, def: 5 },
      { k: "cwPrice", label: "Giá chứng quyền hiện tại (P_CW)", type: "num", unit: "đ", def: 2000 },
      { k: "refUnderlying", label: "Giá tham chiếu CKCS HOSE (trống = lấy S)", type: "num", unit: "đ", opt: true, def: "" },
      { k: "refCw", label: "Giá tham chiếu CW (trống = lấy P_CW)", type: "num", unit: "đ", opt: true, def: "" },
      { k: "underlyingFirstDay", label: "Biên độ CKCS phiên hiện tại", type: "sel", options: [["no", "Phiên thường (±7%)"], ["yes", "Ngày đầu / nghỉ > 25 phiên (±20%)"]], def: "no" },
    ],
    defaults: () => defaults(metricsSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, metricsSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(metricsSpec, raw),
    run(vals) {
      const r = DerivCw.metricsAndLimits({
        type: vals.type, underlyingPrice: vals.underlyingPrice, strike: vals.strike, ratio: vals.ratio,
        cwPrice: vals.cwPrice, refUnderlying: vals.refUnderlying, refCw: vals.refCw,
        underlyingFirstDay: vals.underlyingFirstDay === "yes",
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const mLabel = v.moneyness === "ITM" ? T("Cao giá (ITM)") : v.moneyness === "OTM" ? T("Kiệt giá (OTM)") : T("Ngang giá (ATM)");
      const results = [
        R("Giá hoà vốn cổ phiếu cơ sở", v.breakeven, 2, "đ"),
        R("Giá trị nội tại / CW", v.iv, 2, "đ"),
        R("Giá trị thời gian / CW", v.tv, 2, "đ"),
        RT("Trạng thái CW", mLabel),
        R("Đòn bẩy (Gearing)", v.leverage, 2, "lần"),
        RP("Phí chênh lệch (Premium)", v.premium, 4),
        R("Giá trần CW (HOSE bước 10đ)", v.ceilCw, 0, "đ"),
        R("Giá sàn CW (HOSE bước 10đ)", v.floorCw, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: T("✔ [{f} – {c}]", { f: Num.fmt(v.floorCw, 0), c: Num.fmt(v.ceilCw, 0) }) };
    },
    renderExtra(box, res) {
      syncBadFields(metricsSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && typeof DerivAdvanced !== "undefined") {
        const v = res.extra;
        const lo = Math.max(0, Math.min(v.k, v.s) * 0.7), hi = Math.max(v.k, v.s, v.breakeven) * 1.3;
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const sx = lo + ((hi - lo) * i) / 24;
          const payoff = Math.max(v.type === "call" ? sx - v.k : v.k - sx, 0) / v.ratio - v.cw;
          pts.push({ x: sx, y: payoff });
        }
        const chart = document.createElement("div"); chart.className = "chart-box";
        const ch = document.createElement("h3"); ch.textContent = T("Biểu đồ lãi / lỗ đáo hạn trên 1 CW (đ)");
        const wrap = document.createElement("div");
        wrap.innerHTML = DerivAdvanced.buildPayoffSvg({ points: pts, breakevenX: v.breakeven, xLabel: T("Giá CKCS lúc đáo hạn (đ)"), yLabel: T("Lãi / lỗ CW") });
        chart.append(ch, wrap); box.append(chart);
      }
      renderWarningsAndSource(box, res, metricsSpec);
    },
  };

  const settleSpec = {
    id: "dv-cw-settlement",
    title: "CW: Thanh toán khi đáo hạn",
    kw: "cw chung quyen dao han thanh toan binh quan 5 phien thue tncn tt107 nd253",
    source: "Thông tư 107/2016/TT-BTC · QĐ 1541/QĐ-BTC · Nghị định 253/2026/NĐ-CP",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.2",
    profileSummary: p => T("Phí môi giới CW = {f} (gồm phí Sở 0,018%)", { f: Num.pct(p.brokerFeeRate, 2) }),
    fields: [
      { k: "type", label: "Loại chứng quyền", type: "sel", options: CW_TYPE_OPTS, def: "call" },
      { k: "strike", label: "Giá thực hiện (K)", type: "num", unit: "đ", def: 50000, link: { text: "Cổ phiếu vừa qua ngày GDKHQ? Dùng K và tỷ lệ mới.", label: "Mở Điều chỉnh GDKHQ →", calc: "eq-ex-rights" } },
      { k: "ratio", label: "Tỷ lệ chuyển đổi (k CW : 1 CP)", type: "num", rate: true, def: 5 },
      { k: "quantity", label: "Số lượng CW nắm giữ (Q)", type: "num", unit: "CW", def: 1000 },
      { k: "closePrices", label: "Chuỗi giá đóng cửa CKCS 05 phiên liền trước đáo hạn", type: "series", def: "58000, 59000, 60000, 61000, 62000", placeholder: "Nhập 5 giá đóng cửa cách nhau bằng dấu phẩy hoặc xuống dòng" },
      { k: "maturityDate", label: "Ngày đáo hạn CW (tuỳ chọn, tra 5 phiên liền trước)", type: "date", opt: true, def: "20/07/2026" },
      { k: "exDate", label: "Ngày GDKHQ trong 5 phiên (tuỳ chọn)", type: "date", opt: true, def: "" },
      { k: "refBefore", label: "Giá TC trước GDKHQ (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "" },
      { k: "refAfter", label: "Giá TC sau GDKHQ (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "" },
      { k: "taxBase", label: "Căn cứ tính thuế TNCN đáo hạn (0,1%)", type: "sel", options: [["payout", "Trên giá trị thanh toán thực nhận Q×(S_tt−K)/k (mặc định)"], ["underlying", "Trên giá trị CKCS tương ứng Q×S_tt/k"]], def: "payout" },
      { k: "taxRate", label: "Thuế suất TNCN", type: "pct", def: 0.1 },
      { k: "otherFee", label: "Phí khác (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 0 },
      { k: "buyPrice", label: "Giá mua CW ban đầu (tính lãi/lỗ ròng, tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "" },
    ],
    defaults: () => defaults(settleSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, settleSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(settleSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const brokerFeeRate = resolveOptProfile("", profile, "brokerFeeRate", 0.0015);
      const r = DerivCw.maturitySettlement({
        type: vals.type, strike: vals.strike, ratio: vals.ratio, quantity: vals.quantity,
        closePrices: vals.closePrices, maturityDate: vals.maturityDate,
        exDate: vals.exDate, refBefore: vals.refBefore, refAfter: vals.refAfter,
        taxBase: vals.taxBase, taxRate: vals.taxRate, otherFee: vals.otherFee,
        buyPrice: vals.buyPrice, brokerFeeRate,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Tiền thanh toán thực nhận (sau thuế)", v.netPayout, 0, "đ"),
        R("Giá thanh toán CKCS (S_tt)", v.settlePrice, 2, "đ"),
        R("Tiền thanh toán / 1 CW", v.payoutPerCw, 2, "đ"),
        R("Tiền thanh toán trước thuế", v.grossPayout, 0, "đ"),
        R("Thuế TNCN khi đáo hạn", v.tax, 0, "đ"),
        RT("Thực hiện quyền?", v.inTheMoney ? T("Có (ITM)") : T("Không (OTM)")),
      ];
      if (v.costSummary) {
        results.push(
          R("Lãi / lỗ ròng so với giá mua", v.costSummary.netPnl, 0, "đ"),
          RP("Tỷ suất sinh lời ròng", v.costSummary.roi, 2),
        );
      }
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v.adjRows ? v : null, meta: v.inTheMoney ? T("✔ ITM — Có thanh toán") : T("⚠ OTM — Không nhận tiền") };
    },
    renderExtra(box, res) {
      syncBadFields(settleSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.adjRows && res.extra.adjRows.length) {
        const bar = document.createElement("div"); bar.className = "dv-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Bảng giá đóng cửa 5 phiên (có điều chỉnh GDKHQ)");
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Phiên", "Ngày", "Giá gốc (đ)", "Trạng thái", "Giá tính toán (đ)"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const row of res.extra.adjRows) {
          const tr = document.createElement("tr");
          if (row.adjusted) tr.className = "dv-shift";
          const cells = [
            [String(row.session), ""],
            [row.date, "l"],
            [Num.fmt(row.orig, 2), ""],
            [row.adjusted ? T("Đã điều chỉnh") : T("Giữ nguyên"), "l"],
            [Num.fmt(row.val, 2), ""],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, settleSpec);
    },
  };

  const bsmSpec = {
    id: "dv-cw-bsm",
    title: "CW: Định giá Black-Scholes & Greeks",
    kw: "cw iv implied volatility black scholes merton bsm delta gamma vega theta gia ly thuyet do bien dong sigma",
    source: "Mô hình Black-Scholes-Merton (kiểu Châu Âu)",
    docRef: "docs/tools/vn-securities-calculator.md#3.3.2",
    fields: [
      { k: "type", label: "Loại chứng quyền", type: "sel", options: CW_TYPE_OPTS, def: "call" },
      { k: "s0", label: "Giá cổ phiếu cơ sở (S0)", type: "num", unit: "đ", def: 92500 },
      { k: "strike", label: "Giá thực hiện (K)", type: "num", unit: "đ", def: 100000, link: { text: "Cổ phiếu vừa qua ngày GDKHQ? Dùng K và tỷ lệ mới.", label: "Mở Điều chỉnh GDKHQ →", calc: "eq-ex-rights" } },
      { k: "ratio", label: "Tỷ lệ chuyển đổi (k CW : 1 CP)", type: "num", rate: true, def: 4 },
      { k: "r", label: "Lãi suất phi rủi ro gộp liên tục (r / năm)", type: "pct", def: 12 },
      { k: "sigma", label: "Độ biến động σ / năm", type: "pct", def: 52.3 },
      { k: "timeMode", label: "Cách nhập thời hạn còn lại (T)", type: "sel", options: [["months", "Số tháng (T = tháng / 12)"], ["days", "Số ngày lịch (T = ngày / 365)"], ["dates", "Từ ngày định giá đến ngày đáo hạn"]], def: "months" },
      { k: "months", label: "Thời hạn còn lại (tháng)", type: "num", unit: "tháng", def: 1, showWhen: v => v.timeMode === "months" },
      { k: "days", label: "Số ngày lịch đến đáo hạn", type: "num", unit: "ngày", def: 90, showWhen: v => v.timeMode === "days" },
      { k: "valuationDate", label: "Ngày định giá", type: "date", def: "01/06/2026", showWhen: v => v.timeMode === "dates" },
      { k: "maturityDate", label: "Ngày đáo hạn CW", type: "date", def: "01/09/2026", showWhen: v => v.timeMode === "dates" },
      { k: "q", label: "Lợi suất cổ tức liên tục (q / năm)", type: "pct", def: 0 },
      { k: "divCash", label: "Cổ tức tiền mặt dự kiến trong kỳ (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 0 },
      { k: "divDays", label: "Số ngày đến ngày GDKHQ cổ tức", type: "num", unit: "ngày", opt: true, def: 0, showWhen: v => v.divCash > 0 },
      { k: "marketCwPrice", label: "Giá CW thị trường để so sánh (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "" },
    ],
    defaults: () => defaults(bsmSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, bsmSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(bsmSpec, raw),
    run(vals) {
      const r = DerivCw.bsmValuation({
        type: vals.type, s0: vals.s0, strike: vals.strike, ratio: vals.ratio,
        r: vals.r, sigma: vals.sigma, timeMode: vals.timeMode,
        months: vals.months, days: vals.days, valuationDate: vals.valuationDate, maturityDate: vals.maturityDate,
        q: vals.q, divCash: vals.divCash, divDays: vals.divDays, marketCwPrice: vals.marketCwPrice,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Giá lý thuyết 1 CW", v.cwFair, 2, "đ"),
        R(v.type === "call" ? "Giá quyền chọn mua (1 CP)" : "Giá quyền chọn bán (1 CP)", v.optShare, 2, "đ"),
        R("Delta (theo 1 CW)", v.deltaCw, 4),
        R("Delta (theo 1 CP cơ sở)", v.deltaShare, 4),
        R("Gamma (theo 1 CW)", v.gammaCw, 6),
        R("Vega / +1% σ (1 CW)", v.vegaCw1Pct, 2, "đ"),
        R("Theta / ngày (1 CW)", v.thetaCwPerDay, 2, "đ"),
        R("Đòn bẩy hiệu dụng (Omega)", v.omega, 2, "lần"),
        R("d1", v.d1, 4),
        R("d2", v.d2, 4),
      ];
      if (v.marketGap != null) {
        results.push(
          R("Chênh lệch giá TT − lý thuyết", v.marketGap, 2, "đ"),
          RP("Đắt (+) / Rẻ (−) so với lý thuyết", v.marketGapPct, 2),
        );
        if (v.impliedVol != null) results.push(RP("Độ biến động hàm ý (IV)", v.impliedVol, 2));
        else if (v.ivNote) results.push(RT("Độ biến động hàm ý (IV)", v.ivNote));
      }
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v };
    },
    renderExtra(box, res) {
      syncBadFields(bsmSpec, res.badFields, res.fieldErrors, "");
      if (res.extra && res.extra.grid) {
        const bar = document.createElement("div"); bar.className = "dv-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Độ nhạy giá CW theo giá cổ phiếu cơ sở");
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Biến động S", "Giá CKCS (đ)", "Giá lý thuyết CW (đ)", "Giá trị nội tại (đ)", "Delta CW"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const row of res.extra.grid) {
          const tr = document.createElement("tr");
          if (row.chg === 0) tr.className = "dv-cur";
          for (const txt of [(row.chg > 0 ? "+" : "") + Num.pct(row.chg, 0), Num.fmt(row.spot, 0), Num.fmt(row.cwFair, 2), Num.fmt(row.iv, 2), Num.fmt(row.deltaCw, 4)]) {
            const td = document.createElement("td"); td.textContent = txt; tr.append(td);
          }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      if (res.extra && res.extra.thetaMatrix && res.extra.thetaMatrix.days.length) {
        const tm = res.extra.thetaMatrix;
        const bar2 = document.createElement("div"); bar2.className = "dv-tbl-bar";
        const h3b = document.createElement("h3"); h3b.textContent = T("Ma trận Theta decay: Giá CKCS × số ngày còn lại (đ/CW)");
        bar2.append(h3b);
        const wrap2 = document.createElement("div"); wrap2.className = "tbl-wrap";
        const tbl2 = document.createElement("table"); tbl2.className = "grid";
        tbl2.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        const firstTh = document.createElement("th"); firstTh.textContent = T("Giá CKCS"); tbl2.tHead.rows[0].append(firstTh);
        for (const d of tm.days) { const th = document.createElement("th"); th.textContent = T("{d} ngày", { d }); tbl2.tHead.rows[0].append(th); }
        for (const row of tm.rows) {
          const tr = document.createElement("tr");
          if (row.chg === 0) tr.className = "dv-cur";
          const tdS = document.createElement("td"); tdS.className = "l";
          tdS.textContent = `${Num.fmt(row.spot, 0)} (${row.chg > 0 ? "+" : ""}${Num.pct(row.chg, 0)})`;
          tr.append(tdS);
          for (const px of row.prices) { const td = document.createElement("td"); td.textContent = Num.fmt(px, 2); tr.append(td); }
          tbl2.tBodies[0].append(tr);
        }
        wrap2.append(tbl2); box.append(bar2, wrap2);
      }
      renderWarningsAndSource(box, res, bsmSpec);
    },
  };

  return { specs: [metricsSpec, settleSpec, bsmSpec] };
})();
