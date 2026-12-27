// Symbolic formulas for tab "price" (4 specs).
FormulaSheet.add({
  "px-limits": {
    f: [
      "Trần = floor_tick(TC × (1 + b));  Sàn = ceil_tick(TC × (1 − b))",
      "HOSE: b = ±7% (đầu: ±20%), bước 10/50/100;  HNX ±10%/30%, UPCoM ±15%/40% (100)",
    ],
    n: {
      TC: "giá tham chiếu",
      b: "biên độ dao động",
      floor_tick: "làm tròn xuống theo bước giá",
      ceil_tick: "làm tròn lên theo bước giá",
    },
  },
  "px-ex-rights": {
    f: [
      "P_adj = (P − D_cash + P_R × r) / (1 + s + r)",
      "Quyền / CP mới = P_adj − P_R;  Quyền / CP cũ = (P_adj − P_R) × r",
    ],
    n: {
      P: "giá đóng cửa phiên trước",
      D_cash: "cổ tức tiền mặt mỗi CP",
      s: "tỷ lệ cổ tức CP + thưởng (mới / cũ)",
      r: "tỷ lệ quyền mua (mới / cũ)",
      P_R: "giá phát hành quyền mua",
    },
  },
  "px-settle-dates": {
    f: [
      "Ngày giao dịch T: Thanh toán = T + n ngày làm việc",
      "Ngày ĐKCC: Mua cuối hưởng quyền = ĐKCC − n;  GDKHQ = ngày kế tiếp",
    ],
    n: {
      n: "chu kỳ thanh toán (bỏ T7, CN, lễ)",
      ĐKCC: "ngày đăng ký cuối cùng",
    },
  },
  "px-entitlements": {
    f: [
      "D_net = Q × M × c × (1 − t)",
      "CP thưởng = ⌊Q × sb / sa⌋;  CP quyền mua = ⌊Q × rb / ra⌋;  Tiền = CP × P_R",
    ],
    n: {
      Q: "số CP sở hữu tại ngày ĐKCC",
      M: "mệnh giá",
      c: "tỷ lệ cổ tức tiền (% mệnh giá)",
      t: "thuế suất TNCN cổ tức",
      sa: "số CP sở hữu để nhận sb CP thưởng",
      ra: "số quyền để mua rb CP mới",
      P_R: "giá phát hành quyền mua",
    },
  },
});
