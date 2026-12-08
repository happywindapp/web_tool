// Futures & clearing: daily mark-to-market margin, margin-usage ratio, defaulting-member waterfall, forward value, compounded futures prices (index, currency, bond/CF).
const CARRY_COMP = () => FP.sel("comp", "Cách gộp lãi", "disc", [["disc", "Rời rạc (1 + r)^T"], ["cont", "Liên tục e^(rT)"]]);
const carryGrowth = (comp, r, t) => comp === "cont" ? Math.exp(r * t) : (1 + r) ** t;

Calc.add({
  id: "ps-mtm-margin", tab: "margin", title: "Ký quỹ HĐTL điều chỉnh theo giá thị trường hàng ngày", kw: "mark to market ky quy ban dau duy tri bo sung so du tai khoan ky quy gia thanh toan cuoi ngay",
  fields: [FP.sel("side", "Vị thế", "short", [["long", "Mua (long)"], ["short", "Bán (short)"]]), FP.num("f0", "Giá mở vị thế", 85), FP.num("n", "Số hợp đồng", 20),
    FP.num("mult", "Hệ số nhân / quy mô hợp đồng", 1), FP.num("im", "Ký quỹ ban đầu / hợp đồng", 7.5), FP.num("mm", "Ký quỹ duy trì / hợp đồng", 7),
    FP.list("prices", "Giá thanh toán cuối từng ngày", [86, 84.25, 85.5])],
  expect: [[0, 160, 1e-9], [1, 20, 1e-9], [2, -10, 1e-9]], src: ["PS", "PT-DT-CK"],
  solve(v, S) {
    const sign = v.side === "long" ? 1 : -1, k = v.n * v.mult, im = v.im * v.n, mm = v.mm * v.n;
    if (!(mm <= im)) S.fail("Ký quỹ duy trì phải không lớn hơn ký quỹ ban đầu.");
    S.raw(`IM = ${S.f(v.im)} × ${S.f(v.n)} = ${S.f(im)};  MM = ${S.f(v.mm)} × ${S.f(v.n)} = ${S.f(mm)}`);
    let bal = im, prev = v.f0, added = 0, pl = 0;
    v.prices.forEach((p, i) => {
      const d = sign * (p - prev) * k; bal += d; pl += d;
      S.raw(`${T("Ngày {i}", { i: i + 1 })}: ${sign > 0 ? "(" + S.f(p) + " − " + S.f(prev) + ")" : "(" + S.f(prev) + " − " + S.f(p) + ")"} × ${S.f(k)} = ${S.f(d)} ⇒ ${T("số dư")} ${S.f(bal)}`);
      if (bal < mm - 1e-9 * Math.max(1, Math.abs(mm))) { const add = im - bal; added += add; bal = im; S.step("Số dư < ký quỹ duy trì ⇒ nộp bổ sung {a} để về mức ký quỹ ban đầu {im}.", { a: S.f(add), im: S.f(im) }); }
      prev = p;
    });
    return [R("Số dư tài khoản ký quỹ cuối kỳ", bal, 4), R("Tổng tiền ký quỹ bổ sung", added, 4), R("Tổng lãi / lỗ vị thế", pl, 4)];
  },
}, {
  id: "ps-margin-usage", tab: "margin", title: "Tỷ lệ sử dụng tài sản ký quỹ & số tiền nộp bổ sung", kw: "ty le su dung tai san ky quy tskq canh bao ngung giao dich vsd nop bo sung",
  fields: [FP.num("req", "Giá trị ký quỹ yêu cầu", 63e6), FP.num("assets", "Giá trị tài sản ký quỹ hợp lệ", 70e6),
    FP.rate("target", "Tỷ lệ mục tiêu sau khi nộp", 80), FP.list("levels", "Ngưỡng cảnh báo 1, cảnh báo 2, ngừng giao dịch (%)", [70, 80, 90])],
  expect: [[0, 0.9, 1e-12], [1, 8.75e6, 0.001]], src: "PS",
  solve(v, S) {
    if (!(v.assets > 0 && v.target > 0)) S.fail("Giá trị tài sản ký quỹ và tỷ lệ mục tiêu phải lớn hơn 0.");
    if (v.levels.length !== 3) S.fail("Cần đúng 3 ngưỡng: cảnh báo 1, cảnh báo 2, ngừng giao dịch.");
    const u = v.req / v.assets, need = Math.max(v.req / v.target - v.assets, 0), lv = v.levels.map(x => x / 100);
    S.raw(`${T("Tỷ lệ sử dụng")} = ${S.f(v.req)} / ${S.f(v.assets)} = ${S.p(u)}`);
    const hit = lv.filter(x => u >= x).length;
    S.step(["Dưới ngưỡng cảnh báo ⇒ giao dịch bình thường.", "Đạt ngưỡng cảnh báo 1.", "Đạt ngưỡng cảnh báo 2.", "Đạt ngưỡng ngừng giao dịch ⇒ phải nộp bổ sung tài sản ký quỹ hoặc đóng bớt vị thế."][Math.min(hit, 3)]);
    if (need > 0) S.raw(`${T("Nộp bổ sung")} = ${S.f(v.req)} / ${S.p(v.target)} − ${S.f(v.assets)} = ${S.f(need, 2)}`);
    else S.step("Tỷ lệ sử dụng đã không vượt tỷ lệ mục tiêu ⇒ không cần nộp bổ sung.");
    return [RP("Tỷ lệ sử dụng tài sản ký quỹ", u), R("Số tiền nộp bổ sung để về tỷ lệ mục tiêu", need, 2)];
  },
}, {
  id: "ps-default-waterfall", tab: "margin", title: "Thứ tự bù đắp khi thành viên bù trừ mất khả năng thanh toán", kw: "thanh vien bu tru mat kha nang thanh toan quy bu tru quy du phong thu tu xu ly",
  fields: [FP.num("loss", "Tổn thất cần bù đắp", 50), FP.num("margin", "Tài sản ký quỹ của thành viên", 30), FP.num("own", "Đóng góp quỹ bù trừ của thành viên", 8),
    FP.num("others", "Đóng góp quỹ bù trừ của thành viên khác", 20), FP.num("reserve", "Quỹ dự phòng rủi ro của CCP", 15)],
  expect: [[2, 12, 1e-9], [3, 0, 1e-9]], src: "PS",
  solve(v, S) {
    if ([v.loss, v.margin, v.own, v.others, v.reserve].some(x => x < 0)) S.fail("Các khoản tiền không được âm.");
    let left = v.loss;
    const take = (cap, name) => { const x = Math.min(Math.max(left, 0), cap); left -= x; S.step("{n}: dùng {x}, còn thiếu {l}", { n: T(name), x: S.f(x), l: S.f(left) }); return x; };
    const r = [take(v.margin, "Tài sản ký quỹ của thành viên"), take(v.own, "Đóng góp quỹ bù trừ của thành viên"),
      take(v.others, "Đóng góp quỹ bù trừ của thành viên khác"), take(v.reserve, "Quỹ dự phòng rủi ro của CCP")];
    if (left > 0) S.step("Phần còn lại {l} bù đắp bằng vốn của CCP.", { l: S.f(left) });
    return [R("Từ tài sản ký quỹ của thành viên", r[0], 4), R("Từ đóng góp quỹ bù trừ của thành viên", r[1], 4), R("Từ quỹ bù trừ của thành viên khác", r[2], 4),
      R("Từ quỹ dự phòng của CCP", r[3], 4), R("Từ vốn của CCP", Math.max(left, 0), 4)];
  },
}, {
  id: "ps-open-interest", tab: "margin", title: "Khối lượng mở (OI) & khối lượng giao dịch", kw: "khoi luong mo open interest oi vi the mo khoi luong giao dich mo moi dong vi the",
  fields: [FP.list("q", "Khối lượng từng giao dịch khớp", [3, 2, 2, 2]), FP.list("bo", "Bên mua mở mới? (1 = mở, 0 = đóng) từng giao dịch", [1, 1, 0, 0]),
    FP.list("so", "Bên bán mở mới? (1 = mở, 0 = đóng) từng giao dịch", [1, 1, 0, 1]), FP.num("oi0", "Khối lượng mở ban đầu", 0)],
  expect: [[0, 3, 1e-9], [1, 9, 1e-9]], src: "PS",
  solve(v, S) {
    if (v.bo.length !== v.q.length || v.so.length !== v.q.length) S.fail("Ba danh sách phải có cùng số giao dịch.");
    if ([...v.bo, ...v.so].some(x => x !== 0 && x !== 1)) S.fail("Trạng thái mở/đóng chỉ nhận 1 (mở mới) hoặc 0 (đóng vị thế).");
    if (v.q.some(x => !(x > 0))) S.fail("Khối lượng mỗi giao dịch phải lớn hơn 0.");
    let oi = v.oi0;
    v.q.forEach((q, i) => {
      const d = (v.bo[i] + v.so[i] - 1) * q; oi += d;
      S.step("Giao dịch {i} ({q} HĐ): {b}, {s} ⇒ OI {d} = {oi}", { i: i + 1, q: S.f(q), b: T(v.bo[i] ? "mua mở mới" : "mua đóng vị thế"),
        s: T(v.so[i] ? "bán mở mới" : "bán đóng vị thế"), d: (d >= 0 ? "+" : "") + S.f(d), oi: S.f(oi) });
    });
    if (oi < 0) S.fail("Khối lượng mở âm — kiểm tra lại trạng thái mở/đóng.");
    S.step("Hai bên cùng mở mới ⇒ OI tăng; cùng đóng ⇒ OI giảm; một bên mở, một bên đóng (chuyển vị thế) ⇒ OI không đổi. Khối lượng giao dịch đếm mỗi cặp khớp 1 lần.");
    return [R("Khối lượng mở (OI) cuối kỳ", oi, 0), R("Tổng khối lượng giao dịch", v.q.reduce((a, x) => a + x, 0), 0)];
  },
}, {
  id: "ps-forward-value", tab: "margin", title: "Giá trị hợp đồng kỳ hạn trước / khi đáo hạn", kw: "hop dong ky han forward gia tri truoc dao han vt(0,t)",
  fields: [FP.num("st", "Giá giao ngay hiện tại St", 53000), FP.num("f0", "Giá kỳ hạn đã ký F(0,T)", 52000), FP.rate("r", "Lãi suất phi rủi ro / năm", 6),
    FP.num("left", "Thời gian còn lại T − t (năm, 0 = đáo hạn)", 0.5)],
  expect: [[0, 2493.14, 0.01]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    const pv = v.f0 / (1 + v.r) ** v.left, val = v.st - pv;
    S.raw(`Vt(0,T) = St − F(0,T) / (1 + r)^(T − t) = ${S.f(v.st)} − ${S.f(v.f0)} / (1 + ${S.p(v.r)})^${S.f(v.left)} = ${S.f(v.st)} − ${S.f(pv, 2)} = ${S.f(val, 2)}`);
    S.step(val >= 0 ? "Giá trị dương với bên mua (bên bán có giá trị âm tương ứng)." : "Giá trị âm với bên mua (bên bán có giá trị dương tương ứng).");
    return [R("Giá trị với bên mua", val, 2), R("Giá trị với bên bán", -val, 2)];
  },
}, {
  id: "ps-futures-carry", tab: "margin", title: "Giá HĐTL chỉ số / hàng hóa (chi phí lưu giữ, gộp lãi)", kw: "gia ly thuyet hop dong tuong lai chi phi luu giu loi suat co tuc vn30 vn-index lien tuc roi rac",
  fields: [CARRY_COMP(), FP.num("s", "Giá giao ngay / mức chỉ số S0", 680), FP.rate("r", "Lãi suất phi rủi ro / năm", 5), FP.num("t", "Thời hạn T (năm)", 0.5),
    FP.num("u", "PV chi phí lưu kho U", 0), FP.num("i", "PV thu nhập / cổ tức I (D)", 0), FP.rate("q", "Lợi suất cổ tức q / năm", 1.5)],
  expect: [[0, 691.80, 0.01]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    const base = v.s + v.u - v.i, g = carryGrowth(v.comp, v.r - v.q, v.t), f = base * g;
    S.raw(`S0 + U − I = ${S.f(v.s)} + ${S.f(v.u)} − ${S.f(v.i)} = ${S.f(base)}`);
    S.raw(v.comp === "cont" ? `f = ${S.f(base)} × e^((${S.p(v.r)} − ${S.p(v.q)}) × ${S.f(v.t)}) = ${S.f(f)}` : `f = ${S.f(base)} × (1 + ${S.p(v.r)} − ${S.p(v.q)})^${S.f(v.t)} = ${S.f(f)}`);
    if (v.i > 0 && v.q > 0) S.step("Cảnh báo: đã nhập cả PV cổ tức I lẫn lợi suất cổ tức q ⇒ cổ tức bị tính hai lần; thường chỉ dùng một trong hai (để ô còn lại = 0).");
    S.step("Giá HĐTL thị trường cao hơn giá lý thuyết ⇒ mua giao ngay, bán HĐTL (cash-and-carry); thấp hơn ⇒ bán khống giao ngay, mua HĐTL (reverse cash-and-carry).");
    return [R("Giá HĐTL lý thuyết", f, 4), R("Cơ sở (basis) S0 − f", v.s - f, 4)];
  },
}, {
  id: "ps-futures-currency", tab: "margin", title: "Giá HĐTL tiền tệ (ngang giá lãi suất)", kw: "hop dong tuong lai tien te ty gia ngang gia lai suat noi te ngoai te usd vnd",
  fields: [CARRY_COMP(), FP.num("s", "Tỷ giá giao ngay S0 (nội tệ / 1 ngoại tệ)", 19000), FP.rate("rd", "Lãi suất nội tệ / kỳ", 1), FP.rate("rf", "Lãi suất ngoại tệ / kỳ", 0.4),
    FP.num("n", "Số kỳ đến đáo hạn T", 12)],
  expect: [[0, 20408.24, 0.01]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    const f = v.s * carryGrowth(v.comp, v.rd, v.n) / carryGrowth(v.comp, v.rf, v.n);
    S.raw(v.comp === "cont" ? `f = S0 × e^((rd − rf) × T) = ${S.f(v.s)} × e^((${S.p(v.rd)} − ${S.p(v.rf)}) × ${S.f(v.n)}) = ${S.f(f, 2)}`
      : `f = S0 × (1 + rd)^T / (1 + rf)^T = ${S.f(v.s)} × (1 + ${S.p(v.rd)})^${S.f(v.n)} / (1 + ${S.p(v.rf)})^${S.f(v.n)} = ${S.f(f, 2)}`);
    S.step("Lãi suất nội tệ cao hơn ngoại tệ ⇒ giá HĐTL cao hơn tỷ giá giao ngay (ngoại tệ có điểm kỳ hạn dương).");
    return [R("Giá HĐTL tiền tệ", f, 2), R("Chênh lệch so với giao ngay", f - v.s, 2)];
  },
}, {
  id: "ps-futures-bond", tab: "margin", title: "Giá HĐTL trái phiếu (CTD, hệ số chuyển đổi)", kw: "hop dong tuong lai trai phieu ctd he so chuyen doi cf fv lai coupon",
  fields: [FP.num("p0", "Giá giao ngay trái phiếu B0", 96007), FP.rate("r", "Lãi suất kỳ hạn 0 → T / năm", 6.5), FP.num("t", "Thời hạn HĐTL T (năm)", 1.5),
    FP.list("cpn", "Các khoản coupon nhận trước T", [7000]), FP.list("tc", "Thời điểm nhận từng coupon (năm)", [1]), FP.num("cf", "Hệ số chuyển đổi CF (1 nếu không có)", 1)],
  expect: [[0, 98294.27, 1]], src: ["PS", "CCHN-PTTC"],
  solve(v, S) {
    if (v.cpn.length !== v.tc.length) S.fail("Số khoản coupon và số thời điểm phải bằng nhau.");
    if (!(v.cf > 0)) S.fail("Hệ số chuyển đổi phải lớn hơn 0.");
    if (v.tc.some(x => x < 0 || x > v.t)) S.fail("Thời điểm coupon phải nằm trong [0, T].");
    const fvc = v.cpn.reduce((a, c, k) => a + c * (1 + v.r) ** (v.t - v.tc[k]), 0), gross = v.p0 * (1 + v.r) ** v.t, f = (gross - fvc) / v.cf;
    S.raw(`B0 × (1 + r)^T = ${S.f(v.p0)} × (1 + ${S.p(v.r)})^${S.f(v.t)} = ${S.f(gross, 2)}`);
    S.raw(`FV(CI) = ${v.cpn.map((c, k) => `${S.f(c)} × (1 + ${S.p(v.r)})^${S.f(v.t - v.tc[k])}`).join(" + ")} = ${S.f(fvc, 2)}`);
    S.raw(`f = (${S.f(gross, 2)} − ${S.f(fvc, 2)}) / ${S.f(v.cf)} = ${S.f(f, 2)}`);
    return [R("Giá HĐTL trái phiếu", f, 2), R("FV các khoản coupon", fvc, 2)];
  },
});
