// Registers the Fund / ETF / Repo (Quỹ/ETF/Repo) tab with 5 calculators and 6 synthetic samples (5 valid + 1 error).
(() => {
  const DEMOS = [
    {
      key: "fn-nav-open-fund",
      label: "Mua CCQ quỹ mở 100 triệu, phí phát hành 1% (F-01)",
      calc: "fn-nav-buy",
      inputs: {
        mode: "direct-nav", navPerUnit: 25000, marketPrice: "",
        buyAmount: 100000000, subFeeRate: 0.01, feeMethod: "deduct",
      },
    },
    {
      key: "fn-open-fund-2y",
      label: "Bán CCQ quỹ mở nắm giữ ≥ 2 năm miễn thuế (F-02)",
      calc: "fn-redemption",
      inputs: {
        units: 4000, navPerUnit: 28000, holdMode: "dates",
        buyDate: "14/07/2024", sellDate: "03/08/2026", holdDays: 750,
        feeTiersText: "180, 2.0\n365, 1.5\n730, 0.5\n+, 0",
        taxRule: "auto2y", taxRate: 0.001, buyNav: 22000,
      },
    },
    {
      key: "fn-etf-inav",
      label: "Rổ ETF tính iNAV & thặng dư thị trường (F-03)",
      calc: "fn-etf-inav",
      inputs: {
        basketText: "AAA, 20000, 30000\nBBB, 30000, 40000\nCCC, 10000, 50000",
        cash: 200000000, liabilities: 50000000, unitsPerLot: 100000,
        marketPrice: 24800, brokerFeeRate: "",
      },
      cfg: { brokerFeeRate: 0.0015 },
    },
    {
      key: "fn-xirr",
      label: "Hiệu suất MWR / XIRR nhiều dòng tiền theo ngày (F-05)",
      calc: "fn-performance",
      inputs: {
        perfMode: "xirr",
        cashflowsText: "01/01/2008, -10000\n01/03/2008, 2750\n30/10/2008, 4250\n15/02/2009, 3250\n01/04/2009, 2750",
      },
    },
    {
      key: "fn-repo-tpcp",
      label: "Repo TPCP có haircut 5%, 14 ngày Act/365F (F-06)",
      calc: "fn-repo",
      inputs: {
        solveMode: "forward", v1Mode: "bond", dirtyPrice: 102500, haircut: 0.05,
        quantity: 10000, repoRate: 0.045, termMode: "days", days: 14,
        dayBasis: "3", couponInTerm: 0, deductCoupon: "no",
      },
    },
    {
      key: "fn-bad-cf",
      label: "Lỗi: XIRR toàn dòng tiền cùng dấu",
      calc: "fn-performance",
      inputs: {
        perfMode: "xirr",
        cashflowsText: "01/01/2026, -10000000\n01/04/2026, -5000000\n01/07/2026, -2000000",
      },
    },
  ];

  SecApp.registerTab({
    id: "fund",
    icon: "🏦",
    label: "Quỹ / ETF / Repo",
    summary: "NAV/CCQ và phí phát hành quỹ mở, phí mua lại theo bậc nắm giữ & miễn thuế 2 năm (NĐ 253), iNAV ETF, hiệu suất TWR & MWR/XIRR theo ngày, giao dịch Repo trái phiếu.",
    calcs: [...FundCalcsCore.specs, ...FundCalcsPerfRepo.specs],
    demos: DEMOS,
  });
})();
