// Securities-law exercises (subject PL-CK-TTCK): CTCK charter capital & licensed staff, public fund limits, capital adequacy status, churning.
const LAW_YN = [["1", "Có"], ["0", "Không"]];
const LAW_OPS = [["mg", "Môi giới", 25], ["td", "Tự doanh", 50], ["bl", "Bảo lãnh phát hành", 165], ["tv", "Tư vấn đầu tư", 10]];

Calc.add({
  id: "law-ctck-capital-staff", tab: "law", title: "Vốn điều lệ tối thiểu & số nhân viên có CCHN của công ty chứng khoán",
  kw: "von dieu le toi thieu cong ty chung khoan nghiep vu moi gioi tu doanh bao lanh tu van bo sung nhan vien chung chi hanh nghe",
  fields: [FP.sel("mkt", "Thị trường", "base", [["base", "Chứng khoán cơ sở"], ["dv", "Chứng khoán phái sinh"]]),
    ...LAW_OPS.map(([k, label]) => FP.sel(k, label, "1", LAW_YN)), FP.num("cur", "Vốn điều lệ hiện có (tỷ đồng)", 30)],
  expect: [[0, 250, 1e-9], [1, 220, 1e-9], [2, 12, 1e-9]], src: "PL-CK-TTCK",
  solve(v, S) {
    const ops = LAW_OPS.filter(([k]) => v[k] === "1");
    if (!ops.length) S.fail("Chọn ít nhất 1 nghiệp vụ.");
    if (v.mkt === "dv") {
      if (v.bl === "1") S.fail("Chứng khoán phái sinh không có nghiệp vụ bảo lãnh phát hành.");
      S.step("NĐ 158/2020: mỗi nghiệp vụ kinh doanh chứng khoán phái sinh cần tối thiểu 05 nhân viên có CCHN chứng khoán và chứng chỉ chuyên môn về chứng khoán phái sinh.");
      S.step("Vốn riêng từng nghiệp vụ phái sinh: môi giới 800 tỷ, tự doanh 600 tỷ, tư vấn đầu tư 250 tỷ đồng.");
      S.raw(`${ops.length} × 5 = ${S.f(ops.length * 5, 0)}`);
      return [R("Số nhân viên có CCHN tối thiểu", ops.length * 5, 0)];
    }
    const need = ops.reduce((a, [, , c]) => a + c, 0);
    S.step("NĐ 155/2020: vốn điều lệ tối thiểu = tổng mức vốn của các nghiệp vụ đề nghị cấp phép (môi giới 25 tỷ, tự doanh 50 tỷ, bảo lãnh phát hành 165 tỷ, tư vấn đầu tư 10 tỷ).");
    S.raw(`${ops.map(([, , c]) => S.f(c, 0)).join(" + ")} = ${S.f(need, 0)}`);
    S.step("Mỗi nghiệp vụ kinh doanh chứng khoán cần tối thiểu 03 nhân viên có chứng chỉ hành nghề phù hợp.");
    S.raw(`${ops.length} × 3 = ${S.f(ops.length * 3, 0)}`);
    return [R("Vốn điều lệ tối thiểu (tỷ đồng)", need, 0), R("Vốn phải bổ sung (tỷ đồng)", Math.max(0, need - v.cur), 0), R("Số nhân viên có CCHN tối thiểu", ops.length * 3, 0)];
  },
}, {
  id: "law-fund-limits", tab: "law", title: "Hạn mức đầu tư của quỹ đại chúng",
  kw: "han muc dau tu quy dai chung 20% 30% 40% 10% to chuc phat hanh nhom cong ty bat dong san khoan dau tu lon",
  fields: [FP.num("ta", "Tổng giá trị tài sản của quỹ (tỷ đồng)", 800)],
  expect: [[0, 160, 1e-9], [1, 240, 1e-9], [2, 320, 1e-9], [3, 80, 1e-9]], src: "PL-CK-TTCK",
  solve(v, S) {
    if (!(v.ta > 0)) S.fail("Tổng giá trị tài sản phải lớn hơn 0.");
    S.step("Luật CK 2019: quỹ đại chúng không đầu tư quá 20% tổng tài sản vào chứng khoán đang lưu hành của 01 tổ chức phát hành (trừ trái phiếu Chính phủ), quá 30% vào các công ty trong cùng nhóm có quan hệ sở hữu, quá 10% tổng tài sản quỹ đóng vào bất động sản; tổng các khoản đầu tư lớn không quá 40%.");
    S.raw(`20% × ${S.f(v.ta)} = ${S.f(0.2 * v.ta)};  30% × ${S.f(v.ta)} = ${S.f(0.3 * v.ta)};  40% × ${S.f(v.ta)} = ${S.f(0.4 * v.ta)};  10% × ${S.f(v.ta)} = ${S.f(0.1 * v.ta)}`);
    return [R("Tối đa vào 01 tổ chức phát hành (20%)", 0.2 * v.ta), R("Tối đa vào nhóm công ty có quan hệ sở hữu (30%)", 0.3 * v.ta),
      R("Tối đa tổng các khoản đầu tư lớn (40%)", 0.4 * v.ta), R("Tối đa quỹ đóng đầu tư bất động sản (10%)", 0.1 * v.ta)];
  },
}, {
  id: "law-capital-adequacy", tab: "law", title: "Tỷ lệ vốn khả dụng: tình trạng, tần suất báo cáo & điều kiện nghiệp vụ",
  kw: "ty le von kha dung canh bao kiem soat dac biet bao cao hang ngay hang tuan 180% 260% phai sinh bu tru",
  fields: [FP.rate("car", "Tỷ lệ vốn khả dụng", 130)],
  expect: [[2, -0.5, 1e-9]], src: "PL-CK-TTCK",
  solve(v, S) {
    if (!(v.car >= 0)) S.fail("Tỷ lệ vốn khả dụng không được âm.");
    const st = v.car < 1.2 ? ["Kiểm soát đặc biệt", "Hằng ngày"] : v.car < 1.5 ? ["Kiểm soát", "Hằng tuần"] : v.car < 1.8 ? ["Cảnh báo", "02 lần/tháng"] : ["Bình thường", "Định kỳ"];
    S.step("TT 91/2020: dưới 120% — kiểm soát đặc biệt, báo cáo hằng ngày; 120% đến dưới 150% — kiểm soát, hằng tuần; 150% đến dưới 180% — cảnh báo, 02 lần/tháng; từ 180% — đạt mức an toàn tối thiểu.");
    S.step("NĐ 158/2020: thành viên bù trừ chứng khoán phái sinh cần tỷ lệ vốn khả dụng ≥ 260% liên tục 12 tháng (NĐ 306/2025 đã bỏ mốc 220% khi kinh doanh chứng khoán phái sinh).");
    S.raw(`${S.p(v.car)} − 180% = ${S.p(v.car - 1.8)}`);
    return [RT("Tình trạng", T(st[0])), RT("Tần suất báo cáo UBCKNN", T(st[1])), RP("Chênh lệch so với mức 180%", v.car - 1.8),
      RT("Thành viên bù trừ phái sinh (≥ 260%)", T(v.car >= 2.6 ? "Đủ" : "Chưa đủ"))];
  },
}, {
  id: "law-churning", tab: "law", title: "Tỷ lệ xoay vòng (churning) tài khoản khách hàng theo năm",
  kw: "xoay vong qua muc churning gia tri giao dich von dau tu binh quan tai khoan moi gioi",
  fields: [FP.list("cap", "Vốn đầu tư đầu mỗi tháng (thêm số cuối kỳ)", "50 55 40 31 39", "n + 1 số: đầu tháng 1 … đầu tháng sau tháng cuối"),
    FP.list("trd", "Giá trị giao dịch từng tháng", "14 18 17 19")],
  expect: [[0, 1.66734, 1e-5], [1, 5.002, 0.001]], src: "PL-CK-TTCK",
  solve(v, S) {
    const n = v.trd.length;
    if (v.cap.length !== n + 1) S.fail("Cần đúng (số tháng + 1) giá trị vốn đầu tư.");
    if (v.cap.some(x => !(x > 0))) S.fail("Vốn đầu tư phải lớn hơn 0.");
    const per = v.trd.map((t, i) => t / ((v.cap[i] + v.cap[i + 1]) / 2)), sum = per.reduce((a, b) => a + b, 0);
    S.step("Tỷ lệ tháng = giá trị giao dịch tháng / vốn bình quân (đầu tháng + đầu tháng sau) / 2; cộng các tháng rồi quy năm × 12 / số tháng.");
    S.raw(v.trd.map((t, i) => `${S.f(t)} / ${S.f((v.cap[i] + v.cap[i + 1]) / 2)}`).join(" + ") + ` = ${S.f(sum, 4)}`);
    S.raw(`${S.f(sum, 4)} × 12 / ${n} = ${S.f(sum * 12 / n, 4)}`);
    return [R("Tỷ lệ xoay vòng trong kỳ", sum, 4), R("Tỷ lệ xoay vòng theo năm", sum * 12 / n, 4)];
  },
});
