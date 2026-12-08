// Bond exercises: accrued interest, duration/convexity, price change, portfolio duration, reinvestment, horizon return, spot rates.
Calc.add({
  id: "bond-accrued", tab: "bond", title: "Lãi tích gộp (lãi dồn tích)", kw: "accrued interest lai tich gop actual 30/360",
  fields: [FP.face(100000), FP.coupon(6), FP.freq(2), { k: "d0", label: "Ngày trả lãi liền trước", type: "date", def: "01/03/2025" },
    { k: "d1", label: "Ngày thanh toán (giao dịch)", type: "date", def: "20/05/2025" }, { k: "d2", label: "Ngày trả lãi kế tiếp", type: "date", def: "01/09/2025" }],
  expect: [[0, 1304.35, 0.01], [1, 1316.67, 0.01]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.d0 < v.d1 && v.d1 <= v.d2)) S.fail("Ngày phải theo thứ tự: trả lãi trước < thanh toán ≤ trả lãi kế tiếp.");
    const c = v.face * v.cr / +v.m, t = v.d1 - v.d0, T = v.d2 - v.d0, t3 = Num.days360(v.d0, v.d1), T3 = Num.days360(v.d0, v.d2);
    S.step("Coupon mỗi kỳ C = {f} × {cr} / {m} = {c}", { f: S.f(v.face), cr: S.p(v.cr), m: v.m, c: S.f(c, 2) });
    S.step("Ngày thực tế/ngày thực tế: t = {t} ngày, T = {T} ngày ⇒ AI = t/T × C = {a}", { t, T, a: S.f(t / T * c, 2) });
    S.step("Quy ước 30/360: t = {t} ngày, T = {T} ngày ⇒ AI = {a}", { t: t3, T: T3, a: S.f(t3 / T3 * c, 2) });
    S.step("Giá thanh toán (giá bẩn) = giá yết (giá sạch) + AI.");
    return [R("Lãi tích gộp (thực tế/thực tế)", t / T * c, 2), R("Lãi tích gộp (30/360)", t3 / T3 * c, 2), R("Số ngày t", t, 0)];
  },
}, {
  id: "bond-duration", tab: "bond", title: "Duration (D, MD) & độ lồi", kw: "duration macaulay modified md convexity do loi",
  fields: [FP.face(1000), FP.coupon(8), FP.yld(10, "Lợi suất đáo hạn / năm"), FP.years(3), FP.freq(1)],
  expect: [[1, 2.525, 0.0005], [0, 2.777, 0.0005]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, d = Bond.duration(v.face, v.cr, v.y, v.years, m);
    S.step("Bảng dòng tiền (r = {r}/kỳ):", { r: S.p(d.r, 4) });
    for (const x of d.rows) S.raw(`t = ${x.t}: CF = ${S.f(x.cf, 2)};  PV = ${S.f(x.pv, 2)};  t × PV = ${S.f(x.t * x.pv, 2)}`);
    S.raw(`P = Σ PV = ${S.f(d.p, 2)}`);
    S.step("D = Σ(t × PV) / P{per} = {d} năm", { per: m > 1 ? " / " + m : "", d: S.f(d.mac, 4) });
    S.step("MD = D / (1 + y/m) = {d} / {k} = {md}", { d: S.f(d.mac, 4), k: S.f(1 + d.r, 6), md: S.f(d.mod, 4) });
    S.step("Độ lồi K = Σ t(t + 1) × PV / [P × (1 + r)² × m²] = {k}", { k: S.f(d.conv, 4) });
    return [R("Duration Macaulay D (năm)", d.mac, 4), R("Duration điều chỉnh MD", d.mod, 4), R("Độ lồi K", d.conv, 4), R("Giá trái phiếu", d.p, 2)];
  },
}, {
  id: "bond-price-change", tab: "bond", title: "% thay đổi giá theo duration & độ lồi", kw: "duration convexity bien dong gia diem co ban bp",
  fields: [FP.num("dur", "Duration", 2.857), FP.sel("kind", "Loại duration đã cho", "mac", [["mac", "Macaulay D"], ["mod", "Điều chỉnh MD"]]),
    FP.yld(6, "Lợi suất hiện tại / năm (để đổi D → MD)"), FP.freq(1), FP.num("conv", "Độ lồi K (tuỳ chọn)", "", { opt: true }), FP.num("bp", "Lợi suất thay đổi (điểm cơ bản, âm nếu giảm)", 50)],
  expect: [[0, -0.01348, 0.00005]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const md = v.kind === "mod" ? v.dur : v.dur / (1 + v.y / +v.m), dy = v.bp / 10000;
    if (v.kind === "mac") S.step("MD = D / (1 + y/m) = {d} / {k} = {md}", { d: S.f(v.dur), k: S.f(1 + v.y / +v.m, 6), md: S.f(md, 4) });
    let ch = -md * dy;
    S.raw(`−MD × Δy = −${S.f(md, 4)} × ${S.f(dy, 6)} = ${S.p(ch, 4)}`);
    if (Number.isFinite(v.conv)) {
      const add = 0.5 * v.conv * dy * dy;
      S.raw(`+ ½ × K × Δy² = ${S.f(0.5)} × ${S.f(v.conv)} × ${S.f(dy, 6)}² = +${S.p(add, 4)}`);
      ch += add;
    }
    S.step("% thay đổi giá ≈ {x} (lợi suất tăng thì giá giảm).", { x: S.p(ch) });
    return [RP("% thay đổi giá ước tính", ch), R("MD", md, 4)];
  },
}, {
  id: "bond-portfolio-duration", tab: "bond", title: "Duration danh mục trái phiếu", kw: "duration danh muc portfolio",
  fields: [FP.list("vals", "Giá trị thị trường từng trái phiếu", [20, 50, 30]), FP.list("durs", "Duration D từng trái phiếu (năm)", [3, 6, 8]),
    FP.yld(7, "Lợi suất hiện tại / năm"), FP.num("bp", "Lợi suất thay đổi (điểm cơ bản)", 50)],
  expect: [[0, -0.02804, 0.00005]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.vals.length !== v.durs.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const tot = v.vals.reduce((a, b) => a + b, 0), D = v.vals.reduce((s, x, i) => s + x / tot * v.durs[i], 0), md = D / (1 + v.y), ch = -md * v.bp / 10000;
    S.raw("D_P = Σ wᵢ × Dᵢ = " + v.vals.map((x, i) => `${S.f(x / tot, 4)} × ${S.f(v.durs[i])}`).join(" + ") + ` = ${S.f(D, 4)}`);
    S.raw(`MD = ${S.f(D, 4)} / ${S.f(1 + v.y, 4)} = ${S.f(md, 4)};  ΔP/P ≈ −MD × Δy = ${S.p(ch)}`);
    return [RP("% thay đổi giá trị danh mục", ch), R("Duration danh mục D", D, 4), R("MD danh mục", md, 4)];
  },
}, {
  id: "bond-reinvest", tab: "bond", title: "Coupon + lãi trên lãi (tái đầu tư)", kw: "tai dau tu lai tren lai reinvestment interest on interest",
  fields: [FP.face(1000), FP.coupon(8), FP.freq(2), FP.years(10, "Số năm nhận coupon"), FP.rate("rr", "Lãi suất tái đầu tư / năm", 9)],
  expect: [[0, 1254.86, 0.01]], src: ["PT-DT-CK", "QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, n = Bond.periods(v.years, m), c = v.face * v.cr / m, r = v.rr / m, tot = Fin.annuityFV(c, r, n);
    S.raw(`C = ${S.f(c, 2)}; r = ${S.p(r, 4)}; n = ${n}`);
    S.raw(`C × [(1 + r)^n − 1] / r = ${S.f(c, 2)} × [${S.f(1 + r, 6)}^${n} − 1] / ${S.f(r, 6)} = ${S.f(tot, 2)}`);
    S.step("Lãi trên lãi = {t} − {n} × {c} = {ii}", { t: S.f(tot, 2), n, c: S.f(c, 2), ii: S.f(tot - n * c, 2) });
    return [R("Tổng coupon + lãi trên lãi", tot, 2), R("Lãi trên lãi", tot - n * c, 2), R("Tổng coupon", n * c, 2)];
  },
}, {
  id: "bond-horizon-return", tab: "bond", title: "Tổng lợi tức kỳ đầu tư", kw: "total return horizon tong loi tuc ky dau tu",
  fields: [FP.face(1000), FP.coupon(7), FP.freq(2), FP.price(900, "Giá mua"), FP.num("h", "Kỳ đầu tư (năm)", 4), FP.rate("rr", "Lãi suất tái đầu tư / năm", 5),
    FP.num("left", "Số năm còn lại khi bán (0 = giữ đến đáo hạn)", 11), FP.yld(8, "Lợi suất yêu cầu khi bán / năm")],
  expect: [[0, 0.0804, 0.0001], [1, 927.74, 0.01]], src: ["PT-DT-CK", "QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, n = Bond.periods(v.h, m), c = v.face * v.cr / m, cpn = Fin.annuityFV(c, v.rr / m, n);
    const sale = v.left > 0 ? Bond.price(v.face, v.cr, v.y, v.left, m).p : v.face;
    S.step("1) Coupon + lãi trên lãi = C × [(1 + r)^n − 1]/r = {x}", { x: S.f(cpn, 2) });
    S.step(v.left > 0 ? "2) Giá bán dự kiến = PV dòng tiền còn lại chiết khấu ở {y} = {p}" : "2) Giữ đến đáo hạn: nhận mệnh giá {p}", { y: S.p(v.y), p: S.f(sale, 2) });
    const tot = cpn + sale, r = (tot / v.p) ** (1 / n) - 1;
    S.step("3) Tổng giá trị cuối kỳ = {t}; lợi tức mỗi kỳ = ({t} / {p})^(1/{n}) − 1 = {r}", { t: S.f(tot, 2), p: S.f(v.p), n, r: S.p(r, 4) });
    if (m > 1) S.step("Tính theo năm = {r} × {m} = {y} (lợi suất thực năm {e})", { r: S.p(r, 4), m, y: S.p(r * m), e: S.p((1 + r) ** m - 1) });
    return [RP("Tổng lợi tức kỳ đầu tư (năm)", r * m), R("Giá bán dự kiến", sale, 2), R("Coupon + lãi trên lãi", cpn, 2), R("Tổng giá trị cuối kỳ", tot, 2)];
  },
}, {
  id: "bond-spot-price", tab: "bond", title: "Định giá theo lãi suất giao ngay", kw: "spot rate giao ngay khong chenh lech arbitrage",
  fields: [FP.face(100000), FP.coupon(5), FP.list("spots", "Lãi suất giao ngay kỳ hạn 1, 2, … năm (%)", [4, 5.5])],
  expect: [[0, 99145.19, 0.01]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const c = v.face * v.cr, n = v.spots.length;
    let p = 0;
    v.spots.forEach((z, i) => {
      const cf = c + (i === n - 1 ? v.face : 0), pv = cf / (1 + z / 100) ** (i + 1);
      p += pv; S.raw(`${S.f(cf, 2)} / ${S.f(1 + z / 100, 6)}^${i + 1} = ${S.f(pv, 2)}`);
    });
    S.raw(`P = ${S.f(p, 2)}`);
    return [R("Giá trái phiếu", p, 2)];
  },
}, {
  id: "bond-required-yield", tab: "bond", title: "Lãi suất yêu cầu & chênh lệch G/I", kw: "lai suat yeu cau muc bu rui ro g-spread i-spread",
  fields: [FP.rate("base", "Lãi suất cơ bản", 3.2), FP.list("prem", "Các mức bù rủi ro (%)", [1.5, 0.8, 0.7, 0.5, 0]),
    FP.num("ytm", "YTM trái phiếu (%, tuỳ chọn)", "", { opt: true }), FP.num("gov", "Lợi suất TP kho bạc (%, tuỳ chọn)", "", { opt: true }), FP.num("swap", "Lãi suất hoán đổi (%, tuỳ chọn)", "", { opt: true })],
  expect: [[0, 0.067, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const r = v.base + v.prem.reduce((a, b) => a + b, 0) / 100, out = [RP("Lãi suất yêu cầu", r)];
    S.raw(`${S.p(v.base)} + ` + v.prem.map(x => S.f(x) + "%").join(" + ") + ` = ${S.p(r)}`);
    if (Number.isFinite(v.ytm) && Number.isFinite(v.gov)) { out.push(RP("Chênh lệch G", (v.ytm - v.gov) / 100)); S.step("Chênh lệch G = YTM − lợi suất TP kho bạc = {x}", { x: S.p((v.ytm - v.gov) / 100) }); }
    if (Number.isFinite(v.ytm) && Number.isFinite(v.swap)) { out.push(RP("Chênh lệch I", (v.ytm - v.swap) / 100)); S.step("Chênh lệch I = YTM − lãi suất hoán đổi = {x}", { x: S.p((v.ytm - v.swap) / 100) }); }
    return out;
  },
});
