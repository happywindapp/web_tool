# QLQ — Thi thử "Quản lý quỹ và tài sản"

File: [`study/QLQ.html`](../../study/QLQ.html) · sơ đồ ôn tập: [`study/QLQ-flowchart.html`](../../study/QLQ-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (như CBTTCK — tài liệu không ghi khác) ·
`KEY = "study.qlq.exam"` · `HKEY = "study.qlq.history"`.

## Nguồn (`Documents/Quan ly quy/`)

`.doc`/`.rtf`/`.xls` cũ chuyển sang `.docx`/`.xlsx` bằng COM Word/Excel rồi trích bằng `python-docx`/`openpyxl`; PDF bằng `pdftotext` + `pymupdf`.
Đáp án trong các PDF ôn tập là **gạch chân vẽ bằng đường kẻ** (không phải thuộc tính font, `pdftotext`/`pypdf` không thấy) ⇒ dò đường kẻ ngang ngay dưới span chữ bằng `pymupdf` (`page.get_drawings()`), đối chiếu ảnh trang.
Ảnh chụp đề (`Phan tich_secret.docx`, `Thi luật.rtf`) và scan (`Luật scan của hằng.pdf`) đọc từng ảnh.

| Nguồn | Loại | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `câu hỏi ôn QLQ _ giải.pdf`, `Châu/Cau hoi QLQ.pdf`, `Bai tap QLQ + giải- thay Tuan.pdf` (gần trùng nhau) | ôn tập, đáp án gạch chân | 34 | — |
| `Châu/Cau hoi tham khao TVBL.pdf` | câu hỏi Tư vấn tài chính & BLPH, đáp án in đậm | 20 | — |
| `Thi Luật Sát hạch QLQ giải.docx` (2 bản giống hệt), `… Đề thi 2022.docx`, `Luật QLQ rút gọn.docx`, `Thi luật.rtf`, `Đề thi môn Luật ngày 11.04 …docx`, `Nội dung thi chứng chỉ hành nghề (1).docx`, `Châu/dow trên mạng.docx` | nhớ đề thi Luật (nhiều câu thiếu phương án ⇒ dựng theo luật hiện hành) + bài viết lý thuyết | 138 | 30 |
| ảnh trong `Thi luật.rtf`, `Châu/Luật scan của hằng.pdf` (28 trang, 10 trang trắng) | ảnh chụp ngân hàng câu hỏi luật, ghi chú nhớ đề, bài tập margin viết tay | 32 | — |
| `Chị Moon gửi bí kíp/Phan tich_secret.docx` (47 ảnh chụp đề thi chuyên môn, không đáp án), `Châu/Bài tập all.docx` | đề + ví dụ có lời giải | 70 | — |
| `thay Tuan/1–3` (chính sách đầu tư, phân bổ tài sản, tổng quan QLRR) | slide lý thuyết | — | 110 |
| `thay Tuan/4–7` (QLRR danh mục, đánh giá hiệu quả, ôn tập, bài tập) | slide + bài tập có đáp án | 2 | 72 |
| `thay Tri/QUAN LT QUY 2015.docx` (+ bản VNI `QUAN LY QUY- thay Tri.doc`, lời giải `APT.xls`, `thi du1.xls`, `Châu/Bài tập Châu.xlsx`), `Quản lý quỹ đầu tư .pdf` | 36 bài tự luận ⇒ mỗi ý 1 câu | 85 | 14 |
| `Quan ly danh muc trai phieu- thay Quy.pdf` (= `Châu/…pptx`) | slide lý thuyết | — | 69 |

Tổng **676 câu** (381 từ file, 295 tự soạn), 11 chủ đề, 34 câu `fixed`. `formulae_AM_2.doc` (bảng công thức) chỉ dùng tra cứu khi giải.
Gộp: 14 câu trùng giữa các nhóm bị bỏ (cùng đề/ví dụ xuất hiện ở nhiều file).
Quy ước bài tập thầy Trí: phương sai/độ lệch chuẩn **tổng thể** (chia n, như `STDEVP` trong `thi du1.xls`), hàm lợi ích U = E − 0,5·A·σ².

## Đáp án tài liệu đã sửa (ghi trong `explain`)

- Câu CAPM (Rf 7%, Rm 15%, β 1,3, lợi suất cổ phiếu 12%): bản `Châu/Cau hoi QLQ.pdf` + `Bai tap QLQ + giải` đánh "Mua" ⇒ đúng là bán khống (CAPM 17,4% > 12%). `Bài tập all.docx` image2 (16,5% > 15% ⇒ "mua") ⇒ bán.
- `Bai tap QLQ + giải` câu Sharpe 3 quỹ: gạch B ⇒ đúng A (0,34; 0,26; 0,11 — chính lời giải trong file ra A).
- `Bài tập all.docx` phần đáp án in đậm sai 5 câu (σ danh mục X, 3 tài sản không tương quan, phòng ngừa hoàn hảo, quyền chọn GBP, danh mục ngoài đường biên Markowitz).
- Excel lời giải thầy Trí: `Bài tập Châu.xlsx` Bài 2 ("Var = ROI/DPS") và Bài 4 (không chia n); `APT.xls` σ(P1).
- Nhớ đề Luật: ETF danh mục cơ cấu (50% số CK + 95% giá trị, TT 98), cổ đông lớn CBTT 05 ngày làm việc, TP riêng lẻ chỉ bán cho NĐT chuyên nghiệp, mức phạt chào bán chưa có GCN 500–600 tr, thay đổi thứ tự lệnh 100–150 tr, ĐHĐCĐ lần 1 trên 50%, cam kết nắm giữ 20% VĐL 01 năm từ khi kết thúc IPO; bài margin bán bớt 286 CP (file 285 ⇒ tỷ lệ 39,96% < 40%).
- Câu dựa luật cũ giữ đáp án gốc nhưng ghi mốc văn bản trong câu (Luật CK 2006, Luật DN 2014, trước NĐ 126/2017).

## Bài tập chứng khoán

Môn `QLQ` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md): 14 dạng riêng (phòng ngừa HR/HĐTL chỉ số/HĐTL trái phiếu, giá HĐTL chi phí lưu giữ, VaR, tỷ trọng 2 tài sản, mô hình chỉ số đơn, APT, hàm lợi ích, M²/T²/appraisal ratio, TWR/Dietz, tái cân bằng, immunization 2 trái phiếu, khe hở duration) + 29 dạng có sẵn gắn thêm `src` QLQ.

## Không ra câu / bỏ

- Ảnh đề bị cắt mất số liệu (2 câu); nhớ đề chỉ có tiêu đề, không xác định được đáp án (`Luật scan` trang p27, nhiều mục `Nội dung thi CCHN`, `Thi luật.rtf`, đề 11.04); câu 158 (ngưỡng bán ròng quỹ mở — 2 phương án cùng đúng).
- Câu chữ bị che trong ảnh được dựng lại khi chỉ 1 phương án khớp (ghi rõ trong `explain`); 8 câu `Phan tich_secret.docx` loại này giữ lại (chốt 2026-12-06).
- TVBL câu 2 (giá CP niêm yết khi xác định giá trị doanh nghiệp): giữ đáp án A theo file (chốt 2026-12-06).
- Câu nhớ đề Luật có mốc chưa đối chiếu được văn bản gốc (ETF 90% câu 165, niêm yết lại sau 24 tháng, đình chỉ lưu ký 90 ngày, công ty đầu tư CK riêng lẻ 3 tỷ/1 tỷ…): giữ nguyên theo luật hiện hành (chốt 2026-12-06).
- Lý thuyết nước ngoài không soạn: quỹ chỉ số trái phiếu Mỹ, Black-Scholes/ngang giá put–call, ví dụ HĐTL SMI/EUR (soạn lại bằng HĐTL VN30), ví dụ TWR/MWR bằng USD, tên hãng xếp hạng Moody's/S&P, thông lệ miễn thuế tổ chức nước ngoài. Câu từ file đề giữ nguyên dù có USD/SMI/S&P 500.
- Slide TWR (thầy Tuấn tuần 4/5) có lỗi số (196.000 vs 196.500; TWR3 = 11% chứ không 1%) ⇒ không dùng ví dụ đó.
- Rà prompt 6 ngày 2026-12-08: file mới duy nhất trong `Quan ly quy/` là `thi sat hach 2007/06. HOC TAP/8. Porfolio Management/` (20 PDF slide/bài đọc tiếng Anh) ⇒ bỏ qua vì là lý thuyết nước ngoài, BANK giữ nguyên 676 câu. `Documents/Chung chi hanh nghe Quản lý quỹ/` (đề/review sát hạch Luật + Chuyên môn) KHÔNG gộp vào đề này, user chốt dựng đề CCHN riêng.
