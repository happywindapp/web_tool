// Equity tab calculators (7–9): Margin Loan Interest & Cash Advance (UTTB T+2), Multi-stock Portfolio Margin (Rtt), and Averaging Down / Position Sizing.
const EquityCalcsAdvanced = (() => {
  const { toVn } = EquityFeesWac;
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = EquityForm;

  const marginCostSpec = {
    id: "eq-margin-cost",
    title: "Lãi vay margin & ứng trước tiền bán",
    kw: "lai vay margin ung truoc tien ban uttb t+2 qua han hoa von ky quy",
    source: "Hợp đồng giao dịch ký quỹ & UTTB CTCK · Lịch nghỉ sàn 2025–2027",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    fields: [
      { k: "mode", label: "Nghiệp vụ tính phí / lãi", type: "sel", options: [["margin-loan", "Lãi vay ký quỹ (Margin) theo số ngày giữ"], ["advance", "Phí ứng trước tiền bán (UTTB T+2)"]], def: "margin-loan" },
      { k: "debt", label: "Dư nợ vay ký quỹ", type: "num", unit: "đ", def: 200000000, showWhen: v => v.mode !== "advance" },
      { k: "loanRate", label: "Lãi suất vay (/năm)", type: "pct", def: 12.5, showWhen: v => v.mode !== "advance" },
      { k: "termMode", label: "Cách nhập thời gian vay", type: "sel", options: [["days", "Nhập số ngày giữ"], ["dates", "Từ ngày giải ngân đến ngày tất toán"]], def: "days", showWhen: v => v.mode !== "advance" },
      { k: "holdDays", label: "Tổng số ngày vay", type: "num", unit: "ngày", def: 45, showWhen: v => v.mode !== "advance" && v.termMode !== "dates" },
      { k: "startDate", label: "Ngày giải ngân", type: "date", def: "01/06/2026", showWhen: v => v.mode !== "advance" && v.termMode === "dates" },
      { k: "endDate", label: "Ngày tất toán", type: "date", def: "16/07/2026", showWhen: v => v.mode !== "advance" && v.termMode === "dates" },
      { k: "overdueDays", label: "Số ngày quá hạn (trong tổng số ngày, tuỳ chọn)", type: "num", unit: "ngày", opt: true, def: 0, showWhen: v => v.mode !== "advance" },
      { k: "overdueMult", label: "Hệ số lãi quá hạn", type: "num", rate: true, def: 1.5, showWhen: v => v.mode !== "advance" && v.overdueDays > 0 },
      { k: "quantity", label: "Số CP mua (tính giá bán hoà vốn sau lãi vay, tuỳ chọn)", type: "num", unit: "CP", opt: true, def: "", showWhen: v => v.mode !== "advance" },
      { k: "buyPrice", label: "Giá mua bình quân (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "", showWhen: v => v.mode !== "advance" && v.quantity > 0 },
      { k: "advanceAmount", label: "Số tiền cần ứng trước", type: "num", unit: "đ", def: 100000000, showWhen: v => v.mode === "advance" },
      { k: "sellDate", label: "Ngày khớp lệnh bán", type: "date", def: "13/02/2026", showWhen: v => v.mode === "advance" },
      { k: "advanceDate", label: "Ngày ứng tiền (trống = cùng ngày bán)", type: "date", opt: true, def: "", showWhen: v => v.mode === "advance" },
      { k: "tPlus", label: "Chu kỳ tiền về", type: "sel", options: [["2", "T+2 (cổ phiếu chuẩn)"], ["1", "T+1"]], def: "2", showWhen: v => v.mode === "advance" },
      { k: "advanceRate", label: "Lãi suất ứng trước (/năm)", type: "pct", def: 12, showWhen: v => v.mode === "advance" },
      { k: "minFee", label: "Phí ứng tối thiểu / lần", type: "num", unit: "đ", def: 50000, showWhen: v => v.mode === "advance" },
      { k: "dayBasis", label: "Cơ sở tính ngày / năm", type: "sel", options: [["365", "365 ngày / năm"], ["360", "360 ngày / năm"]], def: "365" },
    ],
    defaults: () => defaults(marginCostSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, marginCostSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(marginCostSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const r = EquityAdvanced.marginLoanAndAdvance({ ...vals, brokerFeeRate: resolveOptProfile("", profile, "brokerFeeRate", 0.0015) });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      if (v.mode === "advance") {
        const results = [
          R("Phí ứng trước tiền bán", v.fee, 0, "đ"),
          R("Tiền thực nhận khi ứng", v.net, 0, "đ"),
          R("Số ngày lịch ứng thực tế", v.days, 0, "ngày"),
          RT("Ngày tiền bán về (T+n)", toVn(v.settleJd)),
          RP("Tỷ lệ chi phí ứng / tiền ứng", v.effPct, 4),
        ];
        return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, meta: T("✔ {d} ngày", { d: v.days }) };
      }
      const results = [
        R("Tổng lãi vay phải trả", v.totalInt, 0, "đ"),
        R("Tổng gốc + lãi khi tất toán", v.totalPay, 0, "đ"),
        R("Lãi vay mỗi ngày (trong hạn)", v.dailyInt, 0, "đ"),
        R("Tổng số ngày tính lãi", v.days, 0, "ngày"),
        ...(v.overdueDays > 0 ? [R("Lãi quá hạn phát sinh", v.overdueInt, 0, "đ")] : []),
        ...(v.breakeven != null ? [R("Giá bán hoà vốn (gồm lãi vay & phí)", v.breakeven, 2, "đ")] : []),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, meta: T("✔ {d} ngày", { d: v.days }) };
    },
    renderExtra(box, res) {
      syncBadFields(marginCostSpec, res.badFields, res.fieldErrors, res.meta);
      renderWarningsAndSource(box, res, marginCostSpec);
    },
  };

  const portfolioMarginSpec = {
    id: "eq-margin-portfolio",
    title: "Ký quỹ đa mã (Rtt danh mục)",
    kw: "ky quy da ma danh muc rtt gia chan ty le cho vay portfolio margin call",
    source: "QĐ 87/QĐ-UBCK · Quy chế tính Rtt đa mã tại CTCK",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    fields: [
      { k: "holdingsText", label: "Danh sách cổ phiếu (Mã, KL, Giá TT, Tỷ lệ vay %[, Giá chặn])", type: "multiline", def: "AAA, 5000, 32000, 50, 35000\nBBB, 3000, 54000, 40, 50000\nCCC, 4000, 18500, 30", hint: "Mỗi dòng 1 mã, ngăn cách bằng dấu phẩy hoặc tab. Cột giá chặn có thể để trống." },
      { k: "cashBalance", label: "Tiền mặt hiện có trong TK", type: "num", unit: "đ", def: 20000000 },
      { k: "debt", label: "Dư nợ ký quỹ hiện tại", type: "num", unit: "đ", def: 175000000 },
      { k: "callRtt", label: "Ngưỡng gọi ký quỹ (Rtt call)", type: "pct", def: 85 },
      { k: "forceRtt", label: "Ngưỡng xử lý (Rtt force sell)", type: "pct", def: 80 },
    ],
    defaults: () => defaults(portfolioMarginSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, portfolioMarginSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(portfolioMarginSpec, raw),
    run(vals) {
      const r = EquityAdvanced.portfolioMargin(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const stTxt = v.status === "force" ? T("✖ Chạm ngưỡng Force sell") : v.status === "call" ? T("⚠ Cảnh báo Call margin") : T("✔ An toàn");
      const results = [
        Number.isFinite(v.rtt) ? RP("Tỷ lệ tài khoản tổng (Rtt)", v.rtt, 2) : RT("Tỷ lệ tài khoản tổng (Rtt)", "∞"),
        RT("Trạng thái tài khoản", stTxt),
        R("Tổng thị giá danh mục", v.totalMv, 0, "đ"),
        R("Tổng TS cho vay quy đổi (có giá chặn)", v.totalLoanVal, 0, "đ"),
        R("Tài sản thực có (NAV)", v.equity, 0, "đ"),
        RP("Tỷ lệ thực có (m)", v.marginRatio, 2),
        R("Dư / thiếu hạn mức cho vay", v.excessLoan, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: stTxt };
    },
    renderExtra(box, res) {
      syncBadFields(portfolioMarginSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.items) {
        const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Chi tiết định giá từng mã & sốc giá toàn danh mục");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        csvBtn.onclick = () => downloadCsv(
          "portfolio-margin-rtt.csv",
          [T("Mã"), T("KL"), T("Giá TT"), T("Giá chặn"), T("Tỷ lệ vay"), T("Thị giá"), T("TS quy đổi")],
          res.extra.items.map(x => [x.sym, x.qty, x.price, x.cap || "", +(x.loanRatio * 100).toFixed(2), x.mv, x.loanVal])
        );
        bar.append(h3, csvBtn);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Mã", "KL", "Giá TT", "Giá tính", "Tỷ lệ vay", "Thị giá (đ)", "TS quy đổi (đ)"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const x of res.extra.items) {
          const tr = document.createElement("tr");
          for (const [txt, cls] of [[x.sym, "l"], [Num.fmt(x.qty, 0), ""], [Num.fmt(x.price, 0), ""], [Num.fmt(x.valPrice, 0), ""], [Num.pct(x.loanRatio, 0), ""], [Num.fmt(x.mv, 0), ""], [Num.fmt(x.loanVal, 0), ""]]) {
            const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
          }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);

        const wrap2 = document.createElement("div"); wrap2.className = "tbl-wrap";
        const tbl2 = document.createElement("table"); tbl2.className = "grid";
        tbl2.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Biến động toàn DM", "Thị giá mới (đ)", "NAV (đ)", "Rtt", "Trạng thái"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl2.tHead.rows[0].append(th);
        }
        for (const s of res.extra.scenarios) {
          const tr = document.createElement("tr");
          if (s.chg === 0) tr.className = "eq-cur";
          const stLabel = s.status === "force" ? T("Force sell") : s.status === "call" ? T("Call") : T("An toàn");
          for (const txt of [(s.chg > 0 ? "+" : "") + Num.pct(s.chg, 0), Num.fmt(s.mv, 0), Num.fmt(s.equity, 0), Number.isFinite(s.rtt) ? Num.pct(s.rtt, 2) : "∞"]) {
            const td = document.createElement("td"); td.textContent = txt; tr.append(td);
          }
          const tdSt = document.createElement("td"); tdSt.className = "l";
          const sp = document.createElement("span"); sp.className = "eq-badge " + s.status; sp.textContent = stLabel;
          tdSt.append(sp); tr.append(tdSt); tbl2.tBodies[0].append(tr);
        }
        wrap2.append(tbl2); box.append(wrap2);
      }
      renderWarningsAndSource(box, res, portfolioMarginSpec);
    },
  };

  const dcaSizingSpec = {
    id: "eq-dca-sizing",
    title: "Bình quân giá & phân bổ vị thế",
    kw: "binh quan gia dca averaging down position sizing stop loss cat lo r:r lo chan 100",
    source: "Quản trị rủi ro vị thế · Lô chẵn 100 CP HOSE/HNX/UPCoM",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    fields: [
      { k: "mode", label: "Bài toán quản trị vị thế", type: "sel", options: [["dca", "Bình quân giá xuống (tính KL cần mua thêm)"], ["sizing", "Phân bổ vị thế theo Stop-Loss (Position Sizing)"]], def: "dca" },
      { k: "heldQty", label: "Khối lượng đang nắm giữ", type: "num", unit: "CP", def: 2000, showWhen: v => v.mode !== "sizing" },
      { k: "avgPrice", label: "Giá vốn bình quân hiện tại", type: "num", unit: "đ", def: 36000, showWhen: v => v.mode !== "sizing" },
      { k: "currentPrice", label: "Giá dự kiến mua thêm", type: "num", unit: "đ", def: 28000, showWhen: v => v.mode !== "sizing" },
      { k: "targetAvg", label: "Giá vốn mục tiêu mong muốn", type: "num", unit: "đ", def: 31000, showWhen: v => v.mode !== "sizing" },
      { k: "nav", label: "Tổng vốn tài khoản (NAV)", type: "num", unit: "đ", def: 500000000, showWhen: v => v.mode === "sizing" },
      { k: "riskPct", label: "Rủi ro tối đa cho 1 lệnh (% NAV)", type: "pct", def: 2, showWhen: v => v.mode === "sizing" },
      { k: "entryPrice", label: "Giá dự kiến mua (Entry)", type: "num", unit: "đ", def: 35000, showWhen: v => v.mode === "sizing" },
      { k: "stopLoss", label: "Giá cắt lỗ (Stop-Loss)", type: "num", unit: "đ", def: 32500, showWhen: v => v.mode === "sizing" },
    ],
    defaults: () => defaults(dcaSizingSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, dcaSizingSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(dcaSizingSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const r = EquityAdvanced.dcaAndPositionSizing({ ...vals, brokerFeeRate: resolveOptProfile("", profile, "brokerFeeRate", 0.0015) });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      if (v.mode === "dca") {
        return {
          results: [
            R("Khối lượng cần mua thêm (lô 100 CP)", v.lotQty, 0, "CP"),
            R("Tổng tiền cần chuẩn bị (gồm phí)", v.addCash, 0, "đ"),
            R("Giá vốn mới sau khi làm tròn lô", v.newAvg, 2, "đ"),
            R("Tổng khối lượng nắm giữ mới", v.newQty, 0, "CP"),
            R("Khối lượng lý thuyết chưa làm tròn", v.exactQty, 1, "CP"),
          ],
          steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {},
        };
      }
      return {
        results: [
          R("Khối lượng mua tối đa (lô 100 CP)", v.lotQty, 0, "CP"),
          R("Tổng giá trị lệnh mua", v.orderVal, 0, "đ"),
          RP("Tỷ trọng trên NAV", v.weightNav, 2),
          R("Ngân sách rủi ro tối đa", v.maxRiskMoney, 0, "đ"),
          R("Mục tiêu chốt lời R:R = 1:2", v.tp2, 0, "đ"),
          R("Mục tiêu chốt lời R:R = 1:3", v.tp3, 0, "đ"),
        ],
        steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {},
      };
    },
    renderExtra(box, res) {
      syncBadFields(dcaSizingSpec, res.badFields, res.fieldErrors, res.meta);
      renderWarningsAndSource(box, res, dcaSizingSpec);
    },
  };

  return { specs: [marginCostSpec, portfolioMarginSpec, dcaSizingSpec] };
})();
