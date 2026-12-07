// Financial advisory (TVTC-BLPHCK): payback & B/C, NPV crossover, revenue break-even, leverage ROE, M&M value, EPS–EBIT indifference, SOE goodwill.
const ADV_YM = y => { const m = Math.round(y * 120) / 10; return T("{y} năm {m} tháng", { y: Math.floor(m / 12), m: Num.fmt(m % 12, 1) }); };

// Year (fractional) of the LAST crossing to a non-negative cumulative flow (later negative flows can undo recovery); null if never.
function advPayback(flows) {
  let cum = flows[0], at = null;
  for (let t = 1; t < flows.length; t++) {
    if (cum < 0 && cum + flows[t] >= 0) at = t - 1 + -cum / flows[t];
    cum += flows[t];
  }
  return cum >= 0 ? at : null;
}

Calc.add({
  id: "adv-payback-bc", tab: "advise", title: "Thời gian hoàn vốn (giản đơn, có chiết khấu) & tỷ số B/C", kw: "thoi gian hoan von pp payback chiet khau b/c pi ty so loi ich chi phi du an",
  fields: [FP.list("cfs", "Dòng tiền CF0, CF1, … (CF0 âm)", [-800, 300, 250, 220, 180]), FP.rate("k", "Tỷ lệ chiết khấu", 12)],
  expect: [[0, 3.166667, 1e-6], [1, 0.922676, 1e-6], [2, -61.86, 0.005]], src: ["TVTC-BLPHCK", "PL-CK-TTCK"],
  solve(v, S) {
    if (v.cfs.length < 2 || !(v.cfs[0] < 0)) S.fail("Cần ít nhất 2 dòng tiền và CF0 phải âm (vốn đầu tư).");
    const pvs = v.cfs.map((c, t) => c / (1 + v.k) ** t), npv = pvs.reduce((a, b) => a + b, 0);
    // B/C = PV of inflows / PV of outlays; negative flows after t0 count as outlays.
    const inflow = pvs.reduce((a, p) => a + (p > 0 ? p : 0), 0), outlay = -pvs.reduce((a, p) => a + (p < 0 ? p : 0), 0);
    const pp = advPayback(v.cfs), dpp = advPayback(pvs);
    S.step("PP = số năm trước năm hoàn vốn + phần vốn còn thiếu / dòng tiền năm hoàn vốn (cộng dồn dòng tiền).");
    S.raw(`${T("Cộng dồn")}: ` + v.cfs.map((_, t) => S.f(v.cfs.slice(0, t + 1).reduce((a, b) => a + b, 0), 2)).join(" → "));
    S.raw(`${T("Cộng dồn hiện giá")}: ` + pvs.map((_, t) => S.f(pvs.slice(0, t + 1).reduce((a, b) => a + b, 0), 2)).join(" → "));
    S.raw(`B/C = ${S.f(inflow, 2)} / ${S.f(outlay, 2)} = ${S.f(inflow / outlay, 4)};  NPV = ${S.f(npv, 2)}`);
    const out = [pp == null ? RT("Thời gian hoàn vốn giản đơn PP (năm)", T("Không hoàn vốn trong vòng đời dự án")) : R("Thời gian hoàn vốn giản đơn PP (năm)", pp, 4), R("Tỷ số B/C (PV dòng thu / vốn đầu tư)", inflow / outlay, 4), R("NPV", npv, 2)];
    if (pp != null) out.push(RT("PP quy đổi", ADV_YM(pp)));
    out.push(dpp == null ? RT("Thời gian hoàn vốn có chiết khấu", T("Không hoàn vốn trong vòng đời dự án")) : RT("Thời gian hoàn vốn có chiết khấu", ADV_YM(dpp)));
    return out;
  },
}, {
  id: "adv-npv-crossover", tab: "advise", title: "Hai dự án loại trừ: NPV, IRR & điểm giao đường NPV", kw: "du an loai tru nhau npv irr mau thuan diem giao fisher crossover marr",
  fields: [FP.list("a", "Dòng tiền dự án A (CF0 âm)", [-100, 60, 60]), FP.list("b", "Dòng tiền dự án B (CF0 âm)", [-100, 0, 125]), FP.rate("k", "Tỷ lệ chiết khấu (MARR)", 5)],
  expect: [[0, 11.5646, 0.0001], [1, 13.3787, 0.0001], [4, 0.083333, 1e-5]], src: "TVTC-BLPHCK",
  solve(v, S) {
    const n = Math.max(v.a.length, v.b.length), a = [...v.a, ...Array(n - v.a.length).fill(0)], b = [...v.b, ...Array(n - v.b.length).fill(0)];
    const diff = a.map((c, t) => c - b[t]), same = diff.every(d => d === 0);
    const na = Fin.npv(v.k, a), nb = Fin.npv(v.k, b), ia = Fin.irr(a), ib = Fin.irr(b), x = same ? null : Fin.irr(diff);
    S.raw(`NPV(A) = ${S.f(na, 4)};  NPV(B) = ${S.f(nb, 4)}`);
    S.step("Điểm giao r* là IRR của dòng tiền chênh lệch (A − B): tại r* hai dự án có NPV bằng nhau.");
    const pick = Math.max(na, nb) < 0 ? T("Loại cả hai dự án (NPV < 0)") : na === nb ? T("Hai dự án như nhau") : T(na > nb ? "Chọn dự án A (NPV lớn hơn)" : "Chọn dự án B (NPV lớn hơn)");
    S.step("Dự án loại trừ nhau: chọn theo NPV tại suất chiết khấu yêu cầu, không theo IRR ⇒ {p}", { p: pick });
    return [R("NPV dự án A", na, 4), R("NPV dự án B", nb, 4), ia == null ? RT("IRR dự án A", T("Không xác định")) : RP("IRR dự án A", ia, 4),
      ib == null ? RT("IRR dự án B", T("Không xác định")) : RP("IRR dự án B", ib, 4), x == null ? RT("Điểm giao r*", T("Không xác định")) : RP("Điểm giao r*", x, 4), RT("Kết luận", pick)];
  },
}, {
  id: "adv-breakeven-revenue", tab: "advise", title: "Doanh thu hòa vốn & mức hoạt động hòa vốn", kw: "doanh thu hoa von muc hoat dong hoa von dinh phi bien phi du an",
  fields: [FP.num("rev", "Doanh thu", 30535720), FP.num("fc", "Định phí", 12994410), FP.num("vc", "Biến phí", 1221459)],
  expect: [[0, 13535857.6, 0.5], [1, 0.443279, 1e-6]], src: "TVTC-BLPHCK",
  solve(v, S) {
    if (!(v.rev > 0 && v.vc < v.rev)) S.fail("Doanh thu phải dương và lớn hơn biến phí.");
    const be = v.fc / (1 - v.vc / v.rev);
    S.raw(`${T("DT hòa vốn")} = ${S.f(v.fc)} / (1 − ${S.f(v.vc)} / ${S.f(v.rev)}) = ${S.f(be, 2)}`);
    S.raw(`${T("Mức hoạt động hòa vốn")} = ${S.f(be, 2)} / ${S.f(v.rev)} = ${S.p(be / v.rev)}`);
    return [R("Doanh thu hòa vốn", be, 2), RP("Mức hoạt động hòa vốn", be / v.rev)];
  },
}, {
  id: "adv-leverage-roe", tab: "advise", title: "ROE theo cấu trúc vốn (đòn bẩy, lá chắn thuế)", kw: "cau truc von don bay tai chinh roe roa lai vay la chan thue m&m menh de 2",
  fields: [FP.num("v", "Tổng vốn (nợ + vốn chủ)", 100), FP.num("d", "Nợ vay", 60), FP.rate("rd", "Lãi suất vay", 20), FP.num("ebit", "EBIT", 50), FP.rate("t", "Thuế suất TNDN", 25)],
  expect: [[0, 0.7125, 1e-9], [1, 3, 1e-9], [2, 40.5, 1e-9]], src: "TVTC-BLPHCK",
  solve(v, S) {
    const e = v.v - v.d;
    if (!(e > 0 && v.d >= 0)) S.fail("Vốn chủ sở hữu (tổng vốn − nợ) phải dương.");
    // A loss (EBIT < interest) pays no tax, so the shield only covers interest actually offset by EBIT.
    const i = v.d * v.rd, ebt = v.ebit - i, ni = ebt - Math.max(0, ebt) * v.t, roa = v.ebit / v.v, shield = Math.min(i, Math.max(0, v.ebit)) * v.t;
    S.raw(`${T("Lãi vay")} = ${S.f(v.d)} × ${S.p(v.rd)} = ${S.f(i, 2)};  ${T("LNST")} = (${S.f(v.ebit)} − ${S.f(i, 2)}) × (1 − ${S.p(ebt > 0 ? v.t : 0)}) = ${S.f(ni, 2)}`);
    S.raw(`ROE = ${S.f(ni, 2)} / ${S.f(e)} = ${S.p(ni / e)}`);
    if (ebt >= 0) S.raw(`ROE = [ROA + (ROA − rD) × D/E] × (1 − t) = [${S.p(roa)} + (${S.p(roa)} − ${S.p(v.rd)}) × ${S.f(v.d / e, 4)}] × (1 − ${S.p(v.t)}) = ${S.p((roa + (roa - v.rd) * v.d / e) * (1 - v.t))}`);
    S.step("Lá chắn thuế = lãi vay × thuế suất; thu nhập cho cổ đông và chủ nợ = LNST + lãi vay.");
    return [RP("ROE", ni / e), R("Lá chắn thuế từ lãi vay", shield, 2), R("Thu nhập cho cổ đông và chủ nợ", ni + i, 2), RP("ROA (EBIT / tổng vốn)", roa)];
  },
}, {
  id: "adv-mm-value", tab: "advise", title: "M&M có thuế: giá trị doanh nghiệp có vay nợ", kw: "modigliani miller m&m vl vu t d la chan thue gia tri doanh nghiep",
  fields: [FP.num("vu", "Giá trị DN không vay nợ VU", 800), FP.num("d", "Nợ vay D (vĩnh viễn)", 300), FP.rate("t", "Thuế suất TNDN", 20)],
  expect: [[0, 860, 1e-9], [1, 60, 1e-9]], src: "TVTC-BLPHCK",
  solve(v, S) {
    S.raw(`VL = VU + t × D = ${S.f(v.vu)} + ${S.p(v.t)} × ${S.f(v.d)} = ${S.f(v.vu + v.t * v.d, 2)}`);
    S.step("Không có thuế (t = 0) ⇒ VL = VU: cấu trúc vốn không ảnh hưởng giá trị doanh nghiệp.");
    return [R("Giá trị DN có vay nợ VL", v.vu + v.t * v.d, 2), R("Hiện giá lá chắn thuế t × D", v.t * v.d, 2)];
  },
}, {
  id: "adv-eps-ebit", tab: "advise", title: "Điểm bàng quan EPS – EBIT (tài trợ bằng cổ phiếu hay nợ)", kw: "diem bang quan eps ebit phuong an tai tro co phieu no vay",
  fields: [FP.num("n1", "Số cổ phiếu — phương án 1", 30), FP.num("i1", "Lãi vay — phương án 1", 0), FP.num("n2", "Số cổ phiếu — phương án 2", 20),
    FP.num("i2", "Lãi vay — phương án 2", 20), FP.rate("t", "Thuế suất TNDN", 20), FP.num("ebit", "EBIT dự kiến", 120)],
  expect: [[0, 60, 1e-9], [1, 3.2, 1e-9], [2, 4, 1e-9]], src: "TVTC-BLPHCK",
  solve(v, S) {
    if (!(v.n1 > 0 && v.n2 > 0) || v.n1 === v.n2) S.fail("Số cổ phiếu hai phương án phải dương và khác nhau.");
    const x = (v.i2 * v.n1 - v.i1 * v.n2) / (v.n1 - v.n2), eps = (i, n) => (v.ebit - i) * (1 - v.t) / n;
    S.raw(`(EBIT* − ${S.f(v.i1)}) × (1 − t) / ${S.f(v.n1)} = (EBIT* − ${S.f(v.i2)}) × (1 − t) / ${S.f(v.n2)} ⇒ EBIT* = ${S.f(x, 4)}`);
    S.step("EBIT dự kiến lớn hơn EBIT* ⇒ phương án nhiều nợ hơn cho EPS cao hơn và ngược lại.");
    S.raw(`EPS1 = (${S.f(v.ebit)} − ${S.f(v.i1)}) × (1 − ${S.p(v.t)}) / ${S.f(v.n1)} = ${S.f(eps(v.i1, v.n1), 4)};  EPS2 = ${S.f(eps(v.i2, v.n2), 4)}`);
    return [R("EBIT bàng quan EBIT*", x, 4), R("EPS phương án 1", eps(v.i1, v.n1), 4), R("EPS phương án 2", eps(v.i2, v.n2), 4)];
  },
}, {
  id: "adv-soe-goodwill", tab: "advise", title: "Giá trị lợi thế kinh doanh khi cổ phần hóa (NĐ 126/2017)", kw: "loi the kinh doanh tiem nang phat trien co phan hoa xac dinh gia tri doanh nghiep trai phieu chinh phu 5 nam",
  fields: [FP.num("cap", "Vốn nhà nước theo sổ kế toán tại thời điểm định giá", 200), FP.list("ni", "LNST 3 năm liền kề trước", [40, 42, 44]),
    FP.list("eq", "Vốn chủ sở hữu 3 năm tương ứng", [290, 300, 310]), FP.rate("gov", "Lãi suất TPCP kỳ hạn 5 năm", 6)],
  expect: [[0, 0.14, 1e-9], [1, 16, 1e-9]], src: "TVTC-BLPHCK",
  solve(v, S) {
    const avg = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
    if (!v.ni.length || v.ni.length !== v.eq.length) S.fail("Nhập cùng số năm cho LNST và vốn chủ sở hữu.");
    const r = avg(v.ni) / avg(v.eq), gw = Math.max(0, v.cap * (r - v.gov));
    S.raw(`${T("Tỷ suất LNST / VCSH bình quân")} = ${S.f(avg(v.ni), 4)} / ${S.f(avg(v.eq), 4)} = ${S.p(r)}`);
    S.raw(`${T("Lợi thế kinh doanh")} = ${S.f(v.cap)} × (${S.p(r)} − ${S.p(v.gov)}) = ${S.f(v.cap * (r - v.gov), 2)}`);
    if (r <= v.gov) S.step("Tỷ suất lợi nhuận không cao hơn lãi suất TPCP 5 năm ⇒ không tính giá trị tiềm năng phát triển.");
    S.step("Từ 13/2/2026, NĐ 57/2026/NĐ-CP không còn tính giá trị tiềm năng phát triển vào giá trị doanh nghiệp cổ phần hóa.");
    return [RP("Tỷ suất LNST / VCSH bình quân 3 năm", r), R("Giá trị lợi thế kinh doanh (tiềm năng phát triển)", gw, 2)];
  },
});
