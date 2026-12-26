// English translations for the alerts dialog: volume, trailing, position and ex-date alerts, log.
I18n.add({
  "Khối lượng & quyền": "Volume & rights", "Vị thế của bạn": "Your positions", "Mọi mã đang nắm": "All holdings",
  "Giá ≥ {v}": "Price ≥ {v}", "Giá ≤ {v}": "Price ≤ {v}", "Tăng ≥ {v}%": "Up ≥ {v}%", "Giảm ≥ {v}%": "Down ≥ {v}%", "Giá chạm trần": "Price hits the ceiling", "Giá chạm sàn": "Price hits the floor",
  "Giảm ≥ {v}% từ đỉnh kể từ ngày đặt": "Down ≥ {v}% from the high since set", "KL hôm nay ≥ {v} lần TB 20 phiên": "Today's volume ≥ {v}× 20-session average",
  "Còn ≤ {v} phiên tới ngày GDKHQ": "≤ {v} sessions to the ex-date", "Vị thế lỗ ≥ {v}%": "Position loss ≥ {v}%", "Vị thế lãi ≥ {v}%": "Position gain ≥ {v}%",
  "Còn {n} phiên tới ngày GDKHQ {d}": "{n} session(s) to the ex-date {d}", "Hôm nay là ngày GDKHQ": "Today is the ex-date",
  "Đã báo hôm nay: {s}": "Fired today: {s}", "Chưa có vị thế — tạm nghỉ": "No position — idle",
  "Tạm dừng {s}: có sự kiện quyền chờ xác nhận trong 💼": "Paused for {s}: a corporate action is waiting for you in 💼", "Chưa tải được dữ liệu ({s}), sẽ thử lại": "Data not loaded ({s}), will retry",
  "Nhật ký ({n} lần báo gần nhất)": "Log (last {n} alerts)", "Xoá nhật ký": "Clear log",
  "Giá tính bằng nghìn đồng. Chỉ báo khi trang này đang mở; mỗi cảnh báo báo tối đa 1 lần mỗi ngày cho mỗi mã; lưu trong trình duyệt này.": "Prices in thousand VND. Alerts work only while this page is open; each alert fires at most once a day per ticker; stored in this browser.",
  "Khối lượng: cộng dồn từ đầu phiên, so với trung bình cả phiên nên thường báo muộn trong ngày. Giảm từ đỉnh: đỉnh tính từ ngày đặt, đã điều chỉnh theo quyền. Lãi/lỗ vị thế: tạm dừng ở mã có sự kiện quyền chưa ghi vào sổ.":
    "Volume: counted from the open and compared with full-session averages, so it usually fires late in the day. Down from high: the high is counted from the day you set it, adjusted for corporate actions. Position gain/loss: paused for tickers with a corporate action not yet recorded in the ledger.",
  "{s}: {c} — giá {p} ({pct})": "{s}: {c} — price {p} ({pct})", "… và {n} cảnh báo khác (xem nhật ký trong 🔔)": "… and {n} more (see the log in 🔔)", "{n} cảnh báo": "{n} alerts",
  "Nhập mã đang niêm yết (không dùng chỉ số) và giá trị hợp lệ cho cảnh báo (kỳ MA 2–250, ngưỡng RSI 1–99, số phiên 1–30, KL gấp 0,5–100 lần).":
    "Enter a listed ticker (not an index) and a valid value for the alert (MA period 2–250, RSI level 1–99, sessions 1–30, volume 0.5–100×).",
});
