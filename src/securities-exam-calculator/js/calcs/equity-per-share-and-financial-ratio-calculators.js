// Per-share figures (BV, EPS, DPS, outstanding shares, split) + liquidity, DuPont and one-year return at constant P/E.
Calc.add({
  id: "eq-book-value", tab: "equity", title: "Giá trị sổ sách mỗi cổ phiếu (BV)", kw: "bv book value gia tri so sach",
  fields: [FP.num("ta", "Tổng tài sản", 500), FP.num("std", "Nợ ngắn hạn", 100), FP.num("ltd", "Nợ dài hạn", 150), FP.num("pref", "Giá trị cổ phần ưu đãi", 50), FP.num("sh", "Số CP phổ thông lưu hành", 20, { hint: "cùng thang đơn vị: tỷ đồng / triệu cp ⇒ × 1.000 ra đồng" }), FP.num("scale", "Hệ số đổi đơn vị (tỷ/triệu = 1000)", 1000)],
  expect: [[0, 10000, 1e-9]], src: ["CBTTCK", "PT-BC-TC-DN", "MG-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const bv = (v.ta - v.std - v.ltd - v.pref) / v.sh * v.scale;
    S.raw(`BV = (${S.f(v.ta)} − ${S.f(v.std)} − ${S.f(v.ltd)} − ${S.f(v.pref)}) / ${S.f(v.sh)} × ${S.f(v.scale)} = ${S.f(bv, 2)}`);
    return [R("BV mỗi cổ phiếu", bv, 2)];
  },
}, {
  id: "eq-eps-dps", tab: "equity", title: "Cổ phiếu lưu hành, EPS, cổ tức/cp", kw: "co phieu quy luu hanh eps co tuc moi co phan",
  fields: [FP.num("issued", "Số CP đã phát hành", 600000), FP.num("treasury", "Cổ phiếu quỹ", 40000), FP.num("ni", "Lợi nhuận ròng (đồng)", 800e6),
    FP.num("prefd", "Cổ tức ưu đãi (đồng)", 0), FP.num("div", "Tổng cổ tức chi trả (đồng)", 560e6)],
  expect: [[0, 1000, 1e-9], [1, 560000, 0]], src: ["CBTTCK", "PT-BC-TC-DN", "PL-CK-TTCK", "MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const out = v.issued - v.treasury, eps = (v.ni - v.prefd) / out, dps = v.div / out;
    S.step("CP lưu hành = đã phát hành − cổ phiếu quỹ = {a} − {b} = {o} (cổ phiếu quỹ không nhận cổ tức)", { a: S.f(v.issued), b: S.f(v.treasury), o: S.f(out) });
    S.raw(`EPS = (${S.f(v.ni)} − ${S.f(v.prefd)}) / ${S.f(out)} = ${S.f(eps, 2)};  DPS = ${S.f(v.div)} / ${S.f(out)} = ${S.f(dps, 2)}`);
    S.step("Tỷ lệ chi trả cổ tức = DPS / EPS = {x}", { x: S.p(dps / eps) });
    return [R("Cổ tức mỗi cổ phần", dps, 2), R("Cổ phiếu lưu hành", out, 0), R("EPS", eps, 2), RP("Tỷ lệ chi trả", dps / eps)];
  },
}, {
  id: "eq-split", tab: "equity", title: "Tách / gộp cổ phiếu", kw: "tach gop co phieu split menh gia",
  fields: [FP.num("sh", "Số CP lưu hành", 10e6), FP.num("par", "Mệnh giá", 10000), FP.num("a", "Tỷ lệ tách a (a:b)", 1), FP.num("b", "Tỷ lệ tách b", 2), FP.num("p", "Giá trước tách (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 20e6, 0], [1, 5000, 1e-9]], src: "CBTTCK",
  solve(v, S) {
    const k = v.b / v.a, out = [R("Số CP sau tách", v.sh * k, 0), R("Mệnh giá mới", v.par / k, 2), R("Vốn điều lệ (không đổi)", v.sh * v.par, 0)];
    S.step("Tách {a}:{b} ⇒ số cổ phiếu × {k}, mệnh giá ÷ {k}; vốn điều lệ giữ nguyên {c}.", { a: S.f(v.a), b: S.f(v.b), k: S.f(k), c: S.f(v.sh * v.par) });
    if (Number.isFinite(v.p)) { out.push(R("Giá lý thuyết sau tách", v.p / k, 2)); S.raw(`P = ${S.f(v.p)} / ${S.f(k)} = ${S.f(v.p / k, 2)}`); }
    return out;
  },
}, {
  id: "eq-ownership", tab: "equity", title: "Tỷ lệ sở hữu sau phát hành thêm (pha loãng)", kw: "ty le so huu pha loang co tuc co phieu thuong quyen mua phat hanh rieng le",
  fields: [FP.num("n", "Số CP đang lưu hành", 40e6), FP.num("h", "Số CP nhà đầu tư nắm giữ", 2.4e6), FP.num("add", "Số CP phát hành thêm", 8e6),
    FP.num("got", "Số CP mới nhà đầu tư nhận / mua", 0, { hint: "cổ tức CP, thưởng, quyền mua thực hiện đủ: = nắm giữ × tỷ lệ; phát hành riêng lẻ hoặc bán quyền: 0" })],
  expect: [[1, 0.05, 1e-9]], src: ["CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n > 0 && v.h >= 0 && v.h <= v.n)) S.fail("Số CP nắm giữ phải từ 0 đến số CP đang lưu hành.");
    if (!(v.add >= 0 && v.got >= 0 && v.got <= v.add)) S.fail("Số CP nhà đầu tư nhận không vượt số CP phát hành thêm.");
    const a = v.h / v.n, b = (v.h + v.got) / (v.n + v.add);
    S.raw(`${S.f(v.h)} / ${S.f(v.n)} = ${S.p(a, 4)}  →  (${S.f(v.h)} + ${S.f(v.got)}) / (${S.f(v.n)} + ${S.f(v.add)}) = ${S.p(b, 4)}`);
    S.step("Phát hành chia theo tỷ lệ sở hữu (cổ tức cổ phiếu, thưởng, tách) không đổi tỷ lệ sở hữu; chỉ cổ phiếu bán cho người khác mới pha loãng.");
    return [RP("Tỷ lệ sở hữu trước", a, 4), RP("Tỷ lệ sở hữu sau", b, 4)];
  },
}, {
  id: "eq-liquidity", tab: "equity", title: "Tỷ số thanh toán", kw: "thanh toan hien hanh nhanh tien mat current quick cash ratio",
  fields: [FP.num("cash", "Tiền", 80), FP.num("sec", "Chứng khoán ngắn hạn", 40), FP.num("ar", "Các khoản phải thu", 150), FP.num("inv", "Hàng tồn kho", 230),
    FP.num("ca", "Tổng tài sản ngắn hạn", 500), FP.num("cl", "Nợ ngắn hạn", 250)],
  expect: [[0, 1.08, 1e-9], [1, 2, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "MG-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const q = (v.cash + v.sec + v.ar) / v.cl;
    S.raw(`${T("Thanh toán nhanh")} = (${S.f(v.cash)} + ${S.f(v.sec)} + ${S.f(v.ar)}) / ${S.f(v.cl)} = ${S.f(q, 4)}`);
    S.raw(`${T("Thanh toán hiện hành")} = ${S.f(v.ca)} / ${S.f(v.cl)} = ${S.f(v.ca / v.cl, 4)};  ${T("Tiền mặt")} = (${S.f(v.cash)} + ${S.f(v.sec)}) / ${S.f(v.cl)} = ${S.f((v.cash + v.sec) / v.cl, 4)}`);
    return [R("Tỷ suất thanh toán nhanh", q, 4), R("Tỷ suất thanh toán hiện hành", v.ca / v.cl, 4), R("Tỷ suất tiền mặt", (v.cash + v.sec) / v.cl, 4)];
  },
}, {
  id: "eq-dupont", tab: "equity", title: "DuPont: ROE = biên LN × vòng quay × đòn bẩy", kw: "dupont roe roa bien loi nhuan vong quay don bay",
  fields: [FP.rate("npm", "Biên lợi nhuận ròng", 8), FP.num("tat", "Vòng quay tổng tài sản", 1.5), FP.num("lev", "Đòn bẩy (Tổng TS / VCSH)", 2)],
  expect: [[0, 0.24, 1e-9], [1, 0.12, 1e-9]], src: ["PT-DT-CK", "PT-BC-TC-DN", "TVTC-BLPHCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const roa = v.npm * v.tat;
    S.raw(`ROA = ${S.p(v.npm)} × ${S.f(v.tat)} = ${S.p(roa)};  ROE = ROA × ${S.f(v.lev)} = ${S.p(roa * v.lev)}`);
    return [RP("ROE", roa * v.lev), RP("ROA", roa)];
  },
}, {
  id: "eq-hpr-constant-pe", tab: "equity", title: "Lợi suất 1 năm khi P/E không đổi", kw: "pe khong doi tong muc sinh loi ky dau tu co phieu",
  fields: [FP.num("p", "Giá hiện tại", 30000), FP.num("eps1", "EPS năm tới", 2500), FP.rate("pay", "Tỷ lệ chi trả cổ tức", 40), FP.rate("g", "Tăng trưởng EPS & cổ tức", 8)],
  expect: [[0, 0.11333, 0.00001]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const pe = v.p / v.eps1, eps2 = v.eps1 * (1 + v.g), p1 = pe * eps2, d1 = v.eps1 * v.pay, r = (p1 - v.p + d1) / v.p;
    S.raw(`P/E = ${S.f(v.p)} / ${S.f(v.eps1)} = ${S.f(pe, 4)};  EPS2 = ${S.f(eps2, 2)};  P1 = ${S.f(p1, 2)};  D1 = ${S.f(d1, 2)}`);
    S.raw(`R = (${S.f(p1, 2)} − ${S.f(v.p)} + ${S.f(d1, 2)}) / ${S.f(v.p)} = ${S.p(r)}`);
    return [RP("Tổng mức sinh lời", r), R("Giá cuối năm P1", p1, 2)];
  },
});
