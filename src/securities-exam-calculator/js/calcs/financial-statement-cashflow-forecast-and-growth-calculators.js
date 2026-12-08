// Cash flow & forecasting (PT-BC-TC-DN): indirect CFO (TT200), goodwill, chain substitution, PRAT growth solved for any factor, AFN, financing feedback.
const FSA_PRAT = { g: "Tăng trưởng bền vững g", P: "Hệ số lãi ròng P", R: "Tỷ lệ lợi nhuận giữ lại R", A: "Vòng quay tổng tài sản A", T: "Đòn bẩy tài chính T" };
const FSA_EFFECTS = ["Ảnh hưởng nhân tố 1", "Ảnh hưởng nhân tố 2", "Ảnh hưởng nhân tố 3", "Ảnh hưởng nhân tố 4", "Ảnh hưởng nhân tố 5"];

Calc.add({
  id: "fsa-cfo-indirect", tab: "fsa", title: "Lưu chuyển tiền từ HĐKD — phương pháp gián tiếp (TT200)", kw: "luu chuyen tien thuan hoat dong kinh doanh gian tiep ma 08 ma 20 khau hao von luu dong lai vay da tra thue da nop",
  fields: [FP.num("ebt", "Lợi nhuận trước thuế", 3500), FP.num("dep", "Khấu hao TSCĐ", 400), FP.num("prov", "Trích lập dự phòng (hoàn nhập ghi âm)", 0),
    FP.num("invGain", "Lãi từ hoạt động đầu tư (cổ tức, lãi cho vay, lãi thanh lý)", 500), FP.num("intExp", "Chi phí lãi vay", 300),
    FP.num("dAr", "Tăng khoản phải thu (giảm ghi âm)", 600), FP.num("dInv", "Tăng hàng tồn kho (giảm ghi âm)", -800), FP.num("dAp", "Tăng khoản phải trả (giảm ghi âm)", -1200),
    FP.num("dPre", "Tăng chi phí trả trước (giảm ghi âm)", 0), FP.num("intPaid", "Tiền lãi vay đã trả", 250), FP.num("taxPaid", "Thuế TNDN đã nộp", 1200)],
  expect: [[0, 3700, 1e-9], [1, 1250, 1e-9]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const m08 = v.ebt + v.dep + v.prov - v.invGain + v.intExp, m20 = m08 - v.dAr - v.dInv + v.dAp - v.dPre - v.intPaid - v.taxPaid;
    S.raw(`${T("Mã 08")} = ${S.f(v.ebt)} + ${S.f(v.dep)} + ${S.f(v.prov)} − ${S.f(v.invGain)} + ${S.f(v.intExp)} = ${S.f(m08)}`);
    S.step("Tài sản lưu động tăng ⇒ trừ, nợ phải trả tăng ⇒ cộng; cổ tức, lãi được nhận thuộc hoạt động đầu tư nên loại khỏi HĐKD.");
    S.raw(`${T("Mã 20")} = ${S.f(m08)} − (${S.f(v.dAr)}) − (${S.f(v.dInv)}) + (${S.f(v.dAp)}) − (${S.f(v.dPre)}) − ${S.f(v.intPaid)} − ${S.f(v.taxPaid)} = ${S.f(m20)}`);
    return [R("Lợi nhuận từ HĐKD trước thay đổi vốn lưu động (mã 08)", m08, 2), R("Lưu chuyển tiền thuần từ HĐKD (mã 20)", m20, 2)];
  },
}, {
  id: "fsa-goodwill", tab: "fsa", title: "Lợi thế thương mại khi hợp nhất & phân bổ", kw: "loi the thuong mai hop nhat kinh doanh gia phi gia tri hop ly tai san thuan phan bo vas 11",
  fields: [FP.num("cost", "Giá phí hợp nhất / khoản đầu tư", 600), FP.rate("own", "Tỷ lệ sở hữu", 100), FP.num("fair", "Tài sản thuần theo giá trị hợp lý (TS − nợ phải trả)", 560),
    FP.num("life", "Thời gian phân bổ (năm, tối đa 10)", 10), FP.num("used", "Số năm đã phân bổ", 0)],
  expect: [[0, 40, 1e-9], [1, 4, 1e-9]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.life > 0 && v.life <= 10 && v.used >= 0 && v.used <= v.life)) S.fail("Thời gian phân bổ phải từ trên 0 đến 10 năm và số năm đã phân bổ không vượt quá thời gian phân bổ.");
    const gw = v.cost - v.own * v.fair;
    S.raw(`${T("LTTM")} = ${S.f(v.cost)} − ${S.p(v.own)} × ${S.f(v.fair)} = ${S.f(gw)}`);
    if (gw < 0) { S.step("LTTM âm (giá phí thấp hơn phần sở hữu trong tài sản thuần) ⇒ ghi nhận ngay vào thu nhập khác trong kỳ."); return [R("Lợi thế thương mại", gw, 2)]; }
    const yearly = gw / v.life;
    S.raw(`${T("Phân bổ mỗi năm")} = ${S.f(gw)} / ${S.f(v.life)} = ${S.f(yearly)};  ${T("Giá trị còn lại")} = ${S.f(gw)} − ${S.f(yearly)} × ${S.f(v.used)} = ${S.f(gw - yearly * v.used)}`);
    return [R("Lợi thế thương mại", gw, 2), R("Phân bổ mỗi năm", yearly, 2), R("Giá trị còn lại", gw - yearly * v.used, 2)];
  },
}, {
  id: "fsa-chain-substitution", tab: "fsa", title: "Phương pháp thay thế liên hoàn (chỉ tiêu = tích các nhân tố)", kw: "thay the lien hoan phuong phap loai tru anh huong nhan to phan tich bien dong",
  fields: [FP.list("base", "Các nhân tố kỳ gốc (theo thứ tự thay thế)", [1000, 0.54, 120]), FP.list("cur", "Các nhân tố kỳ phân tích (cùng thứ tự)", [1200, 0.52, 125])],
  expect: [[0, 12960, 1e-6], [1, -2880, 1e-6], [2, 3120, 1e-6], [3, 13200, 1e-6]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    const n = v.base.length;
    if (n < 2 || n > 5 || v.cur.length !== n) S.fail("Cần 2–5 nhân tố, kỳ gốc và kỳ phân tích có cùng số nhân tố.");
    const prod = xs => xs.reduce((a, b) => a * b, 1), out = [];
    let prev = prod(v.base);
    S.raw(`Y0 = ${v.base.map(x => S.f(x)).join(" × ")} = ${S.f(prev)}`);
    for (let i = 0; i < n; i++) {
      const mix = v.cur.slice(0, i + 1).concat(v.base.slice(i + 1)), y = prod(mix);
      S.raw(`${T("Thay nhân tố {i}", { i: i + 1 })}: ${mix.map(x => S.f(x)).join(" × ")} = ${S.f(y)} ⇒ Δ = ${S.f(y - prev)}`);
      out.push(R(FSA_EFFECTS[i], y - prev, 4)); prev = y;
    }
    S.raw(`ΔY = ${S.f(prev)} − ${S.f(prod(v.base))} = ${S.f(prev - prod(v.base))}`);
    return [...out, R("Tổng biến động", prev - prod(v.base), 4)];
  },
}, {
  id: "fsa-prat-growth", tab: "fsa", title: "Tăng trưởng bền vững g = P × R × A × T — tìm nhân tố còn thiếu", kw: "tang truong ben vung prat he so lai rong ty le giu lai vong quay tai san don bay tim nguoc",
  fields: [FP.sel("find", "Cần tìm", "A", [["g", "g — tăng trưởng bền vững"], ["P", "P — LNST / doanh thu"], ["R", "R — tỷ lệ lợi nhuận giữ lại"], ["A", "A — vòng quay tổng tài sản"], ["T", "T — Tổng tài sản / VCSH"]]),
    FP.rate("P", "P — LNST / doanh thu", 5), FP.rate("R", "R — tỷ lệ lợi nhuận giữ lại (1 − tỷ lệ cổ tức)", 40), FP.num("A", "A — vòng quay tổng tài sản", 4),
    FP.num("T", "T — Tổng tài sản / VCSH", 1.2), FP.rate("g", "g — tăng trưởng bền vững", 9.6)],
  expect: [[0, 4, 1e-9], [1, 0.24, 1e-9]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    const k = { ...v }, others = ["P", "R", "A", "T"].filter(x => x !== v.find);
    if (v.find !== "g") {
      const den = others.reduce((a, x) => a * k[x], 1);
      if (!(den > 0)) S.fail("Các nhân tố đã biết phải lớn hơn 0.");
      k[v.find] = v.g / den;
      if ((v.find === "P" || v.find === "R") && !(k[v.find] <= 1)) S.fail("{x} tìm được vượt 100% ⇒ số liệu không nhất quán.", { x: v.find });
      S.raw(`${v.find} = g / (${others.join(" × ")}) = ${S.p(v.g)} / ${S.f(den)} = ${S.f(k[v.find])}`);
    } else {
      k.g = v.P * v.R * v.A * v.T;
      S.raw(`g = ${S.p(v.P)} × ${S.p(v.R)} × ${S.f(v.A)} × ${S.f(v.T)} = ${S.p(k.g)}`);
    }
    const roe = k.P * k.A * k.T;
    S.raw(`ROE = P × A × T = ${S.p(roe)};  g = ROE × R = ${S.p(roe * k.R)}`);
    const label = FSA_PRAT[v.find];
    return [v.find === "A" || v.find === "T" ? R(label, k[v.find], 4) : RP(label, k[v.find]), RP("ROE", roe)];
  },
}, {
  id: "fsa-afn", tab: "fsa", title: "Nhu cầu vốn bổ sung từ bên ngoài (AFN) theo % doanh thu", kw: "du bao nhu cau von bo sung afn efn phan tram doanh thu no chu ky loi nhuan giu lai cong suat",
  fields: [FP.num("s0", "Doanh thu năm gốc", 20000), FP.rate("gs", "Tốc độ tăng doanh thu", 20), FP.num("ca", "Tài sản lưu động năm gốc", 8000), FP.num("fa", "Tài sản cố định năm gốc", 6000),
    FP.sel("cap", "Công suất TSCĐ", "spare", [["spare", "Còn công suất — TSCĐ không tăng"], ["full", "Hết công suất — TSCĐ tăng theo doanh thu"]]),
    FP.num("cl", "Nợ phải trả có tính chu kỳ (phải trả người bán, phải trả khác…)", 3000), FP.rate("npm", "Biên LNST / doanh thu", 5), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 40)],
  expect: [[0, 280, 1e-6], [1, 4000, 1e-9]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.s0 > 0)) S.fail("Doanh thu năm gốc phải lớn hơn 0.");
    const ds = v.s0 * v.gs, s1 = v.s0 + ds, assets = v.ca + (v.cap === "full" ? v.fa : 0);
    const needA = assets / v.s0 * ds, spont = v.cl / v.s0 * ds, re = s1 * v.npm * (1 - v.pay), afn = needA - spont - re;
    S.raw(`Δ${T("DT")} = ${S.f(v.s0)} × ${S.p(v.gs)} = ${S.f(ds)};  ${T("TS tăng")} = ${S.f(assets)} / ${S.f(v.s0)} × ${S.f(ds)} = ${S.f(needA)}`);
    S.raw(`${T("Nợ chu kỳ tăng")} = ${S.f(v.cl)} / ${S.f(v.s0)} × ${S.f(ds)} = ${S.f(spont)};  ${T("LN giữ lại")} = ${S.f(s1)} × ${S.p(v.npm)} × (1 − ${S.p(v.pay)}) = ${S.f(re)}`);
    S.step(afn > 0 ? "AFN > 0 ⇒ cần huy động thêm vốn bên ngoài." : "AFN ≤ 0 ⇒ thừa vốn, không cần huy động bên ngoài.");
    return [R("Nhu cầu vốn bên ngoài (AFN)", afn, 2), R("Doanh thu tăng thêm", ds, 2), R("Tài sản cần tăng", needA, 2), R("Lợi nhuận giữ lại", re, 2)];
  },
}, {
  id: "fsa-financing-feedback", tab: "fsa", title: "Tác động của vay bổ sung: lãi vay, thuế TNDN, LNST, lợi nhuận giữ lại", kw: "tai tro bo sung vay lai vay giam thue thu nhap la chan thue vong lap du bao",
  fields: [FP.num("gap", "Số vốn còn thiếu", 20000), FP.rate("share", "Tỷ lệ tài trợ bằng vay", 50), FP.rate("i", "Lãi suất vay / năm", 10),
    FP.rate("t", "Thuế suất TNDN", 25), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 0)],
  expect: [[0, 1000, 1e-9], [1, 250, 1e-9], [2, 750, 1e-9]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    const loan = v.gap * v.share, interest = loan * v.i, tax = interest * v.t, ni = interest - tax;
    S.raw(`${T("Vay")} = ${S.f(v.gap)} × ${S.p(v.share)} = ${S.f(loan)};  ${T("Lãi vay tăng")} = ${S.f(loan)} × ${S.p(v.i)} = ${S.f(interest)}`);
    S.raw(`${T("Thuế giảm")} = ${S.f(interest)} × ${S.p(v.t)} = ${S.f(tax)};  ${T("LNST giảm")} = ${S.f(interest)} − ${S.f(tax)} = ${S.f(ni)};  ${T("LN giữ lại giảm")} = ${S.f(ni)} × (1 − ${S.p(v.pay)}) = ${S.f(ni * (1 - v.pay))}`);
    return [R("Lãi vay tăng thêm", interest, 2), R("Thuế TNDN giảm", tax, 2), R("LNST giảm", ni, 2), R("Lợi nhuận giữ lại giảm", ni * (1 - v.pay), 2)];
  },
});
