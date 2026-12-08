// Bond exercises: price, YTM (exact + approximate), YTC, current yield, zero-coupon, quotes, floating / convertible.
Calc.add({
  id: "bond-price", tab: "bond", title: "Giá trái phiếu có coupon", kw: "dinh gia trai phieu price coupon",
  fields: [FP.face(100000), FP.coupon(10), FP.yld(8), FP.years(4), FP.freq(2)],
  expect: [[0, 106733, 1]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, b = Bond.price(v.face, v.cr, v.y, v.years, m);
    S.step("Số kỳ n = {y} × {m} = {n}; coupon mỗi kỳ C = M × c / m = {c}; lợi suất mỗi kỳ r = {yy} / {m} = {r}",
      { y: S.f(v.years), m, n: b.n, c: S.f(b.c), yy: S.p(v.y), r: S.p(b.r, 4) });
    S.raw("P = C × [1 − (1 + r)^−n] / r + M / (1 + r)^n");
    S.raw(`P = ${S.f(b.c)} × [1 − ${S.f(1 + b.r, 6)}^−${b.n}] / ${S.f(b.r, 6)} + ${S.f(v.face)} / ${S.f(1 + b.r, 6)}^${b.n}`);
    S.raw(`P = ${S.f(b.pvC, 2)} + ${S.f(b.pvF, 2)} = ${S.f(b.p, 2)}`);
    S.step(b.p > v.face ? "Lợi suất < coupon ⇒ trái phiếu bán cao hơn mệnh giá (premium)." : b.p < v.face ? "Lợi suất > coupon ⇒ trái phiếu bán dưới mệnh giá (chiết khấu)." : "Lợi suất = coupon ⇒ giá bằng mệnh giá.");
    return [R("Giá trái phiếu", b.p, 2), R("PV các khoản coupon", b.pvC, 2), R("PV mệnh giá", b.pvF, 2)];
  },
}, {
  id: "bond-ytm", tab: "bond", title: "Lợi suất đáo hạn YTM", kw: "ytm loi suat dao han bey",
  fields: [FP.face(1000), FP.coupon(8), FP.price(920), FP.years(5), FP.freq(1)],
  expect: [[0, 0.1012, 0.0001]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, r = Bond.yieldOf(v.p, v.face, v.cr, v.years, m);
    if (!r) S.fail("Không tìm được lợi suất với giá này.");
    S.step("Giải phương trình {p} = Σ C/(1 + r)^t + M/(1 + r)^n với C = {c}, n = {n} kỳ (thử dần / nội suy).", { p: S.f(v.p), c: S.f(r.c), n: r.n });
    S.step("Lợi suất mỗi kỳ r = {r}", { r: S.p(r.r, 4) });
    if (m > 1) S.step("YTM năm theo quy ước tương đương trái phiếu (BEY) = r × {m} = {y}; lợi suất thực năm = (1 + r)^{m} − 1 = {e}", { m, y: S.p(r.y), e: S.p(r.eff) });
    S.step("Lợi suất hiện hành CY = coupon năm / giá = {c} / {p} = {cy}", { c: S.f(v.face * v.cr), p: S.f(v.p), cy: S.p(v.face * v.cr / v.p) });
    return [RP("YTM (năm)", r.y), RP("Lợi suất mỗi kỳ", r.r, 4), RP("Lợi suất thực năm (EAR)", r.eff), RP("Lợi suất hiện hành", v.face * v.cr / v.p)];
  },
}, {
  id: "bond-ytm-approx", tab: "bond", title: "YTM xấp xỉ (công thức nhanh)", kw: "ytm xap xi gan dung approximate",
  fields: [FP.face(1000), FP.coupon(10), FP.price(1080), FP.years(8)],
  expect: [[0, 0.0865, 0.0001]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const c = v.face * v.cr, y = (c + (v.face - v.p) / v.years) / ((v.face + v.p) / 2);
    S.raw("YTM ≈ [C + (M − P) / n] / [(M + P) / 2]");
    S.raw(`YTM ≈ [${S.f(c)} + (${S.f(v.face)} − ${S.f(v.p)}) / ${S.f(v.years)}] / [(${S.f(v.face)} + ${S.f(v.p)}) / 2] = ${S.p(y)}`);
    return [RP("YTM xấp xỉ", y)];
  },
}, {
  id: "bond-ytc", tab: "bond", title: "Lợi suất đến khi mua lại YTC", kw: "ytc callable mua lai",
  fields: [FP.face(1000), FP.coupon(9), FP.price(1050), FP.years(3, "Số năm đến ngày được mua lại"), FP.num("call", "Giá mua lại", 1030), FP.freq(1)],
  expect: [[0, 0.0798, 0.0001]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, r = Bond.yieldOf(v.p, v.face, v.cr, v.years, m, v.call);
    if (!r) S.fail("Không tìm được lợi suất với giá này.");
    S.step("Giải {p} = Σ C/(1 + r)^t + Giá mua lại/(1 + r)^n với C = {c}, n = {n}, giá mua lại = {call}", { p: S.f(v.p), c: S.f(r.c), n: r.n, call: S.f(v.call) });
    S.step("r = {r} mỗi kỳ ⇒ YTC năm = {y}", { r: S.p(r.r, 4), y: S.p(r.y) });
    return [RP("YTC (năm)", r.y), RP("Lợi suất mỗi kỳ", r.r, 4)];
  },
}, {
  id: "bond-current-yield", tab: "bond", title: "Lợi suất hiện hành (CY)", kw: "current yield loi suat hien hanh yet gia phan tram",
  fields: [FP.face(1000000), FP.coupon(7.5), FP.rate("pp", "Giá yết theo % mệnh giá", 95.5)],
  expect: [[0, 0.0785, 0.0001]], src: ["PT-DT-CK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const p = v.face * v.pp, c = v.face * v.cr;
    S.step("Giá = {pp} × {f} = {p}; coupon năm = {c}", { pp: S.p(v.pp), f: S.f(v.face), p: S.f(p), c: S.f(c) });
    S.raw(`CY = ${S.f(c)} / ${S.f(p)} = ${S.p(c / p)}`);
    return [RP("Lợi suất hiện hành", c / p), R("Giá trái phiếu", p, 2)];
  },
}, {
  id: "bond-zero", tab: "bond", title: "Trái phiếu zero coupon", kw: "zero coupon chiet khau khong tra lai",
  fields: [FP.sel("mode", "Tìm", "y", [["y", "Lợi suất từ giá"], ["p", "Giá từ lợi suất"]]), FP.face(1000000), FP.num("p", "Giá (khi tìm lợi suất)", 790000), FP.yld(6.8, "Lợi suất (khi tìm giá)"), FP.years(4), FP.freq(1)],
  expect: [[0, 0.0607, 0.0001]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, n = Bond.periods(v.years, m);
    if (v.mode === "p") {
      const p = v.face / (1 + v.y / m) ** n;
      S.raw(`P = M / (1 + y/m)^(n·m) = ${S.f(v.face)} / ${S.f(1 + v.y / m, 6)}^${n} = ${S.f(p, 2)}`);
      return [R("Giá trái phiếu", p, 2)];
    }
    const r = (v.face / v.p) ** (1 / n) - 1;
    S.raw(`r = (M / P)^(1/${n}) − 1 = (${S.f(v.face)} / ${S.f(v.p)})^(1/${n}) − 1 = ${S.p(r, 4)}`);
    if (m > 1) S.step("Lợi suất năm = r × {m} = {y}", { m, y: S.p(r * m) });
    return [RP("Lợi suất (năm)", r * m), RP("Lợi suất mỗi kỳ", r, 4)];
  },
}, {
  id: "bond-quote-32", tab: "bond", title: "Giá yết kiểu Mỹ (phần 32)", kw: "98-24 32nds quote",
  fields: [FP.num("whole", "Phần nguyên (% mệnh giá)", 98), FP.num("t32", "Số phần 1/32", 24), FP.face(1000)],
  expect: [[0, 987.5, 0.001]], src: "QLQ",
  solve(v, S) {
    const pct = v.whole + v.t32 / 32;
    S.raw(`${S.f(v.whole)}-${S.f(v.t32)} = ${S.f(v.whole)} + ${S.f(v.t32)}/32 = ${S.f(pct, 5)}%`);
    return [R("Giá trái phiếu", v.face * pct / 100, 2)];
  },
}, {
  id: "bond-floating-coupon", tab: "bond", title: "Coupon thả nổi", kw: "floating tha noi tham chieu bien do",
  fields: [FP.face(100000), FP.rate("ref", "Lãi suất tham chiếu / năm", 6.2), FP.rate("mg", "Biên độ / năm", 3.5), FP.freq(2)],
  expect: [[0, 4850, 0.01]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const cr = v.ref + v.mg, c = v.face * cr / +v.m;
    S.raw(`c = ${S.p(v.ref)} + ${S.p(v.mg)} = ${S.p(cr)};  C = ${S.f(v.face)} × ${S.p(cr)} / ${v.m} = ${S.f(c, 2)}`);
    return [R("Tiền lãi mỗi kỳ", c, 2), RP("Lãi suất coupon năm", cr)];
  },
}, {
  id: "bond-convertible", tab: "bond", title: "Trái phiếu chuyển đổi", kw: "chuyen doi convertible ty le gia tri",
  fields: [FP.face(100000), FP.num("cp", "Giá chuyển đổi / cổ phiếu", 25000), FP.num("s", "Thị giá cổ phiếu", 28000), FP.num("bp", "Giá trái phiếu (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 112000, 0.01], [1, 4, 0]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const ratio = v.face / v.cp, cv = ratio * v.s, out = [R("Giá trị chuyển đổi", cv, 2), R("Tỷ lệ chuyển đổi (cổ phiếu)", ratio, 4)];
    S.raw(`CR = ${S.f(v.face)} / ${S.f(v.cp)} = ${S.f(ratio)};  CV = ${S.f(v.s)} × ${S.f(ratio)} = ${S.f(cv, 2)}`);
    if (Number.isFinite(v.bp)) {
      const prem = v.bp / cv - 1;
      S.step("Mức bù chuyển đổi = giá trái phiếu / giá trị chuyển đổi − 1 = {x}", { x: S.p(prem) });
      out.push(RP("Mức bù chuyển đổi", prem));
    }
    return out;
  },
});
