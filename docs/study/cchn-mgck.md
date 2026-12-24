# CCHN-MGCK — Thi thử "Chứng chỉ hành nghề Môi giới chứng khoán"

File: [`study/CCHN-MGCK.html`](../../study/CCHN-MGCK.html) · sơ đồ ôn tập: [`study/CCHN-MGCK-flowchart.html`](../../study/CCHN-MGCK-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (như CBTTCK, tài liệu không ghi khác) ·
`KEY = "study.cchn-mgck.exam"` · `HKEY = "study.cchn-mgck.history"`. Tên môn user gõ không dấu ("Chung chi hanh nghe…") ⇒ dùng tên có dấu ở title, h1, phụ đề, `.print-only`, card.

## Nguồn (`Documents/Chung chi hanh nghe Môi giới chứng khoán/`)

Toàn bộ thư mục là file đề / câu hỏi ôn tập / bài tập ⇒ lấy hết câu, không lọc phạm vi (câu luật, phân tích, quỹ, phái sinh đều giữ). Câu tự soạn chỉ bù ý lý thuyết đi kèm trong file (ghi chú, tóm tắt luật). Text trích bằng script scratchpad (đánh dấu `**` in đậm, `[HL]` tô sáng, `[UL]` gạch chân, `[C:RRGGBB]` màu chữ); file scan đọc bằng ảnh trang.

| Nguồn | Mã `src` | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `GPHN Môi Giới/de thi sat hach BAO DAU - Copy.docx` (đề sát hạch 27 + đề cương bài tập QLQ 28; ảnh trang đôi phải cắt đôi) | BD-27, BD-QLQ28 | 235 | — |
| `GPHN Môi Giới/On thi chuyên môn sat hach 1.pdf` (scan, một số trang xoay) | ONCM | 253 | — |
| `GPHN Môi Giới/SAT HACH MG 1.pdf` | SH1 | 98 | — |
| `Bộ câu hỏi ôn thi CC Môi giới tại SRTC.pdf` | SRTC | 101 | 16 |
| `MG thi sát hạch.pdf` (04/2026) | MGSH | 57 | 39 |
| `GPHN Môi Giới/Bài tập khớp lệnh có lời giải.docx` | BTKL | 52 | — |
| `Đề cương thi CCHN (80 câu).doc` + khoá `thi sat hach 2007/dap an de thi sat hach.xls`, `Dap an de thi mg.doc` | DC80 | 48 | — |
| `Ôn tập sát hạch 01 CHứng chỉ hành nghề môi giới.pdf` | OT01 | 47 | — |
| `GPHN Môi Giới/Thi CCHN1.pdf` | CCHN1 | 24 | 45 |
| `GPHN Môi Giới/ÔN THI CCHN - tổng hợp 2024.docx` | TH24 | 12 | 71 |
| `GPHN Môi Giới/GIẢI BÀI TẬP.docx` | GBT | 12 | — |
| `Tài liệu all môn xin share 16.09.2026/Đề 0906.pdf` | D0906 | 7 | — |
| `thi sat hach 2007/…/de thi va giai - sat hach chung khoan dot 1-2007*.pdf` | SH07 | 3 | — |
| `thi sat hach 2007/tai lieu/thicchnck moi gioi.pdf` (bản scan của Đề cương 80 câu) | TCC | 2 | — |
| `GPHN Môi Giới/Link đánh đề ôn thi CCHN.docx` | — | 0 (chỉ 1 link trang thi trực tuyến; tool offline nên bỏ) | — |

Tổng **1122 câu** (951 từ file đề, 171 tự soạn), 17 chủ đề, 145 câu `fixed`, 302 câu tính toán. 1300 câu thô ⇒ bỏ 178 câu trùng giữa các file (Jaccard câu hỏi/phương án + chuẩn hoá đáp án số + tập số trong đề, ưu tiên nguồn BD > SH1 > SRTC > DC80 > TCC > SH07 > ONCM > MGSH > D0906 > OT01 > CCHN1 > GBT > BTKL > TH24, câu tự soạn xếp sau). Cặp trùng khác đáp án ⇒ giữ bản ưu tiên, `explain` ghi `<file kia> chọn "<đáp án>"`. Nhiều file là cùng một đề chép lại: SH07 phần Môi giới ≡ Đề cương 80 câu câu 1–60 (2 khoá đáp án `.xls` 81 câu và `.doc` 60 câu thuộc bộ này, câu 61–80 của `.xls` là phần Tự doanh), TCC ≡ DC80, ONCM chứa lại phần lớn BD-QLQ28.

## Đáp án tài liệu đã sửa (`explain` ghi "File chọn …, nhưng …")

41 câu: BD-27#57, #109, #139, #165 (mức sai lệch NAV quỹ ETF so với chỉ số tham chiếu ⇒ 80%, TT 98/2020 Đ41 k4); BD-QLQ28#16, #26; SH1-I#20, #37, #43 (lệnh MP không có phương án đúng); SH1-II#5, #14, #17; SRTC#41.2, #91.3; DC80#1, #6, #9, #13, #54; ONCM#12, #17, #B7 (IRR 17,1% ⇒ 18%), #B22, #B37, #B48, #PT7, #DT5, #DT12, #DT25, #DT28, #QL26; D0906#2; OT01#45, #52, #53; CCHN1#1, #2.1–2.3, #8-Câu 23; BTKL#P2-1. Một số câu khác đã sửa nhưng bị lọc trùng (bản giữ lại đã đúng).

Kiểm lại toàn bộ 302 câu tính bằng 3 agent (python/node): 2 câu chép sai chỉ số đáp án ở GBT#2 (lệnh 005, 006) đã sửa; các câu đề mơ hồ hoặc không có phương án đúng chính xác giữ đáp án file + ghi cách hiểu khác trong `explain` (BD-QLQ28#7 β 0,92; BD-QLQ28#19 CFO 750; ONCM#29, #33, #48, #B10; SH1-II#12 trần 15%/20%); DC80#11/#12 thêm "(giá các lệnh chờ là các mức trong phương án)" vì file không liệt kê sổ lệnh. ONCM#B28 trùng BD-QLQ28#19 ⇒ bỏ.

User chốt 2026-12-08: giữ nguyên theo file SH1-II#12 (trần 15%), SH07#TD-18 ("Chỉ I và III") và 111 câu file đề có đáp án dài hơn hẳn — không cân lại phương án.

Câu dựa văn bản hết hiệu lực (Luật CK 2006, NĐ 58/2012, QĐ 27/2007…) ⇒ cuối câu thêm "(theo quy định tại thời điểm ra đề)", `explain` nêu quy định hiện hành khi chắc (vd CCHN1#5 300 tỷ theo NĐ 58/2012, NĐ 155/2020 là 250 tỷ).

2026-12-08 (chỉ số `BANK`): đồng bộ NĐ 306/2025 (sửa NĐ 156/2020, hiệu lực 09/01/2026) như CCHN-QLQ — #763 cho mượn CCHN, cá nhân ⇒ 100–150 triệu (1/2 khung tổ chức 200–300, file 50–75); #1012 tổ chức ⇒ 200–300 triệu (file 100–150); câu tổ hợp I–V #91, #92, #98 giữ đáp án file, thêm "(theo quy định tại thời điểm ra đề)" + mức mới trong `explain`. #1021 sửa chỉ số đáp án "10 ngày" ⇒ "20 ngày" cho khớp `explain` (thời hạn đăng ký mua tối thiểu 20 ngày).

## Không ra câu / bỏ (lý thuyết nước ngoài, lỗi thời)

- SRTC: hạn nộp ký quỹ ở Mỹ 5 ngày; môi giới 2 đô la, registered trader, specialist của NYSE; quy định lệnh HOSE/HASTC 2007–2008.
- Ghi chú bài tập: thanh toán bù trừ kiểu Mỹ (ACH, EFT, séc điện tử, công ty bù trừ cho HĐTL/quyền chọn).
- Câu file đề về TTCK nước ngoài vẫn giữ (vd ONCM CB19 chỉ số Dow Jones, QL5 put S&P 500) — quy tắc lấy hết câu file đề.

## Bài tập chứng khoán

Môn `CCHN-MGCK` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md): 48 dạng (tab Khớp lệnh + 47 spec). 3 dạng mới: kế hoạch tiết kiệm gửi đều để chi đều (`tvm-education-saving`, `?demo=saving-plan`), số năm để khoản tiền đạt mục tiêu (`tvm-years-to-goal`), giá trị rủi ro hoạt động (`law-operational-risk`); 44 dạng có sẵn gắn thêm `src`.
