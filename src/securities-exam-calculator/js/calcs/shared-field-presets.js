// Reusable field definitions for calculator specs (labels are Vietnamese i18n keys).
const FP = {
  face: (def = 100000) => ({ k: "face", label: "Mệnh giá (M)", def }),
  coupon: (def = 10) => ({ k: "cr", label: "Lãi suất coupon / năm", type: "pct", def }),
  yld: (def = 8, label = "Lợi suất yêu cầu / năm") => ({ k: "y", label, type: "pct", def }),
  years: (def = 4, label = "Số năm còn lại đến đáo hạn") => ({ k: "years", label, def }),
  price: (def, label = "Giá hiện tại (P)") => ({ k: "p", label, def }),
  freq: (def = 1) => ({ k: "m", label: "Số lần trả lãi / năm", type: "sel", def: String(def),
    options: [["1", "1 — hằng năm"], ["2", "2 — nửa năm"], ["4", "4 — hằng quý"], ["12", "12 — hằng tháng"]] }),
  rate: (k, label, def) => ({ k, label, type: "pct", def }),
  num: (k, label, def, extra) => ({ k, label, def, ...extra }),
  list: (k, label, def, hint) => ({ k, label, type: "list", def, hint }),
  sel: (k, label, def, options) => ({ k, label, type: "sel", def, options }),
};
