// Placeholder registrations for the 4 securities groups (Phase 03a shell); Phases 04–07 upgrade each tab via SecApp.registerTab().
(() => {
  SecApp.registerTab({
    id: "bond",
    icon: "🧾",
    label: "Trái phiếu",
    summary: "TPCP, TPDN niêm yết, TPRL — ngày giao dịch, lịch coupon, lãi dồn tích, giá ↔ lợi suất, tiền thanh toán, dòng tiền, Duration/Convexity/DV01, thả nổi, lợi suất nắm giữ.",
    calcs: [],
    demos: [],
  });
  SecApp.registerTab({
    id: "equity",
    icon: "📈",
    label: "Cổ phiếu",
    summary: "Phí & thuế giao dịch, giá vốn bình quân và lãi/lỗ, điều chỉnh giá ngày GDKHQ, trần/sàn/bước giá, ký quỹ (call/force sell), cổ tức.",
    calcs: [],
    demos: [],
  });
  SecApp.registerTab({
    id: "deriv",
    icon: "⚖",
    label: "Phái sinh & CW",
    summary: "HĐTL chỉ số (VN30F, VN100F) và HĐTL TPCP (VGB) — VM theo ngày, ký quỹ IM, basis; Chứng quyền (CW) — hoà vốn, đòn bẩy, thanh toán đáo hạn, Black-Scholes-Merton.",
    calcs: [],
    demos: [],
  });
  SecApp.registerTab({
    id: "fund",
    icon: "🏦",
    label: "Quỹ / ETF / Repo",
    summary: "NAV/CCQ quỹ mở, bậc phí theo thời gian nắm giữ, thuế mốc 2 năm, iNAV ETF, hiệu suất TWR & MWR (XIRR), giao dịch Repo trái phiếu.",
    calcs: [],
    demos: [],
  });
})();
