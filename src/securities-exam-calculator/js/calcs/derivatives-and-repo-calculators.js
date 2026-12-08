// Derivatives & repo: index futures margin / P&L, option payoff, covered warrant value & break-even, forward, repo legs, day count.
Calc.add({
  id: "dv-futures", tab: "margin", title: "Hợp đồng tương lai chỉ số (VN30)", kw: "hop dong tuong lai vn30 ky quy ban dau he so nhan futures",
  fields: [FP.sel("side", "Vị thế", "long", [["long", "Mua (long)"], ["short", "Bán (short)"]]), FP.num("f0", "Giá mở vị thế (điểm)", 1200), FP.num("mult", "Hệ số nhân (đồng/điểm)", 100000),
    FP.num("n", "Số hợp đồng", 2), FP.rate("im", "Tỷ lệ ký quỹ ban đầu", 17), FP.num("f1", "Giá đóng vị thế / thanh toán (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 40.8e6, 1e-6]], src: ["CBTTCK", "QLQ", "PS", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const val = v.f0 * v.mult * v.n, im = val * v.im, out = [R("Ký quỹ ban đầu IM", im, 0), R("Giá trị hợp đồng", val, 0)];
    S.raw(`IM = ${S.f(v.f0)} × ${S.f(v.mult)} × ${S.f(v.n)} × ${S.p(v.im)} = ${S.f(im)}`);
    if (Number.isFinite(v.f1)) {
      const pl = (v.f1 - v.f0) * v.mult * v.n * (v.side === "long" ? 1 : -1);
      S.raw(`${T("Lãi/lỗ")} = (${S.f(v.f1)} − ${S.f(v.f0)}) × ${S.f(v.mult)} × ${S.f(v.n)}${v.side === "short" ? " × (−1)" : ""} = ${S.f(pl)}`);
      out.push(R("Lãi / lỗ", pl, 0), RP("Lãi / lỗ trên ký quỹ", pl / im));
    }
    return out;
  },
}, {
  id: "dv-option", tab: "margin", title: "Lãi / lỗ quyền chọn khi đáo hạn", kw: "quyen chon mua ban call put phi quyen chon",
  fields: [FP.sel("type", "Loại", "call", [["call", "Quyền chọn mua (call)"], ["put", "Quyền chọn bán (put)"]]), FP.sel("pos", "Vị thế", "long", [["long", "Người mua quyền"], ["short", "Người bán quyền"]]),
    FP.num("k", "Giá thực hiện", 50000), FP.num("prem", "Phí quyền chọn / cp", 3000), FP.num("q", "Số cổ phiếu", 100), FP.num("s", "Giá cổ phiếu khi đáo hạn", 58000)],
  expect: [[0, 500000, 1e-9]], src: ["CBTTCK", "QLQ", "PS", "PL-CK-TTCK", "PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const iv = v.type === "call" ? Math.max(v.s - v.k, 0) : Math.max(v.k - v.s, 0), ex = iv > 0, sign = v.pos === "long" ? 1 : -1, pl = sign * (iv - v.prem) * v.q;
    S.step(ex ? "Quyền có lợi ⇒ thực hiện quyền; giá trị nội tại = {iv}/cp" : "Quyền không có lợi ⇒ không thực hiện; người mua mất phí", { iv: S.f(iv) });
    S.raw(`(${S.f(iv)} − ${S.f(v.prem)}) × ${S.f(v.q)}${sign < 0 ? " × (−1)" : ""} = ${S.f(pl)}`);
    const be = v.type === "call" ? v.k + v.prem : v.k - v.prem;
    S.step("Điểm hoà vốn = {be}", { be: S.f(be) });
    return [R("Lãi / lỗ ròng", pl, 0), R("Điểm hoà vốn", be, 2), RT("Thực hiện quyền?", ex ? T("Có") : T("Không"))];
  },
}, {
  id: "dv-option-value", tab: "margin", title: "Giá trị nội tại, giá trị thời gian & ngang giá quyền chọn", kw: "gia tri noi tai gia tri thoi gian cao gia ngang gia kiet gia put call parity phi quyen chon",
  fields: [FP.sel("type", "Loại", "put", [["call", "Quyền chọn mua (call)"], ["put", "Quyền chọn bán (put)"]]), FP.num("s", "Giá cổ phiếu hiện tại S", 36500), FP.num("k", "Giá thực hiện K", 40000),
    FP.num("prem", "Phí quyền chọn / cp", 5000), FP.num("pvk", "PV(K) — giá trị hiện tại của giá thực hiện (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 3500, 1e-9], [1, 1500, 1e-9]], src: ["CBTTCK"],
  solve(v, S) {
    const d = v.type === "call" ? v.s - v.k : v.k - v.s, iv = Math.max(d, 0), tv = v.prem - iv;
    S.raw(`${T("Giá trị nội tại")} = max(${v.type === "call" ? "S − K" : "K − S"}, 0) = ${S.f(iv)};  ${T("Giá trị thời gian")} = ${S.f(v.prem)} − ${S.f(iv)} = ${S.f(tv)}`);
    if (tv < 0) S.step("Phí thấp hơn giá trị nội tại ⇒ có cơ hội kinh doanh chênh lệch (với quyền kiểu Mỹ).");
    const out = [R("Giá trị nội tại / cp", iv, 2), R("Giá trị thời gian / cp", tv, 2), RT("Trạng thái", T(d > 0 ? "Cao giá (ITM)" : d < 0 ? "Kiệt giá (OTM)" : "Ngang giá (ATM)"))];
    if (Number.isFinite(v.pvk)) {
      const other = v.type === "call" ? v.prem + v.pvk - v.s : v.prem + v.s - v.pvk;
      S.step("Ngang giá quyền chọn châu Âu: c + PV(K) = p + S ⇒ {x} = {y}", { x: v.type === "call" ? "p = c + PV(K) − S" : "c = p + S − PV(K)", y: S.f(other, 2) });
      out.push(R(v.type === "call" ? "Giá quyền chọn bán p (ngang giá)" : "Giá quyền chọn mua c (ngang giá)", other, 2));
    }
    return out;
  },
}, {
  id: "dv-cw", tab: "margin", title: "Chứng quyền có bảo đảm", kw: "chung quyen cw ty le chuyen doi hoa von gia tri noi tai",
  fields: [FP.sel("type", "Loại", "call", [["call", "Chứng quyền mua"], ["put", "Chứng quyền bán"]]), FP.num("k", "Giá thực hiện", 50000), FP.num("ratio", "Tỷ lệ chuyển đổi (n CW : 1 CP)", 5),
    FP.num("cw", "Giá chứng quyền", 2000), FP.num("s", "Giá cổ phiếu cơ sở", 56000), FP.num("q", "Số chứng quyền nắm giữ", 1000)],
  expect: [[0, 1200, 1e-9], [1, 60000, 1e-9], [3, 5.6, 1e-9]], src: ["MG-DT-CK", "PT-DT-CK", "CBTTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const iv = Math.max(v.type === "call" ? v.s - v.k : v.k - v.s, 0) / v.ratio, be = v.type === "call" ? v.k + v.cw * v.ratio : v.k - v.cw * v.ratio;
    S.raw(`${T("Giá trị nội tại")} = ${v.type === "call" ? `(S − K)` : `(K − S)`} / ${S.f(v.ratio)} = ${S.f(iv, 2)}`);
    S.raw(`${T("Hoà vốn")} = K ${v.type === "call" ? "+" : "−"} ${S.f(v.cw)} × ${S.f(v.ratio)} = ${S.f(be)}`);
    S.step("Khi đáo hạn nhận tiền thanh toán = {q} × {iv} = {t}; lãi/lỗ so với giá mua = {pl}", { q: S.f(v.q), iv: S.f(iv, 2), t: S.f(v.q * iv), pl: S.f((iv - v.cw) * v.q) });
    const per = v.cw * v.ratio, lev = v.s / per, prem = (v.type === "call" ? be - v.s : v.s - be) / v.s;
    S.step("Giá CW cho 1 CP = {c} × {n} = {p}; đòn bẩy = S / {p} = {l} lần; phí mua chứng quyền = khoảng cách từ S tới giá hoà vốn / S = {m}", { c: S.f(v.cw), n: S.f(v.ratio), p: S.f(per), l: S.f(lev, 2), m: S.p(prem) });
    return [R("Giá trị nội tại / CW", iv, 2), R("Giá hoà vốn cổ phiếu", be, 2), R("Lãi / lỗ nếu đáo hạn tại giá này", (iv - v.cw) * v.q, 0), R("Đòn bẩy (lần)", lev, 2), RP("Phí mua chứng quyền (% giá CP)", prem)];
  },
}, {
  id: "dv-repo", tab: "margin", title: "Giao dịch Repo trái phiếu", kw: "repo mua ban lai lan 1 lan 2 chiet giam",
  fields: [FP.sel("find", "Tìm", "leg2", [["leg2", "Giá trị lần 2 từ lãi suất"], ["rate", "Lãi suất từ 2 lần thanh toán"], ["leg1", "Giá lần 1 từ tỷ lệ chiết giảm"]]),
    FP.num("a1", "Giá trị lần 1 (hoặc giá gộp lãi)", 10), FP.num("a2", "Giá trị lần 2 (khi tìm lãi suất)", 10.1), FP.rate("r", "Lãi suất repo / năm", 5),
    FP.num("days", "Số ngày", 73), FP.num("basis", "Số ngày quy ước / năm", 365), FP.rate("hc", "Tỷ lệ chiết giảm (haircut)", 5)],
  expect: [[0, 10.1, 1e-9]], src: "MG-DT-CK",
  solve(v, S) {
    if (v.find === "leg2") { const i = v.a1 * v.r * v.days / v.basis; S.raw(`${T("Lãi")} = ${S.f(v.a1)} × ${S.p(v.r)} × ${S.f(v.days)}/${S.f(v.basis)} = ${S.f(i, 6)};  ${T("Lần 2")} = ${S.f(v.a1 + i, 6)}`); return [R("Giá trị lần 2", v.a1 + i, 6), R("Lãi repo", i, 6)]; }
    if (v.find === "rate") { const r = (v.a2 - v.a1) / v.a1 * v.basis / v.days; S.raw(`r = (${S.f(v.a2)} − ${S.f(v.a1)}) / ${S.f(v.a1)} × ${S.f(v.basis)}/${S.f(v.days)} = ${S.p(r)}`); S.step("Coupon nhận trong kỳ thuộc bên bán ⇒ không tính vào thu nhập bên mua."); return [RP("Lãi suất repo / năm", r), R("Lãi repo", v.a2 - v.a1, 6)]; }
    const p = v.a1 * (1 - v.hc); S.raw(`${S.f(v.a1)} × (1 − ${S.p(v.hc)}) = ${S.f(p, 4)}`); return [R("Giá thực hiện lần 1", p, 4)];
  },
}, {
  id: "dv-days", tab: "margin", title: "Đếm số ngày giữa 2 ngày", kw: "so ngay thuc te thoi han repo actual 30/360",
  fields: [{ k: "a", label: "Từ ngày", type: "date", def: "10/03/2025" }, { k: "b", label: "Đến ngày", type: "date", def: "09/04/2025" }],
  expect: [[0, 30, 0]], src: ["MG-DT-CK", "PL-CK-TTCK", "CCHN-MGCK"],
  solve(v, S) {
    if (!(v.b >= v.a)) S.fail("Ngày sau phải không sớm hơn ngày trước.");
    S.step("Ngày thực tế = {d}; theo 30/360 = {e}", { d: v.b - v.a, e: Num.days360(v.a, v.b) });
    return [R("Số ngày thực tế", v.b - v.a, 0), R("Số ngày 30/360", Num.days360(v.a, v.b), 0)];
  },
});
