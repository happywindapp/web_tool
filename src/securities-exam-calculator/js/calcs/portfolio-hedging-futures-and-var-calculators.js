// Hedging with futures (minimum-variance ratio, index beta adjustment, bond duration hedge), cost-of-carry futures price, parametric VaR.
Calc.add({
  id: "hedge-min-variance", tab: "margin", title: "Phòng ngừa phương sai tối thiểu (HR)", kw: "ty le phong ngua phuong sai toi thieu hedge ratio hop dong tuong lai hang hoa",
  fields: [FP.num("rho", "Hệ số tương quan ρ(ΔS, ΔF)", 0.89), FP.num("ss", "Độ lệch chuẩn ΔS", 0.153), FP.num("sf", "Độ lệch chuẩn ΔF", 0.161),
    FP.num("q", "Khối lượng cần phòng ngừa", 4000), FP.num("size", "Quy mô 1 hợp đồng", 100)],
  expect: [[0, 0.845776, 0.000001], [2, 34, 1e-9]], src: ["QLQ", "PS", "PL-CK-TTCK"],
  solve(v, S) {
    const hr = v.rho * v.ss / v.sf, n = hr * v.q / v.size, rest = v.ss * Math.sqrt(1 - v.rho ** 2);
    S.raw(`HR = ρ × σΔS / σΔF = ${S.f(v.rho)} × ${S.f(v.ss)} / ${S.f(v.sf)} = ${S.f(hr, 6)}`);
    S.raw(`N = HR × Q / k = ${S.f(hr, 6)} × ${S.f(v.q)} / ${S.f(v.size)} = ${S.f(n, 4)}`);
    S.step("Làm tròn {n} hợp đồng; người nắm giữ hàng hóa bán HĐTL, người sắp mua hàng hóa mua HĐTL.", { n: S.f(Math.round(Math.abs(n)), 0) });
    if (hr < 0) S.step("HR < 0 (tương quan âm) ⇒ vị thế HĐTL cùng chiều với vị thế giao ngay.");
    S.raw(`σ × √(1 − ρ²) = ${S.f(v.ss)} × √(1 − (${S.f(v.rho)})²) = ${S.f(rest, 6)}`);
    return [R("Tỷ lệ phòng ngừa HR", hr, 6), R("Số hợp đồng (chưa làm tròn)", n, 4), R("Số hợp đồng", Math.round(Math.abs(n)), 0), R("Rủi ro còn lại σ√(1 − ρ²)", rest, 6)];
  },
}, {
  id: "hedge-index-beta", tab: "margin", title: "Điều chỉnh beta bằng HĐTL chỉ số", kw: "hop dong tuong lai chi so beta muc tieu phong ngua toan bo danh muc co phieu",
  fields: [FP.num("val", "Giá trị danh mục", 50e6), FP.num("beta", "Beta hiện tại", 0.8), FP.num("target", "Beta mục tiêu (0 = phòng ngừa toàn bộ)", 1.2),
    FP.num("f", "Giá HĐTL (điểm)", 5400), FP.num("mult", "Hệ số nhân (tiền/điểm)", 50)],
  expect: [[0, 74.074074, 0.000001], [1, 74, 1e-9]], src: ["QLQ", "PS", "PL-CK-TTCK"],
  solve(v, S) {
    const n = (v.target - v.beta) * v.val / (v.f * v.mult);
    S.raw(`N = (β* − β) × V / (F × k) = (${S.f(v.target)} − ${S.f(v.beta)}) × ${S.f(v.val)} / (${S.f(v.f)} × ${S.f(v.mult)}) = ${S.f(n, 4)}`);
    S.step("N > 0 ⇒ mua HĐTL để tăng beta; N < 0 ⇒ bán HĐTL để giảm beta.");
    return [R("Số hợp đồng N", n, 4), R("Số hợp đồng làm tròn", Math.round(Math.abs(n)), 0), RT("Vị thế", tradeSide(n))];
  },
}, {
  id: "hedge-bond-futures", tab: "bond", title: "Phòng ngừa bằng HĐTL trái phiếu (duration)", kw: "hop dong tuong lai trai phieu ctd duration phong ngua lai suat 90-16",
  fields: [FP.num("p", "Giá trị danh mục trái phiếu", 5e6), FP.num("dp", "Duration danh mục", 9), FP.num("dt", "Duration mục tiêu (0 = phòng ngừa toàn bộ)", 0),
    FP.num("quote", "Giá HĐTL (% mệnh giá, 90-16 = 90,5)", 90.5), FP.num("face", "Mệnh giá 1 hợp đồng", 100000), FP.num("df", "Duration trái phiếu rẻ nhất để giao (CTD)", 8)],
  expect: [[1, -62.154696, 0.000001], [2, 62, 1e-9]], src: ["QLQ", "PS"],
  solve(v, S) {
    const f = v.quote / 100 * v.face, n = (v.dt - v.dp) * v.p / (v.df * f);
    S.raw(`F = ${S.f(v.quote)}% × ${S.f(v.face)} = ${S.f(f, 2)}`);
    S.raw(`N = (D* − DP) × P / (DCTD × F) = (${S.f(v.dt)} − ${S.f(v.dp)}) × ${S.f(v.p)} / (${S.f(v.df)} × ${S.f(f, 2)}) = ${S.f(n, 4)}`);
    S.step("Dùng cùng một loại duration (Macaulay hoặc điều chỉnh) cho danh mục và CTD. Phòng ngừa khoản sắp đầu tư (sợ lãi suất giảm) thì mua HĐTL.");
    return [R("Giá trị 1 HĐTL", f, 2), R("Số hợp đồng N", n, 4), R("Số hợp đồng làm tròn", Math.round(Math.abs(n)), 0), RT("Vị thế", tradeSide(n))];
  },
}, {
  id: "dv-cost-of-carry", tab: "margin", title: "Giá HĐTL theo chi phí lưu giữ", kw: "gia hop dong tuong lai chi phi luu giu cost of carry luu kho vang",
  fields: [FP.num("s", "Giá giao ngay S", 250), FP.rate("r", "Lãi suất / năm", 10), FP.num("t", "Thời hạn (năm)", 0.5), FP.num("cost", "Chi phí lưu kho trả khi đáo hạn", 2),
    FP.num("inc", "Thu nhập nhận được khi nắm giữ (cổ tức…)", 0)],
  expect: [[0, 264.5, 1e-9]], src: ["QLQ", "PS"],
  solve(v, S) {
    const f = v.s * (1 + v.r * v.t) + v.cost - v.inc;
    S.raw(`F = S × (1 + r × t) + ${T("chi phí lưu kho")} − ${T("thu nhập")} = ${S.f(v.s)} × (1 + ${S.p(v.r)} × ${S.f(v.t)}) + ${S.f(v.cost)} − ${S.f(v.inc)} = ${S.f(f, 4)}`);
    S.step("Giá HĐTL cao hơn giá này ⇒ mua giao ngay, bán HĐTL (kinh doanh chênh lệch); thấp hơn ⇒ ngược lại.");
    return [R("Giá HĐTL lý thuyết", f, 4)];
  },
}, {
  id: "risk-var", tab: "risk", title: "Giá trị chịu rủi ro VaR (tham số)", kw: "var value at risk gia tri chiu rui ro do tin cay can bac hai thoi gian",
  fields: [FP.num("val", "Giá trị danh mục", 100), FP.rate("sd", "Độ lệch chuẩn lợi suất 1 ngày", 2),
    FP.sel("conf", "Độ tin cậy", "1.645", [["1.645", "95% (z = 1,645)"], ["2.326", "99% (z = 2,326)"], ["1.282", "90% (z = 1,282)"]]), FP.num("days", "Số ngày nắm giữ", 10)],
  expect: [[0, 3.29, 1e-9], [1, 10.403894, 0.000001]], src: "QLQ",
  solve(v, S) {
    const z = Number(v.conf), one = z * v.sd * v.val, many = one * Math.sqrt(v.days);
    S.raw(`VaR(1) = z × σ × V = ${S.f(z, 3)} × ${S.p(v.sd)} × ${S.f(v.val)} = ${S.f(one, 4)}`);
    S.raw(`VaR(${S.f(v.days)}) = VaR(1) × √${S.f(v.days)} = ${S.f(many, 4)}`);
    S.step("Với xác suất bằng độ tin cậy, khoản lỗ trong kỳ không vượt quá VaR (giả định lợi suất phân phối chuẩn, kỳ vọng ≈ 0).");
    return [R("VaR 1 ngày", one, 4), R("VaR nhiều ngày", many, 4)];
  },
});
