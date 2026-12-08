// Underwriting (TVTC-BLPHCK): firm-commitment profit/loss, commitment-type outcome (all-or-none, min–max, standby, best efforts), syndicate spread split.
Calc.add({
  id: "adv-firm-commitment", tab: "advise", title: "Bảo lãnh cam kết chắc chắn: tiền tổ chức phát hành nhận & lãi/lỗ tổ chức BLPH", kw: "bao lanh cam ket chac chan firm commitment chenh lech gia lai lo to chuc blph",
  fields: [FP.num("n", "Số CP tổ chức BLPH cam kết mua", 2000000), FP.num("pu", "Giá tổ chức BLPH mua của tổ chức phát hành", 9600), FP.num("po", "Giá chào bán ra công chúng", 10000),
    FP.num("sold", "Số CP bán được với giá chào bán", 1700000), FP.num("p2", "Giá bán số CP còn lại", 8800)],
  expect: [[0, 19.2e9, 1e-3], [1, 440e6, 1e-3]], src: ["TVTC-BLPHCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.sold >= 0 && v.sold <= v.n)) S.fail("Số CP bán được phải từ 0 đến số CP cam kết mua.");
    const rest = v.n - v.sold, pl = v.sold * (v.po - v.pu) + rest * (v.p2 - v.pu);
    S.raw(`${T("Tổ chức phát hành nhận")} = ${S.f(v.n)} × ${S.f(v.pu)} = ${S.f(v.n * v.pu)}`);
    S.step("Lãi/Lỗ = Số CP × (Giá bán ra − Giá mua vào), tính riêng từng phần bán ở mỗi mức giá.");
    S.raw(`${S.f(v.sold)} × (${S.f(v.po)} − ${S.f(v.pu)}) + ${S.f(rest)} × (${S.f(v.p2)} − ${S.f(v.pu)}) = ${S.f(pl)}`);
    return [R("Tiền tổ chức phát hành nhận", v.n * v.pu, 0), R("Lãi (+) / lỗ (−) của tổ chức BLPH", pl, 0), R("Chênh lệch bảo lãnh dự kiến", v.n * (v.po - v.pu), 0)];
  },
}, {
  id: "adv-commitment-outcome", tab: "advise", title: "Kết quả đợt phát hành theo hình thức bảo lãnh", kw: "tat ca hoac khong all or none toi thieu toi da min max du phong standby co gang toi da best efforts",
  fields: [FP.sel("kind", "Hình thức bảo lãnh", "minmax", [["minmax", "Tối thiểu – tối đa (cam kết chắc chắn lượng sàn)"], ["minmax-cancel", "Tối thiểu – tối đa (dưới sàn thì hủy cả đợt)"], ["allnone", "Tất cả hoặc không"],
    ["standby", "Dự phòng (mua phần quyền mua không thực hiện)"], ["best", "Cố gắng tối đa"]]),
    FP.num("n", "Số CP chào bán (lượng trần / số CP phát hành thêm)", 5000000), FP.num("floor", "Lượng sàn (tối thiểu – tối đa)", 2000000),
    FP.num("sold", "Số CP nhà đầu tư / cổ đông đăng ký mua", 1600000), FP.num("p", "Giá chào bán", 30000), FP.rate("fee", "Phí bảo lãnh (% giá trị phát hành thành công)", 1.5)],
  expect: [[0, 400000, 1e-9], [1, 2000000, 1e-9]], src: ["TVTC-BLPHCK", "CBTTCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.sold >= 0 && v.sold <= v.n && (!v.kind.startsWith("minmax") || (v.floor >= 0 && v.floor <= v.n)))) S.fail("Số CP đăng ký mua và lượng sàn phải từ 0 đến số CP chào bán.");
    let buy = 0, issued = v.sold;
    if (v.kind === "minmax") { buy = Math.max(0, v.floor - v.sold); issued = v.sold + buy; S.step("Tổ chức BLPH cam kết chắc chắn lượng sàn và cố gắng tối đa đến lượng trần ⇒ mua phần còn thiếu so với lượng sàn."); }
    else if (v.kind === "minmax-cancel") { if (v.sold < v.floor) issued = 0; S.step("Tổ chức BLPH cố gắng tối đa, không cam kết mua; bán được dưới lượng sàn thì hủy cả đợt và hoàn tiền cho nhà đầu tư."); }
    else if (v.kind === "standby") { buy = v.n - v.sold; issued = v.n; S.step("Tổ chức BLPH mua toàn bộ số CP ứng với quyền mua cổ đông hiện hữu không thực hiện."); }
    else if (v.kind === "allnone") { if (v.sold < v.n) issued = 0; S.step("Phải bán hết toàn bộ số CP, nếu không đợt phát hành bị hủy và hoàn tiền cho nhà đầu tư."); }
    else S.step("Tổ chức BLPH chỉ làm đại lý, không mua phần chưa bán được; số CP còn lại trả về tổ chức phát hành.");
    S.raw(`${T("Tổ chức BLPH mua")} = ${S.f(buy)};  ${T("Số CP phát hành thành công")} = ${S.f(issued)}`);
    const gross = issued * v.p, fee = gross * v.fee;
    S.raw(`${T("Tổ chức phát hành nhận")} = ${S.f(issued)} × ${S.f(v.p)} − ${S.p(v.fee)} × ${S.f(gross)} = ${S.f(gross - fee)}`);
    return [R("Số CP tổ chức BLPH phải mua", buy, 0), R("Số CP phát hành thành công", issued, 0),
      R("Tiền tổ chức phát hành nhận (sau phí bảo lãnh)", gross - fee, 0), RT("Kết luận", T(issued ? "Đợt phát hành có hiệu lực" : "Đợt phát hành bị hủy"))];
  },
}, {
  id: "adv-syndicate-spread", tab: "advise", title: "Phân chia chênh lệch bảo lãnh trong tổ hợp BLPH", kw: "to hop bao lanh phat hanh chenh lech phi quan ly phi bao lanh phi ban thanh vien to chuc blph chinh",
  fields: [FP.sel("role", "Vai trò", "lead", [["lead", "Tổ chức BLPH chính (hưởng phí quản lý toàn đợt)"], ["member", "Thành viên tổ hợp"]]),
    FP.num("n", "Tổng số CP của đợt bảo lãnh", 10000000), FP.num("mgmt", "Phí quản lý (đồng/CP)", 200), FP.num("uw", "Phí bảo lãnh (đồng/CP cam kết)", 300),
    FP.num("sell", "Phí bán (đồng/CP tự bán)", 500), FP.num("own", "Số CP cam kết bảo lãnh", 4000000), FP.num("sold", "Số CP tự bán được", 3000000)],
  expect: [[0, 2e9, 1e-3], [3, 4.7e9, 1e-3]], src: ["TVTC-BLPHCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.mgmt >= 0 && v.uw >= 0 && v.sell >= 0 && v.own >= 0 && v.own <= v.n && v.sold >= 0 && v.sold <= v.n))
      S.fail("Các khoản phí không âm; số CP cam kết và số CP tự bán từ 0 đến tổng số CP của đợt.");
    const m = v.role === "lead" ? v.n * v.mgmt : 0, u = v.own * v.uw, s = v.sold * v.sell;
    S.raw(`${T("Chênh lệch bảo lãnh")} = ${S.f(v.mgmt)} + ${S.f(v.uw)} + ${S.f(v.sell)} = ${S.f(v.mgmt + v.uw + v.sell)} ${T("đồng/CP")}`);
    S.raw(`${v.role === "lead" ? `${S.f(v.n)} × ${S.f(v.mgmt)} + ` : ""}${S.f(v.own)} × ${S.f(v.uw)} + ${S.f(v.sold)} × ${S.f(v.sell)} = ${S.f(m + u + s)}`);
    return [R("Phí quản lý", m, 0), R("Phí bảo lãnh", u, 0), R("Phí bán", s, 0), R("Tổng thu nhập", m + u + s, 0)];
  },
});
