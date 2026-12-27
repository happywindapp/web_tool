// Symbolic formulas for tab "law" (10 specs).
FormulaSheet.add({
  "law-ctck-capital-staff": {
    f: [
      "Cơ sở: V_min = Σ vốn nghiệp vụ (MG 25, TD 50, BLPH 165, TV 10 tỷ);  NV ≥ 3 × k",
      "Phái sinh: NV ≥ 5 × k (MG, TD, TV; không có BLPH);  V_bs = max(0, V_min − V_cur)",
    ],
    n: {
      k: "số nghiệp vụ đăng ký",
      NV: "nhân viên có CCHN tối thiểu",
      V_cur: "vốn điều lệ hiện có",
      V_bs: "vốn phải bổ sung",
    },
  },
  "law-fund-limits": {
    f: [
      "1 TCPH ≤ 20% × TA;  Nhóm liên quan ≤ 30% × TA",
      "Tổng đầu tư lớn ≤ 40% × TA;  BĐS (quỹ đóng) ≤ 10% × TA",
    ],
    n: {
      TA: "tổng giá trị tài sản của quỹ",
      TCPH: "tổ chức phát hành",
    },
  },
  "law-capital-adequacy": {
    f: [
      "CAR < 120% ⇒ KSĐB (hằng ngày);  120% ≤ CAR < 150% ⇒ KS (hằng tuần)",
      "150% ≤ CAR < 180% ⇒ CB (02 lần/tháng);  CAR ≥ 180%: bình thường",
      "Thành viên bù trừ PS: CAR ≥ 260% (12 tháng liên tục)",
    ],
    n: {
      CAR: "tỷ lệ vốn khả dụng",
      KSĐB: "kiểm soát đặc biệt",
      KS: "kiểm soát",
      CB: "cảnh báo",
      PS: "phái sinh",
    },
  },
  "law-car-components": {
    f: [
      "R_tot = R_mkt + R_cred + R_op",
      "CAR = VKD / R_tot;  VKD = CAR × R_tot",
    ],
    n: {
      VKD: "vốn khả dụng",
      R_mkt: "rủi ro thị trường",
      R_cred: "rủi ro thanh toán",
      R_op: "rủi ro hoạt động",
    },
  },
  "law-operational-risk": {
    f: [
      "R_op = max(25% × Cost_12m, 20% × V_min)",
    ],
    n: {
      Cost_12m: "chi phí duy trì hoạt động 12 tháng liền kề",
      V_min: "vốn điều lệ tối thiểu các nghiệp vụ",
    },
  },
  "law-ctck-debt-limit": {
    f: [
      "D_eff = D − D_excl ≤ 5 × E",
      "D_max = 5 × E;  Vay thêm ≤ max(0, D_max − D_eff)",
    ],
    n: {
      E: "vốn chủ sở hữu",
      D: "tổng nợ hiện tại",
      D_excl: "tiền gửi KH, quỹ KTPL, dự phòng",
    },
  },
  "law-churning": {
    f: [
      "TR_period = Σ [T_i / ((C_{i−1} + C_i) / 2)]",
      "TR_year = TR_period × 12 / n",
    ],
    n: {
      T_i: "giá trị giao dịch tháng i",
      C_i: "vốn đầu tư đầu tháng i + 1",
      n: "số tháng quan sát",
    },
  },
  "mg-call-value": {
    f: [
      "Lương cố định: V = Sal / (Days × Calls)",
      "Hoa hồng: V = Fee / (CPP × PPA)",
    ],
    n: {
      Sal: "lương cố định năm",
      Days: "số ngày làm việc năm",
      Calls: "số cuộc gọi mỗi ngày",
      Fee: "hoa hồng 1 tài khoản mới",
      CPP: "số cuộc gọi có 1 KH tiềm năng",
      PPA: "số KH tiềm năng ra 1 tài khoản",
    },
  },
  "law-ctck-invest-limits": {
    f: [
      "NY ≤ 20% × S;  Chưa NY ≤ 15% × S;  TNHH ≤ 10% × S;  CTCK khác < 5% × S",
      "Theo VCSH: 1 TC ≤ 15% × E;  Tổng ≤ 70% × E;  Chưa NY/TNHH/DA ≤ 20% × E",
    ],
    n: {
      S: "quy mô tổ chức nhận đầu tư",
      E: "vốn chủ sở hữu CTCK",
    },
  },
  "law-underwriting-limit": {
    f: [
      "Hiện hành: UW_max = max(0, min(E, 15 × (CA − CL)))",
      "QĐ 27/2007: UW_max = 50% × (E + E_other)",
    ],
    n: {
      E: "vốn chủ sở hữu",
      E_other: "VCSH các thành viên khác trong tổ hợp",
      CA: "tài sản ngắn hạn",
      CL: "nợ ngắn hạn",
    },
  },
});
