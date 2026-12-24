# CCHN-PTTC — "Thi sát hạch chứng chỉ hành nghề Phân tích tài chính"

File: [`study/CCHN-PTTC.html`](../../study/CCHN-PTTC.html) · sơ đồ ôn tập: [`study/CCHN-PTTC-flowchart.html`](../../study/CCHN-PTTC-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

Đề chia **2 phần thi** như kỳ sát hạch thật và như [CCHN-QLQ](cchn-qlq.md) (user chốt 2026-12-08): **Phần Luật** 50 câu/60 phút (chủ đề `Luật – …`) và **Phần Chuyên môn** 50 câu/90 phút, mỗi lần bốc **30 câu lý thuyết + 20 câu bài tập** (`PARTS.pro.mix = { theory: 30, calc: 20 }`) theo review "lý thuyết 50–60%, bài tập ~40%". `PASS = 5` (như CBTTCK) · `KEY = "study.cchn-pttc.exam"` · `HKEY = "study.cchn-pttc.history"`. Chủ đề có tiền tố `Luật – ` / `Lý thuyết – ` / `Bài tập – `; ô lọc chủ đề ở màn Ôn tập chia 3 `optgroup` (Phần Luật, Chuyên môn – Lý thuyết, Chuyên môn – Bài tập).

## Nguồn

Tài liệu riêng của môn (`Documents/Chung chi hanh nghe Phân tích tài chính/`) ít ⇒ lấy hết câu của 3 file đề/review, rồi bổ sung từ các đề có sẵn theo chủ đề ưu tiên (user chốt 2026-12-08).

| Nguồn | Mã `src` | Câu trong bank |
| --- | --- | --- |
| `Cau hoi sat hach Phan tich tai chinh.docx` (20 câu, đáp án in đậm; ô phương án bị cắt cụt ⇒ khôi phục theo bản đầy đủ trong CCHN-QLQ/CCHN-MGCK/PT-BC-TC-DN) | SH | 20 |
| `251010 Review đề sau thi CCHN Phân tích tài chính.docx` (text + 24 ảnh) | R2510 | 54 |
| `260421 Review đề CCHN Phân tích tài chính & QLQ T04.2026.docx` (text + 9 ảnh; bỏ câu chỉ thuộc QLQ) | R2604 | 59 |
| `250731 VIEW ĐỀ THI PHÂN TÍCH TÀI CHÍNH.docx` | — | 0 (chỉ dùng xác định cấu trúc đề: Luật + Chuyên môn, tỉ lệ lý thuyết/bài tập, các dạng bài) |
| Đề `PL-CK-TTCK` — mọi chủ đề luật, bỏ "Kiến thức nghiệp vụ (ngoài luật)" | Từ đề PL-CK-TTCK | 1180 |
| Đề `PT-DT-CK` — TVM/mức sinh lời & rủi ro, định giá cổ phiếu, trái phiếu (đặc điểm, định giá, duration), quản lý danh mục | Từ đề PT-DT-CK | 774 |
| Đề `PT-BC-TC-DN` — LCTT, dự báo & tăng trưởng, hiệu quả hoạt động, sinh lời & Dupont, thanh toán & cơ cấu vốn, BCĐKT, BCKQKD, chỉ số thị trường, tổng quan | Từ đề PT-BC-TC-DN | 727 |
| Đề `TVTC-BLPHCK` — BLPH & tổ hợp, M&A, tổng quan TVTC, tái cấu trúc vốn, xác định giá trị DN, phân tích dự án | Từ đề TVTC-BLPHCK | 429 |
| Đề `PS` — HĐ kỳ hạn & HĐTL, định giá & ứng dụng HĐTL, quyền chọn, tổng quan CKPS | Từ đề PS | 297 |
| Đề `CCHN-MGCK` — 1 câu tổng tài sản sau hợp nhất (dạng review nêu "tính TTS sau M&A") | Từ đề CCHN-MGCK | 1 |

Tổng **3541 câu**: 133 câu từ file đề/review (20 SH + 54 R2510 + 59 R2604), 3408 câu lấy từ đề có sẵn, 0 câu tự soạn ngoài các câu dựng lại từ review. **Luật 1285 · Lý thuyết 1192 · Bài tập 1064**; 31 chủ đề; 305 câu `fixed`. Câu lấy từ đề khác giữ nguyên nội dung + đáp án, `explain` mở đầu "Từ đề <MA_DE>."

- **Không lấy** từ đề có sẵn: phân tích kỹ thuật, kinh tế vĩ mô, tổng quan & thị trường hiệu quả (PT-DT-CK); chuẩn mực, thuyết minh/hợp nhất, kiểm tra chất lượng BCTC, pháp luật CTCK (PT-BC-TC-DN); cổ phần hoá, chào bán, niêm yết (TVTC-BLPHCK, đã có ở phần Luật); bù trừ/ký quỹ, pháp luật CKPS, giao dịch trên Sở, OTC (PS).
- **Chứng khoán nước ngoài** (bỏ 8 câu): Dow Jones (PT-DT-CK#652, #653), HĐTL Nikkei 225, đồng (pounds), danh mục EUR theo SMI, quyền chọn GBP, HĐTL vàng USD/ounce, S&P 500 (PS#56, #61, #63, #65, #678, #686). Giữ: câu luật về CTCK/QLQ nước ngoài **tại Việt Nam**, quyền chọn "kiểu Mỹ/kiểu châu Âu" (khái niệm), bài tính đơn vị USD của giáo trình (vd "bé Minh" — review nói đề thật có).
- **Lọc trùng** 37 câu giữa các nguồn (Jaccard câu hỏi/phương án + đáp án chuẩn hoá + tập số; không so trong cùng 1 đề nguồn vì các đề đó đã lọc trùng; review thắng đề có sẵn): bỏ 12 PL-CK-TTCK, 6 PT-BC-TC-DN, 13 PT-DT-CK, 4 TVTC-BLPHCK, 2 R2604 (trùng R2510). Giữ tay 4 cặp giống nhưng khác câu: R2510#24b/#24c (các ý khác của cùng bài vốn CKPS), R2510#110 (HĐQT 5 người có BKS ≠ #109), PL-CK-TTCK#763 (tư vấn đầu tư ≠ tự doanh).
- **Lý thuyết/Bài tập** của câu lấy từ đề có sẵn phân loại tự động: đáp án là số và đề có ≥ 2 số liệu (không tính số hiệu văn bản/năm), hoặc ≥ 3 số liệu và ≥ 3 phương án có số ⇒ Bài tập.

## Đáp án tài liệu / thí sinh đã sửa (`explain` ghi "File in đậm …" / "Thí sinh nhớ chọn …, nhưng …")

- **SH** (đề thời QĐ 27/2007, cuối câu "(theo quy định tại thời điểm ra đề)"): #10 file D ⇒ A (báo cáo 6 tháng bắt buộc kiểm toán VCSH); #11 file E "a và b" ⇒ A (QĐ 27 Điều 29: cấm đầu tư **từ** 20% cổ phiếu lưu hành, mua đúng 20% cũng vi phạm); #13 file D ⇒ A (r = ROE ⇒ P = E₁/r không phụ thuộc lợi nhuận giữ lại); #20 file B "II và V" ⇒ D "Chỉ IV" (trần BLPH 50% VCSH = 150 tỷ; III, V bảo lãnh cho công ty có quan hệ sở hữu; khớp đề 2007 và CCHN-MGCK). Giữ đáp án nhưng sửa phương án để chỉ còn 1 đáp án: #2 (phương án "P/E sụt giảm" cũng đúng ⇒ đổi "P/E tăng lên"), #4 (phương án D khôi phục cũng không bị cấm ⇒ đổi), #18 (thêm "B không phải người có liên quan của CTCK A").
- **R2510**: #2 đình chỉ giao dịch 6–12 ⇒ 18–24 tháng (NĐ 306/2025 sửa NĐ 156/2020); #12 Bộ trưởng BTC ⇒ Thủ tướng thành lập, giải thể VSDC; #20 vay 5% tổng tài sản ⇒ 5% NAV, tối đa 30 ngày; #26 khung cũ 100–150 ⇒ 200–300 triệu (mức tổ chức) + tước CCHN 01–03 tháng; #49b lời giải nhân ×4 ra 3,724 ⇒ 2,82 lần (4 tháng ×3); #51b (câu 54/172) 220% ⇒ 180% liên tục 6 tháng (220% là điều kiện cho vay chứng khoán).
- **R2604**: #13, #14 tỷ lệ vốn khả dụng 150%/3 tháng hoặc 220% ⇒ 180% liên tục 6 tháng cho cả cho vay ký quỹ và ứng trước; #25b cho mượn CCHN tước 6–12 ⇒ 01–03 tháng.

Kiểm độc lập 133 câu mới (agent giải lại từ `q`, không dựa `explain`): mọi câu tính khớp đáp án, không lệch chỉ số `answer`.

## Không ra câu (review)

Dòng chỉ nêu chủ đề không có câu cụ thể (ký quỹ 4–5 câu, khớp lệnh, Dupont, CAPM, VN-Index, LCTT, NPV/IRR…) ⇒ phủ bằng câu từ đề có sẵn; câu chỉ thuộc QLQ (quỹ ETF, ban đại diện quỹ, Sharpe/Treynor/TWR…); câu không đủ căn cứ chắc (ảnh tóm tắt AI về báo cáo trả lãi trái phiếu, ký hiệu bảng giá, hệ số rủi ro tài sản, thủ tục lập chi nhánh CTCK, thời hạn đăng ký VSDC…).

## Bài tập chứng khoán

Môn `CCHN-PTTC` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md): 126 dạng (tab Khớp lệnh + 125 spec). 1 dạng mới: tổng tài sản sau M&A/hợp nhất (`adv-ma-total-assets`, `?demo=ma-total-assets`); 124 dạng có sẵn gắn thêm `src` (NPV/IRR, duration/MD/độ lồi, Dupont, CAPM, Gordon, vòng quay, đòn bẩy TS/VCSH, VN-Index, call/put, HĐTL, hạn mức BLPH/đầu tư/nợ, vốn khả dụng, xoay vòng, ký quỹ, "bé Minh", số năm gấp đôi…).
