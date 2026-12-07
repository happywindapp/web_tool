---
applies-to: all
date: 2026-12-07
service: workspace
tags: [study, quiz-bank, dedupe, vni]
---
# Gộp nhiều file đề vào 1 bank: lọc trùng sót câu đáp án số, bỏ tay lộ câu trùng kế

- **Triệu chứng:** sau khi gộp ~1.100 câu từ 15 file đề (bộ 212/800 câu, đề 15-16, 22-27…) validator vẫn OK nhưng bank còn ~30 cặp gần như y hệt (vd "1.000 đ" / "1000đ", "0,0112" / "1,12%"); mỗi lần thêm 1 câu vào danh sách bỏ tay lại hiện câu trùng khác cùng nội dung.
- **Nguyên nhân:** so trùng bằng Jaccard câu hỏi + Jaccard phương án; phương án số viết khác kiểu cho độ giống phương án ≈ 0 nên cặp bị coi là câu khác. Bản sao thứ 3 trở đi được gộp vào bản vừa bị bỏ tay, nên bỏ bản đó thì chúng lộ ra.
- **Cách xử lý đúng:** thêm luật "câu hỏi giống ≥ 0,8 và đáp án tương đương sau chuẩn hoá số" (bỏ dấu chấm nghìn, `,`→`.`, `%`→/100, bỏ đơn vị đ/VND/USD/CP). Sau mỗi lần gộp, quét cặp câu hỏi giống ≥ 0,6 có đáp án tương đương cho tới khi sạch. Câu cùng đề gốc tách a/b/c (sổ lệnh nhiều ý) có câu hỏi giống ~0,95 nhưng đáp án khác, không phải trùng.
- **Kèm:** brief cho subagent phải chép đúng quy ước khớp định kỳ của repo (KL lớn nhất → gần giá tham chiếu → giá cao hơn); ghi nhầm "dư nhỏ nhất" là đổi đáp án bài tập. Regex nhận ký tự VNI bằng `ù`/`õ` đơn lẻ báo nhầm chữ Việt thật (`cho dù`), chỉ bắt `ù`/`õ` đứng sau nguyên âm.
