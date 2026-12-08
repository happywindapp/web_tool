// Stock valuation by dividends: Gordon (D0/D1, CAPM r), two-stage, delayed first dividend, explicit dividends + terminal growth, preferred.
const gordonGuard = (r, g, S) => { if (!(r > g)) S.fail("Mô hình Gordon cần r > g (r = {r}, g = {g}).", { r: S.p(r), g: S.p(g) }); };

Calc.add({
  id: "eq-gordon", tab: "equity", title: "Mô hình Gordon (tăng trưởng đều)", kw: "gordon ddm co tuc tang truong deu d0 d1",
  fields: [FP.sel("basis", "Cổ tức đã cho là", "d0", [["d0", "D0 — vừa trả"], ["d1", "D1 — năm tới"]]), FP.num("d", "Cổ tức (đồng/cp)", 2000),
    FP.rate("g", "Tốc độ tăng trưởng g", 5), FP.rate("r", "Mức sinh lời yêu cầu r", 13), FP.num("mp", "Giá thị trường (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 26250, 0.01]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g, S);
    const d1 = v.basis === "d0" ? v.d * (1 + v.g) : v.d, p = d1 / (v.r - v.g), out = [R("Giá trị nội tại P0", p, 2), R("D1", d1, 2)];
    if (v.basis === "d0") S.raw(`D1 = D0 × (1 + g) = ${S.f(v.d)} × ${S.f(1 + v.g, 4)} = ${S.f(d1, 2)}`);
    S.raw(`P0 = D1 / (r − g) = ${S.f(d1, 2)} / (${S.p(v.r)} − ${S.p(v.g)}) = ${S.f(p, 2)}`);
    verdict(v.mp, p, S, out);
    return out;
  },
}, {
  id: "eq-gordon-capm", tab: "equity", title: "Gordon + CAPM (r từ beta)", kw: "capm beta gordon dinh gia thap cao",
  fields: [FP.rate("rf", "Lãi suất phi rủi ro Rf", 4), FP.num("beta", "Beta β", 1.25), FP.sel("mk", "Số liệu thị trường là", "mrp", [["mrp", "Mức bù rủi ro thị trường"], ["rm", "Lợi suất thị trường Rm"]]),
    FP.rate("mv", "Giá trị (%)", 8), FP.num("d1", "Cổ tức năm tới D1", 1800), FP.rate("g", "Tốc độ tăng trưởng g", 6), FP.num("mp", "Giá thị trường (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 22500, 0.01]], src: ["PT-DT-CK", "QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const mrp = v.mk === "mrp" ? v.mv : v.mv - v.rf, r = v.rf + v.beta * mrp;
    S.raw(`r = Rf + β × (Rm − Rf) = ${S.p(v.rf)} + ${S.f(v.beta)} × ${S.p(mrp)} = ${S.p(r)}`);
    gordonGuard(r, v.g, S);
    const p = v.d1 / (r - v.g), out = [R("Giá trị nội tại P0", p, 2), RP("Mức sinh lời yêu cầu r", r)];
    S.raw(`P0 = ${S.f(v.d1)} / (${S.p(r)} − ${S.p(v.g)}) = ${S.f(p, 2)}`);
    verdict(v.mp, p, S, out);
    return out;
  },
}, {
  id: "eq-two-stage", tab: "equity", title: "Cổ tức tăng trưởng 2 giai đoạn", kw: "hai giai doan tang truong nong two stage ddm",
  fields: [FP.num("d0", "Cổ tức vừa trả D0", 4000), FP.rate("g1", "Tăng trưởng giai đoạn đầu g1", 15), FP.num("n", "Số năm giai đoạn đầu", 2),
    FP.rate("g2", "Tăng trưởng ổn định g2", 6), FP.rate("r", "Mức sinh lời yêu cầu r", 14)],
  expect: [[0, 62039, 1]], src: ["PT-DT-CK", "QLQ", "PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g2, S);
    if (!(Number.isInteger(v.n) && v.n >= 1)) S.fail("Số năm giai đoạn đầu phải là số nguyên ≥ 1.");
    let d = v.d0, p = 0;
    for (let t = 1; t <= v.n; t++) {
      d *= 1 + v.g1; const pv = d / (1 + v.r) ** t; p += pv;
      S.raw(`D${t} = ${S.f(d, 2)};  PV = ${S.f(d, 2)} / ${S.f(1 + v.r, 4)}^${t} = ${S.f(pv, 2)}`);
    }
    const dn1 = d * (1 + v.g2), pn = dn1 / (v.r - v.g2), pvn = pn / (1 + v.r) ** v.n;
    S.raw(`D${v.n + 1} = ${S.f(dn1, 2)};  P${v.n} = D${v.n + 1} / (r − g2) = ${S.f(pn, 2)};  PV = ${S.f(pvn, 2)}`);
    S.raw(`P0 = ${S.f(p + pvn, 2)}`);
    return [R("Giá trị nội tại P0", p + pvn, 2), R(T("Giá cuối giai đoạn đầu P{n}", { n: v.n }), pn, 2)];
  },
}, {
  id: "eq-dividend-list", tab: "equity", title: "Dòng cổ tức tuỳ ý + tăng trưởng đều", kw: "nhieu giai doan multi stage co tuc tung nam",
  fields: [FP.list("divs", "Cổ tức D1, D2, … Dn (đồng)", [3600, 4320, 5184]), FP.rate("g", "Tăng trưởng đều sau năm n", 5), FP.rate("r", "Mức sinh lời yêu cầu r", 15)],
  expect: [[1, 54432, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g, S);
    const n = v.divs.length; let p = 0;
    v.divs.forEach((d, i) => { const pv = d / (1 + v.r) ** (i + 1); p += pv; S.raw(`D${i + 1} = ${S.f(d, 2)} → PV = ${S.f(pv, 2)}`); });
    const pn = v.divs[n - 1] * (1 + v.g) / (v.r - v.g), pvn = pn / (1 + v.r) ** n;
    S.raw(`P${n} = D${n} × (1 + g) / (r − g) = ${S.f(pn, 2)} → PV = ${S.f(pvn, 2)}`);
    return [R("Giá trị nội tại P0", p + pvn, 2), R(T("Giá cuối năm {n}", { n }), pn, 2)];
  },
}, {
  id: "eq-delayed-dividend", tab: "equity", title: "Cổ tức bắt đầu trả sau N năm", kw: "chua tra co tuc co tuc dau tien nam thu",
  fields: [FP.num("d", "Cổ tức đầu tiên (đồng)", 3000), FP.num("t", "Trả vào cuối năm thứ", 4), FP.rate("g", "Tăng trưởng đều sau đó", 5), FP.rate("r", "Mức sinh lời yêu cầu r", 12)],
  expect: [[0, 30505, 1]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    gordonGuard(v.r, v.g, S);
    const pt = v.d / (v.r - v.g), p0 = pt / (1 + v.r) ** (v.t - 1);
    S.raw(`P${v.t - 1} = D${v.t} / (r − g) = ${S.f(v.d)} / (${S.p(v.r)} − ${S.p(v.g)}) = ${S.f(pt, 2)}`);
    S.raw(`P0 = P${v.t - 1} / (1 + r)^${v.t - 1} = ${S.f(p0, 2)}`);
    S.step("Lưu ý: Gordon cho giá tại năm trước năm trả cổ tức đầu tiên nên chỉ chiết khấu {k} năm.", { k: v.t - 1 });
    return [R("Giá trị nội tại P0", p0, 2), R(T("Giá năm {n}", { n: v.t - 1 }), pt, 2)];
  },
}, {
  id: "eq-preferred", tab: "equity", title: "Cổ phiếu ưu đãi / không tăng trưởng", kw: "uu dai co tuc co dinh zero growth",
  fields: [FP.num("d", "Cổ tức cố định (đồng/năm)", 1200), FP.rate("r", "Mức sinh lời yêu cầu", 10)],
  expect: [[0, 12000, 0.01]], src: ["PT-DT-CK", "TVTC-BLPHCK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { S.raw(`P0 = D / r = ${S.f(v.d)} / ${S.p(v.r)} = ${S.f(v.d / v.r, 2)}`); return [R("Giá trị cổ phiếu", v.d / v.r, 2)]; },
}, {
  id: "eq-implied-return", tab: "equity", title: "Mức sinh lời ngụ ý kE = D1/P0 + g", kw: "loi suat co tuc ngu y implied required return",
  fields: [FP.num("p", "Giá thị trường P0", 50000), FP.num("d0", "Cổ tức vừa trả D0", 2000), FP.rate("g", "Tăng trưởng g", 7)],
  expect: [[0, 0.1128, 1e-9]], src: ["PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const d1 = v.d0 * (1 + v.g), k = d1 / v.p + v.g;
    S.raw(`D1 = ${S.f(d1, 2)};  kE = ${S.f(d1, 2)} / ${S.f(v.p)} + ${S.p(v.g)} = ${S.p(d1 / v.p)} + ${S.p(v.g)} = ${S.p(k)}`);
    return [RP("Mức sinh lời yêu cầu kE", k), RP("Lợi suất cổ tức", d1 / v.p)];
  },
});

// Pushes "undervalued / overvalued" comparison when a market price was given.
function verdict(mp, value, S, out) {
  if (!Number.isFinite(mp)) return;
  const txt = value > mp ? T("Bị định giá thấp — nên mua") : value < mp ? T("Bị định giá cao — nên bán / không mua") : T("Định giá hợp lý");
  S.step("So với giá thị trường {m}: {t}", { m: S.f(mp), t: txt });
  out.push(RT("Kết luận", txt));
}
