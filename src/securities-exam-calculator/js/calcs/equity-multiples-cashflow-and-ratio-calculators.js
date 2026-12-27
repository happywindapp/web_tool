// Stock valuation by multiples, free cash flow, residual income + financial ratios, EPS / BV / dividend per share.
Calc.add({
  id: "eq-sustainable-growth", tab: "equity", title: "g = ROE × b và giá cổ phiếu", kw: "tang truong ben vung roe ty le giu lai payout",
  fields: [FP.num("eps1", "EPS năm tới", 5000), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 60), FP.rate("roe", "ROE", 15), FP.rate("r", "Mức sinh lời yêu cầu r", 12)],
  expect: [[0, 50000, 0.01], [1, 0.06, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "TVTC-BLPHCK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const b = 1 - v.pay, g = v.roe * b, d1 = v.eps1 * v.pay;
    S.raw(`b = 1 − ${S.p(v.pay)} = ${S.p(b)};  g = ROE × b = ${S.p(v.roe)} × ${S.p(b)} = ${S.p(g)}`);
    S.raw(`D1 = EPS1 × ${S.p(v.pay)} = ${S.f(d1, 2)}`);
    if (!(v.r > g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.r), g: S.p(g) });
    S.raw(`P0 = ${S.f(d1, 2)} / (${S.p(v.r)} − ${S.p(g)}) = ${S.f(d1 / (v.r - g), 2)}`);
    return [R("Giá trị nội tại P0", d1 / (v.r - g), 2), RP("Tăng trưởng bền vững g", g), R("D1", d1, 2)];
  },
}, {
  id: "eq-justified-pe", tab: "equity", title: "P/E hợp lý (từ Gordon)", kw: "pe hop ly justified p/e",
  fields: [FP.rate("pay", "Tỷ lệ chi trả cổ tức", 35), FP.rate("g", "Tăng trưởng g", 8), FP.rate("r", "Mức sinh lời yêu cầu r", 13)],
  expect: [[0, 7, 1e-9], [1, 7.56, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.r > v.g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.r), g: S.p(v.g) });
    const pe1 = v.pay / (v.r - v.g);
    S.raw(`P0/EPS1 = ${S.p(v.pay)} / (${S.p(v.r)} − ${S.p(v.g)}) = ${S.f(pe1, 4)}`);
    S.raw(`P0/EPS0 = ${S.p(v.pay)} × (1 + g) / (r − g) = ${S.f(pe1 * (1 + v.g), 4)}`);
    return [R("P/E theo EPS năm tới", pe1, 4), R("P/E theo EPS hiện tại", pe1 * (1 + v.g), 4)];
  },
}, {
  id: "eq-multiples", tab: "equity", title: "Định giá theo P/E, P/B", kw: "pe pb so sanh bvps eps nhan he so",
  fields: [FP.num("eq", "Vốn chủ sở hữu (tỷ đồng)", 1200), FP.num("sh", "Số cổ phiếu lưu hành (triệu cp)", 80), FP.num("pb", "P/B so sánh", 1.6),
    FP.num("eps", "EPS (tuỳ chọn)", "", { opt: true }), FP.num("pe", "P/E so sánh (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 24000, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const bv = v.eq * 1e9 / (v.sh * 1e6), out = [R("Giá theo P/B", v.pb * bv, 0, "đ"), R("BVPS", bv, 0, "đ")];
    S.raw(`BVPS = ${S.f(v.eq)} ${T("tỷ")} / ${S.f(v.sh)} ${T("triệu")} = ${S.f(bv, 2)};  P = ${S.f(v.pb)} × ${S.f(bv, 2)} = ${S.f(v.pb * bv, 2)}`);
    if (Number.isFinite(v.eps) && Number.isFinite(v.pe)) { S.raw(`P = P/E × EPS = ${S.f(v.pe)} × ${S.f(v.eps)} = ${S.f(v.pe * v.eps, 2)}`); out.push(R("Giá theo P/E", v.pe * v.eps, 0, "đ")); }
    return out;
  },
}, {
  id: "eq-pvgo-peg", tab: "equity", title: "PVGO & PEG", kw: "pvgo co hoi tang truong peg",
  fields: [FP.num("p", "Giá thị trường", 75000), FP.num("eps1", "EPS năm tới", 6000), FP.rate("r", "Mức sinh lời yêu cầu", 12), FP.num("pe", "P/E (cho PEG)", 15), FP.num("gp", "Tăng trưởng EPS (số %, cho PEG)", 12)],
  expect: [[0, 25000, 0.01], [1, 1.25, 1e-9]], src: ["PT-DT-CK", "MG-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const nog = v.eps1 / v.r;
    S.raw(`PVGO = P0 − EPS1/r = ${S.f(v.p)} − ${S.f(v.eps1)} / ${S.p(v.r)} = ${S.f(v.p)} − ${S.f(nog, 2)} = ${S.f(v.p - nog, 2)}`);
    S.raw(`PEG = P/E ÷ g(%) = ${S.f(v.pe)} / ${S.f(v.gp)} = ${S.f(v.pe / v.gp, 4)}`);
    return [R("PVGO", v.p - nog, 2), R("PEG", v.pe / v.gp, 4)];
  },
}, {
  id: "eq-fcfe", tab: "equity", title: "FCFE & định giá theo FCFE", kw: "fcfe dong tien tu do von co phan",
  fields: [FP.num("ni", "Lợi nhuận ròng", 200), FP.num("dep", "Khấu hao", 50), FP.num("wc", "Tăng vốn lưu động", 30), FP.num("capex", "Đầu tư TSCĐ", 120),
    FP.num("nb", "Vay nợ mới", 60), FP.num("rp", "Trả nợ gốc", 20), { ...FP.rate("g", "Tăng trưởng FCFE (tuỳ chọn)", 0), opt: true }, { ...FP.rate("ke", "Chi phí vốn CSH (tuỳ chọn)", 0), opt: true }, FP.num("sh", "Số cổ phiếu (tuỳ chọn, cùng đơn vị)", "", { opt: true })],
  expect: [[0, 140, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const f = v.ni + v.dep - v.wc - v.capex + (v.nb - v.rp), out = [R("FCFE", f, 2)];
    S.raw(`FCFE = ${S.f(v.ni)} + ${S.f(v.dep)} − ${S.f(v.wc)} − ${S.f(v.capex)} + (${S.f(v.nb)} − ${S.f(v.rp)}) = ${S.f(f, 2)}`);
    if (v.ke > 0) {
      const g = v.g || 0;
      if (!(v.ke > g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.ke), g: S.p(g) });
      const eq = f * (1 + g) / (v.ke - g);
      S.step("FCFE coi là năm vừa qua ⇒ FCFE1 = {f1}; Giá trị vốn CSH = FCFE1 / (kE − g) = {e}", { f1: S.f(f * (1 + g), 2), e: S.f(eq, 2) });
      out.push(R("Giá trị vốn chủ sở hữu", eq, 2));
      if (Number.isFinite(v.sh) && v.sh > 0) out.push(R("Giá trị mỗi cổ phiếu", eq / v.sh, 2));
    }
    return out;
  },
}, {
  id: "eq-fcfe-value", tab: "equity", title: "Định giá FCFE / FCFF tăng trưởng đều", kw: "fcff wacc gia tri doanh nghiep fcfe tang truong",
  fields: [FP.sel("kind", "Dòng tiền", "fcfe", [["fcfe", "FCFE (chiết khấu kE)"], ["fcff", "FCFF (chiết khấu WACC)"]]), FP.sel("basis", "Số liệu đã cho là", "cf0", [["cf0", "Năm vừa qua (CF0)"], ["cf1", "Năm tới (CF1)"]]),
    FP.num("cf", "Dòng tiền (tỷ đồng)", 90), FP.rate("g", "Tăng trưởng g", 4), FP.rate("k", "Tỷ lệ chiết khấu (kE hoặc WACC)", 12),
    FP.num("debt", "Nợ vay (chỉ FCFF, tỷ đồng)", 0), FP.num("sh", "Số cổ phiếu (triệu cp)", 10)],
  expect: [[0, 117000, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.k > v.g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(v.k), g: S.p(v.g) });
    const cf1 = v.basis === "cf0" ? v.cf * (1 + v.g) : v.cf, val = cf1 / (v.k - v.g), eq = v.kind === "fcff" ? val - v.debt : val;
    if (v.basis === "cf0") S.raw(`CF1 = ${S.f(v.cf)} × ${S.f(1 + v.g, 4)} = ${S.f(cf1, 4)}`);
    S.raw(`V = CF1 / (k − g) = ${S.f(cf1, 4)} / (${S.p(v.k)} − ${S.p(v.g)}) = ${S.f(val, 2)}`);
    if (v.kind === "fcff") S.step("Giá trị vốn CSH = giá trị doanh nghiệp − nợ = {v} − {d} = {e}", { v: S.f(val, 2), d: S.f(v.debt), e: S.f(eq, 2) });
    S.step("Mỗi cổ phiếu = {e} tỷ / {sh} triệu cp = {p} đồng", { e: S.f(eq, 2), sh: S.f(v.sh), p: S.f(eq * 1000 / v.sh, 2) });
    return [R("Giá trị mỗi cổ phiếu", eq * 1000 / v.sh, 0, "đ"), R("Giá trị vốn chủ sở hữu (tỷ)", eq, 2)];
  },
}, {
  id: "eq-wacc", tab: "equity", title: "Chi phí vốn bình quân WACC", kw: "wacc chi phi von binh quan",
  fields: [FP.num("e", "Giá trị vốn CSH E", 600), FP.num("d", "Giá trị nợ D", 400), FP.rate("ke", "Chi phí vốn CSH kE", 15), FP.rate("kd", "Lãi vay kD", 10), FP.rate("t", "Thuế suất TNDN", 20)],
  expect: [[0, 0.122, 1e-9]], src: ["PT-DT-CK", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const tot = v.e + v.d, w = v.e / tot * v.ke + v.d / tot * v.kd * (1 - v.t);
    S.raw(`WACC = E/V × kE + D/V × kD × (1 − t) = ${S.f(v.e / tot, 4)} × ${S.p(v.ke)} + ${S.f(v.d / tot, 4)} × ${S.p(v.kd)} × ${S.f(1 - v.t, 4)} = ${S.p(w)}`);
    return [RP("WACC", w)];
  },
}, {
  id: "eq-residual-ev", tab: "equity", title: "Thu nhập thặng dư RI & EV/EBITDA", kw: "residual income ri ev ebitda",
  fields: [FP.num("ni", "Lợi nhuận sau thuế", 180), FP.num("bv", "Vốn CSH đầu kỳ", 1200), FP.rate("re", "Chi phí vốn CSH", 12),
    FP.num("cap", "Vốn hoá thị trường", 8000), FP.num("debt", "Nợ vay", 3000), FP.num("cash", "Tiền & tương đương", 1000), FP.num("ebitda", "EBITDA", 1250)],
  expect: [[0, 36, 1e-9], [1, 8, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const ri = v.ni - v.bv * v.re, ev = v.cap + v.debt - v.cash;
    S.raw(`RI = NI − BV0 × re = ${S.f(v.ni)} − ${S.f(v.bv)} × ${S.p(v.re)} = ${S.f(ri, 2)}`);
    S.raw(`EV = ${S.f(v.cap)} + ${S.f(v.debt)} − ${S.f(v.cash)} = ${S.f(ev)};  EV/EBITDA = ${S.f(ev / v.ebitda, 4)}`);
    return [R("Thu nhập thặng dư RI", ri, 2), R("EV/EBITDA", ev / v.ebitda, 4), R("EV", ev, 2)];
  },
});
