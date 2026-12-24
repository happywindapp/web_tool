---
applies-to: all
date: 2026-12-14
service: workspace
tags: [study, study-game, securities-exam-calculator, test]
---
# Plan trò chơi ôn tập: glob `study/*.html`, bundle engine calculator, thẻ chủ thể game #3

- **Triệu chứng 1:** thêm `study/game.html` thì test `src/securities-exam-calculator/tests/calculator-specs-match-textbook-answers.test.js` fail `study/game.html: add the subject to Calc.SUBJECTS`, script `split-study-data-into-script-files.js` cũng từng coi `game` là mã đề (phase 05 sửa bằng cách đòi cặp `-flowchart.html`). Lỗi test nằm im qua 4 phase vì các phase chỉ chạy `node --test scripts/tests/*.test.js`.
- **Nguyên nhân 1:** mọi chỗ duyệt `study/` đều suy "trang đề" từ `*.html` trừ `*-flowchart.html`; trang không phải đề làm hỏng giả định đó.
- **Cách xử lý đúng 1:** nhận trang đề theo mã viết hoa `^[A-Z0-9-]+\.html$` (hoặc đòi có cặp `-flowchart.html`); trang phụ đặt tên chữ thường. Thêm/đổi file trong `study/` ⇒ chạy cả `node --test src/securities-exam-calculator/tests/*.test.js`, không chỉ `scripts/tests`.
- **Triệu chứng 2:** cần engine Bài tập chứng khoán trong trang study (game `#10`) mà không nạp cả tool.
- **Cách xử lý đúng 2:** `node scripts/build-study-calculator-engine.js` ghép `js/core` + `js/model` + `js/calcs` vào một `(function () { … })()` với stub `I18n` cố định `"vi"`, chỉ lộ `window.ExamCalcEngine = { Calc, Num }` (const top-level của các file ghép không thành global của trang, không trùng tên module study). Sửa spec calculator ⇒ chạy lại script, `--check` báo `STALE`.
- **Triệu chứng 3:** game `#3 Phân làn` sinh thẻ sai chủ thể khi khớp alias nguyên từ với đáp án BANK.
- **Nguyên nhân 3:** câu hỏi phủ định ("không đúng", "sai", "ngoại trừ", "KHÔNG" viết hoa) có đáp án là việc chủ thể KHÔNG làm; đáp án chứa "và" là 2 chủ thể; alias chồng nhau (Chính phủ ⊂ Thủ tướng Chính phủ, NH lưu ký vs NH giám sát, "Đại hội đồng cổ đông" lọt vào ĐHNĐT, "Ban kiểm soát" lọt vào HĐQT); làn ghép "A / B" trong swimlane.
- **Cách xử lý đúng 3:** loại câu phủ định + đáp án có " va " (sau chuẩn hoá không dấu), mỗi chủ thể một alias riêng không chồng, bỏ bước ở làn ghép, loại tay qua `EXCLUDED_HASHES` (qHash) trong `study/game/game-swimlane-actors.js`; sinh report toàn bộ thẻ cho user duyệt trước khi chốt. Regex phủ định đang lặp ở 3 file game — sửa thì sửa cả 3.
- **Triệu chứng 4 (review phase 02/03, 2026-12-14):** ma trận và "Con số cần nhớ" lọt số sai dù validator báo 0 lỗi (vd CCHN-MGCK "10% CTQLQ khác", "50%/25% NĐ 155", QLQ "ETF 90%").
- **Nguyên nhân 4:** bank giữ nguyên đáp án theo file kể cả khi `answer` lệch `explain` (đã chốt); dữ liệu suy ra lấy theo `answer`, còn validator chỉ kiểm giá trị có trong đáp án.
- **Cách xử lý đúng 4:** khi chọn ô/con số từ bank, đối chiếu thêm số trong `explain` và cùng ý nghĩa ở các môn khác; lệch ⇒ không đưa vào dữ liệu suy ra (bank vẫn giữ). Mốc đã bị bãi bỏ (vd VKD 220% kinh doanh CKPS, NĐ 306/2025) phải ghi nhãn trong `meaning`.
