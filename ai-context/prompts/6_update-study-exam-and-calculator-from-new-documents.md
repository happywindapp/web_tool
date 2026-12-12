# Prompt: Cập nhật bài thi study cũ khi có tài liệu mới

> Copy → thay dòng input (file `study/<MA_DE>.html`, có thể liệt kê nhiều file) → chạy ở `c:/_web_tool`.
> Tạo đề mới thì dùng prompt 5. Playbook chi tiết: `docs/study/README.md`.

```text
Cập nhật bài thi study cũ theo tài liệu mới bỏ thêm vào D:\Document\Chung chi Chung Khoan\.
- File: study/<MA_DE>.html (ngân hàng đề BANK nằm ở study/data/<MA_DE>-bank.js theo ADR #33)

Cách xác định tài liệu mới: folder + danh sách nguồn đã dùng nằm ở bảng "Nguồn" trong
docs/study/<ma-de>.md. File có trong folder mà chưa có trong bảng ⇒ tài liệu mới (bảng ghi Documents/<môn>/
= D:\Document\Chung chi Chung Khoan\<môn>\, thư mục này không nằm trong git). Liệt kê danh sách file mới trước khi soạn.

Thứ tự ưu tiên (giống prompt tạo đề mới):
1. File đề thi / câu hỏi ôn tập / bài tập ⇒ lấy HẾT câu hỏi, không lọc theo phạm vi.
2. Câu tự soạn từ file lý thuyết ⇒ tập trung chứng khoán Việt Nam; hạn chế câu hỏi kiến thức về
   chứng khoán nước ngoài và thị trường chứng khoán nước ngoài.

A. Bài thi — theo đúng playbook docs/study/README.md:
- Giữ nguyên câu cũ trong BANK; chỉ thêm câu mới. Câu mới trùng câu cũ thì bỏ; tài liệu mới sửa
  nội dung/đáp án câu cũ thì cập nhật câu cũ và ghi trong explain.
- File đề thi / ôn tập: lấy hết câu (giữ nguyên nội dung, chỉ sửa lỗi vỡ dấu cách/chính tả rõ ràng).
  Đáp án theo file; file không có đáp án thì tự giải theo tài liệu và ghi rõ trong explain.
- File lý thuyết: soạn câu cho phần chưa có câu hỏi trong BANK, theo ưu tiên 2.
- Ngân hàng đề KHÔNG giới hạn số câu; chia nhóm subagent theo file/chương để không sót.
- KHÔNG đổi KEY/HKEY (giữ bài đang làm + lịch sử của người dùng).
- Giao diện/hành vi lệch mục 5 playbook so với đề mẫu study/CBTTCK.html ⇒ đồng bộ theo đề mẫu.
- Cập nhật docs/study/<ma-de>.md (bảng Nguồn + số câu, tổng câu, chỗ lệch tài liệu gốc) và chips
  số câu của card trong study.html nếu đổi. Chạy validator và kiểm thử headless (mục 6).

B. Máy tính — dạng bài tính toán mới trong tài liệu/câu mới: làm như mục B của
ai-context/prompts/5_create-study-exam-and-calculator-from-documents.md (đối chiếu Calc.add có sẵn,
chỉ thêm dạng còn thiếu, chỉ sửa src/, build + -Check + node test, cập nhật docs/tools/securities-exam-calculator.md).

Chỉ báo xong khi validator, test và build -Check đều pass, kèm self-review.
Cuối cùng liệt kê: file tài liệu mới đã dùng, số câu thêm (lấy từ file đề / tự soạn), số câu trùng
đã bỏ, câu cũ đã sửa, phần lý thuyết về chứng khoán nước ngoài đã bỏ qua, tổng câu trước → sau,
các dạng tính toán đã thêm, các đáp án tài liệu đã sửa.
```
