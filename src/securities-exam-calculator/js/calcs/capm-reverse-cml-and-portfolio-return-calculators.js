// CAPM solved backwards (beta, year-end price), CML / CAL mix with the risk-free asset, value-weighted portfolio return.
Calc.add({
  id: "capm-beta", tab: "risk", title: "CAPM: tính ngược hệ số beta", kw: "capm tinh nguoc beta danh muc",
  fields: [FP.rate("er", "Mức sinh lời kỳ vọng E(Ri)", 15), FP.rate("rf", "Lãi suất phi rủi ro Rf", 5), FP.rate("rm", "Lợi suất thị trường Rm", 12)],
  expect: [[0, 10 / 7, 1e-9]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.rm === v.rf) S.fail("Rm phải khác Rf.");
    const b = (v.er - v.rf) / (v.rm - v.rf);
    S.raw(`β = (E(Ri) − Rf) / (Rm − Rf) = (${S.p(v.er)} − ${S.p(v.rf)}) / (${S.p(v.rm)} − ${S.p(v.rf)}) = ${S.f(b, 4)}`);
    return [R("Beta β", b, 4)];
  },
}, {
  id: "capm-price", tab: "risk", title: "CAPM: giá cổ phiếu dự kiến cuối kỳ", kw: "capm gia ban cuoi nam co tuc gia du kien",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 6), FP.rate("rm", "Lợi suất thị trường Rm", 16), FP.num("beta", "Beta β", 1.2),
    FP.num("p0", "Giá hiện tại P0", 50), FP.num("d1", "Cổ tức cuối kỳ D1", 6)],
  expect: [[0, 0.18, 1e-9], [1, 53, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const r = v.rf + v.beta * (v.rm - v.rf), p1 = v.p0 * (1 + r) - v.d1;
    S.raw(`r = Rf + β(Rm − Rf) = ${S.p(v.rf)} + ${S.f(v.beta)} × ${S.p(v.rm - v.rf)} = ${S.p(r)}`);
    S.step("Giá dự kiến cuối kỳ: r = (D1 + P1 − P0) / P0 ⇒ P1 = P0 × (1 + r) − D1.");
    S.raw(`P1 = ${S.f(v.p0)} × (1 + ${S.p(r)}) − ${S.f(v.d1)} = ${S.f(p1, 4)}`);
    return [RP("Mức sinh lời yêu cầu", r), R("Giá dự kiến cuối kỳ P1", p1, 2)];
  },
}, {
  id: "risk-cml-cal", tab: "risk", title: "CML / CAL: kết hợp tài sản phi rủi ro", kw: "cml cal duong thi truong von phan bo von tai san phi rui ro ty trong",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 5), FP.rate("e", "Lợi suất kỳ vọng tài sản rủi ro / thị trường", 13), FP.rate("sd", "Độ lệch chuẩn tài sản rủi ro / thị trường", 20),
    FP.num("sdp", "Độ lệch chuẩn danh mục σp (%, tuỳ chọn)", 15, { opt: true }), FP.num("w", "Tỷ trọng vào tài sản rủi ro W (tuỳ chọn, 1,25 = vay thêm)", "", { opt: true })],
  expect: [[1, 0.11, 1e-9], [3, 0.75, 1e-9]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.sd > 0)) S.fail("Độ lệch chuẩn tài sản rủi ro phải > 0.");
    let w = v.w;
    if (Number.isFinite(w) && Number.isFinite(v.sdp)) S.step("Đã nhập tỷ trọng W ⇒ bỏ qua σp, tính σp = W × σ.");
    if (!Number.isFinite(w)) {
      if (!Number.isFinite(v.sdp)) S.fail("Nhập σp hoặc tỷ trọng W.");
      w = v.sdp / 100 / v.sd;
      S.raw(`W = σp / σ = ${S.p(v.sdp / 100)} / ${S.p(v.sd)} = ${S.f(w, 4)}`);
    }
    if (w < 0) S.fail("Tỷ trọng W và σp không được âm.");
    const slope = (v.e - v.rf) / v.sd, ep = v.rf + w * (v.e - v.rf), sp = w * v.sd;
    S.raw(`${T("Độ dốc")} = (E − Rf) / σ = (${S.p(v.e)} − ${S.p(v.rf)}) / ${S.p(v.sd)} = ${S.f(slope, 4)}`);
    S.raw(`E(Rp) = Rf + W × (E − Rf) = ${S.p(v.rf)} + ${S.f(w, 4)} × ${S.p(v.e - v.rf)} = ${S.p(ep)};  σp = W × σ = ${S.p(sp)}`);
    if (w > 1) S.step("W > 1: vay thêm theo lãi suất phi rủi ro để đầu tư vào tài sản rủi ro.");
    return [R("Độ dốc (tỷ số Sharpe)", slope, 4), RP("Lợi suất kỳ vọng danh mục E(Rp)", ep), RP("Độ lệch chuẩn danh mục σp", sp), R("Tỷ trọng vào tài sản rủi ro W", w, 4)];
  },
}, {
  id: "risk-portfolio-value", tab: "risk", title: "Lợi suất danh mục theo giá trị từng cổ phiếu", kw: "loi suat danh muc ty trong gia tri nhieu co phieu",
  fields: [FP.list("val", "Giá trị đầu tư từng cổ phiếu", [100000, 80000, 60000, 90000], "Giá × số lượng; đề chỉ cho giá (mỗi mã 1 cổ phiếu) thì nhập giá."), FP.list("ret", "Mức sinh lời từng cổ phiếu (%)", [8, 14, 16, 15])],
  expect: [[0, 42.3 / 330, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (v.val.length !== v.ret.length) S.fail("Số giá trị và số mức sinh lời phải bằng nhau.");
    const tot = v.val.reduce((s, x) => s + x, 0);
    if (!(tot > 0)) S.fail("Tổng giá trị phải > 0.");
    const e = v.val.reduce((s, x, i) => s + x / tot * v.ret[i] / 100, 0);
    S.raw(`Σ = ${S.f(tot)};  ${v.val.map((x, i) => `w${i + 1} = ${S.f(x / tot, 4)}`).join(", ")}`);
    S.raw(`E(Rp) = Σ wᵢ × Rᵢ = ${v.val.map((x, i) => `${S.f(x / tot, 4)} × ${S.f(v.ret[i])}%`).join(" + ")} = ${S.p(e, 4)}`);
    S.step("Dùng tỷ trọng chính xác, không làm tròn trước khi nhân (làm tròn sớm dễ lệch kết quả).");
    return [RP("Lợi suất danh mục E(Rp)", e, 4)];
  },
});
