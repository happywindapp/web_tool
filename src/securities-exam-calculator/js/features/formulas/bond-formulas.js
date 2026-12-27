// Symbolic formulas for tab "bond" (20 specs).
FormulaSheet.add({
  "bond-price": {
    f: [
      "P = C × [1 − (1 + r)^−n] / r + M / (1 + r)^n",
      "C = M × c / m;  r = y / m;  n = years × m",
    ],
    n: { M: "mệnh giá", c: "lãi suất coupon năm", y: "lợi suất năm", m: "số lần trả lãi/năm" },
  },
  "bond-ytm": {
    f: [
      "P = Σ[C / (1 + r)^t] + M / (1 + r)^n  (t = 1..n)",
      "YTM(BEY) = r × m;  EAR = (1 + r)^m − 1;  CY = (M × c) / P",
    ],
    n: { C: "coupon mỗi kỳ", r: "lợi suất mỗi kỳ", m: "số lần trả lãi/năm" },
  },
  "bond-ytm-approx": {
    f: [
      "YTM ≈ [C + (M − P) / n] / [(M + P) / 2]  (C = M × c)",
    ],
    n: { C: "coupon năm", c: "lãi suất coupon năm", M: "mệnh giá", P: "giá trái phiếu", n: "số năm" },
  },
  "bond-ytc": {
    f: [
      "P = Σ[C / (1 + r)^t] + P_call / (1 + r)^n;  YTC = r × m",
    ],
    n: { C: "coupon mỗi kỳ", P_call: "giá mua lại", n: "số kỳ đến khi mua lại" },
  },
  "bond-current-yield": {
    f: [
      "P = M × p%;  CY = (M × c) / P",
    ],
    n: { M: "mệnh giá", "p%": "giá yết theo % mệnh giá", c: "lãi suất coupon năm" },
  },
  "bond-zero": {
    f: [
      "Giá: P = M / (1 + y / m)^n",
      "Lợi suất: r = (M / P)^(1 / n) − 1;  y = r × m",
    ],
    n: { M: "mệnh giá", m: "số lần ghép lãi/năm", n: "số năm × m" },
  },
  "bond-quote-32": {
    f: [
      "P = M × (whole + t32 / 32) / 100",
    ],
    n: { whole: "phần nguyên (% mệnh giá)", t32: "số phần 1/32", M: "mệnh giá" },
  },
  "bond-floating-coupon": {
    f: [
      "c = r_ref + mg;  C = M × c / m",
    ],
    n: { r_ref: "lãi suất tham chiếu năm", mg: "biên độ năm", M: "mệnh giá", m: "số kỳ/năm" },
  },
  "bond-convertible": {
    f: [
      "CR = M / P_conv;  CV = CR × S",
      "Premium = P_bond / CV − 1",
    ],
    n: { CR: "tỷ lệ chuyển đổi", P_conv: "giá chuyển đổi", S: "thị giá CP", CV: "giá trị chuyển đổi" },
  },
  "bond-accrued": {
    f: [
      "C = M × c / m;  AI = (t / T) × C",
      "Giá bẩn = Giá sạch + AI  (Actual/Actual hoặc 30/360)",
    ],
    n: { t: "số ngày từ kỳ trả trước đến thanh toán", T: "số ngày cả kỳ coupon" },
  },
  "bond-duration": {
    f: [
      "D = [Σ(t × PV_t) / P] / m;  MD = D / (1 + y / m)",
      "K = Σ[t(t + 1) × PV_t] / [P × (1 + y / m)² × m²]",
    ],
    n: { PV_t: "hiện giá dòng tiền kỳ t", m: "số kỳ/năm", K: "độ lồi (convexity)" },
  },
  "bond-price-change": {
    f: [
      "MD = D / (1 + y / m);  Δy = bp / 10.000;  ΔP / P ≈ −MD × Δy + ½ × K × Δy²",
    ],
    n: { bp: "thay đổi lợi suất (điểm cơ bản)", K: "độ lồi (nếu có)" },
  },
  "bond-portfolio-duration": {
    f: [
      "D_P = Σ(w_i × D_i);  MD = D_P / (1 + y);  ΔP / P ≈ −MD × Δy",
    ],
    n: { w_i: "tỷ trọng giá trị thị trường TP i", D_i: "duration TP i" },
  },
  "bond-reinvest": {
    f: [
      "Total = C × [(1 + r)^n − 1] / r;  IOI = Total − n × C",
      "C = M × c / m;  r = rr / m;  n = years × m",
    ],
    n: { rr: "lãi suất tái đầu tư năm", IOI: "lãi trên lãi" },
  },
  "bond-horizon-return": {
    f: [
      "FV = C × [(1 + rr / m)^n − 1] / (rr / m) + P_sale",
      "r_per = (FV / P_0)^(1 / n) − 1;  Total Return = r_per × m",
    ],
    n: { rr: "lãi suất tái đầu tư năm", P_sale: "giá bán (hoặc M khi đáo hạn)", n: "h × m" },
  },
  "bond-spot-price": {
    f: [
      "P = Σ[CF_t / (1 + z_t)^t]  (t = 1..n)",
    ],
    n: { z_t: "lãi suất giao ngay kỳ hạn t năm", CF_t: "coupon (+ mệnh giá ở kỳ cuối)" },
  },
  "bond-required-yield": {
    f: [
      "y = r_base + Σ prem_i",
      "G-spread = YTM − y_gov;  I-spread = YTM − r_swap",
    ],
    n: { r_base: "lãi suất cơ bản", prem_i: "các mức bù rủi ro" },
  },
  "bond-immunize-two": {
    f: [
      "w_A = (H − D_B) / (D_A − D_B);  w_B = 1 − w_A",
    ],
    n: { H: "kỳ đầu tư / thời hạn nghĩa vụ", D_A: "duration TP A", D_B: "duration TP B" },
  },
  "bond-duration-gap": {
    f: [
      "DGAP = D_A − D_L × (L / A);  ΔE = −DGAP × A × Δy / (1 + y)",
      "Phòng vệ (DGAP = 0): D_A* = D_L × (L / A)",
    ],
    n: { A: "tổng tài sản", L: "nợ phải trả", D_A: "duration TS", D_L: "duration nợ" },
  },
  "hedge-bond-futures": {
    f: [
      "F = quote% × Face;  N = (D* − D_P) × P / (D_CTD × F)",
    ],
    n: { "quote%": "giá HĐTL (% mệnh giá)", D_CTD: "duration TP rẻ nhất để giao" },
  },
});
