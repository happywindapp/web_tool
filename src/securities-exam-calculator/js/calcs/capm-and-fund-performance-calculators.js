// CAPM / SML verdict, portfolio performance (Sharpe, Treynor, Jensen alpha, abnormal return), prospect-theory value.
Calc.add({
  id: "capm", tab: "risk", title: "CAPM & đường SML", kw: "capm sml muc sinh loi yeu cau dinh gia thap",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 5), FP.num("beta", "Beta β", 1.3), FP.sel("mk", "Số liệu thị trường là", "rm", [["rm", "Lợi suất thị trường Rm"], ["mrp", "Mức bù rủi ro thị trường"]]),
    FP.rate("mv", "Giá trị (%)", 12), FP.num("er", "Lợi suất dự báo của CP (%, tuỳ chọn)", "", { opt: true })],
  expect: [[0, 0.141, 1e-9]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "PL-CK-TTCK"],
  solve(v, S) {
    const mrp = v.mk === "rm" ? v.mv - v.rf : v.mv, r = v.rf + v.beta * mrp, out = [RP("Mức sinh lời yêu cầu", r)];
    S.raw(`E(Ri) = Rf + β × (Rm − Rf) = ${S.p(v.rf)} + ${S.f(v.beta)} × ${S.p(mrp)} = ${S.p(r)}`);
    if (Number.isFinite(v.er)) {
      const e = v.er / 100, txt = e > r ? T("Nằm trên SML — bị định giá thấp, nên mua") : e < r ? T("Nằm dưới SML — bị định giá cao, nên bán") : T("Nằm trên SML — định giá hợp lý");
      S.step("So sánh lợi suất dự báo {e} với yêu cầu {r}: {t}", { e: S.p(e), r: S.p(r), t: txt });
      out.push(RT("Kết luận", txt), RP("Alpha", e - r));
    }
    return out;
  },
}, {
  id: "perf-ratios", tab: "risk", title: "Sharpe, Treynor, Jensen alpha", kw: "sharpe treynor jensen alpha hieu qua danh muc quy",
  fields: [FP.rate("rp", "Lợi suất danh mục Rp", 14), FP.rate("rf", "Lãi suất phi rủi ro Rf", 4), FP.rate("sd", "Độ lệch chuẩn σp", 6), FP.num("beta", "Beta βp", 1.2), FP.rate("rm", "Lợi suất thị trường Rm", 10)],
  expect: [[0, 1 + 2 / 3, 1e-9], [2, 0.028, 1e-9]], src: ["CBTTCK", "QLQ", "PL-CK-TTCK"],
  solve(v, S) {
    const ex = v.rp - v.rf, sh = ex / v.sd, tr = ex / v.beta, a = v.rp - (v.rf + v.beta * (v.rm - v.rf));
    S.raw(`Sharpe = (Rp − Rf) / σp = ${S.p(ex)} / ${S.p(v.sd)} = ${S.f(sh, 4)}`);
    S.raw(`Treynor = (Rp − Rf) / βp = ${S.p(ex)} / ${S.f(v.beta)} = ${S.p(tr)}`);
    S.raw(`α = Rp − [Rf + βp(Rm − Rf)] = ${S.p(v.rp)} − ${S.p(v.rf + v.beta * (v.rm - v.rf))} = ${S.p(a)}`);
    S.step("α > 0: danh mục vượt trội so với mức CAPM yêu cầu; dùng α làm suất sinh lợi bất thường khi nghiên cứu sự kiện.");
    return [R("Sharpe", sh, 4), RP("Treynor", tr), RP("Jensen alpha / lợi suất bất thường", a)];
  },
}, {
  id: "prospect", tab: "risk", title: "Lý thuyết triển vọng (ngại thua lỗ)", kw: "ly thuyet trien vong ngai thua lo prospect loss aversion",
  fields: [FP.rate("p", "Xác suất lãi", 50), FP.num("gain", "Khoản lãi", 100), FP.num("loss", "Khoản lỗ (số dương)", 60), FP.num("lam", "Hệ số ngại lỗ λ", 2.5)],
  expect: [[0, -25, 1e-9], [1, 20, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const ev = v.p * v.gain - (1 - v.p) * v.loss, pv = v.p * v.gain - (1 - v.p) * v.lam * v.loss;
    S.raw(`EV = ${S.f(v.p)} × ${S.f(v.gain)} − ${S.f(1 - v.p)} × ${S.f(v.loss)} = ${S.f(ev, 2)}`);
    S.raw(`V = ${S.f(v.p)} × ${S.f(v.gain)} − ${S.f(1 - v.p)} × ${S.f(v.lam)} × ${S.f(v.loss)} = ${S.f(pv, 2)}`);
    return [R("Giá trị triển vọng", pv, 2), R("Giá trị kỳ vọng", ev, 2), RT("Kết luận", pv < 0 ? T("Từ chối cơ hội") : T("Chấp nhận cơ hội"))];
  },
});
