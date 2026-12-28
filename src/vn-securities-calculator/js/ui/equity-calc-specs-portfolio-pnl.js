// Equity tab calculator: Multi-symbol portfolio P&L (paste statement once, no storage, click symbol for full WAC/FIFO steps).
const EquityCalcsPortfolioPnl = (() => {
  const { defaults, renderForm, syncBadFields, downloadCsv, renderWarningsAndSource, sanitize, resolveOptProfile, failRes } = EquityForm;
  const DEF_STATEMENT = [
    "Trade date,Type,Ticker,Quantity,Price (thousand VND),Fee (VND),Tax (VND)",
    ",Opening balance,AAA,1000,20,0,0",
    "15/01/2026,Buy,AAA,1000,24,36000,0",
    "20/01/2026,Buy,BBB,2000,30,90000,0",
    "05/02/2026,Stock dividend / bonus,AAA,200,0,0,0",
    "10/02/2026,Cash dividend / coupon,BBB,2000,1.5,0,150000",
    "12/03/2026,Sell,AAA,500,28,21000,14000",
    "18/03/2026,Buy,CCC,1500,18.5,41625,0",
    "25/03/2026,Sell,BBB,1000,33,49500,33000",
  ].join("\n");
  const DEF_PRICES = "AAA; 29,5\nBBB; 34";

  let selectedSym = "";
  let periodTab = "month";

  const sideLabel = s => s === "OPEN" ? T("Số dư đầu") : s === "BUY" ? T("MUA") : s === "SELL" ? T("BÁN") : s === "DIV_CASH" ? T("Cổ tức tiền") : s === "DIV_STOCK" ? T("Cổ tức CP") : T("Quyền mua");
  const numCell = (v, d = 0) => (v == null || !Number.isFinite(v) ? "—" : Num.fmt(v, d));
  const pnlCls = v => (v == null || !Number.isFinite(v) || v === 0 ? "" : v > 0 ? "eq-pos" : "eq-neg");

  function renderDetailCard(holder, symEntry, detailParams, onClose) {
    holder.replaceChildren();
    if (!symEntry) return;
    const det = PortfolioPnl.symbolDetail(symEntry, detailParams);
    if (!det || det.error) return;
    const card = document.createElement("div"); card.className = "eq-port-detail";
    const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
    const h3 = document.createElement("h3");
    h3.textContent = T("Lời giải từng bước — mã {s} ({n} lệnh)", { s: symEntry.sym, n: det.value.rows.length });
    const close = document.createElement("button"); close.type = "button"; close.textContent = T("✕ Đóng chi tiết");
    close.onclick = onClose;
    bar.append(h3, close);
    card.append(bar);

    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const tbl = document.createElement("table"); tbl.className = "grid";
    const thead = document.createElement("thead"), hr = document.createElement("tr");
    for (const h of ["#", "Ngày", "Chiều", "KL", "Giá", "Phí", "Thuế", "Tồn", "Giá vốn BQ", "Lãi/lỗ"]) {
      const th = document.createElement("th"); th.textContent = T(h); hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const x of det.value.rows) {
      const tr = document.createElement("tr");
      const cells = [
        [String(x.idx), ""], [x.date || "—", "l"], [sideLabel(x.side), "l"],
        [Num.fmt(x.qty, 0), ""], [Num.fmt(x.price, 0), ""], [Num.fmt(x.fee, 0), ""], [Num.fmt(x.tax, 0), ""],
        [Num.fmt(x.holdQty, 0), ""], [Num.fmt(x.wac, 2), ""],
        [x.side === "SELL" || x.side === "DIV_CASH" ? Num.fmt(x.realized, 0) : "—", x.side === "SELL" || x.side === "DIV_CASH" ? pnlCls(x.realized) : ""],
      ];
      for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
      tbody.append(tr);
    }
    tbl.append(thead, tbody); wrap.append(tbl); card.append(wrap);

    if (det.steps && det.steps.length) {
      const ol = document.createElement("ol"); ol.className = "steps eq-port-steps";
      for (const s of det.steps) { const li = document.createElement("li"); li.textContent = s; ol.append(li); }
      card.append(ol);
    }
    holder.append(card);
  }

  function renderPeriodSection(box, data) {
    if (!data.monthly.length && !data.yearly.length) return;
    const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
    const left = document.createElement("div"); left.className = "eq-port-ptabs";
    const h3 = document.createElement("h3"); h3.textContent = T("Lãi/lỗ đã chốt theo kỳ");
    const seg = document.createElement("span"); seg.className = "seg";
    const bMonth = document.createElement("button"); bMonth.type = "button"; bMonth.textContent = T("Theo tháng");
    const bYear = document.createElement("button"); bYear.type = "button"; bYear.textContent = T("Theo năm");
    left.append(h3, seg); seg.append(bMonth, bYear);
    const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
    bar.append(left, csvBtn);

    const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
    const draw = () => {
      bMonth.classList.toggle("on", periodTab === "month");
      bYear.classList.toggle("on", periodTab === "year");
      const rows = periodTab === "year" ? data.yearly : data.monthly;
      wrap.replaceChildren();
      const tbl = document.createElement("table"); tbl.className = "grid";
      const thead = document.createElement("thead"), hr = document.createElement("tr");
      for (const h of [periodTab === "year" ? "Năm" : "Tháng", "Lãi/lỗ bán CK", "Cổ tức tiền", "Tổng đã chốt", "Số lệnh bán", "Lệnh có lãi"]) {
        const th = document.createElement("th"); th.textContent = T(h); hr.append(th);
      }
      thead.append(hr);
      const tbody = document.createElement("tbody");
      let sTrade = 0, sDiv = 0, sTot = 0, sSell = 0, sWin = 0;
      for (const r of rows) {
        sTrade += r.realizedTrades; sDiv += r.dividends; sTot += r.total; sSell += r.sellCount; sWin += r.winCount;
        const tr = document.createElement("tr");
        const cells = [
          [r.key, "l"],
          [Num.fmt(r.realizedTrades, 0), pnlCls(r.realizedTrades)],
          [Num.fmt(r.dividends, 0), pnlCls(r.dividends)],
          [Num.fmt(r.total, 0), pnlCls(r.total)],
          [Num.fmt(r.sellCount, 0), ""],
          [Num.fmt(r.winCount, 0), ""],
        ];
        for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
        tbody.append(tr);
      }
      const tfoot = document.createElement("tfoot"), fr = document.createElement("tr");
      for (const [txt, cls] of [
        [T("Tổng"), "l"],
        [Num.fmt(sTrade, 0), pnlCls(sTrade)],
        [Num.fmt(sDiv, 0), pnlCls(sDiv)],
        [Num.fmt(sTot, 0), pnlCls(sTot)],
        [Num.fmt(sSell, 0), ""],
        [Num.fmt(sWin, 0), ""],
      ]) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; fr.append(td); }
      tfoot.append(fr);
      tbl.append(thead, tbody, tfoot); wrap.append(tbl);
      csvBtn.onclick = () => downloadCsv(
        periodTab === "year" ? "portfolio-pnl-yearly.csv" : "portfolio-pnl-monthly.csv",
        [T(periodTab === "year" ? "Năm" : "Tháng"), T("Lãi/lỗ bán CK"), T("Cổ tức tiền"), T("Tổng đã chốt"), T("Số lệnh bán"), T("Lệnh có lãi")],
        rows.map(r => [r.key, r.realizedTrades, r.dividends, r.total, r.sellCount, r.winCount])
      );
    };
    bMonth.onclick = () => { periodTab = "month"; draw(); };
    bYear.onclick = () => { periodTab = "year"; draw(); };
    box.append(bar, wrap);
    draw();
  }

  const portfolioPnlSpec = {
    id: "eq-portfolio-pnl",
    title: "Lãi/lỗ danh mục nhiều mã",
    kw: "danh muc nhieu ma sao ke lai lo fifo wac co tuc csv bang gia ck portfolio pnl statement",
    source: "Thông lệ hạch toán WAC/FIFO tại CTCK · NĐ 253/2026/NĐ-CP Điều 52, 54",
    docRef: "docs/tools/vn-securities-calculator.md#3.2",
    noDraft: true,
    shareWarn: "Link chia sẻ sẽ chứa toàn bộ bảng sao kê lệnh đang dán. Bạn vẫn muốn chép link?",
    profileSummary: p => T("Phí mặc định mỗi lệnh = {f}", { f: Num.pct(p.brokerFeeRate, 2) }),
    fields: [
      { k: "costMethod", label: "Phương pháp tính giá vốn", type: "sel", options: [["wac", "Bình quân gia quyền (WAC — phổ biến CTCK)"], ["fifo", "Nhập trước xuất trước (FIFO)"]], def: "wac" },
      { k: "priceUnit", label: "Đơn vị giá trong bảng", type: "sel", options: [["auto", "Tự nhận (theo tiêu đề; mọi giá < 1.000 = nghìn đ)"], ["k", "Nghìn đồng (×1.000)"], ["d", "Đồng (đ)"]], def: "auto" },
      { k: "statementText", label: "Sao kê giao dịch nhiều mã (CSV / Excel, tối đa 5.000 lệnh)", type: "multiline", wide: true, rows: 7, def: DEF_STATEMENT, placeholder: "Ngày GD, Loại, Mã, Số CP, Giá, Phí, Thuế", hint: "Nhận cả file CSV xuất từ Bảng giá CK (VI/EN). Số dư đầu được phép thiếu ngày. Dữ liệu không tự lưu vào trình duyệt." },
      { k: "marketPricesText", label: "Giá hiện tại từng mã (tuỳ chọn: Mã; Giá)", type: "multiline", opt: true, def: DEF_PRICES, placeholder: "AAA; 29,5\nBBB; 34", hint: "Mỗi dòng 1 mã. Mã đang giữ mà thiếu giá sẽ chỉ tính phần lãi/lỗ đã chốt." },
      { k: "brokerFeeRate", label: "Phí môi giới mặc định (trống = ⚙ Tham số)", type: "pct", opt: true, def: "", profileKey: "brokerFeeRate" },
      { k: "sellTaxRate", label: "Thuế TNCN bán cổ phiếu", type: "pct", def: 0.1 },
      { k: "divTaxRate", label: "Thuế TNCN cổ tức (tiền mặt; CP cổ tức / thưởng khi bán)", type: "pct", def: 5, hint: "Nếu cột Thuế của lệnh bán CP cổ tức thiếu phần 5% theo mệnh giá, tool sẽ cộng thêm và nêu ở ghi chú." },
      { k: "deductEstSellCost", label: "Trừ phí & thuế bán dự kiến khi tính lãi chưa thực hiện", type: "sel", options: [["no", "Không (theo công thức Q × (P − WAC))"], ["yes", "Có (trừ phí môi giới + thuế bán dự kiến)"]], def: "no" },
    ],
    defaults: () => defaults(portfolioPnlSpec),
    renderInput: (box, vals, onChange, ctx) => renderForm(box, portfolioPnlSpec, vals, onChange, ctx),
    sanitize: raw => sanitize(portfolioPnlSpec, raw),
    run(vals, ctx) {
      const profile = (ctx && ctx.profile) || SecApp.profile();
      const brokerFeeRate = resolveOptProfile(vals.brokerFeeRate, profile, "brokerFeeRate", 0.0015);
      const r = PortfolioPnl.compute({
        statementText: vals.statementText,
        marketPricesText: vals.marketPricesText,
        priceUnit: vals.priceUnit || "auto",
        costMethod: vals.costMethod === "fifo" ? "fifo" : "wac",
        brokerFeeRate,
        sellTaxRate: vals.sellTaxRate,
        divTaxRate: vals.divTaxRate,
        deductEstSellCost: vals.deductEstSellCost === "yes",
      }, { skipSteps: true });
      if (r.error) return failRes(r.badField, r.error);
      const t = r.value.totals;
      const results = [
        R("Tổng lãi / lỗ", t.totalPnl, 0, "đ"),
        R("Lãi / lỗ đã chốt (bán CK)", t.realizedTrades, 0, "đ"),
        ...(t.dividends > 0 ? [R("Cổ tức tiền (sau thuế)", t.dividends, 0, "đ")] : []),
        ...(t.unrealized != null ? [R("Lãi / lỗ chưa chốt", t.unrealized, 0, "đ")] : []),
        R("Tổng giá vốn còn lại", t.cost, 0, "đ"),
        ...(t.marketValue != null ? [R("Giá trị thị trường (mã có giá)", t.marketValue, 0, "đ")] : []),
        ...(t.divStockTax > 0 ? [R("Thuế khi bán CP cổ tức / thưởng", t.divStockTax, 0, "đ")] : []),
        R("Tổng phí", t.fees, 0, "đ"),
        R("Tổng thuế", t.taxes, 0, "đ"),
      ];
      const meta = t.errorCount
        ? T("⚠ {ok}/{all} mã · {n} lệnh", { ok: t.validCount, all: t.symbolCount, n: t.tradeCount })
        : T("✔ {ok} mã · {n} lệnh", { ok: t.validCount, n: t.tradeCount });
      return { results, steps: [], formula: [], errors: [], warnings: r.warnings, badFields: [], fieldErrors: {}, extra: r.value, meta };
    },
    renderExtra(box, res) {
      syncBadFields(portfolioPnlSpec, res.badFields, res.fieldErrors, res.meta);
      const data = res.extra;
      if (!data) { renderWarningsAndSource(box, res, portfolioPnlSpec); return; }

      if (data.symbolErrors.length) {
        const errBox = document.createElement("div"); errBox.className = "errs eq-port-errs";
        const strong = document.createElement("strong"); strong.textContent = T("Mã gặp lỗi (không cộng vào tổng):");
        const ul = document.createElement("ul");
        for (const e of data.symbolErrors) {
          const li = document.createElement("li"); li.textContent = `${e.sym}: ${e.error}`; ul.append(li);
        }
        errBox.append(strong, ul); box.append(errBox);
      }

      if (data.symbols.length) {
        if (selectedSym && !data.symbols.some(s => s.sym === selectedSym)) selectedSym = "";
        const bar = document.createElement("div"); bar.className = "eq-tbl-bar";
        const h3 = document.createElement("h3"); h3.textContent = T("Tổng hợp theo mã (bấm mã để xem lời giải từng bước)");
        const csvBtn = document.createElement("button"); csvBtn.type = "button"; csvBtn.textContent = T("⬇ Tải CSV");
        csvBtn.onclick = () => downloadCsv(
          "portfolio-pnl-by-symbol.csv",
          [T("Mã"), T("KL còn"), T("Giá vốn BQ"), T("Giá TT"), T("Tổng giá vốn"), T("% vốn"), T("Đã chốt"), T("Cổ tức"), T("Chưa chốt"), T("Tổng lãi/lỗ"), T("Phí"), T("Thuế")],
          data.symbols.map(s => [
            s.sym, s.holdQty, s.wac, s.marketPrice ?? "", s.totalCost,
            s.costWeight != null ? +(s.costWeight * 100).toFixed(2) : "",
            s.realizedTrades, s.dividends, s.unrealized ?? "", s.totalPnl, s.fees, s.taxes,
          ])
        );
        bar.append(h3, csvBtn);

        const wrap = document.createElement("div"); wrap.className = "tbl-wrap";
        const tbl = document.createElement("table"); tbl.className = "grid eq-port-tbl";
        const thead = document.createElement("thead"), hr = document.createElement("tr");
        for (const h of ["Mã", "KL còn", "Giá vốn BQ", "Giá TT", "Tổng vốn", "% vốn", "Đã chốt", "Cổ tức", "Chưa chốt", "Tổng lãi/lỗ", "Phí + thuế"]) {
          const th = document.createElement("th"); th.textContent = T(h); hr.append(th);
        }
        thead.append(hr);

        const detailHolder = document.createElement("div");
        const tbody = document.createElement("tbody");
        const refreshDetail = () => {
          for (const row of tbody.rows) row.classList.toggle("eq-cur", row.dataset.sym === selectedSym);
          const pick = data.symbols.find(s => s.sym === selectedSym);
          renderDetailCard(detailHolder, pick, data.detailParams, () => { selectedSym = ""; refreshDetail(); });
        };

        for (const s of data.symbols) {
          const tr = document.createElement("tr"); tr.dataset.sym = s.sym;
          const tdSym = document.createElement("td"); tdSym.className = "l eq-sym-cell";
          const btn = document.createElement("button"); btn.type = "button"; btn.className = "eq-sym-btn";
          btn.textContent = s.sym; btn.title = T("Xem lời giải từng bước của {s}", { s: s.sym });
          btn.onclick = () => { selectedSym = selectedSym === s.sym ? "" : s.sym; refreshDetail(); };
          tdSym.append(btn); tr.append(tdSym);
          const cells = [
            [Num.fmt(s.holdQty, 0), ""],
            [s.holdQty > 0 ? Num.fmt(s.wac, 2) : "—", ""],
            [numCell(s.marketPrice, 0), ""],
            [Num.fmt(s.totalCost, 0), ""],
            [s.costWeight != null ? Num.pct(s.costWeight, 1) : "—", ""],
            [Num.fmt(s.realizedTrades, 0), pnlCls(s.realizedTrades)],
            [Num.fmt(s.dividends, 0), pnlCls(s.dividends)],
            [numCell(s.unrealized, 0), pnlCls(s.unrealized)],
            [Num.fmt(s.totalPnl, 0), pnlCls(s.totalPnl)],
            [Num.fmt(s.fees + s.taxes, 0), ""],
          ];
          for (const [txt, cls] of cells) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; tr.append(td); }
          tbody.append(tr);
        }

        const tot = data.totals;
        const tfoot = document.createElement("tfoot"), fr = document.createElement("tr");
        for (const [txt, cls] of [
          [T("Tổng ({n} mã)", { n: tot.validCount }), "l"],
          [Num.fmt(tot.holdQty, 0), ""],
          ["—", ""],
          ["—", ""],
          [Num.fmt(tot.cost, 0), ""],
          [tot.cost > 0 ? Num.pct(1, 1) : "—", ""],
          [Num.fmt(tot.realizedTrades, 0), pnlCls(tot.realizedTrades)],
          [Num.fmt(tot.dividends, 0), pnlCls(tot.dividends)],
          [numCell(tot.unrealized, 0), pnlCls(tot.unrealized)],
          [Num.fmt(tot.totalPnl, 0), pnlCls(tot.totalPnl)],
          [Num.fmt(tot.fees + tot.taxes, 0), ""],
        ]) { const td = document.createElement("td"); if (cls) td.className = cls; td.textContent = txt; fr.append(td); }
        tfoot.append(fr);
        tbl.append(thead, tbody, tfoot); wrap.append(tbl);
        box.append(bar, wrap, detailHolder);
        refreshDetail();
      }

      renderPeriodSection(box, data);
      renderWarningsAndSource(box, res, portfolioPnlSpec);
    },
  };

  return { specs: [portfolioPnlSpec] };
})();
