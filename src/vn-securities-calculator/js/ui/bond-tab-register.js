// Registers the Bonds (Trái phiếu) tab with 8 calculators and 8 synthetic samples (6 valid + 2 error).
(() => {
  const DEMOS = [
    {
      key: "bond-tpcp-price",
      label: "TPCP chuẩn trả lãi năm (TT 107)",
      calc: "bond-price-from-yield",
      inputs: {
        par: 100000, redemption: "", rate: 0.06, frequency: "1",
        issue: "15/06/2024", firstCoupon: "", maturity: "15/06/2029",
        settleMode: "direct", settlement: "15/09/2026", tradeDate: "14/09/2026", tPlus: "1",
        basis: "1", recordDate: "", yieldRate: 0.055,
      },
    },
    {
      key: "bond-tbill",
      label: "Tín phiếu Kho bạc 182 ngày (zero coupon)",
      calc: "bond-price-from-yield",
      inputs: {
        par: 100000, redemption: "", rate: 0, frequency: "1",
        issue: "15/06/2026", firstCoupon: "", maturity: "14/12/2026",
        settleMode: "direct", settlement: "15/06/2026", tradeDate: "15/06/2026", tPlus: "0",
        basis: "3", recordDate: "", yieldRate: 0.04,
      },
    },
    {
      key: "bond-tpdn-yield",
      label: "TPDN bán niên — tính YTM (GD + T+1)",
      calc: "bond-yield-from-price",
      inputs: {
        par: 100000, redemption: "", rate: 0.08, frequency: "2",
        issue: "15/03/2025", firstCoupon: "", maturity: "15/03/2028",
        settleMode: "trade", settlement: "15/09/2026", tradeDate: "14/09/2026", tPlus: "1",
        basis: "1", recordDate: "", priceType: "clean", price: 101500,
      },
    },
    {
      key: "bond-tprl-settle",
      label: "TPRL thanh toán T+0 — phí Sở & thuế bán",
      calc: "bond-settlement",
      inputs: {
        bondType: "tprl", side: "sell", quantity: 10, priceMode: "clean", price: 100500000,
        yieldRate: 0.09, brokerFeeRate: 0, includeExchangeInBroker: "no",
        par: 100000000, rate: 0.095, frequency: "2",
        issue: "15/03/2025", firstCoupon: "", maturity: "15/09/2028",
        settleMode: "trade", settlement: "19/06/2026", tradeDate: "19/06/2026", tPlus: "0",
        basis: "3", recordDate: "",
      },
    },
    {
      key: "bond-tprl-float",
      label: "TPRL lãi thả nổi + kỳ trả rơi cuối tuần",
      calc: "bond-floating",
      inputs: {
        par: 100000000, issue: "15/02/2026", firstCoupon: "", maturity: "15/02/2027",
        frequency: "2", basis: "3", refRate: 0.065, spread: 0.025, periodRates: "",
        adjustRule: "following", adjusted: "no",
        settleMode: "direct", settlement: "15/02/2026", tradeDate: "13/02/2026", tPlus: "0",
        discountYield: 0.09,
      },
    },
    {
      key: "bond-odd-first",
      label: "Kỳ đầu lẻ (short stub) — lịch dòng tiền & CSV",
      calc: "bond-cashflow",
      inputs: {
        par: 100000, redemption: "", rate: 0.06, frequency: "2",
        issue: "01/04/2026", firstCoupon: "15/06/2026", maturity: "15/06/2028",
        settleMode: "direct", settlement: "15/05/2026", tradeDate: "14/05/2026", tPlus: "1",
        basis: "1", recordDate: "", adjustRule: "following", adjusted: "no",
        recordDaysBefore: 5, yieldRate: 0.058,
      },
    },
    {
      key: "bond-holding-term",
      label: "Trái phiếu kỳ hạn 12 tháng — mẫu D-Bond 2022",
      calc: "bond-holding-term",
      inputs: {
        par: 100000, rate: 0.105, frequency: "1", issue: "30/03/2022", firstCoupon: "", maturity: "30/03/2025",
        basis: "3", recordDaysBefore: 0, direction: "sell", buyDate: "08/06/2022", quantity: 5000,
        buyPrice: 102249, sellPrice: 101373, termMode: "days", termDays: 365, termMonths: 12, sellDate: "08/06/2023",
        targetYield: 0.088, buyFeeRate: 0, sellFeeRate: 0, sellTaxRate: 0.001, couponTaxRate: 0.05,
        interestMode: "simple", termGrid: "90; 7,20\n180; 8,20\n270; 8,50\n365; 8,80",
      },
    },
    {
      key: "bond-bad-dates",
      label: "Lỗi: ngày đáo hạn trước ngày thanh toán",
      calc: "bond-price-from-yield",
      inputs: {
        par: 100000, redemption: "", rate: 0.06, frequency: "1",
        issue: "15/06/2024", firstCoupon: "", maturity: "15/06/2029",
        settleMode: "direct", settlement: "15/09/2029", tradeDate: "14/09/2029", tPlus: "1",
        basis: "1", recordDate: "", yieldRate: 0.055,
      },
    },
    {
      key: "bond-bad-price",
      label: "Lỗi: giá trái phiếu âm",
      calc: "bond-yield-from-price",
      inputs: {
        par: 100000, redemption: "", rate: 0.08, frequency: "2",
        issue: "15/03/2025", firstCoupon: "", maturity: "15/03/2028",
        settleMode: "direct", settlement: "15/09/2026", tradeDate: "14/09/2026", tPlus: "1",
        basis: "1", recordDate: "", priceType: "clean", price: -95000,
      },
    },
  ];

  SecApp.registerTab({
    id: "bond",
    icon: "🧾",
    label: "Trái phiếu",
    summary: "TPCP, TPDN niêm yết, TPRL — ngày giao dịch, lịch coupon, lãi dồn tích, giá ↔ lợi suất, tiền thanh toán, dòng tiền, Duration/Convexity/DV01, thả nổi, lợi suất nắm giữ.",
    calcs: [
      ...BondCalcsPricing.specs,
      ...BondCalcsRiskFlow.specs,
      ...BondCalcsFloatHorizon.specs,
      ...BondCalcsHoldingTerm.specs,
    ],
    demos: DEMOS,
  });
})();
