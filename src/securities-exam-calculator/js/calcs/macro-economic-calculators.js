// Macro / corporate economics: GDP by expenditure, money multiplier & supply, money aggregates, market price change, break-even & EBIT leverage.
Calc.add({
  id: "mac-gdp", tab: "tech", title: "GDP theo phương pháp chi tiêu", kw: "gdp chi tieu c i g x m",
  fields: [FP.num("c", "Tiêu dùng hộ gia đình C", 600), FP.num("i", "Đầu tư tư nhân I", 200), FP.num("g", "Chi tiêu Chính phủ G", 150), FP.num("x", "Xuất khẩu X", 300), FP.num("m", "Nhập khẩu M", 350)],
  expect: [[0, 900, 1e-9]], src: "PT-DT-CK",
  solve(v, S) { const g = v.c + v.i + v.g + v.x - v.m; S.raw(`GDP = ${S.f(v.c)} + ${S.f(v.i)} + ${S.f(v.g)} + (${S.f(v.x)} − ${S.f(v.m)}) = ${S.f(g)}`); return [R("GDP", g, 2)]; },
}, {
  id: "mac-money-multiplier", tab: "tech", title: "Số nhân tiền & thay đổi cung tiền", kw: "so nhan tien cung tien du tru tien mat co so",
  fields: [FP.rate("cr", "Tỷ lệ tiền mặt / tiền gửi cr", 25), FP.rate("rr", "Tỷ lệ dự trữ thực tế rr", 15), FP.num("dmb", "Thay đổi tiền cơ sở ΔMB (NHTW mua + / bán −)", 8)],
  expect: [[0, 25, 1e-9], [1, 3.125, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    const mm = (1 + v.cr) / (v.cr + v.rr);
    S.raw(`mM = (cr + 1) / (cr + rr) = ${S.f(1 + v.cr, 4)} / ${S.f(v.cr + v.rr, 4)} = ${S.f(mm, 4)};  ΔMS = ${S.f(mm, 4)} × ${S.f(v.dmb)} = ${S.f(mm * v.dmb, 2)}`);
    return [R("Thay đổi cung tiền ΔMS", mm * v.dmb, 2), R("Số nhân tiền", mm, 4)];
  },
}, {
  id: "mac-reserve-change", tab: "tech", title: "Cung tiền khi đổi tỷ lệ dự trữ bắt buộc", kw: "du tru bat buoc du thua cung tien thay doi",
  fields: [FP.num("cash", "Tiền mặt người dân nắm giữ", 120), FP.num("res", "Dự trữ của NHTM", 60), FP.rate("req", "Tỷ lệ DTBB cũ", 10), FP.rate("ex", "Tỷ lệ dự trữ dư thừa", 2), FP.rate("req2", "Tỷ lệ DTBB mới", 7)],
  expect: [[0, 56.3636, 0.0001]], src: "PT-DT-CK",
  solve(v, S) {
    const rr = v.req + v.ex, dep = v.res / rr, cr = v.cash / dep, mb = v.cash + v.res, ms1 = (1 + cr) / (cr + rr) * mb, ms2 = (1 + cr) / (cr + v.req2 + v.ex) * mb;
    S.raw(`rr = ${S.p(rr)};  D = ${S.f(v.res)} / ${S.p(rr)} = ${S.f(dep, 2)};  cr = ${S.f(v.cash)} / ${S.f(dep, 2)} = ${S.f(cr, 4)};  MB = ${S.f(mb)}`);
    S.raw(`MS = ${S.f(1 + cr, 4)} / ${S.f(cr + rr, 4)} × ${S.f(mb)} = ${S.f(ms1, 2)}  →  ${S.f(1 + cr, 4)} / ${S.f(cr + v.req2 + v.ex, 4)} × ${S.f(mb)} = ${S.f(ms2, 2)}`);
    return [R("Cung tiền tăng thêm", ms2 - ms1, 2), R("Cung tiền cũ", ms1, 2), R("Cung tiền mới", ms2, 2)];
  },
}, {
  id: "mac-money-aggregates", tab: "tech", title: "Khối tiền MB, M1, M2", kw: "m1 m2 tien co so khoi tien",
  fields: [FP.num("cu", "Tiền mặt trong lưu thông", 200), FP.num("res", "Dự trữ của NHTM", 80), FP.num("dd", "Tiền gửi không kỳ hạn", 500), FP.num("td", "Tiền gửi có kỳ hạn", 900)],
  expect: [[0, 700, 1e-9], [1, 280, 1e-9], [2, 1600, 1e-9]], src: "PT-DT-CK",
  solve(v, S) {
    S.raw(`MB = ${S.f(v.cu)} + ${S.f(v.res)} = ${S.f(v.cu + v.res)};  M1 = ${S.f(v.cu)} + ${S.f(v.dd)} = ${S.f(v.cu + v.dd)};  M2 = M1 + ${S.f(v.td)} = ${S.f(v.cu + v.dd + v.td)}`);
    return [R("M1", v.cu + v.dd, 2), R("MB", v.cu + v.res, 2), R("M2", v.cu + v.dd + v.td, 2)];
  },
}, {
  id: "mac-market-price", tab: "tech", title: "% thay đổi giá thị trường từ GDP, E/GDP, P/E", kw: "gdp e/gdp p/e thay doi gia thi truong",
  fields: [FP.rate("gdp", "%Δ GDP danh nghĩa", 6), FP.rate("eg", "%Δ E/GDP", 1.5), FP.rate("pe", "%Δ P/E", -0.5)],
  expect: [[0, 0.07, 1e-9]], src: "PT-DT-CK",
  solve(v, S) { const x = v.gdp + v.eg + v.pe; S.raw(`%ΔP ≈ ${S.p(v.gdp)} + ${S.p(v.eg)} + (${S.p(v.pe)}) = ${S.p(x)}`); return [RP("%Δ giá thị trường", x)]; },
}, {
  id: "mac-break-even", tab: "tech", title: "Hoà vốn & biến động EBIT", kw: "hoa von dinh phi bien phi ebit don bay hoat dong dol",
  fields: [FP.num("p", "Giá bán / sản phẩm", 2.5), FP.num("vc", "Biến phí / sản phẩm", 1.5), FP.num("f", "Tổng định phí", 12000), FP.num("q1", "Sản lượng ban đầu", 18000), FP.num("q2", "Sản lượng mới", 21000)],
  expect: [[0, 12000, 1e-9], [1, 0.5, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.p > v.vc)) S.fail("Giá bán phải lớn hơn biến phí.");
    const qbe = v.f / (v.p - v.vc), e1 = v.q1 * (v.p - v.vc) - v.f, e2 = v.q2 * (v.p - v.vc) - v.f;
    S.raw(`QBE = F / (P − v) = ${S.f(v.f)} / ${S.f(v.p - v.vc)} = ${S.f(qbe, 2)}`);
    S.raw(`EBIT₁ = ${S.f(e1, 2)};  EBIT₂ = ${S.f(e2, 2)};  %ΔEBIT = ${S.p((e2 - e1) / Math.abs(e1))};  DOL = ${S.f(v.q1 * (v.p - v.vc) / e1, 4)}`);
    return [R("Sản lượng hoà vốn", qbe, 2), RP("%Δ EBIT", (e2 - e1) / Math.abs(e1)), R("DOL tại sản lượng ban đầu", v.q1 * (v.p - v.vc) / e1, 4)];
  },
});
