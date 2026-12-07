# MG-DT-CK — Thi thử "Môi giới và Tư vấn đầu tư chứng khoán"

File: [`study/MG-DT-CK.html`](../../study/MG-DT-CK.html) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (= 25/50 câu, khớp quy chế thi cuối khóa nêu trong CĐ8) ·
`KEY = "study.mg-dt-ck.exam"` · `HKEY = "study.mg-dt-ck.history"`.

## Nguồn (`Documents/Môi giới và Tư vấn đầu tư chứng khoán/`)

7 slide (`.pptx`, 2 file `.ppt` đổi qua PowerPoint COM) + 2 PDF text. Nhiều slide (CĐ2, CĐ6, CĐ8) để nội dung trong SmartArt ⇒ đọc `ppt/diagrams/data*.xml`; ảnh trong slide chỉ trang trí.

| Chủ đề (`topic`) | Nguồn | Số câu |
|---|---|---|
| Công ty chứng khoán | CĐ1 — mô hình, vai trò, cơ cấu, quy định tài chính (TT 91/2020), KSNB | 26 |
| Tổng quan môi giới CK | CĐ1 — khái niệm, đặc điểm, vai trò, phân loại, giai đoạn KH | 22 |
| Tư vấn đầu tư CK | CĐ1 — khái niệm, phân loại, nguyên tắc, Buffett/Soros, quy trình ủy thác | 22 |
| Kiến thức & kỹ năng MG | CĐ2 (+ SmartArt) | 18 |
| Khách hàng & CSKH | CĐ3, CĐ8 ôn tập ch.3 | 17 |
| Tài khoản & lệnh giao dịch | CĐ4 | 19 |
| Khớp lệnh & thanh toán | CĐ4 — định kỳ/liên tục, ví dụ VHM, bù trừ | 19 |
| Ký quỹ & bán khống | CĐ4 | 17 |
| Thị trường & phát hành trái phiếu | CĐ5 | 20 |
| Giao dịch trái phiếu | CĐ5 — thỏa thuận/khớp lệnh, TPDN OTC | 17 |
| Giao dịch Repo trái phiếu | CĐ5 | 18 |
| Xung đột lợi ích | CĐ7, PDF Lê Hoàng Nga, CĐ6 | 30 |
| Đạo đức nghề nghiệp | CĐ7, PDF Lê Hoàng Nga, CĐ6 (8 tiêu chuẩn) | 25 |
| Quản lý hoạt động MG & TVĐT | CĐ7 — mô hình giám sát, SRO, Điều 12 LCK 2019, Luật PCRT 2022 | 30 |

Đợt đầu: 300 câu, 0 câu `fixed`. 19 câu tính toán (khớp lệnh định kỳ/liên tục, bù trừ ròng, tỷ lệ ký quỹ/gọi ký quỹ/sức mua, bán khống, lãi & thời hạn Repo) đã tự tính lại.

### Bổ sung 2026-12-07 (`new/`)

| Nguồn (`new/…`) | Loại | Câu thêm |
|---|---|---|
| `DE THI MOI GIOI-SD.doc` (Word COM → docx; đáp án in đậm câu 1–60, câu 61–80 chỉ tô sáng/không đánh dấu ⇒ tự giải) | File đề | 70 (bỏ SD-1, trùng DT2007-1) |
| `De thi moi gioi 2007.pdf` (font lệch: U+04A4.. → U+1EA0.., `ÿ`→đ, `ѭ`→ư; không có đáp án) | File đề | 11 (49 câu trùng SD) |
| `Moi gioi 2020 (PDF)/1. MOI GIOI CB` · `5. Tu van dau tu CK` | Lý thuyết | 30 · 29 |
| `2. Cong ty chung khoan` · `3. Quy trinh ho tro giao dich` | Lý thuyết | 55 · 95 |
| `4. Giao dich bao chung` · `6. Ky nang hanh nghe moi gioi` · `7. Phòng ngừa … xung đột lợi ích` | Lý thuyết | 44 · 69 · 29 |

- Tài liệu cũ rà lại: CĐ8 chỉ là dàn ý, không có câu hỏi ⇒ không có file đề nào bị sót.
- Xóa 5 câu tự soạn về TTCK nước ngoài (định nghĩa MG theo Luật CK Hoa Kỳ; mô hình giám sát lưỡng đỉnh/hợp nhất/chức năng của các nước; quản lý nghề TVĐT kinh nghiệm Hoa Kỳ). Câu mới cùng chủ đề đặt vào đúng vị trí cũ trong `BANK` ⇒ chỉ số các câu khác không đổi (bài đang làm lưu chỉ số). Giữ câu Buffett/Soros (phong cách đầu tư) và câu mô hình thể chế (mô hình của VN).
- Chủ đề mới: Lưu ký & quy trình hỗ trợ giao dịch (57), Pháp luật & xử lý vi phạm (33), Phân tích đầu tư & rủi ro (24).
- Tổng 300 → **727 câu** (81 từ file đề, 351 tự soạn, 295 câu cũ), 16 câu `fixed`. Validator: 11 câu "đáp án dài vượt trội" đều là câu file đề (giữ nguyên chữ đề).

## Đáp án file đề đã sửa / tự giải

- Câu pháp lý đề 2007–2008 (Luật CK 2006, NĐ 36/2007) giữ đáp án theo thời điểm ra đề, `q` thêm "(theo quy định tại thời điểm ra đề)", `explain` ghi "Hiện hành: …" khi chắc chắn.
- SD-6 (in đậm I, II, III → I, II, IV: ý III không phải hạn chế) · SD-13 (hỏi "ngoại trừ" vô lý ⇒ đổi thành "đòi hỏi những thông tin nào") · SD-48 (giá lệnh D in 102 làm sai đáp án ⇒ theo bản 2007 là 103) · SD-50 (in đậm "Cao hơn", tính lại 101.000 < 102.000 ⇒ "Thấp hơn") · SD-54 (in đậm UBCKNN ⇒ "A và B": SGDCK/TTGDCK chấp thuận niêm yết) · SD-63, 69, 77, 78 (phương án lỗi/thiếu đáp án đúng ⇒ dựng lại, ghi trong `explain`) · DT2007-22 (không phương án nào đúng theo NĐ 36/2007 Điều 20 ⇒ thêm "Chỉ III").
- Câu tự giải đáng xem lại: SD-68 (chọn c, tô sáng b), SD-73 (chọn b, tô sáng e), DT2007-23, DT2007-56.

## Điểm tài liệu không dùng / quy ước

- Gọi ký quỹ: tài liệu cộng tiền nộp vào tài sản thực có, giữ nguyên tổng tài sản (tương đương tiền nộp dùng trả nợ) ⇒ câu ghi rõ "theo cách tính trong tài liệu".
- Lãi Repo: tài liệu chỉ ghi "ngày thực tế/ngày thực tế" ⇒ câu tính ghi rõ "năm 365 ngày".
- Slide 2020 lệch quy định hiện hành ⇒ soạn theo hiện hành hoặc ghi "theo tài liệu": thanh toán T+3 → T+2; lô chẵn HOSE 10 → 100 CP; tỷ lệ ký quỹ 60%/40% (QĐ 637/2011) → 50%/30% (QĐ 87/2017); thuế 20% trên thu nhập chuyển nhượng → 0,1% giá bán; VSD → VSDC; ưu tiên lệnh 4 cấp → hệ thống chỉ xét giá, thời gian.
- Bỏ phần nước ngoài: môi giới 2 đô la, specialist, Reg T/Fed (USD), sàn quyền chọn Chicago; bỏ sơ đồ tổ chức riêng SSI/VCBS/HSC, ngưỡng thỏa thuận, điều kiện CTCK cho vay ký quỹ theo QĐ 637.
- Không ra câu: phân loại tài khoản tùy nghi, "chứng chỉ quỹ chỉ số thuộc nhóm đầu cơ" (CĐ1 slide 90), vụ việc có tên thật (TVSI, Vạn Thịnh Phát), biên độ/lô/giờ giao dịch (tài liệu không nêu).
