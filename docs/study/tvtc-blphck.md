# TVTC-BLPHCK — Thi thử "Tư vấn Tài Chính và Bảo Lãnh Phát Hành Chứng Khoán"

File: [`study/TVTC-BLPHCK.html`](../../study/TVTC-BLPHCK.html) · sơ đồ ôn tập: [`study/TVTC-BLPHCK-flowchart.html`](../../study/TVTC-BLPHCK-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (như CBTTCK — tài liệu không ghi khác) ·
`KEY = "study.tvtc-blphck.exam"` · `HKEY = "study.tvtc-blphck.history"`.

## Nguồn (`Documents/Tư vấn Tài Chính và Bảo Lãnh Phát Hành Chứng Khoán/`)

PDF trích bằng `pdftotext -layout`, đáp án in đậm bằng `scripts/extract-pdf-text-bold-or-images-for-quiz.py`; ảnh/sơ đồ vector render và đọc trực tiếp. `Phan tich du an dau tu- thay Son.ppt` chuyển sang `.pptx` bằng COM PowerPoint rồi `python-pptx` (kèm SmartArt, notes). Nhiều slide và notes của file này dùng font **VNI**: phải đổi sang Unicode trước khi đọc (ký tự gốc + dấu VNI → dấu kết hợp → `NFC`; chỉ đổi những dòng có dấu hiệu VNI).

| Nguồn | Loại | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `Cau hoi TVBL(1).pdf`, `BLPH 2021 (PDF)/Cau hoi tham khao TVBL.pdf` | câu hỏi ôn tập, đáp án in đậm (25 + 21 câu trùng nhau; câu 8 ≡ câu 10) | 24 | — |
| `BLPH 2021/2021-Slide TV PH-NY-DK chung khoan-thay Thanh.pdf`, `BLPH 2020/Tu van co cau von (TV Phat hanh-Niem yet-DK)- Dich Thanh.pdf` | chào bán, niêm yết, UPCoM, lưu ký (Luật CK 2019/NĐ 155/2020; bản 2019 theo Luật CK 2006/NĐ 58/2012) | — | 98 |
| `thay Duc/SRTC- TƯ VẤN ĐẦU TƯ`, `SRTC- Tưvấn TCDN và CPH (1), (2)` | tư vấn tài chính/đầu tư, xác định giá trị DN, cổ phần hóa (NĐ 126/2017, NĐ 140/2020) | — | 111 |
| `thay Tuan/3. TU VAN BLPH VA TO HOP BLPH 2021`, `4. On tap BLPH` | bảo lãnh phát hành, tổ hợp BLPH, mô hình định giá | — | 104 |
| `thay Tuan/1. M_A`, `2. TAI CAU TRUC VON` | M&A, cấu trúc vốn (M&M, đánh đổi, dấu hiệu, trật tự phân hạng) | — | 104 |
| `BLPH 2020/Phan tich du an dau tu- thay Son.ppt` (149 slide) | phân tích dự án đầu tư (thời giá tiền tệ, NPV, IRR, B/C, PP, tài chính dự án bãi xe) | — | 128 |

Tổng **569 câu** (24 từ file đề, 545 tự soạn), 9 chủ đề, 12 câu `fixed` (đều là câu file đề có phương án "B và A", "Cả 3…", "Tất cả…"). Câu file đề giữ nguyên nội dung, chỉ thêm mốc văn bản khi dựa trên luật cũ ("Theo Luật Chứng khoán 2006", "Theo Luật Cạnh tranh 2004", "Theo Nghị định 126/2017/NĐ-CP"); câu không tìm được nguyên văn điều khoản ghi "theo khung Luật Chứng khoán 2006 trong tài liệu ôn tập"/"theo quy định cổ phần hóa trong tài liệu ôn tập" và `explain` ghi "đáp án theo file câu hỏi ôn tập".
147 câu tính toán được kiểm lại độc lập bằng node (`plans/reports/verifier-261206-tvtc-blph-calculation-questions.md`): tất cả đúng; 3 câu được làm rõ đề/giải thích (tỷ suất LNST/VCSH bình quân = LNST bq / VCSH bq; "DN 100% vốn nhà nước"; giải thích phương án nhiễu FCFF).

### Bổ sung 2026-12-08 (`thi sat hach 2007/`, sau đợt sắp `Documents/`)

| Nguồn | Loại | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `thi sat hach 2007/tailieutaphuan(QT1).ppt`, `(QT2).ppt` (6 + 9 slide, COM PowerPoint → `.pptx`, font Unicode) | tập huấn "Quy trình I/II": CPH DNNN / bán tiếp vốn nhà nước kết hợp niêm yết–ĐKGD tại TTGDCK HCM/HN (TT 60/2004) | — | 0 |

Không thêm câu (tổng giữ **569**): không phải file đề; toàn bộ là cơ chế đã bỏ (TTGDCK, TT 60/2004, ngưỡng đấu giá qua TTGDCK > 10 tỷ mệnh giá, miễn điều kiện có lãi khi ĐKGD) — văn bản hết hiệu lực không dùng để tự soạn. Ý chính "CPH gắn với niêm yết, nộp hồ sơ đồng thời với chào bán" đã có trong BANK (#240, kèm "Hiện hành" Điều 111a NĐ 155/2020); quy trình CPH ở #130.
File liên quan môn nằm ở thư mục CCHN, chưa gộp (user chốt dựng đề riêng cho CCHN): `Chung chi hanh nghe Quản lý quỹ/QLQ 2026/sat hanh 04.2026/bao lanh - cong thuc Chinh sach co tuc.docx`, `bao lanh - cong thuc Tai tro von.docx`.

## Đáp án / đề tài liệu đã sửa (ghi trong `explain`)

- File đề: không sửa đáp án nào. Câu 24 ("nhà đầu tư chiến lược … tối thiểu 3 năm") khớp NĐ 126/2017 (NĐ 59/2011 trước đó là 5 năm) ⇒ thêm mốc "Theo Nghị định 126/2017/NĐ-CP"; câu 8 thêm mốc Luật Cạnh tranh 2004 (Luật 2018 bỏ ngưỡng 50%).
- Slide thầy Sơn làm tròn/sai nhỏ: tìm lãi suất 15% ⇒ 14,87%; số năm 4,5 ⇒ 4,49; IRR xe 8% ⇒ 7,94%; WACC 13% ⇒ 12,57%; NPV thiết bị y tế 8.881 ⇒ 8.882; NPV phương án B 28.246.257 ⇒ ≈ 28,25 tỷ; slide 117 "thời gian hoàn vốn 4,39 năm" thực ra là PP có chiết khấu (PP giản đơn 3,63). B/C 2,19/2,26 (slide 110) không dựng lại được ⇒ không ra câu.
- Slide thầy Tuấn: lý thuyết dấu hiệu "thông tin cân xứng" ⇒ bất cân xứng; LBO "mua lại bằng vốn" ⇒ chủ yếu bằng vốn vay; công thức `VL = VU + (I × t)` dùng dạng VL = VU + t·D (nợ vĩnh viễn); ROE 71,3% ⇒ 71,25%.
- Slide thầy Đức: `Pn = D n+1/ K – g` ⇒ D(n+1)/(K − g).
- "Tối thiểu – tối đa": theo slide thầy Tuấn là cam kết chắc chắn lượng sàn + cố gắng tối đa đến trần (đề CBTTCK hiểu "dưới sàn thì hủy cả đợt") — câu của đề này làm theo slide môn này; máy tính có cả hai lựa chọn.

## Cập nhật theo luật hiện hành (2026-12-06)

Đối chiếu bằng 3 agent đề xuất + 2 agent kiểm chứng (patch, verdict, script áp ở scratchpad phiên; report nhóm niêm yết: `plans/reports/researcher-261206-1613-g2-listing-advisory-current-law.md`). 10 câu viết lại, 96 câu sửa `explain`, 62 câu có ghi chú "Hiện hành: …". Nguyên tắc: xác minh được ⇒ câu theo luật hiện hành; chưa đọc được nội dung sửa đổi ⇒ câu giữ mốc văn bản cũ ngay trong đề, `explain` chỉ nêu văn bản thay thế/sửa đổi.

| Văn bản hiện hành | Hiệu lực | Dùng cho |
| --- | --- | --- |
| Luật CK 54/2019/QH14 sửa bởi Luật 56/2024/QH15 | 01/01/2025 (một số điểm 01/01/2026) | Đ11 NĐT chuyên nghiệp (thêm 1a/1b cho TPDN riêng lẻ); Đ15 k2 điểm d giữ mốc 70% + phương án bù đắp; các mốc 30 tỷ/2 năm lãi/15% không đổi |
| NĐ 200/2026/NĐ-CP + TT 138/2026/TT-BTC | ban hành 05/06/2026 | Thay NĐ 153/2020, 65/2022, 08/2023 (TPDN riêng lẻ): Đ13 k1 điểm b giữ 03 năm trả đủ gốc lãi (trừ chủ nợ là tổ chức tài chính được lựa chọn), điểm d nợ ≤ 05 lần VCSH; bỏ ngưỡng XHTN 500 tỷ/50%/100%, XHTN chỉ khi bán cho NĐT chuyên nghiệp cá nhân (Đ9 k1) |
| NĐ 155/2020 sửa bởi NĐ 245/2025/NĐ-CP | 11/09/2025 | TP ra công chúng phải có xếp hạng tín nhiệm độc lập (Đ19 k2); đưa CK vào giao dịch ≤ 30 ngày từ quyết định chấp thuận niêm yết (trước 90); Đ111a niêm yết đồng thời IPO; Đ109 có sửa |
| TT 121/2020/TT-BTC Đ23 | 15/02/2021 | Bảo lãnh cam kết chắc chắn ≤ VCSH và ≤ 15 lần (TSNH − nợ NH); các trường hợp cấm (sở hữu chéo 10%/20%/30%, trùng nhân sự) |
| TT 25/2022/TT-BTC | 01/07/2022 | Lệ phí cấp GCN chào bán 10/20/35/50 triệu (TT 101/2021 là giá dịch vụ SGDCK/VSDC, đã thay bằng TT 83/2024) |
| NĐ 57/2026/NĐ-CP + TT 103/2026/TT-BTC | 13/02/2026; 17/07/2026 | Thay NĐ 126/2017: NĐT chiến lược hạn chế chuyển nhượng 03 năm; bán lần đầu chỉ đấu giá công khai + thương lượng trực tiếp; vốn nhà nước = toàn bộ VCSH; thương hiệu tính chi phí 10 năm; bỏ giá trị tiềm năng phát triển; bỏ yêu cầu phương án sử dụng nhà đất đã duyệt |
| NĐ 03/2025/NĐ-CP | 01/01/2025 | Bãi bỏ NĐ 167/2017 và NĐ 67/2021 (sắp xếp nhà, đất) |
| Luật Cạnh tranh 23/2018/QH14 + NĐ 35/2020 | 01/07/2019 | Ủy ban Cạnh tranh Quốc gia (Đ46); ngưỡng thông báo được Nghị quyết 66.18/2026/NQ-CP nâng tạm thời 01/07/2026–28/02/2027 |

Câu viết lại: q-phathanh#30, #31 (xếp hạng TP), #54 (ROE trên VCSH bình quân), #61 (30 ngày), #71 (hủy niêm yết bắt buộc khi lỗ 03 năm), #73 (hủy tự nguyện sau 02 năm), q-duc#54 (NĐ 57/2026 + TT 103/2026), #61, #94, q-tuan-ma#46. Câu file đề giữ nguyên, chỉ thêm "Hiện hành" vào `explain`.

### Còn cần verify (chưa đọc được toàn văn — vbpl/thuvienphapluat chặn truy cập tự động)

- Nội dung Điều 109 NĐ 155/2020 sau NĐ 245/2025 (điều kiện niêm yết) — các câu niêm yết giữ mốc "Theo NĐ 155/2020".
- NĐ 57/2026 còn phương pháp DCF và các hệ số đánh giá lại tài sản (20%/30%, mốc 9/15 tháng) không — các câu định giá giữ mốc NĐ 126/2017.
- Q-tuan-blph#23 ("> 2 lần VCSH phải lập tổ hợp") và #30 ("không bị kiểm soát đặc biệt 3 tháng"): không có trong Đ23 TT 121, giữ "theo tài liệu môn học".
- TT 25/2022 có đang giảm 50% lệ phí đến 31/12/2026 (TT 64/2025) không; TT 125/2026 sửa TT 83/2024 thế nào; luật sửa Luật CK thông qua 13/11/2026 (hiệu lực 01/03/2027) — số hiệu, nội dung.

## Bài tập chứng khoán

Môn `TVTC-BLPHCK` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md), tab mới "Tư vấn TC & BLPH": 10 dạng riêng (thời gian hoàn vốn + B/C, 2 dự án loại trừ & điểm giao NPV, doanh thu hòa vốn, ROE theo cấu trúc vốn, M&M có thuế, điểm bàng quan EPS–EBIT, lợi thế kinh doanh khi cổ phần hóa, cam kết chắc chắn, kết quả theo hình thức bảo lãnh, phân chia chênh lệch tổ hợp) + 13 dạng có sẵn gắn thêm `src` (FV, PV, niên kim, IRR 1 lần, NPV & IRR, Gordon, dòng cổ tức + tăng trưởng đều (DCF cổ phần hóa), cổ tức cố định, P/E–P/B, FCFE/FCFF, WACC, DuPont, g = ROE × b). Demo `?demo=payback-bc`, `?demo=syndicate-spread`.

## Không ra câu / bỏ

- Nước ngoài: 5 chu kỳ M&A ở Mỹ (1897–2000), NYSE–Euronext 2007, Fannie Mae/Freddie Mac, Bank of America–Merrill Lynch, Lloyds–HBOS, BHP Billiton–Rio Tinto, Google; The Coffee Bean (ảnh).
- Số liệu theo thời điểm: số vụ/giá trị M&A Việt Nam theo năm, bảng "thương hiệu Việt mất dần" kèm giá, giá Metro/Big C, tỷ lệ thương vụ thất bại.
- Phần chỉ có tiêu đề/ảnh trang trí: slide "Đạo đức nghề nghiệp" BLPH, ảnh chương của file Ôn tập, slide thảo luận không đáp án (thầy Sơn slide 17, 23, 40, 67). Slide không có độ nhạy/rủi ro dự án, thù địch/thân thiện, định giá M&A ⇒ không soạn ngoài tài liệu.
