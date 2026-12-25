// Equity tab calculators (1–3): Trade Fee & Tax (T+n), Weighted Average Cost (WAC) & P&L, and Dividends.
const EquityCalcsTrading = (() => {
  const { toVn } = EquityFeesWac;
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = EquityForm;

  const MARKET_OPTS = [
    ["HOSE", "HOSE — Cổ phiếu (phí Sở 0,027%)"],
    ["HNX", "HNX — Cổ phiếu (phí Sở 0,027%)"],
    ["UPCOM", "UPCoM — Cổ phiếu (phí Sở 0,018%)"],
    ["ETF_CW", "HOSE — ETF / CW (phí Sở 0,018%)"],
  ];

  const tradeFeeSpec = {
    id: "eq-trade-fee",
    title: "Phí & thuế 1 lệnh",
    kw: "phi thue lenh mua ban hose hnx upcom t+2 hoa von breakeven qd1541 nd253",
    source: "QĐ 1541/QĐ-BTC · TT 42/2025/TT-BTC · NĐ 253/2026/NĐ-CP Điều 54 · QĐ 109/QĐ-VSD",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    profileSummary: p => T("Phí môi giới CP = {f}", { f: Num.pct(p.brokerFeeRate, 2) }),
    fields: [
      { k: "symbol", label: "Mã chứng khoán (tuỳ chọn)", type: "text", opt: true, def: "", placeholder: "Vd: ABC" },
      { k: "mode", label: "Chiều giao dịch", type: "sel", options: [["roundtrip", "Vòng mua – bán (lãi/lỗ ròng)"], ["buy", "Mua (1 chiều)"], ["sell", "Bán (1 chiều)"]], def: "roundtrip" },
      { k: "market", label: "Sàn / Sản phẩm", type: "sel", options: MARKET_OPTS, def: "HOSE" },
      { k: "quantity", label: "Khối lượng cổ phiếu", type: "num", unit: "CP", def: 1000 },
      { k: "buyPrice", label: "Giá mua", type: "num", unit: "đ", def: 35000, showWhen: v => v.mode !== "sell" },
      { k: "sellPrice", label: "Giá bán", type: "num", unit: "đ", def: 38000, showWhen: v => v.mode !== "buy" },
      { k: "brokerFeeRate", label: "Phí môi giới CTCK (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "brokerFeeRate" },
      { k: "includeExchangeInBroker", label: "Cách tính phí giao dịch Sở", type: "sel", options: [["yes", "Đã nằm trong phí môi giới CTCK"], ["no", "Cộng thêm phí Sở ngoài phí môi giới"]], def: "yes" },
      { k: "sellTaxRate", label: "Thuế TNCN bán cổ phiếu", type: "pct", def: 0.1 },
      { k: "otherFee", label: "Phí khác / chiều (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 0 },
      { k: "tradeDate", label: "Ngày giao dịch (tuỳ chọn)", type: "date", opt: true, def: "15/06/2026" },
      { k: "tPlus", label: "Chu kỳ thanh toán", type: "sel", options: [["2", "T+2 (cổ phiếu chuẩn)"], ["1", "T+1"], ["0", "T+0"]], def: "2" },
    ],
    defaults: () => defaults(tradeFeeSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, tradeFeeSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(tradeFeeSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const brokerFeeRate = resolveOptProfile(vals.brokerFeeRate, profile, "brokerFeeRate", 0.0015);
      const otherFee = vals.otherFee === "" || vals.otherFee == null ? 0 : vals.otherFee;
      const r = EquityFeesWac.tradeFee({
        mode: vals.mode, market: vals.market, quantity: vals.quantity,
        buyPrice: vals.buyPrice, sellPrice: vals.sellPrice,
        brokerFeeRate, sellTaxRate: vals.sellTaxRate, otherFee,
        includeExchangeInBroker: vals.includeExchangeInBroker !== "no",
        tradeDate: vals.tradeDate, tPlus: Number(vals.tPlus),
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value, results = [];
      if (v.mode === "roundtrip") {
        results.push(
          R("Lãi / lỗ ròng", v.roundtrip.netProfit, 0, "đ"),
          RP("Tỷ suất lãi ròng", v.roundtrip.returnPct, 4),
          R("Tiền mua gồm phí", v.buy.net, 0, "đ"),
          R("Tiền bán thực nhận", v.sell.net, 0, "đ"),
          R("Phí mua (trong đó Sở)", v.buy.totalFee, 0, "đ"),
          R("Phí bán + thuế TNCN", v.sell.totalFee + v.sell.tax, 0, "đ"),
          R("Tổng phí & thuế cả vòng", v.roundtrip.totalCosts, 0, "đ"),
          R("Giá bán hoà vốn ước tính", v.buy.breakeven, 2, "đ"),
        );
      } else if (v.mode === "buy") {
        results.push(
          R("Tổng tiền bên mua phải trả", v.buy.net, 0, "đ"),
          R("Giá trị khớp lệnh mua", v.buy.gross, 0, "đ"),
          R("Tổng phí chiều mua", v.buy.totalFee, 0, "đ"),
          R("Phần phí Sở (QĐ 1541)", v.buy.exchangeFee, 0, "đ"),
          R("Giá bán hoà vốn ước tính", v.buy.breakeven, 2, "đ"),
        );
      } else {
        results.push(
          R("Tiền bên bán thực nhận", v.sell.net, 0, "đ"),
          R("Giá trị khớp lệnh bán", v.sell.gross, 0, "đ"),
          R("Tổng phí chiều bán", v.sell.totalFee, 0, "đ"),
          R("Phần phí Sở (QĐ 1541)", v.sell.exchangeFee, 0, "đ"),
          R("Thuế TNCN bán (0,1%)", v.sell.tax, 0, "đ"),
        );
      }
      if (v.settleJd) results.push(RT(T("Ngày tiền / CK về (T+{n})", { n: v.tPlus }), toVn(v.settleJd)));
      const symTag = String(vals.symbol || "").trim().toUpperCase();
      if (symTag) results.push(RT("Mã chứng khoán", symTag));
      const settleMeta = v.settleJd ? T("✔ Về {d}", { d: toVn(v.settleJd) }) : "";
      const meta = symTag ? (settleMeta ? `${symTag} · ${settleMeta}` : symTag) : settleMeta;
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, meta };
    },
    renderExtra(box, res) {
      syncBadFields(tradeFeeSpec, res.badFields, res.fieldErrors, res.meta);
      renderWarningsAndSource(box, res, tradeFeeSpec);
    },
  };

  const wacSpec = {
    id: "eq-wac-pnl",
    title: "Giá vốn bình quân & lãi lỗ",
    kw: "wac gia von binh quan lai lo thuc hien chua thuc hien csv danh muc",
    source: "Thông lệ hạch toán WAC tại CTCK · NĐ 253/2026/NĐ-CP Điều 52, 54",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    profileSummary: p => T("Phí mặc định mỗi lệnh = {f}", { f: Num.pct(p.brokerFeeRate, 2) }),
    fields: [
      { k: "costMethod", label: "Phương pháp tính giá vốn", type: "sel", options: [["wac", "Bình quân gia quyền (WAC — phổ biến CTCK)"], ["fifo", "Nhập trước xuất trước (FIFO)"]], def: "wac" },
      { k: "tradesText", label: "Danh sách giao dịch mua / bán & quyền (bảng hoặc dán CSV)", type: "trades", def: "02/03/2026, BUY, 1000, 20000\n10/03/2026, BUY, 2000, 23000\n25/03/2026, SELL, 1500, 25000", hint: "Hỗ trợ BUY, SELL, DIV_CASH (cổ tức tiền/CP), DIV_STOCK (cổ tức CP/thưởng), RIGHTS (quyền mua). Có thể dán nhiều dòng CSV." },
      { k: "brokerFeeRate", label: "Phí môi giới mặc định (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "brokerFeeRate" },
      { k: "sellTaxRate", label: "Thuế TNCN bán cổ phiếu", type: "pct", def: 0.1 },
      { k: "divTaxRate", label: "Thuế TNCN cổ tức (tiền mặt; CP cổ tức / thưởng khi bán)", type: "pct", def: 5, hint: "Cổ tức CP / thưởng chưa nộp thuế khi nhận, khi bán mới nộp theo mệnh giá 10.000 đ (NĐ 253/2026/NĐ-CP Điều 52 khoản 4). Tổ chức: nhập 0." },
      { k: "marketPrice", label: "Giá thị trường hiện tại (tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 26000 },
      { k: "deductEstSellCost", label: "Trừ phí & thuế bán dự kiến khi tính lãi chưa thực hiện", type: "sel", options: [["no", "Không (theo công thức Q × (P − WAC))"], ["yes", "Có (trừ phí môi giới + thuế bán dự kiến)"]], def: "no" },
    ],
    defaults: () => defaults(wacSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, wacSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(wacSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const brokerFeeRate = resolveOptProfile(vals.brokerFeeRate, profile, "brokerFeeRate", 0.0015);
      const r = EquityFeesWac.wacAndPnl({
        tradesText: vals.tradesText, brokerFeeRate, sellTaxRate: vals.sellTaxRate, divTaxRate: vals.divTaxRate,
        marketPrice: vals.marketPrice, deductEstSellCost: vals.deductEstSellCost === "yes",
        costMethod: vals.costMethod === "fifo" ? "fifo" : "wac",
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R(v.costMethod === "fifo" ? "Giá vốn bình quân tồn kho (FIFO)" : "Giá vốn bình quân (WAC)", v.wac, 2, "đ"),
        R("Lãi / lỗ đã thực hiện", v.realizedPnl, 0, "đ"),
        ...(v.unrealizedPnl != null ? [R("Lãi / lỗ chưa thực hiện", v.unrealizedPnl, 0, "đ")] : []),
        R("Tổng lãi / lỗ", v.totalPnl, 0, "đ"),
        ...(v.totalDividends > 0 ? [R("Cổ tức tiền thực nhận", v.totalDividends, 0, "đ")] : []),
        ...(v.divStockTax > 0 ? [R("Thuế khi bán CP cổ tức / thưởng", v.divStockTax, 0, "đ")] : []),
        R("Khối lượng còn nắm giữ", v.holdQty, 0, "CP"),
        R("Tổng giá vốn còn lại", v.totalCost, 0, "đ"),
        R("Tổng phí & thuế đã phát sinh", v.totalFees + v.totalTaxes, 0, "đ"),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: v, meta: T("✔ {n} lệnh", { n: v.rows.length }) };
    },
    renderExtra(box, res) {
      syncBadFields(wacSpec, res.badFields, res.fieldErrors, res.meta);
      if (res.extra && res.extra.rows && res.extra.rows.length) {
        const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Chi tiết từng giao dịch & giá vốn");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        const sideLabel = s => s === "BUY" ? T("MUA") : s === "SELL" ? T("BÁN") : s === "DIV_CASH" ? T("Cổ tức tiền") : s === "DIV_STOCK" ? T("Cổ tức CP") : T("Quyền mua");
        csvBtn.onclick = () => downloadCsv(
          "equity-wac-pnl.csv",
          [T("#"), T("Ngày"), T("Chiều"), T("Khối lượng"), T("Đơn giá"), T("Phí"), T("Thuế"), T("Tồn kho"), T("WAC"), T("Lãi/lỗ thực hiện")],
          res.extra.rows.map(x => [x.idx, x.date, sideLabel(x.side), x.qty, x.price, x.fee, x.tax, x.holdQty, x.wac, x.realized])
        );
        bar.append(h3, csvBtn);
        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid";
        tbl.innerHTML = `<thead><tr></tr></thead><tbody></tbody>`;
        for (const h of ["#", "Ngày", "Chiều", "KL", "Giá", "Phí", "Thuế", "Tồn", "WAC", "Lãi/lỗ"]) {
          const th = document.createElement("th"); th.textContent = T(h); tbl.tHead.rows[0].append(th);
        }
        for (const x of res.extra.rows) {
          const tr = document.createElement("tr");
          const cells = [
            [x.idx, ""], [x.date || "—", "l"], [sideLabel(x.side), "l"],
            [Num.fmt(x.qty, 0), ""], [Num.fmt(x.price, 0), ""], [Num.fmt(x.fee, 0), ""], [Num.fmt(x.tax, 0), ""],
            [Num.fmt(x.holdQty, 0), ""], [Num.fmt(x.wac, 2), ""], [x.side === "SELL" || x.side === "DIV_CASH" ? Num.fmt(x.realized, 0) : "—", ""],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          tbl.tBodies[0].append(tr);
        }
        wrap.append(tbl); box.append(bar, wrap);
      }
      renderWarningsAndSource(box, res, wacSpec);
    },
  };

  const dividendSpec = {
    id: "eq-dividend",
    title: "Cổ tức & thuế cổ tức",
    kw: "co tuc tien mat co phieu thue 5% ty suat dividend yield",
    source: "Luật Thuế TNCN 109/2025/QH15 · TT 111/2013/TT-BTC Điều 10 · NĐ 253/2026/NĐ-CP",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    fields: [
      { k: "quantity", label: "Số cổ phiếu nắm giữ tại ngày ĐKCC", type: "num", unit: "CP", def: 5000 },
      { k: "par", label: "Mệnh giá cổ phiếu", type: "num", unit: "đ", def: 10000 },
      { k: "cashMode", label: "Cách nhập cổ tức tiền mặt", type: "sel", options: [["pct", "Theo % mệnh giá (vd 15% = 1.500đ)"], ["vnd", "Theo đồng / cổ phiếu"]], def: "pct" },
      { k: "cashRate", label: "Tỷ lệ cổ tức tiền (% mệnh giá)", type: "pct", def: 15, showWhen: v => v.cashMode !== "vnd" },
      { k: "cashPerShare", label: "Cổ tức tiền / cổ phiếu", type: "num", unit: "đ", def: 1500, showWhen: v => v.cashMode === "vnd" },
      { k: "taxRate", label: "Thuế TNCN cổ tức tiền mặt", type: "pct", def: 5 },
      { k: "marketPrice", label: "Giá thị trường (tính tỷ suất cổ tức, tuỳ chọn)", type: "num", unit: "đ", opt: true, def: 30000 },
      { k: "stockRatio", label: "Tỷ lệ cổ tức bằng cổ phiếu (tuỳ chọn, %)", type: "pct", opt: true, def: 0, hint: "Ví dụ cổ tức 10% bằng cổ phiếu (10:1) ⇒ nhập 10%." },
    ],
    defaults: () => defaults(dividendSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, dividendSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(dividendSpec, raw),
    run(vals) {
      const r = EquityActions.dividendCalc({
        quantity: vals.quantity, par: vals.par, cashMode: vals.cashMode,
        cashRate: vals.cashRate, cashPerShare: vals.cashPerShare, taxRate: vals.taxRate,
        marketPrice: vals.marketPrice, stockRatio: vals.stockRatio === "" ? 0 : vals.stockRatio,
      });
      if (r.error) return failRes(r.badField, r.error);
      const v = r.value;
      const results = [
        R("Tiền cổ tức thực nhận (sau thuế)", v.netCash, 0, "đ"),
        R("Cổ tức tiền trước thuế", v.grossCash, 0, "đ"),
        R("Thuế TNCN khấu trừ tại nguồn", v.taxCash, 0, "đ"),
        R("Cổ tức tiền / 1 cổ phiếu", v.cashPerShare, 2, "đ"),
        ...(v.grossYield != null ? [RP("Tỷ suất cổ tức trước thuế", v.grossYield, 2), RP("Tỷ suất cổ tức sau thuế", v.netYield, 2)] : []),
        ...(v.stockNewInt > 0 || v.stockFrac > 0 ? [R("Cổ phiếu mới nhận được", v.stockNewInt, 0, "CP"), R("Phần cổ phiếu lẻ", v.stockFrac, 4, "CP")] : []),
      ];
      return { results, steps: r.steps, formula: r.formula, errors: [], warnings: r.warnings, badFields: [], fieldErrors: {} };
    },
    renderExtra(box, res) {
      syncBadFields(dividendSpec, res.badFields, res.fieldErrors, "");
      renderWarningsAndSource(box, res, dividendSpec);
    },
  };

  return { specs: [tradeFeeSpec, wacSpec, dividendSpec] };
})();
