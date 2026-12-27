// Symbolic formulas for tab "margin" — futures clearing, pricing, options & OTC rates (16 specs).
FormulaSheet.add({
  "ps-mtm-margin": {
    f: [
      "IM_tot = IM × N;  MM_tot = MM × N;  ΔBal = ±(P_t − P_{t−1}) × N × mult",
      "Bal < MM_tot ⇒ nộp bổ sung (IM_tot − Bal) để về IM_tot",
    ],
    n: { IM: "ký quỹ ban đầu/HĐ", MM: "duy trì/HĐ", N: "số HĐ", mult: "hệ số nhân" },
  },
  "ps-margin-usage": {
    f: [
      "u = Req / Assets",
      "Top-up = max(0, Req / target − Assets)",
    ],
    n: { Req: "ký quỹ yêu cầu", Assets: "TS ký quỹ hợp lệ", target: "tỷ lệ mục tiêu" },
  },
  "ps-default-waterfall": {
    f: [
      "Thứ tự: Ký quỹ TV ⇒ QBT TV ⇒ QBT TV khác ⇒ Quỹ dự phòng CCP ⇒ Vốn CCP",
      "Còn thiếu_i = max(0, Còn thiếu_{i−1} − Quỹ_i)",
    ],
    n: { TV: "thành viên mất khả năng thanh toán", QBT: "quỹ bù trừ" },
  },
  "ps-open-interest": {
    f: [
      "ΔOI = (b_open + s_open − 1) × Q  (1 = mở, 0 = đóng)",
      "Vol = ΣQ  (mỗi cặp khớp đếm 1 lần)",
    ],
    n: { b_open: "bên mua mở mới (0/1)", s_open: "bên bán mở mới (0/1)", Q: "KL khớp" },
  },
  "ps-forward-value": {
    f: [
      "V_t(0, T) = S_t − F(0, T) / (1 + r)^(T − t)  (bên bán = −V_t)",
    ],
    n: { S_t: "giá giao ngay tại t", "F(0, T)": "giá kỳ hạn đã ký" },
  },
  "ps-futures-carry": {
    f: [
      "Rời rạc: f = (S0 + U − I) × (1 + r − q)^T",
      "Liên tục: f = (S0 + U − I) × e^((r − q) × T);  Basis = S0 − f",
    ],
    n: { U: "PV chi phí lưu kho", I: "PV cổ tức/thu nhập", q: "lợi suất cổ tức" },
  },
  "ps-futures-currency": {
    f: [
      "Rời rạc: f = S0 × (1 + r_d)^T / (1 + r_f)^T",
      "Liên tục: f = S0 × e^((r_d − r_f) × T)",
    ],
    n: { S0: "tỷ giá giao ngay (nội/ngoại)", r_d: "LS nội tệ/kỳ", r_f: "LS ngoại tệ/kỳ" },
  },
  "ps-futures-bond": {
    f: [
      "f = [B0 × (1 + r)^T − FV(CI)] / CF",
      "FV(CI) = Σ c_k × (1 + r)^(T − t_k)",
    ],
    n: { B0: "giá giao ngay TP", CI: "coupon trước T", CF: "hệ số chuyển đổi" },
  },
  "ps-binomial": {
    f: [
      "u = S_u / S0;  d = S_d / S0;  π = (e^(r×t) − d) / (u − d)",
      "1 kỳ: f = e^(−r×t) × [π·f_u + (1 − π)·f_d]",
      "2 kỳ: f = e^(−2r×t) × [π²·f_uu + 2π(1 − π)·f_ud + (1 − π)²·f_dd]",
    ],
    n: { π: "xác suất trung lập rủi ro", t: "độ dài 1 kỳ (năm)" },
  },
  "ps-bsm": {
    f: [
      "S* = S0 − PV(D);  d1 = [ln(S*/K) + (r + σ²/2)T] / (σ√T);  d2 = d1 − σ√T",
      "C = S*·N(d1) − K·e^(−rT)·N(d2);  P = K·e^(−rT)·N(−d2) − S*·N(−d1)",
      "Delta_C = N(d1);  Delta_P = N(d1) − 1",
    ],
    n: { "N(d1)": "phân phối chuẩn tích luỹ tại d1", "PV(D)": "hiện giá cổ tức rời rạc" },
  },
  "ps-option-bounds": {
    f: [
      "C_min = max(0, S0 − PV(D) − PV(K))  (C < C_min ⇒ arbitrage)",
      "P_fair = C + PV(K) + PV(D) − S0  (gộp liên tục)",
    ],
    n: { "PV(K)": "K × e^(−rT)", "PV(D)": "D × e^(−r×t_div)" },
  },
  "ps-option-strategy": {
    f: [
      "Covered call: P/L = (S_T−S0) − (C1−p1);  Prot. put: P/L = (S_T−S0) + (P1−p1)",
      "Bull: P/L = (C1−p1) − (C2−p2);  Bear: P/L = (P2−p2) − (P1−p1)",
      "Straddle: P/L = (C1−p1) + (P1−p2);  Strangle: P/L = (P1−p1) + (C2−p2)",
    ],
    n: { S_T: "giá CP khi đáo hạn", C1: "max(S_T − K1, 0)", P1: "max(K1 − S_T, 0)", p1: "phí quyền chọn K1", p2: "phí quyền chọn thứ 2" },
  },
  "ps-fra-rate": {
    f: [
      "FR = [(1 + r_L × D_L / B) / (1 + r_S × D_S / B) − 1] × B / (D_L − D_S)",
    ],
    n: { r_L: "LS dài hạn", D_L: "số ngày dài", r_S: "LS ngắn hạn", D_S: "số ngày ngắn", B: "cơ số năm" },
  },
  "ps-fra-value": {
    f: [
      "Diff = (r_tc − r_FRA) × M × T / B",
      "VF = Diff / (1 + r_tc × T / B)",
    ],
    n: { r_tc: "LS tham chiếu", r_FRA: "LS thoả thuận", M: "giá trị danh nghĩa", B: "cơ số năm" },
  },
  "ps-cap-floor": {
    f: [
      "Cap: V = max(L − R, 0) × (D / B) × P",
      "Floor: V = max(R − L, 0) × (D / B) × P",
    ],
    n: { L: "LS thị trường", R: "LS thực hiện", P: "vốn gốc danh nghĩa", B: "cơ số năm" },
  },
  "ps-irs-swap": {
    f: [
      "Fix = P × r_fix × (D / B);  Float = P × r_flt × (D / B)",
      "Net(fix payer) = Fix − Float",
    ],
    n: { P: "giá trị danh nghĩa", D: "số ngày kỳ", B: "cơ số năm" },
  },
});
