// Symbolic formulas for tab "risk" — returns, risk measures & VaR (13 specs).
FormulaSheet.add({
  "ret-hpr": {
    f: [
      "HPR = (P1 − P0 + D) / P0",
      "R_year = (1 + HPR)^(1 / n) − 1",
    ],
    n: { P0: "giá mua", P1: "giá bán", D: "cổ tức", n: "số năm nắm giữ" },
  },
  "ret-net-fees": {
    f: [
      "Net = (P_s − P_b + D) × Q − f_b − f_s − tax;  R = Net / (Q × P_b)",
      "f_b = Q·P_b·fee;  f_s = Q·P_s·fee;  tax = Q·P_s·t",
    ],
    n: { P_b: "giá mua", P_s: "giá bán", fee: "phí giao dịch", t: "thuế bán" },
  },
  "ret-geometric": {
    f: [
      "G = [Π(1 + r_i)]^(1 / n) − 1;  A = (Σ r_i) / n",
    ],
    n: { G: "bình quân nhân", A: "bình quân cộng", n: "số kỳ" },
  },
  "ret-real": {
    f: [
      "R_real = (1 + R_nom) / (1 + i) − 1  (≈ R_nom − i)",
    ],
    n: { R_nom: "lợi suất danh nghĩa", i: "lạm phát" },
  },
  "risk-scenarios": {
    f: [
      "E(R) = Σ(p_i × R_i)",
      "σ² = Σ p_i × [R_i − E(R)]²;  σ = √(σ²)",
    ],
    n: { p_i: "xác suất kịch bản i", R_i: "lợi suất kịch bản i" },
  },
  "risk-sample": {
    f: [
      "R_bar = (Σ R_i) / n",
      "σ_sample = √[Σ(R_i − R_bar)² / (n − 1)];  σ_pop = √[Σ(R_i − R_bar)² / n]",
    ],
    n: { n: "số quan sát" },
  },
  "risk-two-asset": {
    f: [
      "Cov = ρ × σ_A × σ_B;  E(R_p) = w_A × E_A + (1 − w_A) × E_B",
      "σ_p² = w_A²·σ_A² + w_B²·σ_B² + 2·w_A·w_B·Cov;  σ_p = √(σ_p²)",
    ],
    n: { w_A: "tỷ trọng A", w_B: "1 − w_A", ρ: "hệ số tương quan" },
  },
  "risk-beta": {
    f: [
      "β = Cov(i, m) / σ_m²",
    ],
    n: { σ_m: "độ lệch chuẩn thị trường" },
  },
  "risk-time-scaling": {
    f: [
      "k = T2 / T1;  σ_2 = σ_1 × √k;  σ_2² = σ_1² × k",
      "Sharpe_2 = Sharpe_1 × √k  (lãi kép: [(1+Rp)^k − (1+Rf)^k] / σ_2)",
    ],
    n: { T1: "độ dài kỳ gốc", T2: "độ dài kỳ quy đổi" },
  },
  "risk-normal-interval": {
    f: [
      "CI = [μ − z × σ;  μ + z × σ]",
    ],
    n: { μ: "lợi suất trung bình", σ: "độ lệch chuẩn", z: "1 / 1,645 / 1,96 / 2 / 2,576 / 3" },
  },
  "risk-var": {
    f: [
      "VaR(1) = z × σ × V;  VaR(T) = VaR(1) × √T",
    ],
    n: { z: "1,282 (90%) / 1,645 (95%) / 2,326 (99%)", σ: "độ lệch chuẩn 1 ngày", V: "giá trị DM" },
  },
  "risk-portfolio-value": {
    f: [
      "w_i = V_i / ΣV_j;  E(R_p) = Σ(w_i × R_i)",
    ],
    n: { V_i: "giá trị đầu tư CP i", R_i: "mức sinh lời CP i" },
  },
  "risk-two-asset-weights": {
    f: [
      "w_A = (E* − E_B) / (E_A − E_B);  w_B = 1 − w_A",
      "w_A(min) = (σ_B² − Cov) / (σ_A² + σ_B² − 2·Cov)",
    ],
    n: { "E*": "lợi suất mục tiêu", Cov: "Cov(A, B)" },
  },
});
