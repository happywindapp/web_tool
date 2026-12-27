// Symbolic formulas for tab "tech" (16 specs).
FormulaSheet.add({
  "ta-sma": {
    f: [
      "SMA(n) = (P_{t} + P_{t−1} + … + P_{t−n+1}) / n",
    ],
    n: { n: "số phiên gần nhất" },
  },
  "ta-sma-roll": {
    f: [
      "SMA_new = SMA_old + (P_new − P_out) / n",
    ],
    n: { P_new: "giá phiên mới", P_out: "giá bị loại khỏi cửa sổ", n: "số phiên" },
  },
  "ta-ema": {
    f: [
      "t = 2 / (n + 1)",
      "EMA = P × t + EMA_prev × (1 − t)",
    ],
    n: { t: "hệ số làm trơn", P: "giá đóng cửa hôm nay", EMA_prev: "EMA hôm qua" },
  },
  "ta-rsi": {
    f: [
      "A = Σ(tăng) / n;  B = Σ(|giảm|) / n;  RS = A / B",
      "RSI = 100 − 100 / (1 + RS)  (B = 0 ⇒ RSI = 100)",
    ],
    n: { A: "mức tăng trung bình n phiên", B: "mức giảm trung bình n phiên" },
  },
  "ta-macd-bollinger": {
    f: [
      "MACD = EMA(12) − EMA(26);  MACD-H = MACD − Signal",
      "Bollinger: Upper = SMA + k × σ;  Lower = SMA − k × σ",
    ],
    n: { Signal: "EMA(9) của MACD", k: "số lần độ lệch chuẩn" },
  },
  "ta-obv-mf": {
    f: [
      "OBV = OBV_0 + Σ sign(dir_i) × Vol_i",
      "P* = (H + L + C) / 3;  MF = P* × m",
    ],
    n: { dir_i: "+1 tăng, −1 giảm, 0 đứng", Vol_i: "khối lượng phiên i", m: "khối lượng (MF)" },
  },
  "ta-fibonacci": {
    f: [
      "Tăng: Level = Hi − k × (Hi − Lo);  Giảm: Level = Lo + k × (Hi − Lo)",
    ],
    n: { Hi: "đỉnh", Lo: "đáy", k: "tỷ lệ 23,6 / 38,2 / 50 / 61,8 / 78,6%" },
  },
  "ta-pattern": {
    f: [
      "H = |A − B|;  Đỉnh/Hai đỉnh/Phá xuống: Target = Base − H",
      "Đáy ngược/Hai đáy/Cờ/Bứt lên: Target = Base + H",
    ],
    n: { A: "đỉnh đầu / chân cột cờ", B: "viền cổ / đỉnh cột cờ", Base: "mốc bứt phá" },
  },
  "ta-stochastic": {
    f: [
      "%K = (C − L_n) / (H_n − L_n) × 100",
      "%R = (H_n − C) / (H_n − L_n) × (−100)",
    ],
    n: { C: "giá đóng cửa", H_n: "giá cao nhất n phiên", L_n: "giá thấp nhất n phiên" },
  },
  "ta-fib-projection": {
    f: [
      "Target = C + k × (B − A)",
    ],
    n: { A: "đầu sóng", B: "cuối sóng", C: "cuối nhịp điều chỉnh", k: "0,618 / 1 / 1,618 / 2,618" },
  },
  "mac-gdp": {
    f: [
      "GDP = C + I + G + (X − M)",
    ],
    n: { C: "tiêu dùng", I: "đầu tư", G: "chi tiêu Chính phủ", X: "xuất khẩu", M: "nhập khẩu" },
  },
  "mac-money-multiplier": {
    f: [
      "mM = (1 + cr) / (cr + rr);  ΔMS = mM × ΔMB",
    ],
    n: { cr: "tiền mặt / tiền gửi", rr: "dự trữ thực tế", ΔMB: "thay đổi tiền cơ sở" },
  },
  "mac-reserve-change": {
    f: [
      "rr = req + ex;  D = Res / rr;  cr = Cash / D;  MB = Cash + Res",
      "MS = (1 + cr) / (cr + rr) × MB;  ΔMS = MS_new − MS_old",
    ],
    n: { req: "tỷ lệ DTBB", ex: "tỷ lệ dự trữ dư thừa", Res: "dự trữ NHTM" },
  },
  "mac-money-aggregates": {
    f: [
      "MB = CU + Res;  M1 = CU + DD;  M2 = M1 + TD",
    ],
    n: { CU: "tiền mặt lưu thông", Res: "dự trữ NHTM", DD: "tiền gửi KKH", TD: "tiền gửi CKH" },
  },
  "mac-market-price": {
    f: [
      "ΔP/P ≈ g_GDP + g_{E/GDP} + g_{P/E}  (g = %Δ)",
    ],
    n: { g: "tốc độ thay đổi (%)" },
  },
  "mac-break-even": {
    f: [
      "Q_BE = F / (P − v);  EBIT = Q × (P − v) − F",
      "%ΔEBIT = (EBIT_2 − EBIT_1) / |EBIT_1|;  DOL = Q_1 × (P − v) / EBIT_1",
    ],
    n: { F: "tổng định phí", P: "giá bán đơn vị", v: "biến phí đơn vị" },
  },
});
