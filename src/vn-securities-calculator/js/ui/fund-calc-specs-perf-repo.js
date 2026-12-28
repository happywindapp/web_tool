// Fund tab calculators (4–5): Performance (TWR & MWR/XIRR by dates) and Bond Repo (forward V2 & implied repo rate).
const FundCalcsPerfRepo = (() => {
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, failRes } = FundForm;

  const perfSpec = {
    id: "fn-performance",
    title: "Hiệu suất TWR & MWR (XIRR)",
    kw: "hieu suat twr mwr xirr dong tien theo ngay nav gips excel",
    source: "Chuẩn GIPS / CFA · Hàm Excel XIRR (cơ sở 365 ngày)",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    fields: [
      {
        k: "perfMode", label: "Phương pháp đo hiệu suất", type: "sel",
        options: [
          ["xirr", "MWR / XIRR — Dòng tiền theo ngày (khớp Excel XIRR)"],
          ["twr-returns", "TWR — Từ chuỗi lợi suất các tiểu kỳ (%)"],
          ["twr-nav", "TWR — Từ chuỗi NAV & nạp/rút theo ngày"],
        ],
        def: "xirr",
      },
      {
        k: "cashflowsText", label: "Danh sách dòng tiền theo ngày (nạp/chi ghi âm −, rút/cuối kỳ ghi dương +)", type: "table",
        def: "01/01/2008, -10000\n01/03/2008, 2750\n30/10/2008, 4250\n15/02/2009, 3250\n01/04/2009, 2750",
        addLabel: "+ Thêm dòng tiền",
        placeholder: "Mỗi dòng: dd/mm/yyyy, số tiền (âm = nạp, dương = rút/giá trị cuối)",
        hint: "Quy ước Excel XIRR: dòng tiền chi ra (nạp vốn) mang dấu âm (−), dòng tiền thu về hoặc giá trị danh mục cuối kỳ mang dấu dương (+).",
        columns: [
          { label: "Ngày (dd/mm/yyyy)", ph: "01/01/2026", mode: "numeric" },
          { label: "Dòng tiền (− nạp / + thu)", ph: "-10000000", mode: "decimal" },
        ],
        newRow: () => ["", "0"],
        showWhen: v => v.perfMode === "xirr",
      },
      {
        k: "subReturnsText", label: "Chuỗi lợi suất từng tiểu kỳ (%)", type: "series",
        def: "5, -2, 8",
        placeholder: "Ví dụ: 5, -2, 8 (tương ứng +5%, -2%, +8%)",
        hint: "Nhập theo phần trăm (%), cách nhau bằng dấu phẩy, chấm phẩy, khoảng trắng hoặc xuống dòng.",
        showWhen: v => v.perfMode === "twr-returns",
      },
      {
        k: "totalDays", label: "Tổng số ngày lịch (quy năm hoá TWR, tuỳ chọn)", type: "num", unit: "ngày", opt: true, def: "",
        showWhen: v => v.perfMode === "twr-returns",
      },
      {
        k: "navSeriesText", label: "Chuỗi định giá NAV theo ngày (giá trị trước nạp/rút và dòng tiền tại mốc đó)", type: "table",
        def: "01/01/2026, 100000000, 0\n01/04/2026, 105000000, 20000000\n01/07/2026, 122500000, -10000000\n01/10/2026, 121500000, 0",
        addLabel: "+ Thêm mốc ngày",
        placeholder: "Mỗi dòng: dd/mm/yyyy, NAV trước nạp/rút, nạp(+)/rút(−)",
        hint: "Mỗi dòng gồm giá trị danh mục (hoặc NAV/CCQ) ngay trước khi nạp/rút, và dòng tiền nạp (+)/rút (−) tại ngày đó (nếu chỉ có chuỗi NAV/CCQ thì để dòng tiền = 0).",
        columns: [
          { label: "Ngày (dd/mm/yyyy)", ph: "01/01/2026", mode: "numeric" },
          { label: "NAV trước nạp/rút", ph: "100000000", mode: "decimal" },
          { label: "Nạp (+) / Rút (−)", ph: "0", mode: "decimal", opt: true },
        ],
        newRow: () => ["", "100000000", "0"],
        showWhen: v => v.perfMode === "twr-nav",
      },
    ],
    defaults: () => defaults(perfSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, perfSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(perfSpec, raw),
    run(vals) {
      if (vals.perfMode === "twr-returns") {
        const r = FundPerfRepo.calcTwrReturns(vals);
        if (r.error) return failRes(r.badField, r.error);
        const v = r.value;
        const results = [
          RP("Hiệu suất tích luỹ TWR", v.twr, 4),
          R("Hệ số tăng trưởng tích luỹ", v.growth, 6, "×"),
          R("Số tiểu kỳ", v.rows.length, 0, "kỳ"),
        ];
        if (v.annualized != null) results.push(RP("TWR quy năm hoá (365 ngày)", v.annualized, 4));
        return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: { kind: "twr-returns", v }, meta: T("✔ {n} tiểu kỳ", { n: v.rows.length }) };
      }
      if (vals.perfMode === "twr-nav") {
        const r = FundPerfRepo.calcTwrNavSeries(vals);
        if (r.error) return failRes(r.badField, r.error);
        const v = r.value;
        const results = [
          RP("Hiệu suất tích luỹ TWR", v.twr, 4),
          ...(v.annualized != null ? [RP("TWR quy năm hoá (365 ngày)", v.annualized, 4)] : []),
          R("Hệ số tăng trưởng tích luỹ", v.growth, 6, "×"),
          R("Tổng số ngày lịch", v.totalDays, 0, "ngày"),
        ];
        return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: { kind: "twr-nav", v }, meta: T("✔ {n} tiểu kỳ", { n: v.rows.length }) };
      }
      const r = FundPerfRepo.calcXirr(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        RP("Lợi suất theo dòng tiền (XIRR / năm)", v.xirr, 6),
        R("Lãi / lỗ tuyệt đối", v.netProfit, 2, ""),
        RP("Tỷ suất lợi nhuận đơn trên vốn nạp", v.simpleReturn, 2),
        R("Tổng tiền chi / nạp vốn", v.totalOutflow, 2, ""),
        R("Tổng tiền thu / giá trị cuối kỳ", v.totalInflow, 2, ""),
        R("Thời gian đầu tư", v.totalDays, 0, "ngày"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: { kind: "xirr", v }, meta: T("✔ {n} dòng tiền", { n: v.rows.length }) };
    },
    renderExtra(box, res) {
      syncBadFields(perfSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.v && res.extra.v.rows && res.extra.v.rows.length) {
        const { kind, v } = res.extra;
        const bar = document.createElement("div"); bar.className = "fn-tbl-bar";
        const h3 = document.createElement("h3");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;

        if (kind === "xirr") {
          h3.textContent = T("Chi tiết dòng tiền chiết khấu kiểm chứng XIRR");
          csvBtn.onclick = () => downloadCsv(
            "fund-xirr-cashflows.csv",
            [T("#"), T("Ngày"), T("Số ngày từ mốc 0"), T("Dòng tiền"), T("PV tại XIRR")],
            v.rows.map(x => [x.idx, x.date, x.daysFromStart, x.amount, +x.pv.toFixed(4)])
          );
          for (const h of ["#", "Ngày", "Ngày từ d₀", "Dòng tiền", "PV tại XIRR"]) {
            const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
          }
          for (const x of v.rows) {
            const tr = document.createElement("tr");
            for (const [txt, cls] of [[x.idx, ""], [x.date, "l"], [Num.fmt(x.daysFromStart, 0), ""], [Num.fmt(x.amount, 2), ""], [Num.fmt(x.pv, 2), ""]]) {
              const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
            }
            tbl.tBodies[0].append(tr);
          }
        } else if (kind === "twr-returns") {
          h3.textContent = T("Chi tiết ghép lãi kép TWR theo tiểu kỳ");
          csvBtn.onclick = () => downloadCsv(
            "fund-twr-subperiods.csv",
            [T("Tiểu kỳ"), T("Lợi suất kỳ (%)"), T("Hệ số luỹ kế"), T("TWR luỹ kế (%)")],
            v.rows.map(x => [x.idx, +(x.subReturn * 100).toFixed(4), +x.cumFactor.toFixed(6), +(x.cumReturn * 100).toFixed(4)])
          );
          for (const h of ["Tiểu kỳ", "Lợi suất kỳ", "Hệ số luỹ kế", "TWR luỹ kế"]) {
            const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
          }
          for (const x of v.rows) {
            const tr = document.createElement("tr");
            for (const txt of [x.idx, Num.pct(x.subReturn, 4), Num.fmt(x.cumFactor, 6), Num.pct(x.cumReturn, 4)]) {
              const td = document.createElement("td"); td.textContent = txt; tr.append(td);
            }
            tbl.tBodies[0].append(tr);
          }
        } else {
          h3.textContent = T("Chi tiết từng tiểu kỳ TWR theo NAV");
          csvBtn.onclick = () => downloadCsv(
            "fund-twr-nav.csv",
            [T("Kỳ"), T("Từ ngày"), T("Đến ngày"), T("Ngày"), T("Vốn đầu kỳ"), T("NAV cuối kỳ"), T("Lợi suất kỳ (%)"), T("TWR luỹ kế (%)")],
            v.rows.map(x => [x.idx, x.fromDate, x.toDate, x.days, x.startBase, x.endVal, +(x.subReturn * 100).toFixed(4), +(x.cumReturn * 100).toFixed(4)])
          );
          for (const h of ["Kỳ", "Từ ngày", "Đến ngày", "Vốn đầu kỳ", "NAV cuối kỳ", "Lợi suất kỳ", "TWR luỹ kế"]) {
            const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
          }
          for (const x of v.rows) {
            const tr = document.createElement("tr");
            for (const [txt, cls] of [[x.idx, ""], [x.fromDate, "l"], [x.toDate, "l"], [Num.fmt(x.startBase, 0), ""], [Num.fmt(x.endVal, 0), ""], [Num.pct(x.subReturn, 4), ""], [Num.pct(x.cumReturn, 4), ""]]) {
              const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
            }
            tbl.tBodies[0].append(tr);
          }
        }
        bar.append(h3, csvBtn); wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, perfSpec);
    },
    excel(vals, res, ctx, sep) {
      if (typeof SecExport === "undefined" || vals.perfMode !== "xirr") return [];
      const rows = res && res.extra && res.extra.kind === "xirr" && res.extra.v ? res.extra.v.rows : [];
      if (!rows.length) return [];
      const s = sep || SecExport.defaultSep();
      const endRow = rows.length + 1;
      const formula = SecExport.fnCall("XIRR", [`B2:B${endRow}`, `A2:A${endRow}`], s);
      const sheetRows = [[T("Ngày"), T("Dòng tiền")]];
      for (const r of rows) {
        const jd = DayCount.toJd(r.date);
        sheetRows.push([Number.isInteger(jd) ? "=" + SecExport.fmtDate(jd, s) : SecTable.guard(r.date), SecExport.fmtNum(r.amount, 6, s)]);
      }
      sheetRows.push(["XIRR", formula]);
      return [{
        label: "Lợi suất theo dòng tiền (XIRR)",
        formula,
        note: "Dán bảng từ ô A1; cột A là ngày dạng DATE(...), cột B là dòng tiền (âm = nạp, dương = rút/cuối kỳ).",
        sheetRows,
      }];
    },
  };

  const repoSpec = {
    id: "fn-repo",
    title: "Giao dịch Repo trái phiếu",
    kw: "repo trai phieu tpcp haircut gia mua lai lan 1 lan 2 lai suat ngam dinh tt107 tt30",
    source: "TT 30/2019/TT-BTC Điều 19–20 · TT 107/2020/TT-BTC Điều 12–13 (sửa bởi TT 12/2023/TT-BTC)",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    fields: [
      { k: "solveMode", label: "Chiều tính toán", type: "sel", options: [["forward", "Tính giá mua lại lần 2 (V2) từ lãi suất repo"], ["implied", "Tính ngược lãi suất repo ngầm định từ V1 & V2"]], def: "forward" },
      { k: "v1Mode", label: "Cách xác định giá trị lần 1 (V1)", type: "sel", options: [["bond", "Từ giá gộp trái phiếu (GG), haircut & khối lượng"], ["direct", "Nhập trực tiếp giá trị giao dịch lần 1 (V1)"]], def: "bond" },
      { k: "dirtyPrice", label: "Giá gộp lãi trái phiếu (GG / 1 TP)", type: "num", unit: "đ", def: 102500, showWhen: v => v.v1Mode !== "direct" },
      { k: "haircut", label: "Tỷ lệ phòng vệ rủi ro (Haircut)", type: "pct", def: 5, hint: "Tham khảo TT 107/2020 đối với TPCP: kỳ hạn còn lại < 5 năm = 5%, ≥ 5 năm = 10%.", showWhen: v => v.v1Mode !== "direct" },
      { k: "quantity", label: "Khối lượng trái phiếu", type: "num", unit: "TP", def: 10000, showWhen: v => v.v1Mode !== "direct" },
      { k: "v1Direct", label: "Giá trị giao dịch lần 1 (V1)", type: "num", unit: "đ", def: 10000000000, showWhen: v => v.v1Mode === "direct" },
      { k: "repoRate", label: "Lãi suất repo (%/năm)", type: "pct", def: 4.5, showWhen: v => v.solveMode !== "implied" },
      { k: "v2Direct", label: "Giá trị mua lại lần 2 (V2)", type: "num", unit: "đ", def: 10100000000, showWhen: v => v.solveMode === "implied" },
      { k: "termMode", label: "Cách nhập kỳ hạn repo", type: "sel", options: [["days", "Nhập trực tiếp số ngày kỳ hạn"], ["dates", "Theo ngày thanh toán lần 1 & lần 2"]], def: "days" },
      { k: "days", label: "Số ngày kỳ hạn repo", type: "num", unit: "ngày", def: 14, showWhen: v => v.termMode !== "dates" },
      { k: "startDate", label: "Ngày thanh toán lần 1", type: "date", def: "15/06/2026", showWhen: v => v.termMode === "dates" },
      { k: "endDate", label: "Ngày thanh toán lần 2", type: "date", def: "29/06/2026", showWhen: v => v.termMode === "dates" },
      { k: "dayBasis", label: "Quy ước đếm ngày (Day Count)", type: "sel", options: [["3", "Actual/365 Fixed (phổ biến)"], ["1", "Actual/Actual (TT 30/2019 Điều 19)"], ["2", "Actual/360"]], def: "3" },
      { k: "couponInTerm", label: "Tổng coupon phát sinh trong kỳ (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 0 },
      { k: "deductCoupon", label: "Khấu trừ coupon vào V2 (nếu hai bên thoả thuận)", type: "sel", options: [["no", "Không trừ — coupon thuộc bên bán (TT 107/2020)"], ["yes", "Có trừ vào giá mua lại V2"]], def: "no", showWhen: v => v.couponInTerm > 0 },
    ],
    defaults: () => defaults(repoSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, repoSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(repoSpec, raw),
    run(vals) {
      const r = FundPerfRepo.repoCalc(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = v.solveMode === "implied"
        ? [
            RP("Lãi suất repo ngầm định (%/năm)", v.repoRate, 4),
            R("Tiền lãi repo (V2 − V1)", v.interest, 0, "đ"),
            R("Giá trị giao dịch lần 1 (V1)", v.v1, 0, "đ"),
            R("Giá trị mua lại lần 2 (V2)", v.v2, 0, "đ"),
            ...(v.effectiveAnnualRate != null ? [RP("Lãi suất hiệu dụng ghép năm", v.effectiveAnnualRate, 4)] : []),
            R("Kỳ hạn repo", v.days, 0, "ngày"),
          ]
        : [
            R("Giá trị mua lại lần 2 (V2)", v.v2, 0, "đ"),
            R("Tiền lãi repo", v.interest, 0, "đ"),
            R("Giá trị giao dịch lần 1 (V1)", v.v1, 0, "đ"),
            RP("Lãi suất repo (%/năm)", v.repoRate, 4),
            RP("Lãi suất hiệu dụng ghép năm", v.effectiveAnnualRate, 4),
            R("Kỳ hạn repo", v.days, 0, "ngày"),
          ];
      if (v.v1Mode === "bond") {
        results.push(
          R("Giá trị trái phiếu trước haircut", v.grossBondValue, 0, "đ"),
          R("Giá trị phòng vệ rủi ro (Haircut)", v.haircutAmount, 0, "đ"),
          R("Đơn giá lần 1 / 1 TP", v.unitPrice1, 2, "đ"),
          R("Đơn giá lần 2 / 1 TP", v.unitPrice2, 2, "đ"),
        );
      }
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, meta: T("✔ {d} ngày", { d: v.days }) };
    },
    renderExtra(box, res) {
      syncBadFields(repoSpec, res.badFields, res.fieldErrors, res.meta);
      renderWarningsAndSource(box, res, repoSpec);
    },
  };

  return { specs: [perfSpec, repoSpec] };
})();
