// Time value of money: FV/PV (simple, compound m times, continuous), EAR, annuities, saving plan for future spending, years to goal, IRR of a single sum / cash flow list.
const COMPOUND = [["0", "Lãi đơn"], ["1", "Gộp hằng năm"], ["2", "Gộp nửa năm"], ["4", "Gộp hằng quý"], ["12", "Gộp hằng tháng"], ["365", "Gộp hằng ngày"], ["inf", "Gộp liên tục"]];

function growth(r, n, m, S) {
  if (m === "0") { S.raw(`(1 + r × n) = 1 + ${S.p(r)} × ${S.f(n)} = ${S.f(1 + r * n, 6)}`); return 1 + r * n; }
  if (m === "inf") { S.raw(`e^(r × n) = e^(${S.f(r, 6)} × ${S.f(n)}) = ${S.f(Math.exp(r * n), 6)}`); return Math.exp(r * n); }
  const k = +m, f = (1 + r / k) ** (k * n);
  S.raw(`(1 + r/m)^(m × n) = (1 + ${S.p(r)}/${k})^${S.f(k * n)} = ${S.f(f, 6)}`);
  return f;
}

Calc.add({
  id: "tvm-fv", tab: "risk", title: "Giá trị tương lai FV (lãi đơn / gộp / liên tục)", kw: "fv gia tri tuong lai lai don lai gop lien tuc",
  fields: [FP.num("pv", "Số tiền gốc PV", 200), FP.rate("r", "Lãi suất danh nghĩa / năm", 12), FP.num("n", "Số năm", 3), FP.sel("m", "Cách tính lãi", "12", COMPOUND)],
  expect: [[0, 286.15, 0.005]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { const f = growth(v.r, v.n, v.m, S); S.raw(`FV = ${S.f(v.pv)} × ${S.f(f, 6)} = ${S.f(v.pv * f, 2)}`); return [R("Giá trị tương lai FV", v.pv * f, 2), R("Tiền lãi", v.pv * (f - 1), 2)]; },
}, {
  id: "tvm-fv-varying", tab: "risk", title: "FV khi lãi suất thay đổi từng năm", kw: "fv lai suat thay doi tung nam gui tiet kiem ghep lai",
  fields: [FP.num("pv", "Số tiền gốc PV", 10), FP.list("r", "Lãi suất từng năm (%)", [5, 7, 8]), FP.sel("m", "Số lần ghép lãi / năm", "1", [["1", "1 — hằng năm"], ["2", "2 — nửa năm"], ["4", "4 — hằng quý"], ["12", "12 — hằng tháng"]])],
  expect: [[0, 10 * 1.05 * 1.07 * 1.08, 1e-9]], src: ["PT-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const m = +v.m, f = v.r.reduce((x, r) => x * (1 + r / 100 / m) ** m, 1);
    S.raw(`FV = PV × Π(1 + rᵢ/m)^m = ${S.f(v.pv)} × ${v.r.map(r => `(1 + ${S.f(r)}%/${m})^${m}`).join(" × ")} = ${S.f(v.pv * f, 4)}`);
    return [R("Giá trị tương lai FV", v.pv * f, 4), R("Tiền lãi", v.pv * (f - 1), 4)];
  },
}, {
  id: "tvm-pv", tab: "risk", title: "Giá trị hiện tại PV", kw: "pv gia tri hien tai chiet khau",
  fields: [FP.num("fv", "Số tiền tương lai FV", 500), FP.rate("r", "Lãi suất chiết khấu / năm", 9), FP.num("n", "Số năm", 5), FP.sel("m", "Cách tính lãi", "1", COMPOUND)],
  expect: [[0, 324.97, 0.005]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { const f = growth(v.r, v.n, v.m, S); S.raw(`PV = ${S.f(v.fv)} / ${S.f(f, 6)} = ${S.f(v.fv / f, 2)}`); return [R("Giá trị hiện tại PV", v.fv / f, 2)]; },
}, {
  id: "tvm-ear", tab: "risk", title: "Lãi suất thực tế năm EAR", kw: "ear lai suat thuc te hieu dung danh nghia",
  fields: [FP.rate("r", "Lãi suất danh nghĩa / năm", 10), FP.sel("m", "Số lần ghép lãi / năm", "4", COMPOUND.slice(2))],
  expect: [[0, 0.103813, 0.000001]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const e = v.m === "inf" ? Math.exp(v.r) - 1 : (1 + v.r / +v.m) ** +v.m - 1;
    S.raw(v.m === "inf" ? `EAR = e^r − 1 = ${S.p(e, 4)}` : `EAR = (1 + ${S.p(v.r)}/${v.m})^${v.m} − 1 = ${S.p(e, 4)}`);
    return [RP("EAR", e, 4)];
  },
}, {
  id: "tvm-prepaid-rate", tab: "risk", title: "Lãi suất trả trước ↔ trả sau", kw: "lai suat tra truoc tra sau tuong duong tiet kiem chiet khau",
  fields: [FP.sel("mode", "Lãi suất đã cho là", "pre", [["pre", "Trả trước (lãi nhận ngay khi gửi)"], ["post", "Trả sau (lãi nhận cuối kỳ)"]]), FP.rate("r", "Lãi suất / kỳ", 10)],
  expect: [[0, 0.111111, 0.000001]], src: ["CBTTCK", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.mode === "pre" && !(v.r < 1)) S.fail("Lãi suất trả trước phải nhỏ hơn 100%.");
    if (v.mode === "post" && !(v.r > -1)) S.fail("Lãi suất trả sau phải lớn hơn −100%.");
    S.step("Gửi 1 đồng, lãi trả trước r ⇒ thực bỏ ra (1 − r) để cuối kỳ nhận 1 ⇒ r_post = r_pre / (1 − r_pre); ngược lại r_pre = r_post / (1 + r_post).");
    const x = v.mode === "pre" ? v.r / (1 - v.r) : v.r / (1 + v.r);
    S.raw(v.mode === "pre" ? `r_post = ${S.p(v.r)} / (1 − ${S.p(v.r)}) = ${S.p(x, 4)}` : `r_pre = ${S.p(v.r)} / (1 + ${S.p(v.r)}) = ${S.p(x, 4)}`);
    return [RP(v.mode === "pre" ? "Lãi suất trả sau tương đương" : "Lãi suất trả trước tương đương", x, 4)];
  },
}, {
  id: "tvm-equivalent-rate", tab: "risk", title: "Lãi suất kép tương đương giữa các kỳ hạn", kw: "lai suat tuong duong ky han thang nam lai kep doi ky",
  fields: [FP.rate("r", "Lãi suất của kỳ đã cho", 0.6), FP.num("n1", "Độ dài kỳ đã cho (tháng)", 1), FP.num("n2", "Độ dài kỳ cần đổi (tháng)", 12)],
  expect: [[0, 1.006 ** 12 - 1, 1e-9]], src: ["PT-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.n1 > 0) || !(v.n2 > 0)) S.fail("Độ dài kỳ phải dương.");
    if (!(v.r > -1)) S.fail("Lãi suất phải lớn hơn −100%.");
    const x = (1 + v.r) ** (v.n2 / v.n1) - 1;
    S.step("Lãi kép: 1 + r₂ = (1 + r₁)^(n₂/n₁).");
    S.raw(`r₂ = (1 + ${S.p(v.r)})^(${S.f(v.n2)}/${S.f(v.n1)}) − 1 = ${S.p(x, 4)}`);
    return [RP("Lãi suất kép tương đương của kỳ cần đổi", x, 4)];
  },
}, {
  id: "tvm-annuity", tab: "risk", title: "Niên kim (trả góp, gửi đều)", kw: "nien kim annuity tra gop gui deu dau ky cuoi ky",
  fields: [FP.sel("find", "Tìm", "pmt", [["pmt", "Số tiền mỗi kỳ từ khoản vay PV"], ["fv", "FV của dòng tiền đều"], ["pv", "PV của dòng tiền đều"]]),
    FP.num("amt", "Số tiền đã biết (PV khoản vay hoặc CF mỗi kỳ)", 600), FP.rate("r", "Lãi suất mỗi kỳ", 8), FP.num("n", "Số kỳ N", 4),
    FP.sel("due", "Thời điểm thanh toán", "end", [["end", "Cuối kỳ"], ["begin", "Đầu kỳ"]])],
  expect: [[0, 181.15, 0.005]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const k = v.due === "begin" ? 1 + v.r : 1, pvf = Fin.annuityPV(1, v.r, v.n) * k, fvf = Fin.annuityFV(1, v.r, v.n) * k;
    if (v.due === "begin") S.step("Niên kim đầu kỳ = niên kim cuối kỳ × (1 + r).");
    if (v.find === "pmt") { S.raw(`CF = PV / {[1 − (1 + r)^−N] / r} = ${S.f(v.amt)} / ${S.f(pvf, 6)} = ${S.f(v.amt / pvf, 2)}`); return [R("Số tiền mỗi kỳ", v.amt / pvf, 2)]; }
    if (v.find === "fv") { S.raw(`FV = CF × [(1 + r)^N − 1] / r = ${S.f(v.amt)} × ${S.f(fvf, 6)} = ${S.f(v.amt * fvf, 2)}`); return [R("FV niên kim", v.amt * fvf, 2)]; }
    S.raw(`PV = CF × [1 − (1 + r)^−N] / r = ${S.f(v.amt)} × ${S.f(pvf, 6)} = ${S.f(v.amt * pvf, 2)}`);
    return [R("PV niên kim", v.amt * pvf, 2)];
  },
}, {
  id: "tvm-education-saving", tab: "risk", title: "Kế hoạch tiết kiệm: gửi đều để chi đều trong tương lai", kw: "tiet kiem hoc phi dai hoc be minh gui deu sinh nhat chi tieu tuong lai nien kim",
  fields: [FP.num("goal", "Số tiền cần chi mỗi năm (đầu năm)", 30000), FP.num("k", "Số năm chi (số lần chi)", 6),
    FP.num("n", "Số lần gửi (cuối mỗi năm; lần chi đầu trùng lần gửi cuối)", 15), FP.rate("r", "Lãi suất / năm", 5)],
  expect: [[0, 159884.3, 0.05], [1, 7409.4, 0.01]], src: ["CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.r > 0)) S.fail("Lãi suất phải lớn hơn 0.");
    if (!(Number.isInteger(v.k) && v.k >= 1) || !(Number.isInteger(v.n) && v.n >= 1)) S.fail("Số năm chi và số lần gửi phải là số nguyên ≥ 1.");
    const need = v.goal * (1 + Fin.annuityPV(1, v.r, v.k - 1)), fvf = Fin.annuityFV(1, v.r, v.n);
    S.step("Bước 1 — số tiền cần có tại thời điểm chi lần đầu = PV niên kim đầu kỳ của {k} lần chi.", { k: S.f(v.k, 0) });
    S.raw(`C × [1 + (1 − (1 + r)^−(k − 1)) / r] = ${S.f(v.goal)} × [1 + ${S.f(Fin.annuityPV(1, v.r, v.k - 1), 6)}] = ${S.f(need, 2)}`);
    S.step("Bước 2 — số tiền gửi mỗi lần = số tiền cần có / FV niên kim cuối kỳ {n} lần gửi.", { n: S.f(v.n, 0) });
    S.raw(`A = ${S.f(need, 2)} / {[(1 + ${S.p(v.r)})^${S.f(v.n, 0)} − 1] / ${S.p(v.r)}} = ${S.f(need, 2)} / ${S.f(fvf, 6)} = ${S.f(need / fvf, 2)}`);
    return [R("Số tiền cần có khi bắt đầu chi", need, 2), R("Số tiền gửi mỗi lần", need / fvf, 2)];
  },
}, {
  id: "tvm-years-to-goal", tab: "risk", title: "Số năm để khoản tiền đạt mục tiêu", kw: "bao nhieu nam thoi gian dat muc tieu gui tiet kiem nhan doi ln",
  fields: [FP.num("pv", "Số tiền hiện có PV", 200), FP.num("fv", "Số tiền mục tiêu FV", 1000), FP.rate("r", "Lãi suất danh nghĩa / năm", 12), FP.sel("m", "Cách tính lãi", "1", COMPOUND)],
  expect: [[0, Math.log(5) / Math.log(1.12), 1e-9]], src: ["CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!(v.pv > 0) || !(v.fv > v.pv)) S.fail("Cần 0 < PV < FV.");
    if (!(v.r > 0)) S.fail("Lãi suất phải lớn hơn 0.");
    const x = v.fv / v.pv, k = +v.m;
    const n = v.m === "0" ? (x - 1) / v.r : v.m === "inf" ? Math.log(x) / v.r : Math.log(x) / (k * Math.log(1 + v.r / k));
    if (v.m === "0") S.raw(`n = (FV/PV − 1) / r = (${S.f(x, 6)} − 1) / ${S.p(v.r)} = ${S.f(n, 4)}`);
    else if (v.m === "inf") S.raw(`n = ln(FV/PV) / r = ln ${S.f(x, 6)} / ${S.p(v.r)} = ${S.f(n, 4)}`);
    else S.raw(`n = ln(FV/PV) / [m × ln(1 + r/m)] = ln ${S.f(x, 6)} / [${k} × ln(1 + ${S.p(v.r)}/${k})] = ${S.f(n, 4)}`);
    return [R("Số năm cần thiết", n, 4)];
  },
}, {
  id: "tvm-irr-single", tab: "risk", title: "IRR khoản đầu tư 1 lần (mua – bán)", kw: "irr lai suat noi bo mua ban dat",
  fields: [FP.num("pv", "Số tiền bỏ ra", 10000), FP.num("fv", "Số tiền nhận về", 20000), FP.num("n", "Số năm", 8), { ...FP.rate("k", "Chi phí cơ hội (tuỳ chọn)", 8), opt: true }],
  expect: [[0, 0.090508, 0.000001]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const irr = (v.fv / v.pv) ** (1 / v.n) - 1, out = [RP("IRR", irr)];
    S.raw(`IRR = (${S.f(v.fv)} / ${S.f(v.pv)})^(1/${S.f(v.n)}) − 1 = ${S.p(irr)}`);
    if (v.k > 0) {
      const txt = irr > v.k ? T("IRR > chi phí cơ hội ⇒ nên đầu tư") : T("IRR ≤ chi phí cơ hội ⇒ không nên đầu tư");
      S.step("NPV = {fv} / (1 + {k})^{n} − {pv} = {npv} ⇒ {t}", { fv: S.f(v.fv), k: S.p(v.k), n: S.f(v.n), pv: S.f(v.pv), npv: S.f(v.fv / (1 + v.k) ** v.n - v.pv, 2), t: txt });
      out.push(RT("Kết luận", txt));
    }
    return out;
  },
}, {
  id: "tvm-npv-irr", tab: "risk", title: "NPV & IRR dòng tiền", kw: "npv irr dong tien du an",
  fields: [FP.list("cfs", "Dòng tiền CF0, CF1, … (CF0 âm)", [-1000, 300, 400, 500]), FP.rate("k", "Tỷ lệ chiết khấu", 10)],
  expect: [[1, 0.088963, 0.000001]], src: ["PT-DT-CK", "QLQ", "TVTC-BLPHCK", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const npv = Fin.npv(v.k, v.cfs), irr = Fin.irr(v.cfs);
    S.raw("NPV = " + v.cfs.map((c, t) => `${S.f(c)}/${S.f(1 + v.k, 4)}^${t}`).join(" + ") + ` = ${S.f(npv, 2)}`);
    if (irr == null) S.fail("Không tìm được IRR (dòng tiền không đổi dấu hoặc không có nghiệm).");
    S.step("IRR là lãi suất làm NPV = 0: {x}", { x: S.p(irr, 4) });
    return [R("NPV", npv, 2), RP("IRR", irr, 4)];
  },
});
