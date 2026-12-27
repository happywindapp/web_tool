// Symbolic formulas for tab "equity" — valuation models (15 specs).
FormulaSheet.add({
  "eq-gordon": {
    f: [
      "D1 = D0 × (1 + g);  P0 = D1 / (r − g)  (r > g)",
    ],
    n: { D0: "cổ tức vừa trả", D1: "cổ tức năm tới", r: "tỷ suất sinh lời yêu cầu" },
  },
  "eq-gordon-capm": {
    f: [
      "r = Rf + β × (Rm − Rf);  P0 = D1 / (r − g)  (r > g)",
    ],
    n: { Rf: "lãi suất phi rủi ro", Rm: "lợi suất thị trường", D1: "cổ tức năm tới" },
  },
  "eq-two-stage": {
    f: [
      "P0 = Σ[D0 × (1 + g1)^t / (1 + r)^t] + P_n / (1 + r)^n  (t = 1..n)",
      "P_n = D_n × (1 + g2) / (r − g2)  (r > g2)",
    ],
    n: { g1: "tăng trưởng giai đoạn đầu", g2: "tăng trưởng ổn định", n: "số năm giai đoạn đầu" },
  },
  "eq-dividend-list": {
    f: [
      "P0 = Σ[D_t / (1 + r)^t] + P_n / (1 + r)^n",
      "P_n = D_n × (1 + g) / (r − g)  (r > g)",
    ],
    n: { D_t: "cổ tức năm t", g: "tăng trưởng đều sau năm n" },
  },
  "eq-delayed-dividend": {
    f: [
      "P_{t−1} = D_t / (r − g);  P0 = P_{t−1} / (1 + r)^{t−1}  (r > g)",
    ],
    n: { D_t: "cổ tức đầu tiên trả cuối năm t", t: "năm trả cổ tức đầu tiên" },
  },
  "eq-preferred": {
    f: [
      "P0 = D / r",
    ],
    n: { D: "cổ tức cố định mỗi năm", r: "tỷ suất sinh lời yêu cầu" },
  },
  "eq-implied-return": {
    f: [
      "D1 = D0 × (1 + g);  kE = (D1 / P0) + g",
    ],
    n: { D0: "cổ tức vừa trả", P0: "giá thị trường hiện tại" },
  },
  "eq-sustainable-growth": {
    f: [
      "b = 1 − pay;  g = ROE × b;  D1 = EPS1 × pay",
      "P0 = D1 / (r − g)  (r > g)",
    ],
    n: { pay: "tỷ lệ chi trả cổ tức", b: "tỷ lệ giữ lại" },
  },
  "eq-justified-pe": {
    f: [
      "P0 / EPS1 = pay / (r − g)",
      "P0 / EPS0 = pay × (1 + g) / (r − g)  (r > g)",
    ],
    n: { pay: "tỷ lệ chi trả cổ tức" },
  },
  "eq-multiples": {
    f: [
      "BVPS = E / S;  P = (P/B) × BVPS",
      "P = (P/E) × EPS",
    ],
    n: { E: "vốn chủ sở hữu", S: "số CP lưu hành" },
  },
  "eq-pvgo-peg": {
    f: [
      "PVGO = P0 − EPS1 / r",
      "PEG = (P/E) / g(%)",
    ],
    n: { P0: "giá thị trường", "g(%)": "tăng trưởng EPS tính theo số %" },
  },
  "eq-fcfe": {
    f: [
      "FCFE = NI + Dep − ΔWC − CapEx + (NB − RP)",
      "V_E = FCFE × (1 + g) / (kE − g);  P0 = V_E / S",
    ],
    n: { Dep: "khấu hao", ΔWC: "tăng vốn lưu động", NB: "vay mới", RP: "trả gốc", S: "số CP" },
  },
  "eq-fcfe-value": {
    f: [
      "CF1 = CF0 × (1 + g);  V = CF1 / (k − g)  (k > g)",
      "FCFE: V_E = V (k = kE);  FCFF: V_E = V − D (k = WACC);  P0 = V_E / S",
    ],
    n: { D: "nợ vay", S: "số CP lưu hành" },
  },
  "eq-wacc": {
    f: [
      "WACC = (E / V) × kE + (D / V) × kD × (1 − t)  (V = E + D)",
    ],
    n: { E: "vốn chủ sở hữu", D: "nợ vay", kE: "chi phí VCSH", kD: "lãi vay", t: "thuế TNDN" },
  },
  "eq-residual-ev": {
    f: [
      "RI = NI − BV0 × rE",
      "EV = Cap + D − Cash;  Multiple = EV / EBITDA",
    ],
    n: { NI: "lợi nhuận sau thuế", BV0: "VCSH đầu kỳ", Cap: "vốn hoá", D: "nợ vay" },
  },
});
