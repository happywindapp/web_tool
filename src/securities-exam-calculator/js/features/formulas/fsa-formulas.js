// Symbolic formulas for tab "fsa" (13 specs).
FormulaSheet.add({
  "fsa-reverse-liquidity": {
    f: [
      "CL = CA / CR;  Inv = CA − QR × CL;  Sales = IT × Inv",
      "AR = CA − Cash − Inv;  DSO = D × AR / Sales;  DIO = D / IT",
      "TSNH_turn = Sales / CA;  TSDH_turn = Sales / (TA − CA)",
    ],
    n: {
      CL: "nợ ngắn hạn",
      CA: "tài sản ngắn hạn",
      CR: "hệ số thanh toán hiện hành",
      QR: "hệ số thanh toán nhanh",
      IT: "vòng quay HTK (DT/HTK)",
      D: "số ngày trong năm",
    },
  },
  "fsa-leverage-identity": {
    f: [
      "D/A = (D/E) / (1 + D/E) = 1 − 1 / EM;  D/E = (D/A) / (1 − D/A)",
      "EM = 1 / (1 − D/A);  ROE = ROA × EM;  ROS = ROA / TAT",
    ],
    n: {
      "D/A": "nợ / tổng tài sản",
      "D/E": "nợ / vốn chủ sở hữu",
      EM: "tổng tài sản / VCSH",
      TAT: "vòng quay tổng tài sản",
    },
  },
  "fsa-weighted-eps-pe": {
    f: [
      "W = S0 + Bonus + Add × m / 12",
      "EPS = (NI − PrefD) / W;  P/E = P / EPS",
    ],
    n: {
      S0: "CP đầu năm",
      Bonus: "CP thưởng / cổ tức CP",
      Add: "CP phát hành thêm (+ / −)",
      m: "số tháng lưu hành",
      NI: "lợi nhuận sau thuế",
      PrefD: "cổ tức ưu đãi",
    },
  },
  "fsa-adjusted-eps-book-value": {
    f: [
      "P_adj = (P + P_R × r) / (1 + s + r);  k = P_adj / P;  EPS' = EPS × k",
      "BV' = (E − Pref + P_R × r × S) / [S × (1 + s + r)]",
    ],
    n: {
      s: "tỷ lệ tách / cổ tức CP / thưởng",
      r: "tỷ lệ quyền mua",
      P_R: "giá phát hành quyền mua",
      E: "vốn chủ sở hữu cuối kỳ",
      Pref: "cổ phiếu ưu đãi",
      S: "số CP lưu hành cuối kỳ",
    },
  },
  "fsa-profitability-coverage": {
    f: [
      "EBIT = NI / (1 − t) + Int;  TIE = EBIT / Int",
      "ROS = NI / S;  ROA = NI / TA;  ROE = NI / E;  ROI = EBIT / TA",
      "ROA_adj = [NI + Int × (1 − t)] / TA",
    ],
    n: {
      NI: "lợi nhuận sau thuế",
      t: "thuế suất TNDN",
      Int: "chi phí lãi vay",
      S: "doanh thu thuần",
      TA: "tổng tài sản (bình quân)",
      E: "VCSH (bình quân)",
    },
  },
  "fsa-activity-turnover": {
    f: [
      "TAT = S / TA;  FAT = S / (TA − CA);  ET = S / E;  DT = S / (TA − E)",
      "IT = COGS / Inv;  DIO = D × Inv / COGS",
      "ART = S / AR;  DSO = D × AR / S;  Cycle = DIO + DSO",
    ],
    n: {
      S: "doanh thu thuần",
      COGS: "giá vốn hàng bán",
      Inv: "hàng tồn kho",
      AR: "phải thu",
      D: "số ngày trong năm",
    },
  },
  "fsa-dupont-5": {
    f: [
      "ROA = TB × IB × EM × TAT;  ROE = ROA × Lev",
      "Đòn bẩy kép = IB × Lev",
    ],
    n: {
      TB: "LNST / LNTT",
      IB: "LNTT / EBIT",
      EM: "EBIT / doanh thu",
      TAT: "doanh thu / tổng tài sản",
      Lev: "tổng tài sản / VCSH",
    },
  },
  "fsa-cfo-indirect": {
    f: [
      "Mã 08 = EBT + Dep + Prov − InvGain + IntExp",
      "Mã 20 = Mã 08 − ΔAR − ΔInv + ΔAP − ΔPre − IntPaid − TaxPaid",
    ],
    n: {
      Dep: "khấu hao",
      Prov: "dự phòng",
      InvGain: "lãi hoạt động đầu tư",
      IntExp: "chi phí lãi vay",
      "ΔPre": "tăng chi phí trả trước",
    },
  },
  "fsa-goodwill": {
    f: [
      "LTTM = Cost − own × Fair;  Phân bổ / năm = LTTM / life  (LTTM > 0)",
      "Còn lại = LTTM − (LTTM / life) × used",
    ],
    n: {
      Cost: "giá phí hợp nhất",
      own: "tỷ lệ sở hữu",
      Fair: "tài sản thuần hợp lý",
      life: "số năm phân bổ (≤ 10)",
    },
  },
  "fsa-chain-substitution": {
    f: [
      "Y_0 = Π a_j;  Δ_i = Π(b_1..b_i, a_{i+1}..a_n) − Y_{i−1}",
      "ΔY = ΣΔ_i = Y_n − Y_0",
    ],
    n: {
      a_j: "nhân tố j kỳ gốc",
      b_i: "nhân tố i kỳ phân tích",
    },
  },
  "fsa-prat-growth": {
    f: [
      "g = P × R × A × T;  ROE = P × A × T = g / R",
      "Tìm nhân tố X: X = g / tích các nhân tố còn lại",
    ],
    n: {
      P: "LNST / doanh thu",
      R: "tỷ lệ giữ lại (1 − cổ tức)",
      A: "vòng quay tổng tài sản",
      T: "tổng TS / VCSH",
    },
  },
  "fsa-afn": {
    f: [
      "AFN = (A* / S0) × ΔS − (CL_s / S0) × ΔS − S1 × NPM × (1 − pay)",
      "Còn công suất: A* = CA;  Hết công suất: A* = CA + FA",
    ],
    n: {
      S0: "doanh thu gốc",
      S1: "doanh thu mới",
      CL_s: "nợ chu kỳ",
      NPM: "biên LNST",
      pay: "tỷ lệ chi trả cổ tức",
    },
  },
  "fsa-financing-feedback": {
    f: [
      "Loan = Gap × share;  ΔInt = Loan × i;  ΔTax = ΔInt × t",
      "ΔNI = ΔInt − ΔTax;  ΔRE = ΔNI × (1 − pay)",
    ],
    n: {
      Gap: "vốn còn thiếu",
      share: "tỷ lệ tài trợ bằng vay",
      i: "lãi suất vay năm",
      t: "thuế suất TNDN",
      pay: "tỷ lệ chi trả cổ tức",
    },
  },
});
