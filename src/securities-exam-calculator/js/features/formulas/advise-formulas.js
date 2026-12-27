// Symbolic formulas for tab "advise" (13 specs).
FormulaSheet.add({
  "adv-payback-bc": {
    f: [
      "PP = (t − 1) + |Cum_{t−1}| / CF_t  (lần vượt ≥ 0 cuối);  DPP dùng PV(CF)",
      "B/C = ΣPV(CF+) / Σ|PV(CF−)|;  NPV = Σ CF_t / (1 + k)^t",
    ],
    n: {
      Cum: "dòng tiền cộng dồn",
      k: "tỷ lệ chiết khấu",
    },
  },
  "adv-npv-crossover": {
    f: [
      "NPV(A) = Σ A_t / (1 + k)^t;  NPV(B) = Σ B_t / (1 + k)^t",
      "r* = IRR(A − B);  Loại trừ nhau: chọn NPV lớn hơn (≥ 0)",
    ],
    n: {
      k: "tỷ lệ chiết khấu MARR",
      "r*": "điểm giao Fisher",
    },
  },
  "adv-breakeven-revenue": {
    f: [
      "DT_hv = FC / (1 − VC / Rev);  Mức HĐ_hv = DT_hv / Rev",
    ],
    n: {
      FC: "định phí",
      VC: "biến phí",
      Rev: "doanh thu",
    },
  },
  "adv-leverage-roe": {
    f: [
      "I = D × rD;  NI = (EBIT − I) − max(0, EBIT − I) × t;  ROE = NI / E",
      "EBIT ≥ I: ROE = [ROA + (ROA − rD) × D/E] × (1 − t);  Shield = min(I, EBIT+) × t",
    ],
    n: {
      E: "VCSH = tổng vốn − nợ D",
      rD: "lãi suất vay",
      t: "thuế suất TNDN",
      ROA: "EBIT / tổng vốn",
    },
  },
  "adv-mm-value": {
    f: [
      "V_L = V_U + t × D;  PV(lá chắn thuế) = t × D",
    ],
    n: {
      V_L: "giá trị DN có vay nợ",
      V_U: "giá trị DN không vay nợ",
      t: "thuế suất TNDN",
      D: "nợ vay vĩnh viễn",
    },
  },
  "adv-eps-ebit": {
    f: [
      "EBIT* = (I2 × N1 − I1 × N2) / (N1 − N2)",
      "EPS_i = (EBIT − I_i) × (1 − t) / N_i",
    ],
    n: {
      N1: "số CP phương án 1",
      N2: "số CP phương án 2",
      I1: "lãi vay phương án 1",
      I2: "lãi vay phương án 2",
    },
  },
  "adv-soe-goodwill": {
    f: [
      "r_avg = avg(NI_3y) / avg(E_3y)",
      "GW = max(0, V_NN × (r_avg − r_TPCP5y))",
    ],
    n: {
      V_NN: "vốn nhà nước theo sổ kế toán",
      NI_3y: "LNST 3 năm liền kề",
      E_3y: "VCSH 3 năm tương ứng",
    },
  },
  "adv-eoq-baumol-miller": {
    f: [
      "EOQ: Q* = √(2 × D × S / H);  TC = (D / Q*) × S + (Q* / 2) × H",
      "Baumol: Q* = √(2 × D × S / i);  TC = (D / Q*) × S + (Q* / 2) × i",
      "Miller–Orr: sp = 3 × (¾ × S × σ² / i)^(1/3);  Z = L + sp / 3;  H = L + sp",
    ],
    n: {
      D: "nhu cầu cả kỳ",
      S: "chi phí mỗi lần đặt / chuyển đổi",
      H: "chi phí lưu kho đơn vị",
      i: "lãi suất cơ hội",
      L: "giới hạn dưới",
      sp: "khoảng dao động",
    },
  },
  "adv-cash-cycle-trade-credit": {
    f: [
      "CCC = (Y / IT) + DSO − DPO",
      "r_nom = [d / (1 − d)] × Y / (net − dd);  EAR = (1 + d / (1 − d))^(Y / (net − dd)) − 1",
    ],
    n: {
      Y: "số ngày trong năm",
      IT: "vòng quay hàng tồn kho",
      d: "tỷ lệ chiết khấu",
      dd: "ngày được chiết khấu",
      net: "thời hạn thanh toán",
    },
  },
  "adv-ma-total-assets": {
    f: [
      "TA' = TA_A − Cash + k × TA_B + GW",
      "Tiền: Cash = Cost;  Cổ phiếu: Cash = 0;  Tỷ lệ: k = own;  Toàn bộ: k = 1",
    ],
    n: {
      TA_A: "tài sản bên mua",
      TA_B: "tài sản bên bị mua (GTHL)",
      Cost: "giá phí mua",
      own: "tỷ lệ sở hữu",
      GW: "lợi thế thương mại",
    },
  },
  "adv-firm-commitment": {
    f: [
      "TCPH nhận = N × P_u",
      "P/L = sold × (P_o − P_u) + (N − sold) × (P_2 − P_u)",
    ],
    n: {
      N: "số CP cam kết mua",
      P_u: "giá mua của TCPH",
      P_o: "giá chào bán",
      sold: "số CP bán tại P_o",
      P_2: "giá bán phần còn lại",
    },
  },
  "adv-commitment-outcome": {
    f: [
      "Min–max (CK): Buy = max(0, Floor − sold);  Standby: Buy = N − sold",
      "Min–max (huỷ): sold < Floor ⇒ Issued = 0;  All-or-none: sold < N ⇒ Issued = 0",
      "Best efforts: Issued = sold;  TCPH nhận = Issued × P × (1 − fee)",
    ],
    n: {
      N: "số CP chào bán (lượng trần)",
      Floor: "lượng sàn",
      sold: "số CP đăng ký mua",
      Buy: "CP tổ chức BLPH phải mua",
      Issued: "CP phát hành thành công",
    },
  },
  "adv-syndicate-spread": {
    f: [
      "Spread = mgmt + uw + sell;  Income = m × N × mgmt + Own × uw + Sold × sell",
      "Chính: m = 1;  Thành viên: m = 0",
    ],
    n: {
      N: "tổng CP toàn đợt",
      Own: "CP cam kết bảo lãnh",
      Sold: "CP tự bán được",
    },
  },
});
