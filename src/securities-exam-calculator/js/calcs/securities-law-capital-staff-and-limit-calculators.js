// Securities-law exercises (subject PL-CK-TTCK): CTCK charter capital & licensed staff, public fund limits, capital adequacy status & ratio from risk values, operational risk value, debt limit, churning.
const LAW_YN = [["1", "Có"], ["0", "Không"]];
const LAW_OPS = [["mg", "Môi giới", 25], ["td", "Tự doanh", 50], ["bl", "Bảo lãnh phát hành", 165], ["tv", "Tư vấn đầu tư", 10]];

Calc.add({
  id: "law-ctck-capital-staff", tab: "law", title: "Vốn điều lệ tối thiểu & số nhân viên có CCHN của công ty chứng khoán",
  kw: "von dieu le toi thieu cong ty chung khoan nghiep vu moi gioi tu doanh bao lanh tu van bo sung nhan vien chung chi hanh nghe",
  fields: [FP.sel("mkt", "Thị trường", "base", [["base", "Chứng khoán cơ sở"], ["dv", "Chứng khoán phái sinh"]]),
    ...LAW_OPS.map(([k, label]) => FP.sel(k, label, "1", LAW_YN)), FP.num("cur", "Vốn điều lệ hiện có (tỷ đồng)", 30)],
  expect: [[0, 250, 1e-9], [1, 220, 1e-9], [2, 12, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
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
  expect: [[0, 160, 1e-9], [1, 240, 1e-9], [2, 320, 1e-9], [3, 80, 1e-9]], src: ["PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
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
  expect: [[2, -0.5, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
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
  id: "law-car-components", tab: "law", title: "Vốn khả dụng ↔ tỷ lệ vốn khả dụng từ các giá trị rủi ro",
  kw: "von kha dung tong gia tri rui ro thi truong thanh toan hoat dong ty le von kha dung",
  fields: [FP.num("mkt", "Giá trị rủi ro thị trường", 25), FP.num("cred", "Giá trị rủi ro thanh toán", 95), FP.num("op", "Giá trị rủi ro hoạt động", 70),
    FP.rate("car", "Tỷ lệ vốn khả dụng", 210), FP.num("cap", "Vốn khả dụng (tuỳ chọn — nhập để tính tỷ lệ)", "", { opt: true })],
  expect: [[0, 190, 1e-9], [1, 399, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-PTTC"],
  solve(v, S) {
    const risk = v.mkt + v.cred + v.op;
    if (!(v.mkt >= 0 && v.cred >= 0 && v.op >= 0 && risk > 0)) S.fail("Các giá trị rủi ro không được âm và tổng phải lớn hơn 0.");
    if (v.cap < 0) S.fail("Vốn khả dụng không được âm.");
    S.step("TT 91/2020: tỷ lệ vốn khả dụng = vốn khả dụng / tổng giá trị rủi ro (rủi ro thị trường + rủi ro thanh toán + rủi ro hoạt động).");
    S.raw(`${S.f(v.mkt)} + ${S.f(v.cred)} + ${S.f(v.op)} = ${S.f(risk)}`);
    if (v.cap > 0) {
      S.raw(`${S.f(v.cap)} / ${S.f(risk)} = ${S.p(v.cap / risk)}`);
      return [R("Tổng giá trị rủi ro", risk), R("Vốn khả dụng", v.cap), RP("Tỷ lệ vốn khả dụng", v.cap / risk)];
    }
    if (!(v.car > 0)) S.fail("Nhập tỷ lệ vốn khả dụng hoặc vốn khả dụng.");
    S.raw(`${S.p(v.car)} × ${S.f(risk)} = ${S.f(v.car * risk)}`);
    return [R("Tổng giá trị rủi ro", risk), R("Vốn khả dụng", v.car * risk), RP("Tỷ lệ vốn khả dụng", v.car)];
  },
}, {
  id: "law-operational-risk", tab: "law", title: "Giá trị rủi ro hoạt động của tổ chức kinh doanh chứng khoán",
  kw: "gia tri rui ro hoat dong 25% chi phi duy tri 12 thang 20% von dieu le toi thieu von kha dung",
  fields: [FP.num("cost", "Chi phí duy trì hoạt động 12 tháng liền kề", 120), FP.num("cap", "Vốn điều lệ tối thiểu cho các nghiệp vụ kinh doanh", 250)],
  expect: [[0, 50, 1e-9]], src: ["CCHN-MGCK", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.cost >= 0 && v.cap >= 0)) S.fail("Chi phí và vốn điều lệ tối thiểu không được âm.");
    const a = 0.25 * v.cost, b = 0.2 * v.cap;
    S.step("TT 91/2020: giá trị rủi ro hoạt động = 25% chi phí duy trì hoạt động 12 tháng liền kề hoặc 20% vốn điều lệ tối thiểu cho các nghiệp vụ kinh doanh, lấy giá trị lớn hơn.");
    S.raw(`max(25% × ${S.f(v.cost)} = ${S.f(a)}; 20% × ${S.f(v.cap)} = ${S.f(b)}) = ${S.f(Math.max(a, b))}`);
    return [R("Giá trị rủi ro hoạt động", Math.max(a, b))];
  },
}, {
  id: "law-ctck-debt-limit", tab: "law", title: "Hạn mức vay nợ của công ty chứng khoán (tổng nợ ≤ 5 lần VCSH)",
  kw: "han che vay no tong no von chu so huu 5 lan cong ty chung khoan vay them toi da",
  fields: [FP.num("eq", "Vốn chủ sở hữu", 500), FP.num("debt", "Tổng nợ hiện tại", 1000),
    FP.num("excl", "Khoản không tính vào nợ (tiền gửi giao dịch của khách hàng, quỹ khen thưởng phúc lợi, dự phòng)", 0)],
  expect: [[0, 2500, 1e-9], [1, 1500, 1e-9]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.eq > 0)) S.fail("Vốn chủ sở hữu phải lớn hơn 0.");
    if (!(v.excl >= 0 && v.excl <= v.debt)) S.fail("Khoản không tính vào nợ phải từ 0 đến tổng nợ hiện tại.");
    const max = 5 * v.eq, cur = v.debt - v.excl;
    S.step("TT 121/2020 Điều 26: tổng nợ / vốn chủ sở hữu không vượt quá 05 lần; tổng nợ không gồm tiền gửi giao dịch của khách hàng, quỹ khen thưởng phúc lợi, dự phòng trợ cấp mất việc làm, dự phòng bồi thường cho nhà đầu tư.");
    S.raw(`5 × ${S.f(v.eq)} = ${S.f(max)};  ${S.f(max)} − (${S.f(v.debt)} − ${S.f(v.excl)}) = ${S.f(max - cur)}`);
    return [R("Tổng nợ tối đa", max), R("Được vay thêm tối đa", Math.max(0, max - cur)), R("Tổng nợ / vốn chủ sở hữu hiện tại", cur / v.eq, 4),
      RT("Tình trạng", T(cur > max ? "Vượt hạn mức 5 lần" : "Trong hạn mức"))];
  },
}, {
  id: "law-churning", tab: "law", title: "Tỷ lệ xoay vòng (churning) tài khoản khách hàng theo năm",
  kw: "xoay vong qua muc churning gia tri giao dich von dau tu binh quan tai khoan moi gioi",
  fields: [FP.list("cap", "Vốn đầu tư đầu mỗi tháng (thêm số cuối kỳ)", "50 55 40 31 39", "n + 1 số: đầu tháng 1 … đầu tháng sau tháng cuối"),
    FP.list("trd", "Giá trị giao dịch từng tháng", "14 18 17 19")],
  expect: [[0, 1.66734, 1e-5], [1, 5.002, 0.001]], src: ["PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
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
}, {
  id: "mg-call-value", tab: "law", title: "Giá trị một cuộc gọi tìm kiếm khách hàng",
  kw: "gia tri cuoc goi dien thoai tim kiem khach hang tiem nang luong co dinh hoa hong tai khoan moi moi gioi",
  fields: [FP.num("sal", "Lương cố định / năm", 100e6), FP.num("days", "Số ngày làm việc / năm", 263), FP.num("calls", "Số cuộc gọi / ngày", 100),
    FP.num("fee", "Hoa hồng / tài khoản mới", 2e6), FP.num("cpp", "Số cuộc gọi để có 1 khách hàng tiềm năng", 10), FP.num("ppa", "Số khách hàng tiềm năng để có 1 tài khoản", 10)],
  expect: [[0, 3802.2814, 1e-4], [1, 20000, 1e-9]], src: ["MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const out = [];
    if (v.sal > 0 && v.days > 0 && v.calls > 0) {
      const x = v.sal / v.days / v.calls;
      S.raw(`${T("Theo lương cố định")}: ${S.f(v.sal)} / ${S.f(v.days)} / ${S.f(v.calls)} = ${S.f(x, 2)}`);
      out.push(R("Theo lương cố định", x, 2));
    } else out.push(RT("Theo lương cố định", T("Thiếu dữ liệu")));
    if (v.fee > 0 && v.cpp > 0 && v.ppa > 0) {
      const n = v.cpp * v.ppa;
      S.raw(`${T("Theo hoa hồng tài khoản mới")}: ${S.f(v.fee)} / (${S.f(v.cpp)} × ${S.f(v.ppa)} = ${S.f(n)}) = ${S.f(v.fee / n, 2)}`);
      out.push(R("Theo hoa hồng tài khoản mới", v.fee / n, 2));
    } else out.push(RT("Theo hoa hồng tài khoản mới", T("Thiếu dữ liệu")));
    return out;
  },
}, {
  id: "law-ctck-invest-limits", tab: "law", title: "Hạn mức đầu tư của công ty chứng khoán (TT 121/2020)",
  kw: "han muc dau tu cong ty chung khoan 20% co phieu niem yet 15% chua niem yet 10% von gop tnhh du an 5% ctck khac 70% von chu so huu",
  fields: [FP.sel("kind", "Đối tượng đầu tư", "listed", [["listed", "Cổ phiếu tổ chức niêm yết (≤ 20% CP lưu hành)"], ["unlisted", "Cổ phiếu tổ chức chưa niêm yết (≤ 15% CP lưu hành)"],
    ["llc", "Vốn góp công ty TNHH / dự án kinh doanh (≤ 10% tổng vốn góp)"], ["ctck", "Công ty chứng khoán khác (dưới 5% vốn điều lệ, kể cả người có liên quan)"]]),
    FP.num("size", "Quy mô tổ chức nhận đầu tư (số CP lưu hành / tổng vốn góp / vốn điều lệ)", 30e6), FP.num("eq", "Vốn chủ sở hữu của CTCK (0 = bỏ qua)", 1200)],
  expect: [[0, 6e6, 1e-6], [1, 180, 1e-9], [2, 840, 1e-9]], src: ["CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.size > 0)) S.fail("Quy mô tổ chức nhận đầu tư phải lớn hơn 0.");
    const rate = { listed: 0.2, unlisted: 0.15, llc: 0.1, ctck: 0.05 }[v.kind], cap = rate * v.size;
    S.step("TT 121/2020 Điều 28: CTCK không được đầu tư quá 20% tổng số cổ phiếu đang lưu hành của 01 tổ chức niêm yết, quá 15% của 01 tổ chức chưa niêm yết, quá 10% tổng vốn góp của 01 công ty TNHH hoặc dự án kinh doanh; cùng người có liên quan không được sở hữu từ 5% vốn điều lệ của CTCK khác trở lên.");
    S.step("⚠ Tỷ lệ cần review thêm với luật mới: chưa đối chiếu văn bản hợp nhất sau TT 68/2024 và TT 08/2026.");
    S.raw(`${S.p(rate, 0)} × ${S.f(v.size)} = ${S.f(cap)}`);
    const out = [R(v.kind === "ctck" ? "Mức sở hữu phải nhỏ hơn" : "Mức đầu tư tối đa theo tỷ lệ sở hữu", cap)];
    if (v.eq > 0) {
      S.step("Theo vốn chủ sở hữu: không quá 15% VCSH vào 01 tổ chức hoặc dự án; tổng đầu tư cổ phiếu, phần vốn góp, dự án không quá 70% VCSH, trong đó cổ phiếu chưa niêm yết, phần vốn góp, dự án không quá 20% VCSH.");
      S.raw(`15% × ${S.f(v.eq)} = ${S.f(0.15 * v.eq)};  70% × ${S.f(v.eq)} = ${S.f(0.7 * v.eq)};  20% × ${S.f(v.eq)} = ${S.f(0.2 * v.eq)}`);
      out.push(R("Tối đa vào 01 tổ chức / dự án (15% VCSH)", 0.15 * v.eq), R("Tối đa tổng cổ phiếu, vốn góp, dự án (70% VCSH)", 0.7 * v.eq),
        R("Tối đa nhóm chưa niêm yết, vốn góp, dự án (20% VCSH)", 0.2 * v.eq));
    }
    return out;
  },
}, {
  id: "law-underwriting-limit", tab: "law", title: "Hạn mức bảo lãnh phát hành theo hình thức cam kết chắc chắn",
  kw: "han muc bao lanh phat hanh cam ket chac chan von chu so huu 15 lan tai san ngan han no ngan han 50% to hop",
  fields: [FP.sel("rule", "Quy định áp dụng", "now", [["now", "Hiện hành: ≤ VCSH và ≤ 15 × (TSNH − NNH)"], ["old", "QĐ 27/2007: ≤ 50% VCSH (tổ hợp: 50% tổng VCSH)"]]),
    FP.num("eq", "Vốn chủ sở hữu (BCTC quý gần nhất)", 400), FP.num("ca", "Tài sản ngắn hạn", 900), FP.num("cl", "Nợ ngắn hạn", 860),
    FP.num("eqo", "VCSH các thành viên khác trong tổ hợp (0 = bảo lãnh một mình)", 0)],
  expect: [[0, 400, 1e-9]], src: ["CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.eq > 0)) S.fail("Vốn chủ sở hữu phải lớn hơn 0.");
    if (v.rule === "old") {
      const max = 0.5 * (v.eq + v.eqo);
      S.step("QĐ 27/2007 (đề cũ): tổng giá trị bảo lãnh cam kết chắc chắn không vượt quá 50% vốn chủ sở hữu; lập tổ hợp thì tính trên tổng vốn chủ sở hữu các thành viên.");
      S.raw(`50% × (${S.f(v.eq)} + ${S.f(v.eqo)}) = ${S.f(max)}`);
      return [R("Tổng giá trị bảo lãnh tối đa", max)];
    }
    const nwc = 15 * (v.ca - v.cl), max = Math.max(0, Math.min(v.eq, nwc));
    S.step("Tổng giá trị bảo lãnh phát hành theo hình thức cam kết chắc chắn không vượt quá vốn chủ sở hữu và không quá 15 lần hiệu số tài sản ngắn hạn − nợ ngắn hạn (BCTC quý gần nhất).");
    S.raw(`min(${S.f(v.eq)}; 15 × (${S.f(v.ca)} − ${S.f(v.cl)}) = ${S.f(nwc)}) = ${S.f(max)}`);
    return [R("Tổng giá trị bảo lãnh tối đa", max), R("Giới hạn theo 15 × (TSNH − NNH)", nwc)];
  },
});
