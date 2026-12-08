// Two-asset weights (target return / minimum variance), single-index model risk split, APT expected return, utility & optimal risky share.
Calc.add({
  id: "risk-two-asset-weights", tab: "risk", title: "Tỷ trọng 2 tài sản: lợi suất mục tiêu & phương sai nhỏ nhất", kw: "ty trong danh muc hai tai san loi suat muc tieu phuong sai nho nhat minimum variance tuong quan -1",
  fields: [FP.rate("ea", "Lợi suất kỳ vọng A", 15), FP.rate("eb", "Lợi suất kỳ vọng B", 10), FP.rate("sa", "Độ lệch chuẩn A", 20), FP.rate("sb", "Độ lệch chuẩn B", 18),
    FP.num("cov", "Hiệp phương sai Cov(A, B)", 0.03), FP.rate("target", "Lợi suất mục tiêu của danh mục", 13)],
  expect: [[0, 0.6, 1e-9], [1, 0.033984, 1e-9], [3, 0.193548, 0.000001]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (v.ea === v.eb) S.fail("Hai tài sản cùng lợi suất kỳ vọng — không suy ra được tỷ trọng theo lợi suất mục tiêu.");
    const vp = w => w * w * v.sa ** 2 + (1 - w) ** 2 * v.sb ** 2 + 2 * w * (1 - w) * v.cov;
    const w = (v.target - v.eb) / (v.ea - v.eb), den = v.sa ** 2 + v.sb ** 2 - 2 * v.cov, wm = (v.sb ** 2 - v.cov) / den;
    S.raw(`wA = (E* − EB) / (EA − EB) = (${S.p(v.target)} − ${S.p(v.eb)}) / (${S.p(v.ea)} − ${S.p(v.eb)}) = ${S.p(w)};  wB = ${S.p(1 - w)}`);
    S.raw(`σp² = wA²σA² + wB²σB² + 2wAwB·Cov = ${S.f(vp(w), 6)};  σp = ${S.p(Math.sqrt(vp(w)))}`);
    S.raw(`wA(min) = (σB² − Cov) / (σA² + σB² − 2Cov) = (${S.f(v.sb ** 2, 6)} − ${S.f(v.cov, 6)}) / ${S.f(den, 6)} = ${S.p(wm)}`);
    S.step("Khi ρ = −1: wA = σB / (σA + σB) và danh mục phương sai nhỏ nhất không còn rủi ro.");
    return [RP("Tỷ trọng A theo lợi suất mục tiêu", w), R("Phương sai danh mục", vp(w), 6), RP("Độ lệch chuẩn danh mục", Math.sqrt(vp(w))),
      RP("Tỷ trọng A của danh mục phương sai nhỏ nhất", wm), RP("Độ lệch chuẩn nhỏ nhất", Math.sqrt(Math.max(vp(wm), 0)))];
  },
}, {
  id: "risk-index-model", tab: "risk", title: "Mô hình chỉ số đơn (Sharpe): rủi ro & hiệp phương sai", kw: "mo hinh chi so don sharpe index model rui ro he thong phi he thong hiep phuong sai",
  fields: [FP.num("ba", "Beta A", 0.9), FP.num("bb", "Beta B", 1.1), FP.rate("sm", "Độ lệch chuẩn thị trường σM", 20),
    FP.rate("ea", "Rủi ro riêng σ(eA)", 20), FP.rate("eb", "Rủi ro riêng σ(eB)", 10), FP.rate("w", "Tỷ trọng A trong danh mục", 50)],
  expect: [[0, 0.269072, 0.000001], [2, 0.0396, 1e-9], [4, 0.229129, 0.000001]], src: ["QLQ", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    const m2 = v.sm ** 2, va = v.ba ** 2 * m2 + v.ea ** 2, vb = v.bb ** 2 * m2 + v.eb ** 2, cov = v.ba * v.bb * m2;
    const bp = v.w * v.ba + (1 - v.w) * v.bb, ep = v.w ** 2 * v.ea ** 2 + (1 - v.w) ** 2 * v.eb ** 2, vp = bp ** 2 * m2 + ep;
    S.raw(`σA² = βA²σM² + σ²(eA) = ${S.f(v.ba ** 2 * m2, 6)} + ${S.f(v.ea ** 2, 6)} = ${S.f(va, 6)};  σA = ${S.p(Math.sqrt(va))}`);
    S.raw(`σB² = ${S.f(v.bb ** 2 * m2, 6)} + ${S.f(v.eb ** 2, 6)} = ${S.f(vb, 6)};  σB = ${S.p(Math.sqrt(vb))}`);
    S.raw(`Cov(A, B) = βA × βB × σM² = ${S.f(cov, 6)};  ρ = ${S.f(cov / Math.sqrt(va * vb), 4)}`);
    S.raw(`βP = ${S.f(bp, 4)};  σ²(eP) = Σwᵢ²σ²(eᵢ) = ${S.f(ep, 6)};  σP² = βP²σM² + σ²(eP) = ${S.f(vp, 6)}`);
    S.step("Tỷ trọng rủi ro hệ thống của A = βA²σM² / σA² = {r}", { r: S.p(v.ba ** 2 * m2 / va) });
    return [RP("Độ lệch chuẩn A", Math.sqrt(va)), RP("Độ lệch chuẩn B", Math.sqrt(vb)), R("Hiệp phương sai Cov(A, B)", cov, 6),
      R("Hệ số tương quan ρ", cov / Math.sqrt(va * vb), 4), RP("Độ lệch chuẩn danh mục", Math.sqrt(vp)), RP("Tỷ trọng rủi ro hệ thống của A", v.ba ** 2 * m2 / va)];
  },
}, {
  id: "risk-apt", tab: "risk", title: "Lợi suất kỳ vọng theo APT", kw: "apt arbitrage pricing theory nhan to phan bu rui ro nhieu nhan to",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 4), FP.list("b", "Hệ số nhạy βk với từng nhân tố", [1.2, 0.5]), FP.list("l", "Phần bù rủi ro λk từng nhân tố (%)", [3, 2])],
  expect: [[0, 0.086, 1e-9]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (v.b.length !== v.l.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const e = v.rf + v.b.reduce((s, b, k) => s + b * v.l[k] / 100, 0);
    S.raw(`E(R) = Rf + Σ βk·λk = ${S.p(v.rf)} + ${v.b.map((b, k) => `${S.f(b)} × ${S.f(v.l[k])}%`).join(" + ")} = ${S.p(e)}`);
    return [RP("Lợi suất kỳ vọng E(R)", e)];
  },
}, {
  id: "risk-utility-cal", tab: "risk", title: "Hàm lợi ích & tỷ trọng tối ưu vào tài sản rủi ro", kw: "ham loi ich he so ngai rui ro cal phan bo von tai san phi rui ro ty trong toi uu",
  fields: [FP.rate("e", "Lợi suất kỳ vọng tài sản rủi ro", 8), FP.rate("sd", "Độ lệch chuẩn tài sản rủi ro", 20), FP.rate("rf", "Lãi suất phi rủi ro", 4), FP.num("a", "Hệ số ngại rủi ro A", 4)],
  expect: [[0, 0.25, 1e-9], [2, 0.045, 1e-9]], src: ["QLQ", "CBTTCK", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const y = (v.e - v.rf) / (v.a * v.sd ** 2), u = v.e - 0.5 * v.a * v.sd ** 2, ec = v.rf + y * (v.e - v.rf), sc = y * v.sd, uc = ec - 0.5 * v.a * sc ** 2;
    S.raw(`U = E(r) − ½·A·σ² = ${S.p(v.e)} − ½ × ${S.f(v.a)} × ${S.f(v.sd ** 2, 4)} = ${S.p(u)}`);
    S.raw(`y* = (E(r) − Rf) / (A·σ²) = ${S.p(v.e - v.rf)} / (${S.f(v.a)} × ${S.f(v.sd ** 2, 4)}) = ${S.p(y)}`);
    S.raw(`E(rC) = ${S.p(ec)};  σC = ${S.p(sc)};  U(C) = ${S.p(uc)}`);
    S.step("Phần còn lại 1 − y* đầu tư vào tài sản phi rủi ro; y* > 100% nghĩa là vay thêm ở lãi suất phi rủi ro.");
    return [RP("Tỷ trọng tối ưu y*", y), RP("Lợi ích U của tài sản rủi ro", u), RP("Lợi ích U của danh mục tối ưu", uc), RP("Độ lệch chuẩn danh mục tối ưu", sc)];
  },
});
