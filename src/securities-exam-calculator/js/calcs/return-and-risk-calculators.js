// Holding-period / annualised / net-of-fee / geometric / real returns, scenario & sample risk, two-asset portfolio, beta.
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

Calc.add({
  id: "ret-hpr", tab: "risk", title: "Mức sinh lời kỳ đầu tư HPR & theo năm", kw: "hpr tong muc sinh loi ky nam hoa co tuc",
  fields: [FP.num("p0", "Giá mua P0", 40000), FP.num("p1", "Giá bán P1", 43000), FP.num("d", "Cổ tức nhận được", 2000), FP.num("n", "Thời gian nắm giữ (năm)", 1), FP.num("q", "Số cổ phiếu (tuỳ chọn)", "", { opt: true })],
  expect: [[0, 0.125, 1e-9]], src: ["PT-DT-CK", "QLQ", "CBTTCK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const hpr = (v.p1 - v.p0 + v.d) / v.p0, ann = (1 + hpr) ** (1 / v.n) - 1, out = [RP("HPR", hpr), RP("Mức sinh lời theo năm", ann)];
    S.raw(`HPR = (P1 − P0 + D) / P0 = (${S.f(v.p1)} − ${S.f(v.p0)} + ${S.f(v.d)}) / ${S.f(v.p0)} = ${S.p(hpr)}`);
    if (v.n !== 1) S.raw(`R = (1 + HPR)^(1/n) − 1 = ${S.f(1 + hpr, 6)}^(1/${S.f(v.n)}) − 1 = ${S.p(ann)}`);
    if (Number.isFinite(v.q)) {
      S.step("Thu nhập = lãi vốn {g} + cổ tức {d} = {t}", { g: S.f((v.p1 - v.p0) * v.q), d: S.f(v.d * v.q), t: S.f((v.p1 - v.p0 + v.d) * v.q) });
      out.push(R("Tổng thu nhập", (v.p1 - v.p0 + v.d) * v.q, 2));
    }
    return out;
  },
}, {
  id: "ret-net-fees", tab: "risk", title: "Lợi nhuận ròng sau phí & thuế", kw: "phi giao dich thue ban loi nhuan rong",
  fields: [FP.num("q", "Số cổ phiếu", 4000), FP.num("pb", "Giá mua", 25000), FP.num("ps", "Giá bán", 28000), FP.rate("fee", "Phí mỗi lần mua/bán", 0.2), FP.rate("tax", "Thuế TNCN trên giá trị bán", 0.1), FP.num("d", "Cổ tức tiền mỗi cp", 0)],
  expect: [[0, 0.1146, 0.00005]], src: ["PT-DT-CK", "MG-DT-CK", "CCHN-PTTC"],
  solve(v, S) {
    const buy = v.q * v.pb, sell = v.q * v.ps, fb = buy * v.fee, fs = sell * v.fee, tx = sell * v.tax, prof = sell - buy + v.q * v.d - fb - fs - tx;
    S.step("Phí mua {a}; phí bán {b}; thuế bán {c}; tổng chi phí {t}", { a: S.f(fb), b: S.f(fs), c: S.f(tx), t: S.f(fb + fs + tx) });
    S.step("Tiền mua = {b}; tiền bán ròng = {s}", { b: S.f(buy + fb), s: S.f(sell - fs - tx) });
    S.raw(`R = (${S.f(sell - buy + v.q * v.d)} − ${S.f(fb + fs + tx)}) / ${S.f(buy)} = ${S.p(prof / buy)}`);
    return [RP("Mức sinh lời ròng (trên vốn mua)", prof / buy), R("Lợi nhuận ròng", prof, 0), R("Tổng phí + thuế", fb + fs + tx, 0)];
  },
}, {
  id: "ret-geometric", tab: "risk", title: "Bình quân cộng & bình quân nhân", kw: "binh quan nhan cong geometric arithmetic mean",
  fields: [FP.list("rs", "Mức sinh lời từng năm (%)", [25, -20, 10])],
  expect: [[0, 0.032280, 0.000001], [1, 0.05, 1e-9]], src: ["PT-DT-CK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const rs = v.rs.map(x => x / 100), prod = rs.reduce((p, r) => p * (1 + r), 1), g = prod ** (1 / rs.length) - 1;
    S.raw(`[${rs.map(r => S.f(1 + r, 4)).join(" × ")}]^(1/${rs.length}) − 1 = ${S.f(prod, 6)}^(1/${rs.length}) − 1 = ${S.p(g)}`);
    S.raw(`(${v.rs.map(x => S.f(x) + "%").join(" + ")}) / ${rs.length} = ${S.p(mean(rs))}`);
    return [RP("Bình quân nhân", g), RP("Bình quân cộng", mean(rs))];
  },
}, {
  id: "ret-real", tab: "risk", title: "Lợi suất thực (Fisher)", kw: "fisher lam phat loi suat thuc",
  fields: [FP.rate("rn", "Lợi suất danh nghĩa", 11), FP.rate("inf", "Lạm phát", 4)],
  expect: [[0, 0.067308, 0.000001]], src: ["PT-DT-CK", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const rr = (1 + v.rn) / (1 + v.inf) - 1;
    S.raw(`Rr = (1 + ${S.p(v.rn)}) / (1 + ${S.p(v.inf)}) − 1 = ${S.p(rr)}  (≈ ${S.p(v.rn - v.inf)})`);
    return [RP("Lợi suất thực (chính xác)", rr), RP("Gần đúng Rn − i", v.rn - v.inf)];
  },
}, {
  id: "risk-scenarios", tab: "risk", title: "Lợi suất kỳ vọng & độ lệch chuẩn (kịch bản)", kw: "xac suat ky vong phuong sai do lech chuan tinh huong",
  fields: [FP.list("p", "Xác suất từng kịch bản", [0.3, 0.4, 0.3]), FP.list("r", "Mức sinh lời từng kịch bản (%)", [-5, 12, 25])],
  expect: [[0, 0.108, 1e-9], [1, 0.116602, 0.000001]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "MG-DT-CK", "CCHN-MGCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    if (v.p.length !== v.r.length) S.fail("Hai danh sách phải cùng số phần tử.");
    const sp = v.p.reduce((a, b) => a + b, 0);
    if (Math.abs(sp - 1) > 1e-6) S.fail("Tổng xác suất phải bằng 1 (đang là {s}).", { s: S.f(sp) });
    const r = v.r.map(x => x / 100), e = r.reduce((s, x, i) => s + v.p[i] * x, 0), vr = r.reduce((s, x, i) => s + v.p[i] * (x - e) ** 2, 0);
    S.raw(`E(R) = Σ pᵢRᵢ = ${r.map((x, i) => `${S.f(v.p[i])} × ${S.p(x)}`).join(" + ")} = ${S.p(e)}`);
    S.raw(`σ² = Σ pᵢ[Rᵢ − E(R)]² = ${S.f(vr, 6)};  σ = ${S.p(Math.sqrt(vr))}`);
    return [RP("Lợi suất kỳ vọng E(R)", e), RP("Độ lệch chuẩn σ", Math.sqrt(vr)), R("Phương sai σ²", vr, 6)];
  },
}, {
  id: "risk-sample", tab: "risk", title: "Trung bình & độ lệch chuẩn từ số liệu quá khứ", kw: "mau lich su do lech chuan phuong sai n-1",
  fields: [FP.list("r", "Mức sinh lời các kỳ (%)", [10, -5, 15, 8])],
  expect: [[0, 0.07, 1e-9], [1, 0.085245, 0.000001]], src: ["PT-DT-CK", "QLQ", "PL-CK-TTCK", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const r = v.r.map(x => x / 100), n = r.length, m = mean(r), ss = r.reduce((s, x) => s + (x - m) ** 2, 0);
    if (n < 2) S.fail("Cần ít nhất 2 số liệu.");
    S.raw(`R̄ = ${S.p(m)};  Σ(Rᵢ − R̄)² = ${S.f(ss, 6)}`);
    S.raw(`σ (n − 1) = √(${S.f(ss, 6)} / ${n - 1}) = ${S.p(Math.sqrt(ss / (n - 1)))};  σ (n) = ${S.p(Math.sqrt(ss / n))}`);
    return [RP("Trung bình", m), RP("Độ lệch chuẩn mẫu (n − 1)", Math.sqrt(ss / (n - 1))), RP("Độ lệch chuẩn tổng thể (n)", Math.sqrt(ss / n))];
  },
}, {
  id: "risk-two-asset", tab: "risk", title: "Danh mục 2 tài sản: lợi suất & rủi ro", kw: "danh muc hai tai san he so tuong quan hiep phuong sai",
  fields: [FP.rate("w", "Tỷ trọng tài sản A", 60), FP.rate("sa", "Độ lệch chuẩn A", 20), FP.rate("sb", "Độ lệch chuẩn B", 10), FP.num("rho", "Hệ số tương quan ρ", 0.2),
    { ...FP.rate("ea", "Lợi suất kỳ vọng A (tuỳ chọn)", 0), opt: true }, { ...FP.rate("eb", "Lợi suất kỳ vọng B (tuỳ chọn)", 0), opt: true }],
  expect: [[0, 0.133866, 0.000001]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) {
    const wb = 1 - v.w, cov = v.rho * v.sa * v.sb, vr = v.w ** 2 * v.sa ** 2 + wb ** 2 * v.sb ** 2 + 2 * v.w * wb * cov;
    S.raw(`Cov = ρ × σA × σB = ${S.f(cov, 6)}`);
    S.raw(`σp² = ${S.f(v.w)}² × ${S.f(v.sa)}² + ${S.f(wb)}² × ${S.f(v.sb)}² + 2 × ${S.f(v.w)} × ${S.f(wb)} × ${S.f(cov, 6)} = ${S.f(vr, 6)};  σp = ${S.p(Math.sqrt(vr))}`);
    const ep = v.w * v.ea + wb * v.eb;
    if (ep) S.raw(`E(Rp) = ${S.f(v.w)} × ${S.p(v.ea)} + ${S.f(wb)} × ${S.p(v.eb)} = ${S.p(ep)}`);
    const out = [RP("Độ lệch chuẩn danh mục", Math.sqrt(vr)), R("Hiệp phương sai", cov, 6)];
    if (Number.isFinite(ep)) out.push(RP("Lợi suất kỳ vọng danh mục", ep));
    return out;
  },
}, {
  id: "risk-beta", tab: "risk", title: "Hệ số beta", kw: "beta hiep phuong sai thi truong",
  fields: [FP.num("cov", "Cov(i, m)", 0.018), FP.rate("sm", "Độ lệch chuẩn thị trường σm", 15)],
  expect: [[0, 0.8, 1e-9]], src: ["PT-DT-CK", "QLQ", "CCHN-QLQ", "CCHN-PTTC"],
  solve(v, S) { S.raw(`β = Cov / σm² = ${S.f(v.cov, 6)} / ${S.f(v.sm, 4)}² = ${S.f(v.cov / v.sm ** 2, 4)}`); return [R("Beta", v.cov / v.sm ** 2, 4)]; },
}, {
  id: "risk-time-scaling", tab: "risk", title: "Quy đổi độ lệch chuẩn, phương sai & Sharpe theo thời gian (√T)",
  kw: "quy doi do lech chuan theo nam can bac hai thoi gian sqrt 12 52 phuong sai thang tuan sharpe quy nam",
  fields: [FP.rate("s", "Độ lệch chuẩn theo kỳ gốc σ", 5), FP.num("t1", "Độ dài kỳ gốc (tháng, tuần, ngày…)", 1), FP.num("t2", "Độ dài kỳ cần quy đổi (cùng đơn vị)", 12),
    FP.num("sh", "Hệ số Sharpe theo kỳ gốc", 0.2), { ...FP.rate("rp", "Lợi suất kỳ gốc (quy Sharpe kiểu lãi kép)", 0), opt: true }, { ...FP.rate("rf", "Lãi suất phi rủi ro kỳ gốc", 0), opt: true }],
  expect: [[1, 0.173205, 0.000001], [2, 0.03, 1e-9], [3, 0.69282, 0.00001]], src: ["QLQ", "CCHN-QLQ"],
  solve(v, S) {
    if (!(v.t1 > 0 && v.t2 > 0)) S.fail("Độ dài kỳ phải lớn hơn 0.");
    const k = v.t2 / v.t1, sq = Math.sqrt(k), s2 = v.s * sq, out = [R("Hệ số quy đổi √(T₂/T₁)", sq, 4), RP("Độ lệch chuẩn quy đổi", s2), RP("Phương sai quy đổi", s2 ** 2, 4), R("Sharpe quy đổi", v.sh * sq, 4)];
    S.step("Các kỳ độc lập ⇒ phương sai tỷ lệ với thời gian, độ lệch chuẩn tỷ lệ với căn bậc hai thời gian.");
    S.raw(`σ₂ = σ₁ × √(T₂/T₁) = ${S.p(v.s)} × √(${S.f(v.t2)}/${S.f(v.t1)}) = ${S.p(v.s)} × ${S.f(sq, 4)} = ${S.p(s2)}`);
    S.raw(`σ₂² = σ₁² × T₂/T₁ = ${S.f(v.s ** 2, 6)} × ${S.f(k, 4)} = ${S.f(s2 ** 2, 6)}`);
    S.raw(`Sharpe₂ = Sharpe₁ × √(T₂/T₁) = ${S.f(v.sh, 4)} × ${S.f(sq, 4)} = ${S.f(v.sh * sq, 4)}`);
    if (v.rp || v.rf) {
      if (!(Number.isFinite(v.rp) && Number.isFinite(v.rf) && s2 > 0)) S.fail("Sharpe lãi kép cần nhập cả Rp, Rf và độ lệch chuẩn lớn hơn 0.");
      const rp =(1 + v.rp) ** k - 1, rf = (1 + v.rf) ** k - 1, sh = (rp - rf) / s2;
      S.step("Cách quy năm từng thành phần (lãi kép cho lợi suất, √T cho độ lệch chuẩn) rồi mới tính Sharpe:");
      S.raw(`Rp = (1 + ${S.p(v.rp)})^${S.f(k, 4)} − 1 = ${S.p(rp)};  Rf = ${S.p(rf)};  Sharpe = (${S.p(rp)} − ${S.p(rf)}) / ${S.p(s2)} = ${S.f(sh, 4)}`);
      out.push(R("Sharpe quy đổi (lãi kép từng thành phần)", sh, 4));
    }
    return out;
  },
}, {
  id: "risk-normal-interval", tab: "risk", title: "Khoảng lợi suất theo phân phối chuẩn (68–95–99,7)", kw: "phan phoi chuan khoang tin cay 68 95 99.7 sigma xac suat loi suat",
  fields: [FP.rate("mu", "Lợi suất trung bình μ", 12), FP.rate("s", "Độ lệch chuẩn σ", 8),
    FP.sel("z", "Số độ lệch chuẩn (xác suất)", "2", [["1", "±1σ ≈ 68,27%"], ["1.645", "±1,645σ = 90%"], ["1.96", "±1,96σ = 95%"], ["2", "±2σ ≈ 95,45%"], ["2.576", "±2,576σ = 99%"], ["3", "±3σ ≈ 99,73%"]])],
  expect: [[0, -0.04, 1e-9], [1, 0.28, 1e-9]], src: "CCHN-QLQ",
  solve(v, S) {
    const z = Number(v.z), lo = v.mu - z * v.s, hi = v.mu + z * v.s;
    S.raw(`μ ± z × σ = ${S.p(v.mu)} ± ${S.f(z, 3)} × ${S.p(v.s)} ⇒ [${S.p(lo)}; ${S.p(hi)}]`);
    S.step("Quy tắc 68–95–99,7: ±1σ ≈ 68%, ±2σ ≈ 95%, ±3σ ≈ 99,7% các kết quả nằm trong khoảng.");
    return [RP("Cận dưới", lo), RP("Cận trên", hi)];
  },
});
