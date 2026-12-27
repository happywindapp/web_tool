// Symbolic formulas for tab "issue" (9 specs).
FormulaSheet.add({
  "is-share-auction": {
    f: [
      "Hợp lệ: p_i ≥ P_start và (p_i − P_start) ⋮ step;  xét giá từ cao xuống",
      "P_avg = Σ(q_i × p_i) / Σq_i",
    ],
    n: {
      P_start: "giá khởi điểm",
      step: "bước giá",
      q_i: "khối lượng trúng của NĐT i",
      p_i: "giá đặt của NĐT i",
    },
  },
  "is-bond-auction": {
    f: [
      "Q_comp = Q_total × (1 − nc);  xét lãi suất từ thấp lên",
      "Thống nhất: r_win = r_max;  Đa lãi suất: r_avg = Σ(q_i × r_i) / Σq_i",
    ],
    n: {
      Q_total: "khối lượng gọi thầu",
      nc: "tỷ lệ không cạnh tranh",
      Q_comp: "khối lượng cạnh tranh",
    },
  },
  "is-nav": {
    f: [
      "NAV = TA − Liab;  NAV/CCQ = NAV / U",
      "Chiết khấu (+) / Thặng dư (−) = |MP − NAV/CCQ| / (NAV/CCQ)",
    ],
    n: {
      TA: "tổng tài sản quỹ",
      Liab: "tổng nợ phải trả",
      U: "số chứng chỉ quỹ lưu hành",
      MP: "giá thị trường CCQ",
    },
  },
  "is-nav-portfolio": {
    f: [
      "NAV = Cash + Σ(q_i × p_i) − Liab;  NAV/CCQ = NAV / U",
    ],
    n: {
      Cash: "tiền mặt",
      q_i: "số lượng mã i",
      p_i: "thị giá mã i",
      Liab: "nợ phải trả",
      U: "số chứng chỉ quỹ",
    },
  },
  "is-expense": {
    f: [
      "ER = Cost / AUM",
    ],
    n: {
      Cost: "tổng chi phí hoạt động",
      AUM: "tổng tài sản quản lý",
    },
  },
  "is-index": {
    f: [
      "Vốn hoá: I = (Σq_i × P1_i) / (Σq_i × P0_i) × Base",
      "Giản đơn: I_pw = (ΣP1_i / ΣP0_i) × Base",
    ],
    n: {
      q_i: "số CP niêm yết mã i",
      P0_i: "giá kỳ gốc mã i",
      P1_i: "giá kỳ tính mã i",
      Base: "chỉ số ngày gốc",
    },
  },
  "is-index-weights": {
    f: [
      "IL = (Σq0 × P1) / (Σq0 × P0) × Base;  IP = (Σq1 × P1) / (Σq1 × P0) × Base",
      "IF = √(IL × IP)",
    ],
    n: {
      IL: "chỉ số Laspeyres",
      IP: "chỉ số Paasche",
      IF: "chỉ số Fisher",
      q0: "khối lượng kỳ gốc",
      q1: "khối lượng kỳ báo cáo",
    },
  },
  "is-index-divisor": {
    f: [
      "I = MV / D × 100",
      "D' = D × (MV + ΔMV) / MV",
    ],
    n: {
      MV: "tổng giá trị thị trường rổ hiện tại",
      D: "số chia hiện tại",
      "ΔMV": "giá trị thị trường thêm (+) / bớt (−)",
    },
  },
  "is-net-settlement": {
    f: [
      "Q_net = Q_buy − Q_sell;  M_net = V_buy − V_sell",
    ],
    n: {
      Q_net: "CK ròng (+ nhận, − giao)",
      M_net: "tiền ròng (+ trả, − nhận)",
    },
  },
});
