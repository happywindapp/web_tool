// Symbolic formulas for tab "risk" — time value of money (11 specs).
FormulaSheet.add({
  "tvm-fv": {
    f: [
      "Lãi đơn: FV = PV × (1 + r × n)",
      "Lãi gộp: FV = PV × (1 + r / m)^(m × n)",
      "Liên tục: FV = PV × e^(r × n)",
    ],
    n: { PV: "số tiền gốc", r: "lãi suất danh nghĩa/năm", n: "số năm", m: "số lần gộp/năm" },
  },
  "tvm-fv-varying": {
    f: [
      "FV = PV × Π[(1 + r_i / m)^m]",
    ],
    n: { r_i: "lãi suất năm i", m: "số lần ghép lãi/năm" },
  },
  "tvm-pv": {
    f: [
      "Lãi đơn: PV = FV / (1 + r × n)",
      "Lãi gộp: PV = FV / (1 + r / m)^(m × n);  Liên tục: PV = FV / e^(r × n)",
    ],
    n: { FV: "số tiền tương lai", r: "lãi suất chiết khấu/năm", m: "số lần gộp/năm" },
  },
  "tvm-ear": {
    f: [
      "Gộp m lần: EAR = (1 + r / m)^m − 1",
      "Liên tục: EAR = e^r − 1",
    ],
    n: { r: "lãi suất danh nghĩa/năm", m: "số lần ghép lãi/năm" },
  },
  "tvm-prepaid-rate": {
    f: [
      "Trả trước → sau: r_post = r_pre / (1 − r_pre)",
      "Trả sau → trước: r_pre = r_post / (1 + r_post)",
    ],
  },
  "tvm-equivalent-rate": {
    f: [
      "1 + r_2 = (1 + r_1)^(n_2 / n_1)  ⇒  r_2 = (1 + r_1)^(n_2 / n_1) − 1",
    ],
    n: { n_1: "độ dài kỳ đã cho (tháng)", n_2: "độ dài kỳ cần đổi (tháng)" },
  },
  "tvm-annuity": {
    f: [
      "PV = CF × [1 − (1 + r)^−N] / r;  FV = CF × [(1 + r)^N − 1] / r",
      "PMT = PV / PVF(r, N);  Đầu kỳ: nhân thêm (1 + r)",
    ],
    n: { CF: "dòng tiền mỗi kỳ", PVF: "hệ số niên kim PV", N: "số kỳ" },
  },
  "tvm-education-saving": {
    f: [
      "Need = C × [1 + (1 − (1 + r)^−(k − 1)) / r]",
      "A = Need / {[(1 + r)^n − 1] / r}",
    ],
    n: { C: "số tiền chi đầu mỗi năm", k: "số lần chi", n: "số lần gửi", A: "số tiền gửi/lần" },
  },
  "tvm-years-to-goal": {
    f: [
      "Lãi đơn: n = (FV / PV − 1) / r;  Liên tục: n = ln(FV / PV) / r",
      "Lãi gộp m lần: n = ln(FV / PV) / [m × ln(1 + r / m)]",
    ],
    n: { m: "số lần ghép lãi/năm" },
  },
  "tvm-irr-single": {
    f: [
      "IRR = (FV / PV)^(1 / n) − 1",
      "NPV = FV / (1 + k)^n − PV  (IRR > k ⇒ nên đầu tư)",
    ],
    n: { k: "chi phí cơ hội" },
  },
  "tvm-npv-irr": {
    f: [
      "NPV = Σ CF_t / (1 + k)^t  (t = 0..n)",
      "IRR: giải NPV(IRR) = 0",
    ],
    n: { k: "tỷ lệ chiết khấu" },
  },
});
