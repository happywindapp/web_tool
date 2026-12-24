# PS — Thi thử "Chứng khoán phái sinh và thị trường chứng khoán phái sinh"

File: [`study/PS.html`](../../study/PS.html) · sơ đồ ôn tập: [`study/PS-flowchart.html`](../../study/PS-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (như CBTTCK — tài liệu không ghi khác) ·
`KEY = "study.ps.exam"` · `HKEY = "study.ps.history"`.

## Nguồn (`Documents/Phai sinh/`)

PDF trích bằng `pdftotext -layout`; slide thầy Quý (`6. Futures`, `7. Options`) gần như toàn ảnh ⇒ render từng trang bằng `pymupdf` (`python -P`, zoom 1,3) rồi đọc ảnh. Ảnh chụp đề đọc trực tiếp, đáp án = phương án **in đậm**.

| Nguồn | Loại | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `cau hỏi tham khảo CKPS/1–11.jpg` | ảnh chụp "Câu hỏi CKPS" (câu 1–50), đáp án in đậm | 50 | — |
| `cau hỏi tham khảo CKPS/BT 1–3.jpg` | ảnh bài tập trắc nghiệm (12 câu, BT 2 câu 4 trùng ảnh 9/10 câu 43 ⇒ bỏ) | 11 | — |
| `5. BAI ON TONG HOP CKPS (full)` | 11 bài tập có lời giải (5 bài trùng ảnh BT ⇒ giữ bản ảnh) | 6 | — |
| `1. TỔNG QUAN VỀ CKPS`, `8. SGDCK PHAI SINH` | slide lý thuyết | — | 102 |
| `2. NGHI DINH 158-2020` | nghị định | — | 123 |
| `2a. THONG TU 58-2021` | thông tư | — | 135 |
| `3. CKPS OTC`, `4. Hoat dong bu tru va ttoan CKPS` | slide lý thuyết + ví dụ | — | 98 |
| `6. Futures`, `7. Options` (+ `Bảng công thức CKPS`) | slide ảnh + ví dụ tính | — | 129 |

Tổng **654 câu** (67 từ file, 587 tự soạn), 8 chủ đề, 37 câu `fixed`. Bài tự luận trong file dựng thêm phương án (ghi trong `explain`). Câu ảnh theo NĐ 42/2015, TT 11/2015 (đã thay) giữ nguyên, mốc văn bản có trong câu hỏi; câu tự soạn theo NĐ 158/2020, TT 58/2021.
Gộp: bỏ 3 câu trùng ý giữa các nhóm (quyền chọn bán ở trạng thái lãi ở ảnh 9/10 và BT 2; "thế vị"; ngày giao dịch cuối cùng VN30); mỗi nhóm tự soạn đã bỏ câu trùng với câu từ file. 120 câu tính toán được kiểm lại độc lập bằng node (`plans/reports/verifier-261206-ps-calculation-questions.md`).

### Bổ sung 2026-12-08 (`Tài liệu all môn xin share 16.09.2026/`)

Câu mới nối vào **cuối** `BANK` (chỉ số câu cũ giữ nguyên). PDF trích theo dòng bằng `pymupdf` (đáp án = span in đậm); `.docx` bằng `python-docx` kèm cờ đậm/tô sáng.

| Nguồn | Loại | Câu trong file | Giữ (mới) | Trùng BANK | Trùng nội bộ |
| --- | --- | --- | --- | --- | --- |
| `124 cau on tap 1.pdf` + `Gợi ý đáp án CKPS.pdf` + `[123doc] de-thi-chung-khoan-phai-sinh…docx` | 3 bản của cùng bộ 124 câu (in đậm / "Đáp án X" / lời giải) | 124 | 61 | 47 | 16 |
| `ĐÁP ÁN BÀI TÂP CHỨNG KHOÁN PHÁI SINH.pdf` | 51 câu, đáp án in đậm | 51 | 13 | 20 | 18 |
| `1.1 Đề thi phái sinh 2016.docx` | 34 câu, đáp án in đậm/tô sáng | 34 | 4 | 10 | 20 |
| `20250808 đề thi phái sinh.docx` | ghi chú dạng câu đã ra thi 08/2025 (29 ảnh chụp câu bt51/124 câu) | — | 19 tự soạn | — | — |
| `Mot so cau hoi ve CK phai sinh thang 3.2016.pdf` | hỏi đáp HNX 2016 (lý thuyết) | — | 26 tự soạn | — | — |
| `50 cau hoi tham khao CKPS.docx` | bản scan trùng bộ ảnh `1–11.jpg` | 50 | 0 | 50 | — |

Tổng **654 → 777 câu** (+78 từ file, +45 tự soạn), 50 câu `fixed`. Lọc trùng ưu tiên bộ 124 câu > bt51 > đề 2016 > tự soạn; cặp bị bỏ có đáp án khác nhau đã duyệt tay. 43 câu tính được kiểm lại độc lập bằng node (49/51 khớp trước khi lọc, 2 câu mơ hồ đã xử lý ở dưới).
Ghi chú đề thi 08/2025 ⇒ câu biến thể đổi số + dạng mới: tính/nhận diện khối lượng mở (OI), zero-sum, giá hoà vốn quyền chọn/HĐTL, giả thiết Black-Scholes, floor khi lãi suất tăng/giảm, CCP; câu đã ra thi ghi "đã ra trong đề thi 08/2025" trong `explain`.

## Đáp án / đề tài liệu đã sửa (ghi trong `explain`)

- Ảnh 4 câu 19 (yếu tố không ảnh hưởng giá quyền chọn): file đánh "Lãi suất trái phiếu chính phủ" ⇒ đúng là "Không có câu nào đúng" (r là biến của Black-Scholes).
- Ảnh 4 câu 17 (delta quyền chọn bán, "ngoại trừ"): phương án B in "nhỏ hơn hoặc bằng −1" cũng sai ⇒ sửa thành "lớn hơn hoặc bằng −1" để câu chỉ có 1 đáp án.
- Ảnh 6 câu 16: file in trùng 2 phương án "Giảm 1%" ⇒ đổi 1 phương án thành "Giảm ít hơn 1%".
- Ảnh 8 câu 38: đề ghi hệ số nhân 10.000 không khớp giá trị 606 triệu ⇒ sửa 1.000 (khớp đáp án in đậm "Lãi 6 triệu").
- Ảnh 9 câu 42 (vị thế bị ghi nợ ký quỹ khi giá tăng): file đánh "Nắm giữ TSCS" ⇒ đúng là "Bán HĐTL".
- BT 2 câu 7 (mức sinh lời quyền chọn bán): file đánh 160% ⇒ đúng 60% ((50.000 − 46.000 − 2.500)/2.500).
- BT 3 câu 9 (sở hữu TSCS + bán HĐTL): file đánh "được hưởng lợi khi tăng giá" ⇒ đúng là không được hưởng lợi (chính lời giải của file).
- BT 3 câu 12: đề ghi "quyền chọn bán" nhưng lời giải và phương án tính quyền chọn mua ⇒ sửa đề thành quyền chọn mua (3.430).
- File 5 bài tập 6 (FRA): lời giải ghi "0,2392" ⇒ đúng 23.923,44.
- Câu cũ #43 (mô tả CKPS trên Sở, "ngoại trừ"): ảnh đọc thành "trên cơ sở … loại trừ" và chọn D ⇒ sửa lời dẫn + phương án A theo bộ 124 câu (câu 41), đáp án C (HĐTL là sản phẩm tiêu biểu).
- Chênh lệch cơ sở thống nhất theo SGK **basis = S − F** (như #551): bộ 124 câu câu 22 (đáp án C nhưng A cũng sai ⇒ sửa A thành "tăng ít hơn") và câu 28 (file chọn "Chỉ (I) và (II)" ⇒ đúng là cả (I), (II), (III), theo đề 2016) dùng bản đề 2016.
- Bộ 124 câu: câu 31 (cash & carry S&P 500) bản pdf in đậm +45 ⇒ đúng −45; câu 33 (quyền chọn mua Mỹ "luôn lớn hơn" châu Âu) sai với cổ phiếu không trả cổ tức ⇒ thêm "Không phương án nào đúng"; câu 58 hai phương án cùng đúng ⇒ thêm "Cả A và C"; câu 82 thiếu giá thực hiện ⇒ bổ sung K = 70.000; câu 107 phương án in 6.5% ⇒ 6,15%; câu 3 (vàng 1340/1300) thêm quy ước gộp liên tục (lãi đơn ra 6,15%); câu 1 và 10 lệch đáp án giữa 3 bản ⇒ theo pdf in đậm (A; 2.450); câu 78 chép nhầm "quyền chọn mua" ⇒ dùng bản bt51 câu 49 (quyền chọn bán 1.800); câu 68 (bên bán quyền chọn) file chọn "Cả A, B, C chưa chính xác" ⇒ dùng bản bt51 câu 39 (vị thế bán); câu 81 thiếu giá thực hiện (cả 3 bản đánh D "Tất cả A, B, C đều sai") ⇒ bổ sung K = 50.000, đáp án A 5.060 (c ≈ 5.057).
- bt51: câu 24 phương án chép nhầm từ câu xác suất ⇒ dựng lại (≈ 2.003); câu 42 "luôn lớn hơn" ⇒ "bằng"; câu 46 "FRA 2x8" ⇒ 2x6 (khớp 6,15%); câu 38/45 cùng đề đánh 2 đáp án khác nhau (trùng BANK #22).
- Slide sai không dùng làm đáp án: file 8 slide 14 giải thích mã `VN30F1709` "17 là ngày" (đúng: năm 2017); file 6 p50 tính (1.100 − 990) thay vì 950 (đúng 15 triệu); file 7 p32 BSM ra 3.085 (tính lại 3.082, lệch làm tròn); file 3 p6–7 ví dụ FRA ghi 6,6% nhưng giải bằng 6%; file 4 p9 "185 triệu yên" (đúng: tỷ yên).

## Bài tập chứng khoán

Môn `PS` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md): 16 dạng riêng (khối lượng mở OI `ps-open-interest` — thêm 2026-12-08, ký quỹ theo giá thanh toán hằng ngày, tỷ lệ sử dụng TSKQ, thứ tự bù đắp TVBT mất khả năng thanh toán, giá trị HĐ kỳ hạn, giá HĐTL gộp lãi / tiền tệ / trái phiếu-CF, nhị thức 1–2 giai đoạn, Black-Scholes-Merton, cận dưới & ngang giá put–call, chiến lược quyền chọn, lãi suất FRA, giá trị FRA, cap/floor, hoán đổi lãi suất) + 6 dạng có sẵn gắn thêm `src` PS (HĐTL VN30, lãi/lỗ quyền chọn, HR, điều chỉnh beta, HĐTL trái phiếu duration, chi phí lưu giữ lãi đơn). Demo `?demo=futures-mtm`, `?demo=binomial-option`.

## Không ra câu / bỏ

- Lý thuyết nước ngoài không soạn: lịch sử phái sinh (Dojima, CBOT 1848, tulip, Black-Scholes thập niên 1970), bảng năm ra mắt HĐTL chỉ số S&P 500/Nikkei/KOSPI/Hang Seng/SET50, HĐTL TPCP Đài Loan/Thái Lan/Nhật/Úc, lịch sử CCP ở CBOT/BOTCC, số liệu LCH.Clearnet/ISDA, quy mô OTC toàn cầu, ví dụ bù trừ Nhật Bản 2013, quy ước ngày tính lãi GBP/USD, chênh lệch HĐTL VN-Index–Nikkei. Ví dụ USD/LIBOR/Intel/cà phê/VN50 đổi sang VND, VN30, TPCP khi soạn câu tính. Câu từ file đề giữ nguyên dù có EUR/GBP/Nikkei/SMI.
- Hỏi đáp HNX 2016 không soạn: danh mục văn bản 2016 (Luật CK 70/2006, NĐ 42/2015, TT 11/2016), quyền/nghĩa vụ TVGD/TVBT theo TT 11/2016, ví dụ HĐTL HNX30 (hệ số nhân 1 triệu, ký quỹ 15%), "thanh toán liên tục trong ngày", "HĐTL chỉ số rủi ro thấp hơn cổ phiếu đơn lẻ", kỳ hạn trái phiếu cụ thể trong rổ chuyển giao.
- Slide không rõ hoặc có thể đã cũ: chi phí giao dịch SGD vs OTC (f1 p13/p14 mâu thuẫn), giới hạn vị thế 5.000/10.000/20.000, mức ký quỹ 13%, ngưỡng rút ký quỹ cảnh báo mức 3, số caplet của cap 4 năm theo quý; NĐ 158 Đ.22 k4–5 thiếu trong text.
