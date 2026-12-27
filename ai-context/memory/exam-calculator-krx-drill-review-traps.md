---
applies-to: all
date: 2026-12-28
service: workspace
tags: [securities-exam-calculator, krx, study, localstorage, headless, i18n]
---
# Bài tập CK (KRX, bảng công thức, luyện đề, lịch ôn): bẫy dữ liệu và lưu trữ

- **Triệu chứng:**
  1. Thuật toán KRX trả tập `(a)` rỗng với giá như `33,35 × 1000`.
  2. `<dialog>` luyện đề đóng ngang khi nhấn `Esc` 2 lần dù đã chặn `cancel`.
  3. Đặt khoá lịch ôn dạng `study.calc.wrong` / `.srs` / `.bookmarks` / `.history` làm `study/review.html` hiện môn giả `"calc"`.
  4. In PDF bảng công thức trong `<dialog>` bị Chrome cắt mất nửa trên; ô `td.l` kế thừa màu tím hồng `--l` của `base.css`.
  5. `Store.get` của Data Workbench tự thêm tiền tố `web_tool.data-workbench.` và mã hoá JSON 2 lớp, nên khoá lưu qua `Store` không nằm trong file sao lưu `study.*`.
  6. Bẫy `QuestionLink`: `App.apply()` / `Calc.run()` điền số ví dụ cho ô bị thiếu; `matchOption` với `opt.value === 0` tính `halfUlp` sai nếu chia/nhân theo `0`.
  7. Tự ghép `--auto` trùng số nhưng sai nghĩa (~1/3–2/5 mẫu, cả đảo tham số phép nhân giao hoán).
- **Nguyên nhân:**
  1. Số thực dấu phẩy động IEEE 754 tạo giá lẻ khi nhân đơn vị 1.000 và ranh giới bước giá trừ 1 cần `tickOf(p - 1)`.
  2. Chrome vẫn đóng `<dialog>` ở lần `Esc` thứ hai nếu không chặn `keydown` `Escape` bằng `preventDefault()`.
  3. `study/lib/study-review.js` quét 4 đuôi cố định `.wrong/.srs/.bookmarks/.history` của mọi khoá `study.*`.
  4. Chrome phân trang `<dialog>` đang `showModal()` khác với `show()` trong top layer.
  5. Cơ chế `Store` nội bộ bọc tiền tố công cụ và `JSON.stringify` thêm lớp.
  6. Nếu không qua `QuestionLink.fill` thì câu thiếu ô vẫn ra đáp án giả từ số mặc định.
  7. Trùng con số kết quả không bảo đảm đúng ngữ nghĩa bài toán.
- **Cách xử lý đúng:**
  - KRX: làm tròn mọi giá về đồng nguyên VND trước khi so (`Math.round`), lùi 1 bước giá ở biên bằng `tickOf(p - 1)`; giữ giáo trình làm mặc định, link cũ thiếu `rule` mặc định `"old"`.
  - `<dialog>` có phiên đang làm: chặn click nền khi `running`, bắt cả `cancel` lẫn `keydown` `Escape` + `preventDefault()`; in PDF bảng công thức tạm chuyển `showModal()` ↔ `show()` quanh `beforeprint`/`afterprint` (kèm bộ đếm `internalCloses`).
  - Khoá tiến độ dùng `study.calc.mastery`, `study.calc.favs`, `study.calc.sessions` ghi thẳng `localStorage` (`try/catch`, đọc lại trước khi ghi, nghe `storage`), giữ nguyên khoá cũ khi migration; `study-review.js` không nhận nhầm `"calc"`.
  - Ghép câu hỏi vào `study/data/calc-links.js` luôn đi qua `QuestionLink.fill`, đọc kiểm từng câu bằng mắt, chạy `node scripts/study-calc-links.js --check` (kiểm trên mọi đề có cùng `qHash`).
  - Khi thêm file i18n mới trong `src/securities-exam-calculator/js/i18n/`, kiểm trùng khoá xuyên mọi file `en-*.js` trước khi chốt.
