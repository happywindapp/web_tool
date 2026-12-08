// Financial-statement ratios (PT-BC-TC-DN): reverse liquidity, leverage identities, weighted EPS, profitability & coverage, turnover, 5-factor Dupont.
// fsaAvg: one value as is, or [opening, closing] ⇒ average (textbook ratios use averages).
const fsaAvg = (xs, S, f) => xs.length === 1 ? xs[0] : xs.length === 2 ? (xs[0] + xs[1]) / 2 : S.fail("{f}: nhập 1 số hoặc 2 số (đầu kỳ, cuối kỳ).", { f: T(f) });
Calc.add({
  id: "fsa-reverse-liquidity", tab: "fsa", title: "Tính ngược từ hệ số thanh toán: nợ ngắn hạn, HTK, doanh thu, kỳ thu tiền", kw: "thanh toan nhanh hien hanh vong quay hang ton kho ky thu tien binh quan hieu suat su dung tai san ngan han dai han tinh nguoc",
  fields: [FP.num("quick", "Hệ số thanh toán nhanh", 1.4), FP.num("cur", "Hệ số thanh toán hiện hành", 3), FP.num("it", "Vòng quay HTK (doanh thu thuần / HTK)", 6),
    FP.num("ca", "Tài sản ngắn hạn", 810), FP.num("cash", "Tiền, tương đương tiền & đầu tư tài chính ngắn hạn", 200), FP.num("ta", "Tổng tài sản", 3000), FP.num("days", "Số ngày trong năm", 360)],
  expect: [[0, 270, 1e-9], [1, 432, 1e-9], [2, 2592, 1e-9], [3, 178, 1e-9], [4, 24.72222, 0.00001], [5, 60, 1e-9], [7, 1.18356, 0.00001]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.cur > 0 && v.it > 0 && v.ta > v.ca)) S.fail("Hệ số hiện hành, vòng quay HTK phải lớn hơn 0 và tổng tài sản lớn hơn tài sản ngắn hạn.");
    if (!(v.quick >= 0 && v.quick < v.cur)) S.fail("Hệ số thanh toán nhanh phải từ 0 và nhỏ hơn hệ số hiện hành.");
    const cl = v.ca / v.cur, inv = v.ca - v.quick * cl, sales = v.it * inv, ar = v.ca - v.cash - inv, fa = v.ta - v.ca;
    if (ar < 0) S.fail("Tiền & đầu tư ngắn hạn cộng HTK vượt tài sản ngắn hạn ⇒ phải thu âm, kiểm tra lại số liệu.");
    S.raw(`${T("Nợ ngắn hạn")} = ${S.f(v.ca)} / ${S.f(v.cur)} = ${S.f(cl)}`);
    S.raw(`${T("HTK")} = ${S.f(v.ca)} − ${S.f(v.quick)} × ${S.f(cl)} = ${S.f(inv)}`);
    S.raw(`${T("Doanh thu thuần")} = ${S.f(v.it)} × ${S.f(inv)} = ${S.f(sales)}`);
    S.raw(`${T("Phải thu")} = ${S.f(v.ca)} − ${S.f(v.cash)} − ${S.f(inv)} = ${S.f(ar)};  ${T("Kỳ thu tiền")} = ${S.f(v.days)} × ${S.f(ar)} / ${S.f(sales)} = ${S.f(v.days * ar / sales)}`);
    S.raw(`${T("Số ngày tồn kho")} = ${S.f(v.days)} / ${S.f(v.it)} = ${S.f(v.days / v.it)};  ${T("Hiệu suất TSNH")} = ${S.f(sales)} / ${S.f(v.ca)} = ${S.f(sales / v.ca)};  ${T("Hiệu suất TSDH")} = ${S.f(sales)} / ${S.f(fa)} = ${S.f(sales / fa)}`);
    return [R("Nợ ngắn hạn", cl, 2), R("Hàng tồn kho", inv, 2), R("Doanh thu thuần", sales, 2), R("Các khoản phải thu", ar, 2),
      R("Kỳ thu tiền bình quân (ngày)", v.days * ar / sales, 2), R("Số ngày tồn kho bình quân", v.days / v.it, 2),
      R("Hiệu suất sử dụng tài sản ngắn hạn", sales / v.ca, 4), R("Hiệu suất sử dụng tài sản dài hạn", sales / fa, 4)];
  },
}, {
  id: "fsa-leverage-identity", tab: "fsa", title: "Đòn bẩy: Nợ/TS ↔ Nợ/VCSH ↔ TS/VCSH và ROA → ROE, ROS", kw: "ty so no tren tong tai san von chu so huu don bay tai chinh roe roa ros hieu suat su dung tong tai san",
  fields: [FP.sel("basis", "Tỷ số đã biết", "da", [["da", "Nợ phải trả / Tổng tài sản"], ["de", "Nợ phải trả / VCSH"], ["em", "Tổng tài sản / VCSH"]]),
    FP.num("x", "Giá trị tỷ số đã biết (lần, vd Nợ/TS 50% nhập 0,5)", 0.5), FP.rate("roa", "ROA", 15), FP.num("tat", "Hiệu suất sử dụng tổng tài sản (vòng)", 2)],
  expect: [[0, 1, 1e-12], [1, 0.5, 1e-12], [2, 2, 1e-12], [3, 0.3, 1e-12], [4, 0.075, 1e-12]], src: ["PT-BC-TC-DN", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.x > 0) || (v.basis === "da" && v.x >= 1) || (v.basis === "em" && v.x <= 1)) S.fail("Tỷ số không hợp lệ: Nợ/TS phải trong (0; 1), TS/VCSH phải lớn hơn 1.");
    if (!(v.tat > 0)) S.fail("Hiệu suất sử dụng tổng tài sản phải lớn hơn 0.");
    const da = v.basis === "da" ? v.x : v.basis === "de" ? v.x / (1 + v.x) : 1 - 1 / v.x;
    const de = da / (1 - da), em = 1 / (1 - da), roe = v.roa * em;
    S.raw(`${T("Nợ/TS")} = ${S.f(da)};  ${T("Nợ/VCSH")} = ${T("Nợ/TS")} / (1 − ${T("Nợ/TS")}) = ${S.f(de)};  ${T("TS/VCSH")} = 1 / (1 − ${T("Nợ/TS")}) = ${S.f(em)}`);
    S.raw(`ROE = ROA × ${T("TS/VCSH")} = ${S.p(v.roa)} × ${S.f(em)} = ${S.p(roe)};  ROS = ROA / ${T("vòng quay TS")} = ${S.p(v.roa)} / ${S.f(v.tat)} = ${S.p(v.roa / v.tat)}`);
    S.step("Hiệu suất sử dụng VCSH = vòng quay TS × TS/VCSH = {x} vòng.", { x: S.f(v.tat * em) });
    return [R("Nợ phải trả / VCSH", de, 4), R("Nợ phải trả / Tổng tài sản", da, 4), R("Tổng tài sản / VCSH", em, 4), RP("ROE", roe), RP("ROS", v.roa / v.tat), R("Hiệu suất sử dụng VCSH", v.tat * em, 4)];
  },
}, {
  id: "fsa-weighted-eps-pe", tab: "fsa", title: "EPS theo số cổ phiếu lưu hành bình quân & P/E", kw: "eps so co phieu luu hanh binh quan gia quyen phat hanh them tang von p/e",
  fields: [FP.num("sh0", "Số cổ phiếu đầu năm (triệu cp)", 100), FP.num("bonus", "Cổ phiếu thưởng / trả cổ tức bằng cổ phiếu (triệu cp, tính từ đầu năm)", 0), FP.num("add", "Số cổ phiếu phát hành thêm có thu tiền (triệu cp, âm nếu mua cổ phiếu quỹ)", 100),
    FP.num("months", "Số tháng cổ phiếu mới lưu hành trong năm", 9), FP.num("ni", "Lợi nhuận sau thuế (tỷ đồng)", 160), FP.num("prefd", "Cổ tức ưu đãi (tỷ đồng)", 0), FP.num("p", "Giá cổ phiếu hiện tại (đồng)", 25000)],
  expect: [[0, 175, 1e-9], [1, 914.2857, 0.0001], [2, 27.34375, 1e-6]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.months >= 0 && v.months <= 12)) S.fail("Số tháng lưu hành phải từ 0 đến 12.");
    const w = v.sh0 + v.bonus + v.add * v.months / 12;
    if (!(w > 0)) S.fail("Số cổ phiếu lưu hành bình quân phải lớn hơn 0.");
    const eps = (v.ni - v.prefd) * 1e9 / (w * 1e6);
    S.step("Cổ phiếu thưởng / cổ tức bằng cổ phiếu không thu tiền ⇒ tính như lưu hành từ đầu năm (VAS 30).");
    S.raw(`${T("CP bình quân")} = ${S.f(v.sh0)} + ${S.f(v.bonus)} + ${S.f(v.add)} × ${S.f(v.months)}/12 = ${S.f(w)} ${T("triệu")}`);
    S.raw(`EPS = (${S.f(v.ni)} − ${S.f(v.prefd)}) ${T("tỷ")} / ${S.f(w)} ${T("triệu")} = ${S.f(eps, 2)}`);
    if (eps > 0) S.raw(`P/E = ${S.f(v.p)} / ${S.f(eps, 2)} = ${S.f(v.p / eps)}`);
    return [R("Số cổ phiếu lưu hành bình quân (triệu)", w, 4), R("EPS", eps, 2, "đ"), eps > 0 ? R("P/E", v.p / eps, 4) : RT("P/E", T("Không xác định (EPS ≤ 0)"))];
  },
}, {
  id: "fsa-adjusted-eps-book-value", tab: "fsa", title: "EPS & thư giá điều chỉnh khi tách, thưởng, quyền mua (HOSE/SMES)", kw: "eps dieu chinh thu gia gia tri so sach gdkhq tach co phieu co tuc co phieu thuong quyen mua smes hose 4 quy gan nhat",
  fields: [FP.num("eps", "EPS 4 quý gần nhất (đồng)", 5000), FP.num("p", "Giá đóng cửa trước ngày GDKHQ (đồng)", 30000),
    FP.num("s", "Tỷ lệ tách / cổ tức CP / thưởng (CP mới / CP cũ)", 0, { hint: "tách 1:3 = 2; cổ tức CP 20% = 0,2" }), FP.num("r", "Tỷ lệ quyền mua (CP mới / CP cũ)", 0.5, { hint: "2:1 (sở hữu 2 được mua 1) = 0,5" }),
    FP.num("pr", "Giá phát hành quyền mua (đồng)", 15000), FP.num("eq", "Vốn chủ sở hữu cuối kỳ (tỷ đồng, tuỳ chọn)", 400, { opt: true }), FP.num("pref", "Cổ phiếu ưu đãi (tỷ đồng)", 0),
    FP.num("sh", "Số CP đang lưu hành cuối kỳ (triệu cp)", 20, { opt: true })],
  expect: [[2, 4166.6667, 0.0001], [4, 18333.3333, 0.0001]], src: ["PT-BC-TC-DN", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.p > 0 && v.s >= 0 && v.r >= 0 && v.pr >= 0)) S.fail("Giá phải lớn hơn 0; tỷ lệ và giá phát hành không âm.");
    if (v.r > 0 && v.pr >= v.p) S.fail("Quyền mua có giá ≥ thị giá không điều chỉnh EPS/thư giá (nhập tỷ lệ quyền mua = 0).");
    const n = 1 + v.s + v.r, adj = (v.p + v.pr * v.r) / n, k = adj / v.p;
    S.step("Theo HOSE (SMES áp dụng): EPS điều chỉnh khi tách/gộp, cổ tức bằng cổ phiếu, cổ phiếu thưởng, quyền mua giá thấp hơn thị giá — cùng tỷ lệ với giá tham chiếu ngày GDKHQ. Phát hành riêng lẻ chưa điều chỉnh đến quý sau; cổ tức tiền không điều chỉnh EPS.");
    S.raw(`P_adj = (${S.f(v.p)} + ${S.f(v.pr)} × ${S.f(v.r)}) / (1 + ${S.f(v.s)} + ${S.f(v.r)}) = ${S.f(adj, 2)};  k = P_adj / P = ${S.f(k, 6)}`);
    S.raw(`EPS' = ${S.f(v.eps)} × ${S.f(k, 6)} = ${S.f(v.eps * k, 2)}`);
    const out = [R("Giá tham chiếu điều chỉnh", adj, 2, "đ"), R("Hệ số điều chỉnh", k, 6), R("EPS điều chỉnh", v.eps * k, 2, "đ")];
    if (Number.isFinite(v.eq)) {
      if (!(v.sh > 0)) S.fail("Số CP đang lưu hành phải lớn hơn 0.");
      if (!(v.pref >= 0 && v.eq > v.pref)) S.fail("Cổ phiếu ưu đãi không âm và nhỏ hơn vốn chủ sở hữu.");
      const cash = v.pr * v.r * v.sh / 1e3, bv0 = (v.eq - v.pref) * 1e3 / v.sh, bv1 = (v.eq - v.pref + cash) * 1e3 / (v.sh * n);
      S.raw(`${T("Tiền quyền mua")} = ${S.f(v.pr)} × ${S.f(v.r)} × ${S.f(v.sh)} ${T("triệu")} = ${S.f(cash, 2)} ${T("tỷ")}`);
      S.raw(`${T("Thư giá")} = (${S.f(v.eq)} − ${S.f(v.pref)} + ${S.f(cash, 2)}) ${T("tỷ")} / (${S.f(v.sh)} × ${S.f(n)}) ${T("triệu")} = ${S.f(bv1, 2)}`);
      S.step("Phát hành không chia cho cổ đông hiện hữu (người lao động, cổ đông chiến lược) chưa điều chỉnh vào thư giá cho đến khi niêm yết.");
      out.push(R("Thư giá trước điều chỉnh", bv0, 2, "đ"), R("Thư giá điều chỉnh", bv1, 2, "đ"));
    }
    return out;
  },
}, {
  id: "fsa-profitability-coverage", tab: "fsa", title: "ROS, ROA, ROE, ROI (EBIT) & khả năng thanh toán lãi vay", kw: "roa roe ros roi bep ebit kha nang thanh toan lai vay loi nhuan truoc thue binh quan",
  fields: [FP.num("ni", "Lợi nhuận sau thuế", 320), FP.rate("t", "Thuế suất TNDN", 20), FP.num("int", "Chi phí lãi vay", 80), FP.num("s", "Doanh thu thuần", 2000),
    FP.list("ta", "Tổng tài sản (1 số, hoặc đầu kỳ + cuối kỳ ⇒ bình quân)", [2400]), FP.list("eq", "Vốn chủ sở hữu (1 số, hoặc đầu kỳ + cuối kỳ ⇒ bình quân)", [1600])],
  expect: [[0, 480, 1e-9], [1, 6, 1e-9], [2, 0.16, 1e-12], [3, 0.133333, 1e-6], [4, 0.2, 1e-12], [5, 0.2, 1e-12], [6, 0.16, 1e-12]], src: ["PT-BC-TC-DN", "PL-CK-TTCK", "MG-DT-CK", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.t < 1 && v.int >= 0 && v.s > 0)) S.fail("Thuế suất phải nhỏ hơn 100%, lãi vay không âm và doanh thu phải lớn hơn 0.");
    const ta = fsaAvg(v.ta, S, "Tổng tài sản"), eq = fsaAvg(v.eq, S, "Vốn chủ sở hữu"), ebt = v.ni / (1 - v.t), ebit = ebt + v.int;
    S.raw(`${T("LNTT")} = ${S.f(v.ni)} / (1 − ${S.p(v.t)}) = ${S.f(ebt)};  EBIT = ${S.f(ebt)} + ${S.f(v.int)} = ${S.f(ebit)}` + (v.int > 0 ? `;  EBIT / ${T("lãi vay")} = ${S.f(ebit / v.int)}` : ""));
    S.raw(`ROS = ${S.f(v.ni)} / ${S.f(v.s)} = ${S.p(v.ni / v.s)};  ROA = ${S.f(v.ni)} / ${S.f(ta)} = ${S.p(v.ni / ta)};  ROE = ${S.f(v.ni)} / ${S.f(eq)} = ${S.p(v.ni / eq)}`);
    S.raw(`ROI = EBIT / ${T("tổng vốn")} = ${S.f(ebit)} / ${S.f(ta)} = ${S.p(ebit / ta)};  ${T("ROA điều chỉnh")} = (${S.f(v.ni)} + ${S.f(v.int)} × (1 − ${S.p(v.t)})) / ${S.f(ta)} = ${S.p((v.ni + v.int * (1 - v.t)) / ta)}`);
    return [R("EBIT", ebit, 2), ...(v.int > 0 ? [R("Khả năng thanh toán lãi vay (lần)", ebit / v.int, 4)] : []), RP("ROS", v.ni / v.s), RP("ROA", v.ni / ta), RP("ROE", v.ni / eq),
      RP("ROI = EBIT / tổng vốn", ebit / ta), RP("ROA điều chỉnh (cộng lãi vay sau thuế)", (v.ni + v.int * (1 - v.t)) / ta)];
  },
}, {
  id: "fsa-activity-turnover", tab: "fsa", title: "Vòng quay tài sản, VCSH, hàng tồn kho, phải thu & số ngày", kw: "hieu suat su dung tong tai san vong quay hang ton kho so ngay ton kho ky thu tien binh quan phai thu chu ky kinh doanh",
  fields: [FP.num("s", "Doanh thu thuần", 2000), FP.num("cogs", "Giá vốn hàng bán", 1500), FP.list("ta", "Tổng tài sản (1 số, hoặc đầu kỳ + cuối kỳ ⇒ bình quân)", [1600]),
    FP.list("ca", "Tài sản ngắn hạn", [600]), FP.list("eq", "Vốn chủ sở hữu", [800]), FP.list("inv", "Hàng tồn kho", [100]),
    { ...FP.list("ar", "Các khoản phải thu (tuỳ chọn)", ""), opt: true }, FP.num("days", "Số ngày trong năm", 360)],
  expect: [[0, 1.25, 1e-12], [1, 2, 1e-12], [2, 2.5, 1e-12], [3, 2.5, 1e-12], [4, 15, 1e-12], [5, 24, 1e-12]], src: ["PT-BC-TC-DN", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const ta = fsaAvg(v.ta, S, "Tổng tài sản"), ca = fsaAvg(v.ca, S, "Tài sản ngắn hạn"), eq = fsaAvg(v.eq, S, "Vốn chủ sở hữu"), inv = fsaAvg(v.inv, S, "Hàng tồn kho"), fa = ta - ca, debt = ta - eq;
    if (!(fa > 0 && debt > 0 && inv > 0)) S.fail("Tổng tài sản phải lớn hơn tài sản ngắn hạn và vốn chủ sở hữu; hàng tồn kho phải lớn hơn 0.");
    S.raw(`${T("Vòng quay TS")} = ${S.f(v.s)} / ${S.f(ta)} = ${S.f(v.s / ta)};  ${T("TSDH")} = ${S.f(v.s)} / ${S.f(fa)} = ${S.f(v.s / fa)};  ${T("VCSH")} = ${S.f(v.s)} / ${S.f(eq)} = ${S.f(v.s / eq)};  ${T("NPT")} = ${S.f(v.s)} / ${S.f(debt)} = ${S.f(v.s / debt)}`);
    S.raw(`${T("Vòng quay HTK")} = ${S.f(v.cogs)} / ${S.f(inv)} = ${S.f(v.cogs / inv)};  ${T("Số ngày tồn kho")} = ${S.f(v.days)} × ${S.f(inv)} / ${S.f(v.cogs)} = ${S.f(v.days * inv / v.cogs)}`);
    const out = [R("Hiệu suất sử dụng tổng tài sản", v.s / ta, 4), R("Hiệu suất sử dụng tài sản dài hạn", v.s / fa, 4), R("Hiệu suất sử dụng VCSH", v.s / eq, 4),
      R("Hiệu suất sử dụng nợ phải trả", v.s / debt, 4), R("Vòng quay hàng tồn kho (giá vốn)", v.cogs / inv, 4), R("Số ngày tồn kho bình quân", v.days * inv / v.cogs, 2)];
    if (v.ar.length) {
      const ar = fsaAvg(v.ar, S, "Các khoản phải thu (tuỳ chọn)"), dso = v.days * ar / v.s;
      S.raw(`${T("Vòng quay phải thu")} = ${S.f(v.s)} / ${S.f(ar)} = ${S.f(v.s / ar)};  ${T("Kỳ thu tiền")} = ${S.f(v.days)} × ${S.f(ar)} / ${S.f(v.s)} = ${S.f(dso)};  ${T("Chu kỳ kinh doanh")} = ${S.f(v.days * inv / v.cogs + dso)}`);
      out.push(R("Vòng quay khoản phải thu", v.s / ar, 4), R("Kỳ thu tiền bình quân (ngày)", dso, 2), R("Chu kỳ kinh doanh (ngày tồn kho + kỳ thu tiền)", v.days * inv / v.cogs + dso, 2));
    }
    return out;
  },
}, {
  id: "fsa-dupont-5", tab: "fsa", title: "Dupont 5 nhân tố: gánh nặng thuế × gánh nặng lãi vay × biên EBIT × vòng quay × đòn bẩy", kw: "dupont 5 nhan to ganh nang thue lai vay bien ebit vong quay tai san don bay roe",
  fields: [FP.num("tb", "LNST / LNTT (gánh nặng thuế)", 0.8), FP.num("ib", "LNTT / EBIT (gánh nặng lãi vay)", 0.75), FP.rate("em", "EBIT / Doanh thu", 16),
    FP.num("tat", "Doanh thu / Tổng tài sản", 1.25), FP.num("lev", "Tổng tài sản / VCSH", 2.4)],
  expect: [[0, 0.288, 1e-12], [1, 0.12, 1e-12]], src: ["PT-BC-TC-DN", "PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const roa = v.tb * v.ib * v.em * v.tat, roe = roa * v.lev;
    S.raw(`ROA = ${S.f(v.tb)} × ${S.f(v.ib)} × ${S.p(v.em)} × ${S.f(v.tat)} = ${S.p(roa)};  ROE = ROA × ${S.f(v.lev)} = ${S.p(roe)}`);
    S.step("Đòn bẩy kép = gánh nặng lãi vay × đòn bẩy tài chính = {x}.", { x: S.f(v.ib * v.lev) });
    return [RP("ROE", roe), RP("ROA", roa), R("Đòn bẩy kép", v.ib * v.lev, 4)];
  },
});
