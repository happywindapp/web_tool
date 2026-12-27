// "Samples" samples (also ?demo=<key>): typical exam exercises + a few invalid inputs that show the error path.
const Demos = (() => {
  const LIST = [
    ["ato-hose", "Khớp định kỳ ATO (HOSE)", { book: "ato" }],
    ["atc-tie", "ATC — hai mức giá cùng KL", { book: "atc" }],
    ["continuous-mp", "Khớp liên tục + lệnh MP", { book: "mp" }],
    ["continuous-lo", "Khớp liên tục theo thời gian", { book: "lo" }],
    ["krx-price-gap", "KRX — Khoảng giá trống (Ví dụ 1 HOSE)", { book: "krxGap" }],
    ["krx-ceiling-first", "KRX — LO mua trần nhập trước ATO", { book: "krxCeil" }],
    ["krx-mtl-remainder", "KRX — Phần dư MTL đổi thành LO ± 1 bước", { book: "krxMtl" }],
    ["ceiling-floor", "Giá trần / sàn / bước giá", { calc: "px-limits" }],
    ["ex-rights", "Giá tham chiếu ngày GDKHQ", { calc: "px-ex-rights" }],
    ["record-date", "Ngày GDKHQ theo chu kỳ T+2", { calc: "px-settle-dates" }],
    ["margin-call", "Ký quỹ: nộp thêm khi bị call", { calc: "mg-call" }],
    ["bond-ytm-semi", "YTM trái phiếu trả lãi nửa năm", { calc: "bond-ytm", v: { face: 100, cr: 0.06, p: 95, years: 6, m: "2" } }],
    ["bond-duration", "Duration & MD", { calc: "bond-duration" }],
    ["gordon-two-stage", "Cổ tức tăng trưởng 2 giai đoạn", { calc: "eq-two-stage" }],
    ["portfolio-risk", "Rủi ro danh mục 2 cổ phiếu", { calc: "risk-two-asset" }],
    ["index-futures-hedge", "Điều chỉnh beta bằng HĐTL chỉ số", { calc: "hedge-index-beta" }],
    ["immunization", "Phòng vệ lãi suất bằng 2 trái phiếu", { calc: "bond-immunize-two" }],
    ["var", "Giá trị chịu rủi ro VaR", { calc: "risk-var" }],
    ["futures-mtm", "Ký quỹ HĐTL theo giá thanh toán hằng ngày", { calc: "ps-mtm-margin" }],
    ["binomial-option", "Định giá quyền chọn bằng mô hình nhị thức", { calc: "ps-binomial" }],
    ["reverse-liquidity", "Tính ngược doanh thu từ hệ số thanh toán", { calc: "fsa-reverse-liquidity" }],
    ["cfo-indirect", "Lưu chuyển tiền HĐKD — gián tiếp", { calc: "fsa-cfo-indirect" }],
    ["chain-substitution", "Phương pháp thay thế liên hoàn", { calc: "fsa-chain-substitution" }],
    ["adjusted-eps", "EPS & thư giá điều chỉnh sau quyền mua", { calc: "fsa-adjusted-eps-book-value" }],
    ["payback-bc", "Thời gian hoàn vốn & tỷ số B/C", { calc: "adv-payback-bc" }],
    ["syndicate-spread", "Phân chia chênh lệch trong tổ hợp BLPH", { calc: "adv-syndicate-spread" }],
    ["ctck-capital", "Vốn điều lệ tối thiểu công ty chứng khoán", { calc: "law-ctck-capital-staff" }],
    ["churning", "Tỷ lệ xoay vòng tài khoản khách hàng", { calc: "law-churning" }],
    ["ctck-invest-limits", "Hạn mức đầu tư của công ty chứng khoán (TT 121/2020)", { calc: "law-ctck-invest-limits" }],
    ["sigma-annualize", "Quy đổi độ lệch chuẩn, phương sai & Sharpe theo thời gian (√T)", { calc: "risk-time-scaling" }],
    ["rsi", "Chỉ báo RSI", { calc: "ta-rsi" }],
    ["saving-plan", "Kế hoạch tiết kiệm: gửi đều để chi đều trong tương lai", { calc: "tvm-education-saving" }],
    ["ma-total-assets", "Tổng tài sản sau M&A / hợp nhất", { calc: "adv-ma-total-assets" }],
    ["gordon-error", "Lỗi: r ≤ g trong Gordon", { calc: "eq-gordon", v: { g: 0.15, r: 0.12 } }],
    ["bad-number", "Lỗi: ô nhập không phải số", { calc: "bond-price", v: { y: "8 percent" } }],
    ["bad-book", "Lỗi: giá sai bước giá / ngoài biên độ", { book: "bad" }],
  ];
  const map = new Map(LIST.map(d => [d[0], d[2]]));

  function fill(sel) {
    sel.innerHTML = "";
    sel.add(new Option(T("Samples"), ""));
    for (const [k, label] of LIST) sel.add(new Option(T(label), k));
  }

  // apply(payload) is App.apply; book samples go through BookView.
  function load(key, apply) {
    const d = map.get(key);
    if (!d) return false;
    if (d.book) return apply({ tab: "match", book: BookView.sample(d.book) });
    return apply({ calc: d.calc, v: d.v || {} });
  }

  return { fill, load, keys: () => LIST.map(d => d[0]) };
})();
