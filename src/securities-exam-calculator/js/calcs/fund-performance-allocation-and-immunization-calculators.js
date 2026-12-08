// M²/T²/appraisal ratio, time-weighted vs Dietz return, constant-mix rebalancing, two-bond immunization, duration gap.
const tradeSide = n => (Math.abs(n) < 1e-9 ? T("Không giao dịch") : n < 0 ? T("Bán") : T("Mua"));

Calc.add({
  id: "perf-m2-appraisal", tab: "risk", title: "M², T² & tỷ số thẩm định (appraisal ratio)", kw: "m2 modigliani t2 treynor appraisal ratio ty so tham dinh rui ro rieng danh gia hieu qua quy",
  fields: [FP.rate("rp", "Lợi suất danh mục Rp", 35), FP.num("beta", "Beta danh mục", 1.2), FP.rate("sp", "Độ lệch chuẩn danh mục σp", 42), FP.rate("se", "Rủi ro riêng σ(e)", 18),
    FP.rate("rm", "Lợi suất thị trường Rm", 28), FP.rate("sm", "Độ lệch chuẩn thị trường σM", 30), FP.rate("rf", "Lãi suất phi rủi ro Rf", 6)],
  expect: [[0, -0.012857, 0.000001], [2, 0.026, 1e-9], [3, 0.144444, 0.000001]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (!v.sp || !v.beta || !v.se) S.fail("σp, beta và σ(e) phải khác 0.");
    const m2 = v.rf + (v.rp - v.rf) * v.sm / v.sp - v.rm, t2 = (v.rp - v.rf) / v.beta - (v.rm - v.rf), a = v.rp - (v.rf + v.beta * (v.rm - v.rf));
    S.raw(`M² = Rf + (Rp − Rf) × σM / σp − Rm = ${S.p(v.rf)} + ${S.p(v.rp - v.rf)} × ${S.p(v.sm)} / ${S.p(v.sp)} − ${S.p(v.rm)} = ${S.p(m2)}`);
    S.raw(`T² = (Rp − Rf) / β − (Rm − Rf) = ${S.p((v.rp - v.rf) / v.beta)} − ${S.p(v.rm - v.rf)} = ${S.p(t2)}`);
    S.raw(`α = Rp − [Rf + β(Rm − Rf)] = ${S.p(v.rp)} − ${S.p(v.rf + v.beta * (v.rm - v.rf))} = ${S.p(a)};  AR = α / σ(e) = ${S.f(a / v.se, 4)}`);
    S.step("M², T², α > 0 ⇒ quỹ vượt thị trường sau khi điều chỉnh rủi ro; tỷ số thẩm định đo alpha trên mỗi đơn vị rủi ro riêng.");
    return [RP("M²", m2), RP("T²", t2), RP("Alpha Jensen", a), R("Tỷ số thẩm định α / σ(e)", a / v.se, 4)];
  },
}, {
  id: "perf-twr-dietz", tab: "risk", title: "Lợi suất theo thời gian (TWR) & phương pháp Dietz", kw: "time weighted return twr dietz mwr dong tien vao ra danh gia hieu qua quy nav",
  fields: [FP.num("v0", "Giá trị đầu kỳ", 100), FP.list("ends", "Giá trị cuối từng kỳ con", [104, 130.2]), { ...FP.list("cf", "Dòng tiền vào (+) / ra (−) đầu kỳ con 2, 3…", [20]), opt: true }],
  expect: [[0, 0.092, 1e-9], [1, 0.092727, 0.000001]], src: ["QLQ", "PL-CK-TTCK", "CCHN-MGCK", "CCHN-QLQ"],
  solve(v, S) {
    if (v.cf.length !== v.ends.length - 1) S.fail("Số dòng tiền phải bằng số kỳ con trừ 1.");
    let start = v.v0, g = 1;
    v.ends.forEach((e, i) => {
      const r = e / start - 1;
      S.raw(`r${i + 1} = ${S.f(e)} / ${S.f(start)} − 1 = ${S.p(r)}`);
      g *= 1 + r; start = e + (v.cf[i] || 0);
    });
    const twr = g - 1, flow = v.cf.reduce((s, c) => s + c, 0), end = v.ends[v.ends.length - 1], dz = (end - v.v0 - flow) / (v.v0 + 0.5 * flow);
    S.raw(`TWR = Π(1 + rᵢ) − 1 = ${S.p(twr)}`);
    S.raw(`Dietz = (V₁ − V₀ − ΣCF) / (V₀ + ½ΣCF) = (${S.f(end)} − ${S.f(v.v0)} − ${S.f(flow)}) / (${S.f(v.v0)} + ${S.f(0.5 * flow)}) = ${S.p(dz)}`);
    S.step("TWR loại bỏ ảnh hưởng của dòng tiền nhà đầu tư ⇒ dùng để đánh giá người quản lý quỹ.");
    return [RP("Lợi suất theo thời gian TWR", twr), RP("Lợi suất Dietz", dz)];
  },
}, {
  id: "alloc-rebalance", tab: "risk", title: "Tái cân bằng danh mục tỷ trọng cố định", kw: "tai can bang constant mix phan bo tai san ty trong co dinh co phieu trai phieu",
  fields: [FP.num("val", "Giá trị danh mục đầu kỳ", 30), FP.rate("w", "Tỷ trọng cổ phiếu mục tiêu", 60), FP.rate("rs", "Lợi suất cổ phiếu trong kỳ", 4), FP.rate("rb", "Lợi suất trái phiếu trong kỳ", -0.5)],
  expect: [[1, 18.396, 1e-9], [2, 0.324, 1e-9]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    const s1 = v.val * v.w * (1 + v.rs), b1 = v.val * (1 - v.w) * (1 + v.rb), tot = s1 + b1, target = tot * v.w, trade = s1 - target;
    S.raw(`CP = ${S.f(v.val * v.w, 4)} × (1 + ${S.p(v.rs)}) = ${S.f(s1, 4)};  TP = ${S.f(v.val * (1 - v.w), 4)} × (1 + ${S.p(v.rb)}) = ${S.f(b1, 4)};  Σ = ${S.f(tot, 4)}`);
    S.raw(`CP* = ${S.p(v.w)} × ${S.f(tot, 4)} = ${S.f(target, 4)};  ΔCP = ${S.f(s1, 4)} − ${S.f(target, 4)} = ${S.f(trade, 4)}`);
    S.step("Chiến lược tỷ trọng cố định bán tài sản vừa tăng giá, mua tài sản vừa giảm giá.");
    return [R("Giá trị danh mục cuối kỳ", tot, 4), R("Giá trị cổ phiếu mục tiêu", target, 4), R("Giá trị cổ phiếu cần giao dịch", Math.abs(trade), 4),
      RT("Giao dịch cổ phiếu", tradeSide(-trade))];
  },
}, {
  id: "bond-immunize-two", tab: "bond", title: "Phòng vệ lãi suất (immunization) bằng 2 trái phiếu", kw: "immunization phong ve lai suat ky dau tu duration bang thoi han hai trai phieu ty trong",
  fields: [FP.rate("ca", "Lãi suất coupon trái phiếu A", 0), FP.num("ta", "Kỳ hạn A (năm)", 3), FP.rate("cb", "Lãi suất coupon trái phiếu B", 6), FP.num("tb", "Kỳ hạn B (năm)", 2),
    FP.rate("y", "Lợi suất thị trường", 10), FP.num("h", "Kỳ đầu tư / thời hạn nghĩa vụ (năm)", 2.5), FP.num("amt", "Số tiền đầu tư", 100)],
  expect: [[1, 1.941385, 0.000001], [2, 0.527685, 0.000001]], src: ["QLQ", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    let da, db;
    try { da = Bond.duration(100, v.ca, v.y, v.ta, 1).mac; db = Bond.duration(100, v.cb, v.y, v.tb, 1).mac; } catch { S.fail("Kỳ hạn phải là số năm nguyên ≥ 1."); }
    if (Math.abs(da - db) < 1e-12) S.fail("Hai trái phiếu cùng duration — không giải được tỷ trọng.");
    const w = (v.h - db) / (da - db);
    S.raw(`DA = ${S.f(da, 4)};  DB = ${S.f(db, 4)}`);
    S.raw(`wA × DA + (1 − wA) × DB = H ⇒ wA = (H − DB) / (DA − DB) = (${S.f(v.h)} − ${S.f(db, 4)}) / (${S.f(da, 4)} − ${S.f(db, 4)}) = ${S.p(w)}`);
    if (w < 0 || w > 1) S.step("Tỷ trọng ngoài [0; 1] ⇒ phải bán khống một trái phiếu; nên chọn cặp có duration nằm hai phía kỳ đầu tư.");
    S.step("Khi lãi suất thay đổi phải tái cân bằng để duration danh mục luôn bằng kỳ đầu tư còn lại.");
    return [R("Duration A", da, 4), R("Duration B", db, 4), RP("Tỷ trọng A", w), R("Tiền đầu tư vào A", w * v.amt, 4), R("Tiền đầu tư vào B", (1 - w) * v.amt, 4)];
  },
}, {
  id: "bond-duration-gap", tab: "bond", title: "Khe hở duration & biến động vốn chủ sở hữu", kw: "khe ho duration duration gap tai san no phai tra von chu so huu lai suat thay doi alm",
  fields: [FP.num("a", "Tổng tài sản A", 1000), FP.num("da", "Duration tài sản DA", 4), FP.num("l", "Nợ phải trả L", 920), FP.num("dl", "Duration nợ DL", 2),
    FP.rate("y", "Lãi suất hiện tại", 8), FP.rate("dy", "Mức thay đổi lãi suất Δy", 1)],
  expect: [[2, -20, 1e-9], [3, 60, 1e-9], [4, 1.84, 1e-9]], src: ["QLQ", "PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (!v.a) S.fail("Tổng tài sản phải khác 0.");
    const gap = v.da - v.dl * v.l / v.a, de = -gap * v.a * v.dy / (1 + v.y), e = v.a - v.l;
    S.raw(`DGAP = DA − DL × L / A = ${S.f(v.da)} − ${S.f(v.dl)} × ${S.f(v.l)} / ${S.f(v.a)} = ${S.f(gap, 4)}`);
    S.raw(`ΔE = −DGAP × A × Δy / (1 + y) = −${S.f(gap, 4)} × ${S.f(v.a)} × ${S.p(v.dy)} / (1 + ${S.p(v.y)}) = ${S.f(de, 4)}`);
    S.raw(`DA* = DL × L / A = ${S.f(v.dl * v.l / v.a, 4)}`);
    S.step("DGAP > 0: lãi suất tăng làm giảm vốn chủ sở hữu; đưa DGAP về 0 để phòng vệ vốn chủ sở hữu.");
    return [R("Vốn chủ sở hữu ban đầu", e, 4), R("Khe hở duration DGAP", gap, 4), R("Thay đổi vốn chủ sở hữu ΔE", de, 4), R("Vốn chủ sở hữu sau thay đổi", e + de, 4),
      R("Duration tài sản để phòng vệ DA*", v.dl * v.l / v.a, 4)];
  },
});
