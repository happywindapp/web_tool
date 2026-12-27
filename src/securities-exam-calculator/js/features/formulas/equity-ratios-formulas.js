// Symbolic formulas for tab "equity" — ratios, per-share, beta & extras (12 specs).
FormulaSheet.add({
  "eq-book-value": {
    f: [
      "BV = (TA − STD − LTD − Pref) / S × scale",
    ],
    n: { TA: "tổng TS", STD: "nợ ngắn hạn", LTD: "nợ dài hạn", Pref: "CP ưu đãi", S: "số CP" },
  },
  "eq-eps-dps": {
    f: [
      "S = Issued − Treasury;  EPS = (NI − PrefD) / S",
      "DPS = Div / S;  Payout = DPS / EPS",
    ],
    n: { Treasury: "cổ phiếu quỹ", PrefD: "cổ tức ưu đãi", Div: "tổng cổ tức" },
  },
  "eq-split": {
    f: [
      "k = b / a;  S' = S × k;  Par' = Par / k;  P' = P / k",
      "Vốn điều lệ = S × Par = không đổi",
    ],
    n: { a: "tỷ lệ tách a:b", b: "số CP mới tương ứng", Par: "mệnh giá" },
  },
  "eq-ownership": {
    f: [
      "Trước = h / n;  Sau = (h + got) / (n + add)",
    ],
    n: { h: "CP nắm giữ", n: "CP lưu hành", got: "CP mới nhận/mua", add: "CP phát hành thêm" },
  },
  "eq-liquidity": {
    f: [
      "Current = CA / CL;  Quick = (Cash + Sec + AR) / CL",
      "Cash ratio = (Cash + Sec) / CL",
    ],
    n: { CA: "tài sản ngắn hạn", CL: "nợ ngắn hạn", Sec: "CK ngắn hạn", AR: "phải thu" },
  },
  "eq-dupont": {
    f: [
      "ROA = NPM × TAT;  ROE = ROA × Lev = NPM × TAT × Lev",
    ],
    n: { NPM: "biên LN ròng", TAT: "vòng quay tổng TS", Lev: "tổng TS / VCSH" },
  },
  "eq-hpr-constant-pe": {
    f: [
      "P/E = P0 / EPS1;  P1 = (P/E) × EPS1 × (1 + g);  D1 = EPS1 × pay",
      "R = (P1 − P0 + D1) / P0",
    ],
    n: { pay: "tỷ lệ chi trả cổ tức", g: "tăng trưởng EPS & cổ tức" },
  },
  "eq-beta-adjusted": {
    f: [
      "β_adj = (2/3) × β_OLS + (1/3) × 1",
    ],
    n: { β_OLS: "beta hồi quy lịch sử" },
  },
  "eq-beta-bottom-up": {
    f: [
      "β = Σ(w_i / Σw_i) × β_i",
    ],
    n: { w_i: "tỷ trọng giá trị lĩnh vực i", β_i: "beta ngành lĩnh vực i" },
  },
  "eq-ps": {
    f: [
      "SPS = Rev / S;  P = (P/S) × SPS",
    ],
    n: { Rev: "doanh thu", S: "số CP lưu hành" },
  },
  "eq-eps-ebitda": {
    f: [
      "EBITDA = SPS × m;  EBT = EBITDA − Dep − Int",
      "EPS = EBT × (1 − t)  (EBT ≤ 0 ⇒ EPS = EBT)",
    ],
    n: { SPS: "doanh thu / CP", m: "tỷ lệ EBITDA", Dep: "khấu hao / CP", Int: "lãi vay / CP" },
  },
  "eq-net-asset-goodwill": {
    f: [
      "P = (NA + GW) / S",
      "Tỷ suất LN bình quân = ΣPr_i / ΣCap_i",
    ],
    n: { NA: "tài sản ròng", GW: "giá trị lợi thế", S: "số CP đăng ký", Pr_i: "LN năm i", Cap_i: "vốn năm i" },
  },
});
