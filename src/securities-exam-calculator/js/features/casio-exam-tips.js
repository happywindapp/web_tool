// Pocket calculator (Casio fx-570VN PLUS / fx-580VN X) exam keystroke tips for tricky calculation exercises.
const CasioTips = (() => {
  const TIPS = {
    "bond-ytm": [
      "Nhập phương trình: Giá = C×(1−(1+X)^(−n))/X + M×(1+X)^(−n), rồi bấm SHIFT → CALC (SOLVE), nhập nghiệm đoán X = 0.05 (5%), bấm =.",
      "Nếu m > 1 (vd nửa năm): X tìm được là lãi suất mỗi kỳ ⇒ nhân m để ra YTM năm (BEY).",
      "Mẹo nhanh cho trắc nghiệm: dùng công thức xấp xỉ YTM ≈ [C + (M−P)/n] / [(M+P)/2] trước, sau đó thế 4 đáp án A/B/C/D bằng phím CALC để chọn giá khớp nhất.",
    ],
    "bond-ytc": [
      "Tương tự YTM nhưng thay mệnh giá M bằng Giá mua lại (Call price) và n = số kỳ tới ngày mua lại, giải bằng SHIFT → CALC (SOLVE).",
    ],
    "bond-price": [
      "Lưu r = y/m vào biến A (SHIFT → STO → A), rồi bấm: C×(1−(1+A)^(−n))÷A + M÷(1+A)^n để tránh gõ lặp và sai dấu ngoặc.",
    ],
    "bond-duration": [
      "Dùng phím tổng Σ (SHIFT → log/x trên fx-580VN X): tử = Σ(x=1 đến n−1) của [x×C÷(1+r)^x] + n×(C+M)÷(1+r)^n, rồi chia cho Giá trái phiếu P.",
      "Đừng quên chia kết quả cho m để đổi từ Duration theo kỳ sang Duration theo năm, rồi chia (1 + y/m) để ra Modified Duration.",
    ],
    "tvm-npv-irr": [
      "Tính NPV nhanh: nhập biểu thức CF0 + CF1÷(1+X) + CF2÷(1+X)^2 + … rồi bấm CALC, nhập X = k.",
      "Tìm IRR: giữ nguyên biểu thức trên, thêm = 0 rồi bấm SHIFT → CALC (SOLVE), đoán X = 0.1.",
    ],
    "tvm-annuity": [
      "Tính thừa số niên kim (1 − (1+r)^(−n)) ÷ r lưu vào biến A; nếu là đầu kỳ thì nhân thêm (1+r) ngay trước khi nhân/chia.",
    ],
    "tvm-years-to-goal": [
      "Lãi kép m lần/năm: bấm ln(FV ÷ PV) ÷ (m × ln(1 + r ÷ m)). Dùng phím ln hoặc log đều ra cùng kết quả.",
    ],
    "tvm-ear": [
      "Gộp liên tục: bấm SHIFT → ln (hàm e^x), nhập r, trừ 1. Gộp m lần: (1 + r ÷ m)^m − 1.",
    ],
    "risk-sample": [
      "Bật chế độ thống kê: MENU → 6 (Statistics) → 1 (1-Variable), nhập cột x rồi bấm OPTN → 2 (1-Var Calc).",
      "Chú ý phân biệt: σx là độ lệch chuẩn TỔNG THỂ (chia n, dùng cho bài có xác suất đều/thầy Trí), sx là độ lệch chuẩn MẪU (chia n−1).",
    ],
    "risk-scenarios": [
      "Bật cột tần số (Frequency): SHIFT → MENU → xuống → Statistics → Frequency ON. Nhập lợi suất vào cột X, xác suất (dạng 0.2; 0.5…) vào cột Freq → đọc ngay x̄ = E(R) và σx = độ lệch chuẩn!",
    ],
    "risk-two-asset": [
      "Lưu wA → A, wB = 1−A → B, rồi bấm √(A²×σA² + B²×σB² + 2×A×B×ρ×σA×σB). Chú ý giữ nhất quán: hoặc tất cả là % (20, 10) hoặc tất cả là thập phân (0.2, 0.1).",
    ],
    "risk-var": [
      "Nhớ 3 mốc z một phía hay thi: 90% → 1,282 · 95% → 1,645 · 99% → 2,326. Quy đổi t ngày: nhân √t (không nhân t).",
    ],
    "ps-bsm": [
      "Trên fx-580VN X có sẵn hàm phân phối chuẩn tích lũy: MENU → 7 (Distribution) → 2 (Normal CD), nhập Lower = −100, Upper = d1 (hoặc d2), σ = 1, μ = 0 để đọc ngay N(d1), N(d2)!",
    ],
    "ps-binomial": [
      "Tính xác suất trung lập rủi ro π = (e^(rΔt) − d) ÷ (u − d) rồi lưu vào biến A (SHIFT → STO → A), hệ số chiết khấu e^(−rΔt) lưu vào B → tính ngược từ ngọn cây về gốc rất nhanh.",
    ],
    "eq-two-stage": [
      "Bước 1 tính P_n = D_n×(1+g2) ÷ (r − g2) tại cuối giai đoạn 1. Bước 2 chiết khấu từng cổ tức D1..Dn và P_n về t=0 (nhớ P_n chiết khấu theo mũ n, không phải n+1!).",
    ],
    "adv-payback-bc": [
      "Dùng chế độ TABLE (MENU → 8) hoặc bấm cộng dồn bằng phím Ans để tính nhanh hiện giá từng năm mà không sợ sót số hạng.",
    ],
    "adv-npv-crossover": [
      "Lấy từng năm CF(A) − CF(B) tạo dòng chênh lệch, lập phương trình NPV(A−B) = 0 rồi bấm SHIFT → CALC (SOLVE) tìm ngay điểm giao r*.",
    ],
    "ta-rsi": [
      "Chỉ cần nhớ RS = bình quân phiên tăng ÷ bình quân phiên giảm (lấy trị tuyệt đối), sau đó RSI = 100 − 100 ÷ (1 + RS).",
    ],
  };

  function get(specId) {
    return TIPS[specId] || null;
  }

  function render(spec) {
    const items = spec && get(spec.id);
    if (!items || !items.length) return null;
    const det = document.createElement("details");
    det.className = "casio-tip";
    const sum = document.createElement("summary");
    sum.textContent = T("⌨ Mẹo bấm máy tính bỏ túi (Casio fx-570 / fx-580VN X)");
    const ul = document.createElement("ul");
    for (const line of items) {
      const li = document.createElement("li");
      li.textContent = T(line);
      ul.append(li);
    }
    det.append(sum, ul);
    return det;
  }

  return { get, render };
})();
