// Symbolic formulas for tab "risk" — CAPM, performance, allocation & APT (14 specs).
FormulaSheet.add({
  "capm": {
    f: [
      "E(R_i) = R_f + β × (R_m − R_f)",
      "α = E_pred − E(R_i)  (α > 0 ⇒ định giá thấp)",
    ],
    n: { R_f: "lãi suất phi rủi ro", R_m: "lợi suất thị trường", E_pred: "lợi suất dự báo" },
  },
  "capm-beta": {
    f: [
      "β = [E(R_i) − R_f] / (R_m − R_f)",
    ],
    n: { R_f: "lãi suất phi rủi ro", R_m: "lợi suất thị trường" },
  },
  "capm-price": {
    f: [
      "r = R_f + β × (R_m − R_f);  P1 = P0 × (1 + r) − D1",
    ],
    n: { P0: "giá hiện tại", D1: "cổ tức cuối kỳ" },
  },
  "perf-ratios": {
    f: [
      "Sharpe = (R_p − R_f) / σ_p;  Treynor = (R_p − R_f) / β_p",
      "α = R_p − [R_f + β_p × (R_m − R_f)]",
    ],
    n: { σ_p: "độ lệch chuẩn DM", β_p: "beta DM", α: "Jensen alpha" },
  },
  "prospect": {
    f: [
      "EV = p × G − (1 − p) × L",
      "V = p × G − (1 − p) × λ × L  (V < 0 ⇒ từ chối)",
    ],
    n: { p: "xác suất lãi", G: "khoản lãi", L: "khoản lỗ (số dương)", λ: "hệ số ngại lỗ" },
  },
  "perf-ir-roy": {
    f: [
      "IR = (R_p − R_b) / TE",
      "SFR = (R_p − R_L) / σ_p",
    ],
    n: { R_b: "lợi suất chuẩn", TE: "tracking error", R_L: "lợi suất tối thiểu" },
  },
  "risk-cml-cal": {
    f: [
      "W = σ_p / σ;  Slope = (E − R_f) / σ",
      "E(R_p) = R_f + W × (E − R_f);  σ_p = W × σ  (W > 1 ⇒ vay thêm)",
    ],
    n: { W: "tỷ trọng TS rủi ro", E: "lợi suất TS rủi ro", σ: "độ lệch chuẩn TS rủi ro" },
  },
  "perf-m2-appraisal": {
    f: [
      "M² = R_f + (R_p − R_f) × (σ_M / σ_p) − R_m;  T² = (R_p − R_f) / β − (R_m − R_f)",
      "α = R_p − [R_f + β × (R_m − R_f)];  AR = α / σ(e)",
    ],
    n: { "σ(e)": "rủi ro riêng", AR: "tỷ số thẩm định" },
  },
  "perf-twr-dietz": {
    f: [
      "r_i = V_end,i / V_start,i − 1;  TWR = Π(1 + r_i) − 1",
      "Dietz = (V1 − V0 − ΣCF) / (V0 + ½ × ΣCF)",
    ],
    n: { V_start: "giá trị đầu kỳ con (= V_end trước + CF)", CF: "dòng tiền vào/ra" },
  },
  "alloc-rebalance": {
    f: [
      "S1 = V0 × w × (1 + r_s);  B1 = V0 × (1 − w) × (1 + r_b);  V1 = S1 + B1",
      "S* = V1 × w;  ΔS = S1 − S*  (ΔS > 0 ⇒ bán CP)",
    ],
    n: { w: "tỷ trọng CP mục tiêu", r_s: "lợi suất CP", r_b: "lợi suất TP" },
  },
  "alloc-cppi": {
    f: [
      "V1 = S0 × (1 + r_s) + (V0 − S0) × (1 + r_b);  C = V1 − F",
      "A = min(max(M × C, 0), V1);  Safe = V1 − A",
    ],
    n: { F: "mức sàn", C: "đệm", M: "hệ số nhân", A: "giá trị vào cổ phiếu" },
  },
  "risk-index-model": {
    f: [
      "σ_i² = β_i² × σ_M² + σ²(e_i);  Cov(A, B) = β_A × β_B × σ_M²",
      "β_P = Σw_iβ_i;  σ_P² = β_P² × σ_M² + Σw_i² × σ²(e_i)",
    ],
    n: { σ_M: "độ lệch chuẩn thị trường", "σ²(e_i)": "phương sai rủi ro riêng" },
  },
  "risk-apt": {
    f: [
      "E(R) = R_f + Σ(β_k × λ_k)",
    ],
    n: { β_k: "hệ số nhạy nhân tố k", λ_k: "phần bù rủi ro nhân tố k" },
  },
  "risk-utility-cal": {
    f: [
      "U = E(r) − ½ × A × σ²",
      "y* = [E(r) − R_f] / (A × σ²);  E(r_C) = R_f + y* × [E(r) − R_f];  σ_C = y* × σ",
    ],
    n: { A: "hệ số ngại rủi ro", "y*": "tỷ trọng tối ưu TS rủi ro" },
  },
});
