// Registers the Derivatives & CW (Phái sinh & CW) tab with 6 calculators and 7 synthetic samples (6 valid + 1 error).
(() => {
  const DEMOS = [
    {
      key: "dv-vn30f-mtm",
      label: "VN30F chuỗi giá thanh toán nhiều ngày (D-01)",
      calc: "dv-futures-mtm",
      inputs: {
        contract: "VN30F", side: "long", contracts: 2, entryPrice: 1200,
        settlePrices: "1215.5, 1190", openDate: "04/05/2026",
        imRate: "", brokerFee: "", taxRate: 0.001, taxImFactor: 0.5,
      },
      cfg: { derivImRate: 0.17, derivBrokerFee: 1000 },
    },
    {
      key: "dv-vn30f-margin",
      label: "VN30F tỷ lệ sử dụng TSKQ & cảnh báo mức 1 (D-02)",
      calc: "dv-futures-margin",
      inputs: {
        contract: "VN30F", price: 1300, contracts: 5, imRate: "", collateral: 125000000,
        warn1: 0.8, warn2: 0.9, stopLevel: 1.0, forceLevel: 0.95, targetUsage: 0.8,
        brokerFee: "", taxRate: 0.001, taxImFactor: 0.5,
      },
      cfg: { derivImRate: 0.17, derivBrokerFee: 1000 },
    },
    {
      key: "dv-vn30f-basis",
      label: "VN30F basis, đáo hạn qua Tết 02/2026 & FSP (D-03, D-05)",
      calc: "dv-futures-basis-expiry",
      inputs: {
        contract: "VN30F", timeMode: "dates", valuationDate: "30/12/2025", expiryMonth: "02/2026",
        days: 45, spot: 1300, marketFutures: 1308, rate: 0.05, divYield: 0.02,
        fspContinuous: "1298, 1299, 1300, 1301, 1302, 1303, 1304, 1305, 1306, 1320", fspAtc: 1304,
      },
    },
    {
      key: "dv-vgb-invoice",
      label: "HĐTL TPCP VGB 5Y — VM & Invoice Price với CF (D-04)",
      calc: "dv-futures-mtm",
      inputs: {
        contract: "VGB5", side: "long", contracts: 3, entryPrice: 105000,
        settlePrices: "105450", openDate: "01/06/2026",
        imRate: 0.025, brokerFee: "", taxRate: 0.001, taxImFactor: 0.5,
        fsp: 105500, cf: 1.0425, aiPerContract: 25000000,
      },
    },
    {
      key: "dv-cw-settle",
      label: "CW thanh toán đáo hạn 5 phiên (D-06)",
      calc: "dv-cw-settlement",
      inputs: {
        type: "call", strike: 50000, ratio: 5, quantity: 1000,
        closePrices: "58000, 59000, 60000, 61000, 62000", maturityDate: "20/07/2026",
        taxBase: "payout", taxRate: 0.001, otherFee: 0, buyPrice: 2000,
      },
    },
    {
      key: "dv-cw-bsm",
      label: "CW định giá Black-Scholes-Merton & Delta (D-07)",
      calc: "dv-cw-bsm",
      inputs: {
        type: "call", s0: 92500, strike: 100000, ratio: 4, r: 0.12, sigma: 0.523,
        timeMode: "months", months: 1, q: 0, divCash: 0, divDays: 0, marketCwPrice: 800,
      },
    },
    {
      key: "dv-bad-ratio",
      label: "Lỗi: tỷ lệ chuyển đổi CW không hợp lệ (≤ 0)",
      calc: "dv-cw-metrics",
      inputs: {
        type: "call", underlyingPrice: 56000, strike: 50000, ratio: 0, cwPrice: 2000,
        refUnderlying: "", refCw: "", underlyingFirstDay: "no",
      },
    },
    {
      key: "dv-vgb-ctd",
      label: "VGB: Tự động tính CF & chọn mã CTD",
      calc: "dv-vgb-cf-ctd",
      inputs: {
        futuresPrice: 105500, notionalYield: 0.05, repoRate: 0.04, daysToDelivery: 45,
        bondsText: "GB05A, 5.5, 4.8, 109800\nGB05B, 4.5, 5.2, 103200\nGB05C, 6.2, 4.5, 112600",
      },
    },
    {
      key: "dv-beta-hedge",
      label: "Phòng vệ Beta danh mục 2 tỷ bằng VN30F",
      calc: "dv-beta-hedge",
      inputs: {
        contract: "VN30F", portfolioValue: 2000000000, portfolioBeta: 1.25,
        targetBeta: 0, futuresPrice: 1300, imRate: "",
      },
    },
  ];

  SecApp.registerTab({
    id: "deriv",
    icon: "⚖",
    label: "Phái sinh & CW",
    summary: "HĐTL chỉ số (VN30F, VN100F) và HĐTL TPCP (VGB) — VM, ký quỹ IM, basis, CF/CTD, phòng vệ Beta; Chứng quyền (CW) — hoà vốn, payoff, đáo hạn, BSM/IV/Theta.",
    calcs: [...DerivCalcsFutures.specs, ...DerivCalcsAdvanced.specs, ...DerivCalcsCw.specs],
    demos: DEMOS,
  });
})();
