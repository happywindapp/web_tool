// Fund tab calculators (1–3): NAV/CCQ & Subscription, Tiered Redemption Fee + 2-Year PIT Exemption, and ETF iNAV.
const FundCalcsCore = (() => {
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = FundForm;

  const navBuySpec = {
    id: "fn-nav-buy",
    title: "NAV/CCQ & mua CCQ quỹ mở",
    kw: "nav ccq quy mo quy dong phi phat hanh so ccq nhan gia phat hanh tt98",
    source: "TT 98/2020/TT-BTC Điều 2 & Điều 20",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    fields: [
      { k: "mode", label: "Cách xác định NAV/CCQ", type: "sel", options: [["direct-nav", "Nhập trực tiếp NAV/CCQ"], ["from-assets", "Tính từ tổng tài sản, nợ & số CCQ lưu hành"]], def: "direct-nav" },
      { k: "totalAssets", label: "Tổng tài sản quỹ", type: "num", unit: "đ", def: 1500000000, showWhen: v => v.mode === "from-assets" },
      { k: "totalLiabilities", label: "Tổng nợ phải trả", type: "num", unit: "đ", def: 500000000, showWhen: v => v.mode === "from-assets" },
      { k: "totalUnits", label: "Tổng số CCQ lưu hành", type: "num", unit: "CCQ", def: 2000000, showWhen: v => v.mode === "from-assets" },
      { k: "navPerUnit", label: "NAV/CCQ tại ngày giao dịch", type: "num", unit: "đ", def: 25000, showWhen: v => v.mode !== "from-assets" },
      { k: "marketPrice", label: "Giá thị trường CCQ (quỹ đóng / ETF, tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "" },
      { k: "buyAmount", label: "Số tiền đăng ký mua CCQ (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 100000000 },
      { k: "subFeeRate", label: "Tỷ lệ phí phát hành (mua)", type: "pct", opt: true, def: 1, showWhen: v => v.buyAmount !== "" && v.buyAmount !== 0 },
      { k: "feeMethod", label: "Phương pháp tính phí phát hành (theo Bản cáo bạch)", type: "sel", options: [["deduct", "Cách 1: Trừ phí trực tiếp từ tiền nộp"], ["add-to-price", "Cách 2: Cộng phí vào giá phát hành (NAV × (1+f))"]], def: "deduct", showWhen: v => v.buyAmount !== "" && v.buyAmount !== 0 },
    ],
    defaults: () => defaults(navBuySpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, navBuySpec, vals, onChange, ctx),
    sanitize: raw => sanitize(navBuySpec, raw),
    run(vals) {
      const r = FundNav.navAndSubscription(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value, results = [];
      if (v.sub) {
        results.push(
          R("Số CCQ nhận được", v.sub.selected.units, 2, "CCQ"),
          R("NAV/CCQ", v.navPerUnit, 2, "đ"),
          R("Phí phát hành", v.sub.selected.fee, 0, "đ"),
          R("Tiền thực đầu tư vào quỹ", v.sub.selected.netInvest, 0, "đ"),
          R("Giá phát hành / 1 CCQ", v.sub.selected.issuePrice, 2, "đ"),
          R("Đối chiếu cách tính còn lại", v.sub.alt.units, 2, "CCQ"),
        );
      } else {
        results.push(R("NAV/CCQ", v.navPerUnit, 2, "đ"));
      }
      if (v.nav != null) results.push(R("Tổng giá trị tài sản ròng (NAV)", v.nav, 0, "đ"));
      if (v.discPrem != null) results.push(RP("Thặng dư (+) / Chiết khấu (−)", v.discPrem, 4));
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {} };
    },
    renderExtra(box, res) {
      syncBadFields(navBuySpec, res.badFields, res.fieldErrors, "");
      renderWarningsAndSource(box, res, navBuySpec);
    },
  };

  const redemptionSpec = {
    id: "fn-redemption",
    title: "Phí mua lại CCQ & thuế 2 năm",
    kw: "phi mua lai ban ccq quy mo bac phi nam giu thue tncn mien thue 2 nam nd253 fifo",
    source: "TT 98/2020/TT-BTC · Luật Thuế TNCN 109/2025/QH15 · NĐ 253/2026/NĐ-CP Điều 43",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    fields: [
      { k: "units", label: "Số lượng CCQ bán lại", type: "num", unit: "CCQ", def: 4000 },
      { k: "navPerUnit", label: "NAV/CCQ tại ngày giao dịch bán", type: "num", unit: "đ", def: 28000 },
      { k: "holdMode", label: "Cách tính thời gian nắm giữ", type: "sel", options: [["dates", "Từ ngày mua & ngày bán (dd/mm/yyyy)"], ["days", "Nhập trực tiếp số ngày nắm giữ"]], def: "dates" },
      { k: "buyDate", label: "Ngày mua CCQ (FIFO)", type: "date", def: "15/01/2026", showWhen: v => v.holdMode !== "days" },
      { k: "sellDate", label: "Ngày giao dịch bán CCQ", type: "date", opt: true, def: "03/08/2026" },
      { k: "holdDays", label: "Số ngày nắm giữ", type: "num", unit: "ngày", def: 200, showWhen: v => v.holdMode === "days" },
      {
        k: "feeTiersText", label: "Biểu bậc phí mua lại theo ngày nắm giữ (tham số Bản cáo bạch)", type: "table",
        def: "180, 2.0\n365, 1.5\n730, 0.5\n+, 0",
        addLabel: "+ Thêm bậc phí",
        placeholder: "Mỗi dòng: ngưỡng ngày (<) hoặc +, tỷ lệ phí (%)",
        hint: "Mỗi dòng ghi ngưỡng ngày trên (< số ngày) và phí (%). Dùng dấu \"+\" ở dòng cuối cho thời gian nắm giữ dài nhất.",
        columns: [
          { label: "Ngưỡng ngày (< hoặc +)", ph: "365", mode: "text" },
          { label: "Phí mua lại (%)", ph: "1.5", mode: "decimal" },
        ],
        newRow: () => ["+", "0"],
      },
      { k: "taxRule", label: "Quy tắc thuế TNCN chuyển nhượng CCQ", type: "sel", options: [["auto2y", "Tự động: ≥ 2 năm từ 01/07/2026 miễn thuế (NĐ 253)"], ["always", "Luôn áp thuế chuyển nhượng"], ["exempt", "Miễn thuế (0%)"]], def: "auto2y" },
      { k: "taxRate", label: "Thuế suất TNCN chuẩn", type: "pct", def: 0.1 },
      { k: "buyNav", label: "NAV/CCQ lúc mua (tính lãi/lỗ ròng, tuỳ chọn)", type: "num", unit: "đ", opt: true, def: "" },
    ],
    defaults: () => defaults(redemptionSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, redemptionSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(redemptionSpec, raw),
    run(vals) {
      const r = FundNav.redemption(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Tiền thực nhận sau phí & thuế", v.netProceeds, 0, "đ"),
        R("Giá trị bán lại trước phí", v.grossValue, 0, "đ"),
        R("Phí mua lại CCQ", v.redemptionFee, 0, "đ"),
        RP("Bậc phí áp dụng", v.feeRate, 2),
        R("Thuế TNCN phải nộp", v.tax, 0, "đ"),
        RT("Trạng thái thuế TNCN", v.taxExempt ? T("Miễn thuế (nắm giữ ≥ 2 năm)") : T("Chịu thuế {r}", { r: Num.pct(v.appliedTaxRate, 2) })),
        R("Thời gian nắm giữ", v.holdDays, 0, "ngày"),
      ];
      if (v.netProfit != null) {
        results.push(R("Lãi / lỗ ròng so với giá vốn", v.netProfit, 0, "đ"), RP("Tỷ suất lãi ròng", v.returnPct, 2));
      }
      const meta = v.taxExempt ? T("✔ Giữ {d} ngày · Miễn thuế", { d: v.holdDays }) : T("✔ Giữ {d} ngày", { d: v.holdDays });
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta };
    },
    renderExtra(box, res) {
      syncBadFields(redemptionSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.tierRows && res.extra.tierRows.length) {
        const bar = document.createElement("div"); bar.className = "fn-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Đối chiếu biểu bậc phí mua lại");
        bar.append(h3);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Bậc", "Thời gian nắm giữ", "Tỷ lệ phí", "Phí ước tính (đ)", "Áp dụng"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const row of res.extra.tierRows) {
          const tr = document.createElement("tr");
          if (row.active) tr.className = "fn-cur";
          for (const [txt, cls] of [[row.idx, ""], [row.rangeText, "l"], [Num.pct(row.feeRate, 2), ""], [Num.fmt(row.estFee, 0), ""]]) {
            const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
          }
          const tdB = document.createElement("td"); tdB.className = "l";
          if (row.active) {
            const sp = document.createElement("span"); sp.className = "fn-badge good"; sp.textContent = T("Đang áp dụng");
            tdB.append(sp);
          } else tdB.textContent = "—";
          tr.append(tdB); tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, redemptionSpec);
    },
  };

  const etfInavSpec = {
    id: "fn-etf-inav",
    title: "iNAV ETF & thặng dư / chiết khấu",
    kw: "inav etf ro chung khoan lo hoan doi thang du chiet khau premium discount tt98 qd1541",
    source: "TT 98/2020/TT-BTC Khoản 5 Điều 2 · QĐ 1541/QĐ-BTC (phí Sở ETF 0,018%)",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    profileSummary: p => T("Phí môi giới ETF = {f}", { f: Num.pct(p.brokerFeeRate, 2) }),
    fields: [
      {
        k: "basketText", label: "Rổ chứng khoán thành phần của 1 lô ETF (bảng hoặc dán CSV)", type: "table",
        def: "AAA, 20000, 30000\nBBB, 30000, 40000\nCCC, 10000, 50000",
        addLabel: "+ Thêm mã CK",
        placeholder: "Mỗi dòng: Mã CK, Số lượng CP, Giá thị trường (đ)",
        hint: "Nhập trực tiếp trên bảng hoặc bấm \"Dán / Sửa CSV\" để dán danh mục rổ ETF (dữ liệu mẫu giả lập).",
        columns: [
          { label: "Mã CK", ph: "AAA", mode: "text" },
          { label: "Số lượng (CP)", ph: "10000", mode: "decimal" },
          { label: "Giá thị trường (đ)", ph: "30000", mode: "decimal" },
        ],
        newRow: () => ["DDD", "10000", "25000"],
      },
      { k: "cash", label: "Tiền mặt trong 1 lô ETF", type: "num", unit: "đ", opt: true, def: 200000000 },
      { k: "liabilities", label: "Nợ phải trả / chi phí dự trích 1 lô", type: "num", unit: "đ", opt: true, def: 50000000 },
      { k: "unitsPerLot", label: "Số CCQ ETF trong 1 lô hoán đổi", type: "num", unit: "CCQ", def: 100000 },
      { k: "marketPrice", label: "Giá thị trường ETF hiện tại (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 24800 },
      { k: "brokerFeeRate", label: "Phí môi giới giao dịch ETF (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "brokerFeeRate" },
    ],
    defaults: () => defaults(etfInavSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, etfInavSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(etfInavSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const brokerFeeRate = resolveOptProfile(vals.brokerFeeRate, profile, "brokerFeeRate", 0.0015);
      const r = FundNav.etfInav({ ...vals, brokerFeeRate });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Giá trị tài sản ròng tham khảo (iNAV)", v.inav, 2, "đ/CCQ"),
        ...(v.premiumPct != null ? [RP("Thặng dư (+) / Chiết khấu (−)", v.premiumPct, 4), R("Chênh lệch (Giá TT − iNAV)", v.diffVnd, 2, "đ")] : []),
        R("NAV 1 lô ETF", v.lotNav, 0, "đ"),
        R("Tổng giá trị rổ chứng khoán", v.basketValue, 0, "đ"),
        RP("Tỷ trọng tiền mặt ròng trong lô", v.netCashShare, 2),
        R("Phí Sở HOSE tham khảo (0,018% / 1 lô)", v.exchangeFeePerLot, 0, "đ"),
        R("Phí môi giới tham khảo / 1 lô", v.brokerFeePerLot, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: T("✔ {n} mã trong rổ", { n: v.rows.length }) };
    },
    renderExtra(box, res) {
      syncBadFields(etfInavSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.rows && res.extra.rows.length) {
        const bar = document.createElement("div"); bar.className = "fn-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Cơ cấu rổ chứng khoán thành phần");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        csvBtn.onclick = () => downloadCsv(
          "etf-inav-basket.csv",
          [T("#"), T("Mã CK"), T("Số lượng"), T("Giá (đ)"), T("Giá trị (đ)"), T("Tỷ trọng rổ (%)"), T("Tỷ trọng NAV lô (%)")],
          res.extra.rows.map(x => [x.idx, x.ticker, x.qty, x.price, x.value, +(x.basketWeight * 100).toFixed(4), +(x.navWeight * 100).toFixed(4)])
        );
        bar.append(h3, csvBtn);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["#", "Mã CK", "Số lượng", "Giá (đ)", "Giá trị (đ)", "Tỷ trọng rổ", "Tỷ trọng NAV"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const x of res.extra.rows) {
          const tr = document.createElement("tr");
          for (const [txt, cls] of [[x.idx, ""], [x.ticker, "l"], [Num.fmt(x.qty, 0), ""], [Num.fmt(x.price, 0), ""], [Num.fmt(x.value, 0), ""], [Num.pct(x.basketWeight, 2), ""], [Num.pct(x.navWeight, 2), ""]]) {
            const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
          }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, etfInavSpec);
    },
  };

  return { specs: [navBuySpec, redemptionSpec, etfInavSpec] };
})();
