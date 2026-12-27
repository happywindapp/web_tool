// Symbolic formulas for tab "margin" — margin trading, basic derivatives & hedging (18 specs).
FormulaSheet.add({
  "mg-ratio": {
    f: [
      "MV = Q × P1;  D = Q × P0 × (1 − IM);  E = MV − D;  R = E / MV",
      "P_call = D / [Q × (1 − MM)];  Top-up = max(0, MM × MV − E)",
    ],
    n: { MV: "thị giá CK", D: "dư nợ vay", E: "tài sản thực có", IM: "ký quỹ ban đầu", MM: "ký quỹ duy trì" },
  },
  "mg-call": {
    f: [
      "E = MV − D;  R = E / MV  (call khi R < MM)",
      "Nộp tiền: x = MM × MV − E;  Bán CK: y = MV − E / MM",
    ],
    n: { MV: "thị giá CK", D: "dư nợ", E: "tài sản thực có", MM: "tỷ lệ duy trì" },
  },
  "mg-buying-power": {
    f: [
      "Excess = E − MV × IM;  BP = Excess / IM",
    ],
    n: { E: "tài sản thực có", MV: "thị giá CK", IM: "tỷ lệ ký quỹ ban đầu", BP: "sức mua" },
  },
  "mg-cb-pv-db": {
    f: [
      "EB = CB + PV;  AB = EB − DB;  R = AB / EB",
    ],
    n: { CB: "tiền + tiền bán chờ về", PV: "giá trị CK được ký quỹ", DB: "dư nợ ký quỹ" },
  },
  "mg-short": {
    f: [
      "P/L = (P_s − P_b) × Q − D × Q − Fee",
    ],
    n: { P_s: "giá bán khống", P_b: "giá mua lại", D: "cổ tức phải trả / CP", Fee: "phí / lãi vay CK" },
  },
  "mg-sell-restore": {
    f: [
      "D' = D − C;  E = Q × P − D'  (call khi E / (Q × P) < MM)",
      "y = MV − E / MM;  n = ⌈y / P⌉",
    ],
    n: { C: "tiền nộp trước khi bán", D: "dư nợ cũ", MM: "tỷ lệ duy trì", y: "giá trị CK phải bán" },
  },
  "mg-short-margin": {
    f: [
      "CR = Q × P_s × (1 + IM);  P_max = CR / [Q × (1 + MM)]",
      "E = CR − MV;  R = E / MV;  Top-up = max(0, MM × MV − E)",
    ],
    n: { CR: "số dư có", IM: "tỷ lệ bảo chứng", MM: "tỷ lệ duy trì", MV: "Q × P1" },
  },
  "mg-initial": {
    f: [
      "Need = max(Val × IM, Min);  Loan = Val − Need",
    ],
    n: { Val: "giá trị mua", IM: "tỷ lệ ký quỹ ban đầu", Min: "TS thực có tối thiểu" },
  },
  "dv-futures": {
    f: [
      "Val = F0 × mult × N;  IM = Val × r_im",
      "Mua: P/L = (F1 − F0) × mult × N;  Bán: P/L = (F0 − F1) × mult × N",
    ],
    n: { mult: "hệ số nhân", N: "số hợp đồng", r_im: "tỷ lệ ký quỹ ban đầu" },
  },
  "dv-option": {
    f: [
      "Call: IV = max(S − K, 0);  BE = K + Prem",
      "Put: IV = max(K − S, 0);  BE = K − Prem",
      "Mua: P/L = (IV − Prem) × Q;  Bán: P/L = (Prem − IV) × Q",
    ],
    n: { IV: "giá trị nội tại", BE: "điểm hoà vốn", Prem: "phí quyền chọn / CP" },
  },
  "dv-option-value": {
    f: [
      "Call: IV = max(S − K, 0);  Put: IV = max(K − S, 0);  TV = Prem − IV",
      "Ngang giá: c + PV(K) = p + S",
    ],
    n: { IV: "giá trị nội tại", TV: "giá trị thời gian", Prem: "phí quyền chọn" },
  },
  "dv-cw": {
    f: [
      "Call: IV = max(S − K, 0) / n;  BE = K + CW × n",
      "Put: IV = max(K − S, 0) / n;  BE = K − CW × n",
      "Lev = S / (CW × n);  Prem% = |BE − S| / S;  P/L = (IV − CW) × Q",
    ],
    n: { n: "tỷ lệ chuyển đổi (n CW : 1 CP)", CW: "giá chứng quyền", Lev: "đòn bẩy" },
  },
  "dv-repo": {
    f: [
      "Giá lần 2: A2 = A1 + A1 × r × (days / basis)",
      "Lãi suất: r = [(A2 − A1) / A1] × (basis / days)",
      "Giá lần 1: A1 = P_gross × (1 − hc)",
    ],
    n: { hc: "tỷ lệ chiết giảm (haircut)", basis: "số ngày quy ước/năm" },
  },
  "dv-days": {
    f: [
      "Actual = D2 − D1;  30/360 = 360×ΔY + 30×ΔM + (min(d2,30) − min(d1,30))",
    ],
    n: { D1: "từ ngày", D2: "đến ngày" },
  },
  "dv-cost-of-carry": {
    f: [
      "F = S × (1 + r × t) + Cost − Inc",
    ],
    n: { S: "giá giao ngay", Cost: "chi phí lưu kho đáo hạn", Inc: "thu nhập nắm giữ" },
  },
  "hedge-min-variance": {
    f: [
      "HR = ρ × (σ_ΔS / σ_ΔF);  N = HR × Q / k",
      "Rủi ro còn lại = σ_ΔS × √(1 − ρ²)",
    ],
    n: { ρ: "tương quan(ΔS, ΔF)", Q: "khối lượng cần phòng ngừa", k: "quy mô 1 HĐ" },
  },
  "hedge-index-beta": {
    f: [
      "N = (β* − β) × V / (F × k)  (N > 0 ⇒ mua;  N < 0 ⇒ bán)",
    ],
    n: { "β*": "beta mục tiêu", V: "giá trị danh mục", F: "giá HĐTL", k: "hệ số nhân" },
  },
  "hedge-portfolio-put": {
    f: [
      "Np = β × V / (I0 × k);  rpC = Floor / V − 1",
      "rmC = (rpC + dp − rf) / β + rf − dm;  K = I0 × (1 + rmC)",
    ],
    n: { I0: "chỉ số hiện tại", k: "hệ số nhân", dp: "cổ tức DM", dm: "cổ tức chỉ số" },
  },
});
