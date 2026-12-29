// Fund tab calculators (6–7): Multi-lot FIFO Redemption (ND 253/2026) and Periodic Investment SIP Simulation.
const FundCalcsAdvanced = (() => {
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, failRes } = FundForm;

  const fifoSpec = {
    id: "fn-fifo-redemption",
    title: "Bán CCQ nhiều lô (FIFO)",
    kw: "fifo ban ccq nhieu lo quy mo bac phi thue 2 nam nd253 multi lot",
    source: "TT 98/2020/TT-BTC · Luật Thuế TNCN 109/2025/QH15 · NĐ 253/2026/NĐ-CP Điều 43 (FIFO)",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    fields: [
      { k: "sellDate", label: "Ngày giao dịch bán CCQ", type: "date", def: "03/08/2026" },
      { k: "sellNav", label: "NAV/CCQ tại ngày bán", type: "num", unit: "đ", def: 29500 },
      { k: "sellUnits", label: "Tổng số lượng CCQ cần bán", type: "num", unit: "CCQ", def: 5000 },
      {
        k: "lotsText", label: "Danh sách các lô đã mua (Ngày mua, Số CCQ, NAV mua)", type: "table",
        def: "10/01/2024, 3000, 21000\n15/01/2025, 2500, 24000\n10/03/2026, 2000, 27000",
        addLabel: "+ Thêm lô mua",
        placeholder: "Mỗi dòng: dd/mm/yyyy, Số CCQ, NAV mua",
        hint: "Hệ thống tự sắp theo ngày mua tăng dần và trừ dần theo nguyên tắc FIFO để áp bậc phí và xét miễn thuế 2 năm cho từng lô.",
        columns: [
          { label: "Ngày mua", ph: "10/01/2024", mode: "numeric" },
          { label: "Số CCQ", ph: "3000", mode: "decimal" },
          { label: "NAV mua (đ)", ph: "21000", mode: "decimal" },
        ],
        newRow: () => ["", "1000", "25000"],
      },
      {
        k: "feeTiersText", label: "Biểu bậc phí mua lại theo ngày nắm giữ", type: "table",
        def: "180, 2.0\n365, 1.5\n730, 0.5\n+, 0",
        addLabel: "+ Thêm bậc phí",
        placeholder: "Mỗi dòng: ngưỡng ngày (<) hoặc +, phí (%)",
        columns: [
          { label: "Ngưỡng ngày (< hoặc +)", ph: "365", mode: "text" },
          { label: "Phí mua lại (%)", ph: "1.5", mode: "decimal" },
        ],
        newRow: () => ["+", "0"],
      },
      { k: "taxRule", label: "Quy tắc thuế TNCN", type: "sel", options: [["auto2y", "Tự động: ≥ 2 năm từ 01/07/2026 miễn thuế (NĐ 253)"], ["always", "Luôn áp thuế chuyển nhượng"], ["exempt", "Miễn thuế (0%)"]], def: "auto2y" },
      { k: "taxRate", label: "Thuế suất TNCN chuẩn", type: "pct", def: 0.1 },
    ],
    defaults: () => defaults(fifoSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, fifoSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(fifoSpec, raw),
    run(vals) {
      const r = FundAdvanced.fifoRedemption(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Tổng tiền thực nhận sau phí & thuế", v.totNet, 0, "đ"),
        R("Tổng giá trị bán trước phí", v.totGross, 0, "đ"),
        R("Tổng phí mua lại (theo từng lô)", v.totFee, 0, "đ"),
        R("Tổng thuế TNCN (sau miễn 2 năm)", v.totTax, 0, "đ"),
        R("Số CCQ được miễn thuế 2 năm", v.exemptUnits, 2, "CCQ"),
        R("Lãi / lỗ ròng toàn bộ lệnh bán", v.totPnl, 0, "đ"),
        RP("Tỷ suất lợi nhuận ròng", v.roi, 2),
        R("Số CCQ còn lại sau bán", v.remUnits, 2, "CCQ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: T("✔ {n} lô FIFO", { n: v.rows.length }) };
    },
    renderExtra(box, res) {
      syncBadFields(fifoSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.rows && res.extra.rows.length) {
        const bar = document.createElement("div"); bar.className = "fn-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Chi tiết khấu trừ từng lô theo FIFO");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        csvBtn.onclick = () => downloadCsv(
          "fund-fifo-redemption.csv",
          [T("Lô"), T("Ngày mua"), T("CCQ bán"), T("Còn lại"), T("Ngày giữ"), T("Phí%"), T("Tiền phí"), T("Thuế TNCN"), T("Thực nhận"), T("Lãi/lỗ")],
          res.extra.rows.map(x => [x.idx, x.buyDate, x.take, x.remain, x.holdDays, +(x.feeRate * 100).toFixed(2), x.fee, x.tax, x.net, x.pnl])
        );
        bar.append(h3, csvBtn);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Lô", "Ngày mua", "CCQ bán", "Ngày giữ", "Phí%", "Phí (đ)", "Thuế (đ)", "Thực nhận (đ)", "Lãi/lỗ (đ)"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const x of res.extra.rows) {
          const tr = document.createElement("tr");
          for (const [txt, cls] of [
            [x.idx, ""], [x.buyDate, "l"], [Num.fmt(x.take, 2), ""], [Num.fmt(x.holdDays, 0), ""],
            [Num.pct(x.feeRate, 2), ""], [Num.fmt(x.fee, 0), ""],
            [x.exempt ? T("0 (Miễn)") : Num.fmt(x.tax, 0), ""],
            [Num.fmt(x.net, 0), ""], [Num.fmt(x.pnl, 0), ""],
          ]) {
            const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td);
          }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, fifoSpec);
    },
  };

  const sipSpec = {
    id: "fn-sip",
    title: "Tích sản định kỳ (SIP)",
    kw: "tich san dinh ky sip quy mo etf lai kep phi quan ly thue 2 nam",
    source: "Mô phỏng lãi kép định kỳ · Quy định phí/thuế Quỹ mở NĐ 253/2026",
    docRef: "docs/tools/vn-securities-calculator.md#3.4",
    fields: [
      { k: "monthlyAmount", label: "Số tiền góp mỗi tháng", type: "num", unit: "đ", def: 5000000 },
      { k: "years", label: "Thời gian tích sản (năm)", type: "num", integer: true, unit: "năm", def: 10 },
      { k: "expectedReturn", label: "Lợi suất danh mục gộp kỳ vọng (/năm)", type: "pct", def: 11 },
      { k: "mgmtFeeRate", label: "Phí quản lý quỹ (/năm)", type: "pct", def: 1.5 },
      { k: "subFeeRate", label: "Phí mua / phát hành (%)", type: "pct", def: 0.5 },
      { k: "startNav", label: "NAV/CCQ khởi điểm", type: "num", unit: "đ", def: 10000 },
      { k: "taxRule", label: "Thuế rút vốn ước tính", type: "sel", options: [["auto2y", "Miễn thuế lô giữ ≥ 2 năm, 0,1% lô < 2 năm"], ["exempt", "Miễn thuế (0%)"]], def: "auto2y" },
    ],
    defaults: () => defaults(sipSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, sipSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(sipSpec, raw),
    run(vals) {
      const r = FundAdvanced.sipSimulation(vals);
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Giá trị cuối kỳ thực nhận (ước tính)", v.finalNet, 0, "đ"),
        R("Tổng vốn đã góp", v.totalContrib, 0, "đ"),
        R("Lãi ròng dự kiến", v.netProfit, 0, "đ"),
        RP("Tỷ suất sinh lời trên vốn góp", v.roi, 2),
        RP("Lợi suất ròng sau phí quản lý (/năm)", v.netAnnual, 2),
        R("Thuế rút ước tính (lô < 2 năm)", v.estExitTax, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: T("✔ {y} năm", { y: v.yearRows.length }) };
    },
    renderExtra(box, res) {
      syncBadFields(sipSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.yearRows && res.extra.yearRows.length) {
        const bar = document.createElement("div"); bar.className = "fn-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Lộ trình tăng trưởng tích sản theo năm");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        csvBtn.onclick = () => downloadCsv(
          "fund-sip-growth.csv",
          [T("Năm"), T("Vốn góp luỹ kế"), T("NAV/CCQ"), T("Số CCQ"), T("Giá trị tài sản"), T("Lợi nhuận")],
          res.extra.yearRows.map(x => [x.year, x.contrib, +x.nav.toFixed(2), +x.units.toFixed(2), Math.round(x.value), Math.round(x.profit)])
        );
        bar.append(h3, csvBtn);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["Năm", "Vốn luỹ kế (đ)", "NAV/CCQ (đ)", "Số CCQ", "Giá trị TS (đ)", "Lợi nhuận (đ)"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const x of res.extra.yearRows) {
          const tr = document.createElement("tr");
          for (const txt of [x.year, Num.fmt(x.contrib, 0), Num.fmt(x.nav, 0), Num.fmt(x.units, 2), Num.fmt(x.value, 0), Num.fmt(x.profit, 0)]) {
            const td = document.createElement("td"); td.textContent = txt; tr.append(td);
          }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, sipSpec);
    },
  };

  return { specs: [fifoSpec, sipSpec] };
})();
