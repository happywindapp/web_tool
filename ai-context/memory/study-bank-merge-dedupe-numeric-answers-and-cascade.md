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
- **Bổ sung 2026-12-07 (PL-CK-TTCK, 31 nguồn):** validator báo "trùng câu hỏi" cho cặp câu khác nhau cùng lời dẫn ("Nhà đầu tư được phép:", "Nhận định nào sau đây là đúng?"). Thêm ngữ cảnh vào lời dẫn để phân biệt thì các bản sao ở file khác (trước bị gộp vào câu đó) lộ ra ⇒ chạy lại gộp + validator tới khi sạch, bỏ tay theo khoá `nhóm:src|40 ký tự đầu q` (1 `src` có thể chứa nhiều câu). Luật "câu hỏi ≥ 0,9 là trùng" phải kèm phương án giống ≥ 0,45, nếu không gộp nhầm các câu lời dẫn ngắn.
