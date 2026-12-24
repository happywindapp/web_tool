# PT-BC-TC-DN — Thi thử "Phân tích Báo Cáo Tài Chính Doanh Nghiệp"

File: [`study/PT-BC-TC-DN.html`](../../study/PT-BC-TC-DN.html) · sơ đồ ôn tập: [`study/PT-BC-TC-DN-flowchart.html`](../../study/PT-BC-TC-DN-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (như CBTTCK — tài liệu không ghi khác) ·
`KEY = "study.pt-bc-tc-dn.exam"` · `HKEY = "study.pt-bc-tc-dn.history"`.

## Nguồn (`Documents/Phân tích Báo Cáo Tài Chính Doanh Nghiệp/`)

PDF trích bằng `pdftotext -layout`; docx/pptx/doc qua `office-extract` (`**…**` = in đậm = đáp án). Ảnh đề trong `sưu tầm-1.docx` render và đọc trực tiếp. `.xls` xuất CSV từng sheet bằng Excel COM.

| Nguồn | Loại | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `Cau hoi sat hach Phan tich tai chinh.docx` (cả bản trong `PTBC 2022 (PDF)`) | câu hỏi sát hạch, đáp án in đậm | 18 | — |
| `BAI TAP ON PTBCTC` (`.pdf`, `(có giải).pdf`, `2019.pdf`, `4. ….pptx`) | bài tập ôn có lời giải | 15 | — |
| `PHÂN TÍCH BÁO CÁO TÀI CHÍNH_bài tập.docx` | bài tập tự luận | 20 | — |
| `sưu tầm.docx` | trắc nghiệm + bài tập có lời giải | 99 | 2 |
| `sưu tầm-1.docx` | ảnh chụp đề thi (23 ảnh) | 28 | — |
| `Slide BCTC 2024/2. HE THONG BCTC DN`, `co Ha/BAI GIANG LAP BCTC (2020)` | slide hệ thống BCTC, VAS/TT200 | — | 136 |
| `CĐ 1 - LẬP VÀ TRÌNH BÀY BCTC`, `XAC DINH TANG_GIAM … LCTT.docx`, `LỢI THẾ THƯƠNG MAI.doc` | lập BCTC, mẫu B01–B03, LTTM, VAS 07/25 | — | 111 |
| `CĐ 2 - KIEM TRA BCTC`, `KIEM TRA BCTC (3-2021)`, `… MINH HOA CO HA`, `6. CHAT LUONG BCTC DN` | kiểm tra & chất lượng BCTC | — | 121 |
| thầy Tuấn `PHAN TICH HE SO TC (P1, P2)`, `FICTITIOUS CORPORATION- thay Tri.doc`, `Thi 21.08.2024.docx` (danh sách công thức cần học) | hệ số tài chính | — | 154 |
| `thay Quy/PTBCTC`, `3_HD DOC-HIEU BCTC` | phân tích & đọc hiểu BCTC | — | 135 |
| `7. BG DU BAO TAI CHINH DOANH NGHIEP` (Lê Hùng), `3. ON TAP PTBCTC` | dự báo tài chính, tăng trưởng | — | 106 |
| `thi sat hach 2007/ratio297_2.xls` (SMES 2008, sheet `calculation`) — bổ sung 2026-12-08 | định nghĩa chỉ số: EPS 4 quý & điều chỉnh, thư giá điều chỉnh, P/E kế hoạch, cơ cấu tài sản, biên EBIT, chỉ số ngân hàng/quỹ/CTCK | — | 21 |

Tổng **966 câu** (180 từ file, 786 tự soạn), 13 chủ đề, 33 câu `fixed`; chủ đề "Pháp luật về công ty chứng khoán" (20 câu) chỉ gồm câu trong file đề. Bài tự luận trong file: mỗi yêu cầu tính được dựng thành 1 câu (ghi "dựng thêm phương án" trong `explain`). Câu theo quy định cũ ghi mốc văn bản trong câu hỏi.
Gộp: bỏ 31 câu trùng ý giữa các nhóm (giữ câu từ file). 338 câu tính toán được kiểm lại độc lập bằng node (`plans/reports/verifier-261206-ptbc-calculation-questions.md`); 5 câu mơ hồ đã ghi rõ giả định (D0, BPS không trừ tài sản vô hình, VCSH bình quân ≈ cuối kỳ).

## Đáp án / đề tài liệu đã sửa (ghi trong `explain`)

- Sát hạch câu 13 (P/E khi r = ROE): file đánh d ⇒ đúng a (P/E = 1/r). Câu 2: đổi phương án c thành "P/E tăng lên" để chỉ còn 1 đáp án. Bỏ câu 4 và 20 (nguồn bị cắt cụt).
- `BAI TAP ON` BT5: đề sửa thành "tỷ lệ LN giữ lại 40%" để ra 4 vòng như đáp án (đề gốc ra 2,67). Bản "có giải" sai ở BT1, BT2, BT5 ⇒ làm theo lời giải đúng.
- `bài tập.docx` câu 13 (ROE): LNST 9.000 ⇒ 900, đơn vị "%" ⇒ "đồng". Câu 14 thêm "cùng TSDH". Câu 19 giữ đáp án 9,1% theo tài liệu (user chốt 2026-12-06), `explain` chỉ ghi chú theo VAS là 9,33%. BT1 thêm định nghĩa DT/VCSH.
- `sưu tầm.docx`: TN4 dựng lại; TN5 thêm phương án đúng; TN6 B ⇒ A; TN7 A ⇒ C; B.8 18 ⇒ 24 ngày; B.20 ROS 60% ⇒ 6%; bài HILO bỏ phần tỷ trọng TSNH; WU sửa nhãn "hệ số nợ"; MDA sửa nhận xét; ZAZ sửa dấu (−0,0158); DN X sửa tên chỉ tiêu lợi nhuận.
- `sưu tầm-1.docx`: câu 19 CFO 750 ⇒ 1.250; câu 16 EBIT +12,5% ⇒ +14,29%; câu 26 số CP bình quân 25 ⇒ 35 triệu (VAS 30, CP thưởng tính từ đầu năm); câu 42 g 21,25% ⇒ 11,25%; câu 29 sửa nhãn "Tài sản ngắn hạn"; câu 7 35 ⇒ 3 USD.
- Pháp luật CTCK (đối chiếu nguyên văn văn bản gốc 2026-12-06, `plans/reports/researcher-261206-ptbc-ctck-law-verification.md`): sát hạch câu "không được đầu tư vào CTCK B niêm yết" file đánh "cả a và b" ⇒ A (QĐ 27/2007 Đ29.1.c cấm "từ 20% trở lên", 100 triệu cp = đúng 20%); câu "báo cáo định kỳ, ngoại trừ" file đánh D ⇒ A (Đ43.1.c bắt kiểm toán khoản mục VCSH trong BCTC 6 tháng; số tài khoản đóng/mở chỉ là mục của báo cáo tháng). 7 câu không ghi mốc văn bản được thêm mốc: TT 121/2020 (tổng nợ/VCSH 5 lần — QĐ 27/2007 là 6, TT 210/2012 là 3; trái phiếu DN 70%; cổ phiếu/vốn góp 70%; ĐHĐCĐ 4 + 2 tháng), TT 91/2020 (rủi ro hoạt động — sửa theo TT 102/2025, hiệu lực 15/12/2025: "chi phí để tính rủi ro hoạt động" thay "chi phí duy trì hoạt động"; vốn khả dụng 150–180% cảnh báo), Luật CK 2019 sửa đổi 2024 (mua lại cp theo yêu cầu cổ đông phải giảm vốn). 11 câu còn lại đúng theo văn bản, `explain` ghi số điều. Rà văn bản sửa đổi đến 2026-12-06 (`plans/reports/researcher-261206-ptbc-tt91-tt121-luat88-amendments.md`): TT 121/2020 (đã sửa bởi TT 68/2024, TT 08/2026) không đổi các điều dùng trong đề; Luật 88/2025/QH15 là luật Xử lý vi phạm hành chính, không sửa Luật Chứng khoán; Luật Chứng khoán sửa đổi 2026 (hiệu lực 01/3/2027) không đụng Đ36 khoản 5–7. Dự thảo sửa TT 121 (12/2026) thêm trần 15% VCSH cho trái phiếu một tổ chức — chưa ban hành, chưa đưa vào đề.
- Slide sai không dùng làm đáp án: thầy Tuấn ROA 2008 3,13% (đúng 2,13%), sinh lời VLĐ 5,03% (đúng 3,42%), CR 1,3 (đúng 1,03); `HD DOC-HIEU BCTC` tr.11 dấu lãi vay mâu thuẫn B03 ⇒ làm theo B03.

## Bài tập chứng khoán

Môn `PT-BC-TC-DN` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md), tab mới "Phân tích BCTC": 13 dạng riêng (tính ngược khả năng thanh toán, đồng nhất thức đòn bẩy D/A–D/E–EM, EPS bình quân & P/E, sinh lời & khả năng trả lãi, vòng quay & kỳ luân chuyển, Dupont 5 nhân tố, CFO gián tiếp, lợi thế thương mại, thay thế liên hoàn, tăng trưởng PRAT, nhu cầu vốn bổ sung AFN, vòng hồi tiếp tài trợ, EPS & thư giá điều chỉnh sau tách/thưởng/quyền mua) + 8 dạng có sẵn gắn thêm `src` (thanh khoản, Dupont, giá trị sổ sách, EPS–DPS, tăng trưởng bền vững, P/E hợp lý, chiết khấu cổ tức 2 giai đoạn, điểm hòa vốn). Demo `?demo=reverse-liquidity`, `?demo=cfo-indirect`, `?demo=chain-substitution`, `?demo=adjusted-eps`.

## Không ra câu / bỏ

- Lý thuyết nước ngoài: Enron (SPE, Arthur Andersen), Toshiba, WorldCom, ALMA kiện 10 triệu USD, LIFO, thuế suất 34% kiểu Mỹ. Ví dụ USD (Fictitious Corp, Microsoft–FPT, Boeing 777) đổi sang DN Việt Nam/VND hoặc chỉ giữ khái niệm.
- Không soạn Z-score, tăng trưởng nội sinh (tài liệu không có công thức).
- BCTC thực tế `XMC_12CN_BCTC_HNKT.pdf` (scan) và `BCTC MINH HOA LOP CK 2021`: số liệu doanh nghiệp theo thời điểm, không kèm câu hỏi ⇒ không ra câu.
- `thi sat hach 2007/`: `080730 All listed Income Statement QII & semi .xls` (KQKD quý 2/2008 theo mã), `AE1 - PHAN CHIA HOSE THEO NGANH_chinhsua.xls` (bài nhóm phân ngành HOSE, chỉ số 2007–2008) và các sheet số liệu của `ratio297_2.xls` (top 20, danh mục, ngành, bảng phân ngành VSIC 2007): số liệu theo thời điểm ⇒ không ra câu; chỉ dùng sheet `calculation`. Câu từ SMES ghi "theo SMES (2008)" vì là quy ước của nhà cung cấp số liệu (EPS 4 quý, thư giá điều chỉnh, phát hành riêng lẻ chưa điều chỉnh EPS).
