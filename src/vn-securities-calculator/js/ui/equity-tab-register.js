// Registers the Equities (Cổ phiếu) tab with 6 calculators and 6 synthetic samples (5 valid + 1 error).
(() => {
  const DEMOS = [
    {
      key: "eq-trade-fee",
      label: "Mua/bán HOSE T+2 — phí & thuế (E-01)",
      calc: "eq-trade-fee",
      inputs: {
        mode: "roundtrip", market: "HOSE", quantity: 1000, buyPrice: 35000, sellPrice: 38000,
        brokerFeeRate: "", includeExchangeInBroker: "yes", sellTaxRate: 0.001, otherFee: 0,
        tradeDate: "15/06/2026", tPlus: "2",
      },
      cfg: { brokerFeeRate: 0.0015 },
    },
    {
      key: "eq-wac-pnl",
      label: "Bảng nhiều lệnh giá vốn bình quân (E-02)",
      calc: "eq-wac-pnl",
      inputs: {
        tradesText: "02/03/2026, BUY, 1000, 20000\n10/03/2026, BUY, 2000, 23000\n25/03/2026, SELL, 1500, 25000",
        brokerFeeRate: "", sellTaxRate: 0.001, marketPrice: 26000, deductEstSellCost: "no",
      },
      cfg: { brokerFeeRate: 0.0015 },
    },
    {
      key: "eq-ex-rights",
      label: "Điều chỉnh giá GDKHQ nhiều quyền (E-03)",
      calc: "eq-ex-rights",
      inputs: {
        mode: "rights", exch: "HOSE", prevClose: 81000, cashDiv: 1000, stockDiv: 0,
        bonusRatio: 0.2, rightsRatio: 0.8, issuePrice: 30000, splitOld: 1, splitNew: 2,
        roundToTick: "yes", heldQty: 1000, recordDate: "24/06/2026",
      },
    },
    {
      key: "eq-margin-call",
      label: "Ký quỹ: call margin & force sell (E-05)",
      calc: "eq-margin",
      inputs: {
        quantity: 2000, debtMode: "auto", buyPrice: 100000, debt: 100000000,
        currentPrice: 70000, cashBalance: 0, imr: "", mmr: "", forceSell: "",
        loanRatio: "", ceilingPrice: "",
      },
      cfg: { marginImr: 0.5, marginMmr: 0.3, marginForceSell: 0.25 },
    },
    {
      key: "eq-dividend-cash",
      label: "Cổ tức tiền mặt sau thuế 5% (E-06)",
      calc: "eq-dividend",
      inputs: {
        quantity: 5000, par: 10000, cashMode: "pct", cashRate: 0.15, cashPerShare: 1500,
        taxRate: 0.05, marketPrice: 30000, stockRatio: 0,
      },
    },
    {
      key: "eq-bad-tick",
      label: "Lỗi: giá đặt sai bước giá trên HOSE",
      calc: "eq-price-limits",
      inputs: {
        exch: "HOSE", kind: "stock", session: "normal", ref: 35000,
        orderMethod: "match", orderPrice: 35025,
      },
    },
  ];

  SecApp.registerTab({
    id: "equity",
    icon: "📈",
    label: "Cổ phiếu",
    summary: "Phí & thuế giao dịch, giá vốn bình quân và lãi/lỗ, điều chỉnh giá ngày GDKHQ, trần/sàn/bước giá, ký quỹ (call/force sell), cổ tức.",
    calcs: [
      ...EquityCalcsTrading.specs.slice(0, 2),
      ...EquityCalcsMarket.specs,
      EquityCalcsTrading.specs[2],
    ],
    demos: DEMOS,
  });
})();
