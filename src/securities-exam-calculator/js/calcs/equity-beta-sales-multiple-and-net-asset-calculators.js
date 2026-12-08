// Equity extras: adjusted (long-term) beta, bottom-up beta, P/S valuation, EPS from EBITDA margin, net-asset + goodwill share value.
Calc.add({
  id: "eq-beta-adjusted", tab: "equity", title: "Beta dài hạn (điều chỉnh về 1)", kw: "beta dai han dieu chinh blume ols",
  fields: [FP.num("b", "Beta hồi quy β OLS", 1.3)],
  expect: [[0, 1.2, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const b = v.b * 2 / 3 + 1 / 3;
    S.raw(`β = β OLS × 2/3 + 1 × 1/3 = ${S.f(v.b)} × 2/3 + 1/3 = ${S.f(b, 4)}`);
    return [R("Beta dài hạn", b, 4)];
  },
}, {
  id: "eq-beta-bottom-up", tab: "equity", title: "Beta Bottom-up (bình quân beta ngành)", kw: "beta bottom up binh quan gia quyen linh vuc chua niem yet",
  fields: [FP.list("w", "Tỷ trọng giá trị từng lĩnh vực (%)", [60, 40]), FP.list("b", "Beta ngành của từng lĩnh vực", [0.8, 1.4])],
  expect: [[0, 1.04, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (v.w.length !== v.b.length) S.fail("Số tỷ trọng và số beta phải bằng nhau.");
    const tot = v.w.reduce((s, x) => s + x, 0);
    if (!(tot > 0)) S.fail("Tổng tỷ trọng phải > 0.");
    if (Math.abs(tot - 100) > 1e-9) S.step("Tổng tỷ trọng = {t}% ≠ 100% ⇒ chuẩn hoá theo tổng.", { t: S.f(tot) });
    const b = v.w.reduce((s, x, i) => s + x / tot * v.b[i], 0);
    S.raw(`β = Σ wᵢ × βᵢ = ${v.w.map((x, i) => `${S.f(x / tot, 4)} × ${S.f(v.b[i])}`).join(" + ")} = ${S.f(b, 4)}`);
    return [R("Beta doanh nghiệp", b, 4)];
  },
}, {
  id: "eq-ps", tab: "equity", title: "Định giá theo P/S", kw: "ps p/s doanh thu moi co phieu so sanh",
  fields: [FP.num("rev", "Doanh thu (tỷ đồng)", 5000), FP.num("sh", "Số cổ phiếu lưu hành (triệu cp)", 200), FP.num("ps", "P/S so sánh", 1.2)],
  expect: [[0, 30000, 1e-6]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.sh > 0)) S.fail("Số cổ phiếu phải > 0.");
    const sps = v.rev * 1e9 / (v.sh * 1e6), p = v.ps * sps;
    S.raw(`SPS = ${S.f(v.rev)} ${T("tỷ")} / ${S.f(v.sh)} ${T("triệu")} = ${S.f(sps, 2)};  P = ${S.f(v.ps)} × ${S.f(sps, 2)} = ${S.f(p, 2)}`);
    return [R("Giá theo P/S", p, 0, "đ"), R("Doanh thu mỗi cổ phiếu", sps, 0, "đ")];
  },
}, {
  id: "eq-eps-ebitda", tab: "equity", title: "EPS từ doanh thu và tỷ lệ EBITDA", kw: "eps ebitda khau hao lai vay thue nganh",
  fields: [FP.num("sps", "Doanh thu mỗi cổ phiếu", 60000), FP.rate("m", "Tỷ lệ EBITDA / doanh thu", 20), FP.num("dep", "Khấu hao mỗi cổ phiếu", 4000),
    FP.num("int", "Lãi vay mỗi cổ phiếu", 5000), FP.rate("t", "Thuế suất thuế TNDN", 25)],
  expect: [[0, 2250, 1e-6]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const ebitda = v.sps * v.m, ebt = ebitda - v.dep - v.int, eps = ebt > 0 ? ebt * (1 - v.t) : ebt;
    S.raw(`EBITDA = ${S.f(v.sps)} × ${S.p(v.m)} = ${S.f(ebitda, 2)};  EBT = ${S.f(ebitda, 2)} − ${S.f(v.dep)} − ${S.f(v.int)} = ${S.f(ebt, 2)}`);
    if (ebt > 0) S.raw(`EPS = ${S.f(ebt, 2)} × (1 − ${S.p(v.t)}) = ${S.f(eps, 2)}`);
    else S.step("Lợi nhuận trước thuế ≤ 0 ⇒ không phải nộp thuế.");
    return [R("EPS", eps, 0, "đ"), R("EBITDA mỗi cổ phiếu", ebitda, 0, "đ")];
  },
}, {
  id: "eq-net-asset-goodwill", tab: "equity", title: "Định giá theo tài sản ròng + lợi thế", kw: "tai san rong loi the ty suat loi nhuan binh quan gia co phieu",
  fields: [FP.num("na", "Giá trị tài sản ròng (tỷ đồng)", 500), FP.num("gw", "Giá trị lợi thế (tỷ đồng)", 100), FP.num("sh", "Tổng số cổ phiếu đăng ký phát hành (triệu cp)", 20),
    { ...FP.list("pr", "Lợi nhuận các năm (tuỳ chọn)", [30, 36, 42]), opt: true }, { ...FP.list("cap", "Vốn kinh doanh các năm (tuỳ chọn)", [300, 320, 380]), opt: true }],
  expect: [[0, 30000, 1e-6], [1, 0.108, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.sh > 0)) S.fail("Số cổ phiếu phải > 0.");
    const p = (v.na + v.gw) * 1e9 / (v.sh * 1e6), out = [R("Giá cổ phiếu", p, 0, "đ")];
    S.raw(`P = (${S.f(v.na)} + ${S.f(v.gw)}) ${T("tỷ")} / ${S.f(v.sh)} ${T("triệu")} = ${S.f(p, 2)}`);
    if (v.pr.length || v.cap.length) {
      if (v.pr.length !== v.cap.length) S.fail("Số năm lợi nhuận và vốn kinh doanh phải bằng nhau.");
      const sp = v.pr.reduce((s, x) => s + x, 0), sc = v.cap.reduce((s, x) => s + x, 0);
      if (!(sc > 0)) S.fail("Tổng vốn kinh doanh phải > 0.");
      S.raw(`${T("Tỷ suất lợi nhuận bình quân")} = Σ ${T("lợi nhuận")} / Σ ${T("vốn")} = ${S.f(sp)} / ${S.f(sc)} = ${S.p(sp / sc)}`);
      S.step("Lấy tổng lợi nhuận chia tổng vốn, không lấy trung bình các tỷ suất từng năm.");
      out.push(RP("Tỷ suất lợi nhuận bình quân", sp / sc));
    }
    return out;
  },
});
