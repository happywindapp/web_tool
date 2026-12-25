# Prompt: Tạo bài thi study mới + bổ sung Bài tập chứng khoán

> Copy → thay 3 dòng input (folder tài liệu trong `D:\Document\Chung chi Chung Khoan\`, tên file `study/<MA_DE>.html`, tên môn học) → chạy ở `c:/_web_tool`.
> Playbook chi tiết: `docs/study/README.md`. Đề mẫu: `study/CBTTCK.html`.

```text
Tạo bài thi study mới.
- Tài liệu: D:\Document\Chung chi Chung Khoan\<tên folder tài liệu>
- File: study/<MA_DE>.html (ngân hàng đề đặt ở study/data/<MA_DE>-bank.js, nạp qua <script src> theo ADR #33)
- Tên môn học: <tên môn học>

Thứ tự ưu tiên:
1. File đề thi / câu hỏi ôn tập / bài tập ⇒ lấy HẾT câu hỏi, không lọc theo phạm vi.
2. Câu tự soạn từ file lý thuyết ⇒ tập trung chứng khoán Việt Nam; hạn chế câu hỏi kiến thức về
   chứng khoán nước ngoài và thị trường chứng khoán nước ngoài.

A. Bài thi — làm theo đúng playbook docs/study/README.md (đề mẫu study/CBTTCK.html):
- File đề thi / ôn tập: lấy hết câu vào ngân hàng đề (giữ nguyên nội dung, chỉ sửa lỗi vỡ dấu
  cách/chính tả rõ ràng; câu trùng giữa các file thì giữ 1). Đáp án lấy theo file (in đậm/bảng đáp án);
  file không có đáp án thì tự giải theo tài liệu và ghi rõ trong explain.
- File lý thuyết (giáo trình, slide): soạn thêm câu bao phủ các phần chưa có câu hỏi, theo ưu tiên 2.
- Ngân hàng đề KHÔNG giới hạn số câu (bỏ mức ~40 câu/nhóm ở mục 4 playbook); chia nhóm subagent theo
  file/chương để không sót.
- Tên đề = Tên môn học (dùng cho <title>, <h1>, phụ đề #start, .print-only, tiêu đề card); gọi `StudyExam.start("<MA_DE>")` (khóa lưu tự suy từ mã đề);
  thêm card vào study.html, viết docs/study/<ma-de>.md giống các đề
  có sẵn, chạy validator và kiểm thử headless (mục 6).
- Số câu mỗi lần thi, thời gian, mốc đạt: lấy như CBTTCK trừ khi tài liệu ghi khác.

B. Máy tính — bổ sung các dạng bài tính toán của môn này vào tools/securities-exam-calculator.html:
- Đọc docs/tools/securities-exam-calculator.md + ai-context/memory/securities-exam-calculator-sources-and-traps.md trước.
- Lọc các dạng bài tính toán trong BANK mới + tài liệu; đối chiếu Calc.add có sẵn trong
  src/securities-exam-calculator/js/calcs/ — dạng đã có thì bỏ qua, chỉ thêm dạng còn thiếu.
- Mỗi dạng = 1 spec Calc.add vào file calcs cùng nhóm (file > 200 dòng thì tách file mới, tên kebab-case);
  số mặc định = ví dụ trong tài liệu, expect = đáp án tài liệu, src = <MA_DE> (mã môn, dùng cho filter môn học).
  Tự tính lại để kiểm đáp án;
  đáp án tài liệu sai thì báo tôi.
- Filter môn học: thêm môn vào Calc.SUBJECTS (+ chuỗi EN); dạng đã có mà môn này cũng thi ⇒ đổi src thành mảng
  thêm <MA_DE>; môn có khớp lệnh ⇒ thêm vào Calc.TAB_SRC.match (docs/tools/securities-exam-calculator.md mục "Thêm môn mới").
- Bổ sung chuỗi EN (i18n) cho field/bước giải; thêm ?demo= nếu là dạng tiêu biểu.
- Chỉ sửa src/, không sửa tay tools/*.html. Chạy:
  pwsh scripts/build-single-file-tool.ps1 -Tool securities-exam-calculator (+ -Check)
  node --test src/securities-exam-calculator/tests/*.test.js
- Cập nhật docs/tools/securities-exam-calculator.md (thêm đề mới vào mục Mục đích, demo key mới).

Chỉ báo xong khi validator, test và build -Check đều pass, kèm self-review.
Cuối cùng liệt kê: tổng số câu trong ngân hàng (lấy từ file đề / tự soạn), các phần lý thuyết về
chứng khoán nước ngoài đã bỏ qua không soạn câu (kèm vài ví dụ), số câu mỗi lần thi, các dạng tính
toán đã thêm / đã có sẵn (kèm số dạng bài của môn trong filter), các đáp án tài liệu đã sửa.
```
