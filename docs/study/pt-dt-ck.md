# PT-DT-CK — Thi thử "Phân tích và đầu tư chứng khoán"

File: [`study/PT-DT-CK.html`](../../study/PT-DT-CK.html) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` ·
`KEY = "study.pt-dt-ck.exam"` · `HKEY = "study.pt-dt-ck.history"`.

## Nguồn (`Documents/Phân tích và đầu tư chứng khoán/`)

`.ppt`/`.doc` cũ chuyển sang `.pptx`/`.docx` bằng COM PowerPoint/Word (Office có sẵn trên máy), rồi trích bằng `python-pptx`/`python-docx`; PDF bằng `pdftotext`.

| Chủ đề (`topic`) | Nguồn | Số câu (đợt đầu → nay) |
| --- | --- | --- |
| Tổng quan phân tích & đầu tư CK | `CĐ 1+2…Tổng quan về PTĐTCK.pptx`, `ÔN TẬP & BT_2026.ppt` | 18 → 18 |
| Giá trị tiền tệ, mức sinh lời & rủi ro | `CĐ 1+2…pptx`, `CĐ 3. Mức sinh lời yeu cau.pptx`, `Bảng công thức…pdf`, `Vi du on tap - update.docx` + `New/` | 32 → 98 |
| Thị trường hiệu quả & tài chính hành vi | `CĐ 3. Gia thuyet thi truong hieu qua & TCHV.pptx` | 35 → 35 |
| Phân tích kinh tế | `CĐ 4. Chuyên đề phân tích kinh tế (Gv Đức).pdf` + `New/` | 40 → 44 |
| Phân tích & định giá cổ phiếu | `CĐ 5.Phân tích định giá Cổ phiếu.ppt`, ôn tập phần III + `New/` | 50 → 102 |
| Trái phiếu: đặc điểm, rủi ro & lợi suất | `CĐ 6. (1)…ppt`, `C.Hương/…phần 1 update T10 2025.pptx`, `Tong loi tuc ky dau tu…doc` + `New/` | 45 → 51 |
| Trái phiếu: định giá, duration & lãi suất | `CĐ 8 (1)+(2) Chuong 6 dinh gia TP.pdf`, `CĐ 6. (2)…pdf`, `Cánh tính Macaulay D.doc` + `New/` | 35 → 77 |
| Phân tích kỹ thuật | `CĐ 7.(1)(2)(3) Phân tích kỹ thuật.ppt` + `New/` | 45 → 80 |
| Quản lý danh mục đầu tư | `New/` (CML/SML, CAL, định lý quỹ tương hỗ) | 0 → 8 |
| Chứng khoán phái sinh | `New/` (quyền chọn, put–call parity, nhị thức, Black–Scholes, HĐTL VN30, chứng quyền) | 0 → 36 |

Tổng **549 câu** (300 đợt đầu + 249 bổ sung 2026-12-07), 0 câu `fixed`.
Đợt đầu: ~110 câu tính toán (đổi số so với ví dụ tài liệu; đã tính lại độc lập bằng node, khớp 109/109).
Không dùng: `C.Hương/VBMA_BAO CAO THUONG NIEN 2023.pdf` (số liệu thị trường theo thời điểm); `C.Hương/` còn lại trùng nội dung bản ở thư mục gốc.

### Bổ sung 2026-12-07 — thư mục `New/`

PDF trích bằng `pdftotext`; công thức/bảng giải là ảnh ⇒ render trang (pymupdf) rồi đọc. `5. DERIVATIVE SECURITIES….doc` chuyển `.docx` bằng COM Word rồi đổi font VNI → Unicode. Câu bài tập/ví dụ **giữ nguyên số liệu tài liệu**; 151 câu tính toán đã được 1 lượt kiểm độc lập tính lại từ đề (sửa 1 câu làm tròn, làm rõ 2 câu).

| Nguồn (`New/…`) | Loại | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `PTDTCK 2022 (PDF)/BT MSLRR.pdf` + `Giai BT PTDT (PDF)/BT MSLRR _ GIAI.pdf`, `1. GIA TRI DONG TIEN…pdf`, `3. Muc sinh loi _ rui ro…pdf` | 9 bài tập + ví dụ bài giảng | 51 | 11 |
| `BT QLDM CO PHIEU.pdf` + `…_ GIAI.pdf` (15 câu tổng hợp: GDP, định giá, PTKT, quyền chọn), `2. Bai giang dinh gia co phieu…pdf` | bài tập + ví dụ | 38 | 16 |
| `BT PTDT TRAI PHIEU.pdf` + `…_ GIAI.pdf`, `6. PHANTICH_ĐT_ĐG TRAI PHIEU…pdf` | bài tập + ví dụ | 38 | 9 (+2 thay câu nước ngoài) |
| `7. On tap Phan tich dau tu chung khoan…pdf` | file ôn tập (ví dụ giải sẵn) | 7 | 26 |
| `4. Phan tich ky thuat - Nguyễn Văn Chung.pdf`, `5. DERIVATIVE SECURITIES…doc` | lý thuyết + bài tập quyền chọn 3.1–3.12 | 23 | 30 |

- Trùng đã bỏ: 6 câu file ôn tập trùng bài tập/bài giảng cùng tác giả (TPCĐ REE ×2, duration 3 năm ×2, Bull Market, chiến lược khi lãi suất giảm); ~26 ý lý thuyết đã có câu trong BANK cũ không soạn lại.
- Xóa câu TTCK nước ngoài tự soạn (thay tại chỗ, giữ chỉ số BANK): #187 thang xếp hạng S&P → xếp hạng tín nhiệm TPDN Việt Nam; #217 yết giá 98-24 kiểu Mỹ → giá thanh toán TP mệnh giá 100.000 đ (giá sạch + lãi tích lũy).
- Câu cũ #268 (hình chữ nhật/cái nêm = lưỡng tính): ghi rõ "phân loại 3 nhóm của CĐ 7"; bài giảng PTKT 2022 chỉ chia 2 nhóm và xếp 2 mô hình này vào nhóm củng cố xu thế (ghi trong `explain`).
- Bỏ qua (nước ngoài): bảng yết giá listed options IBM, ký hiệu R/S, tên công ty Mỹ (ví dụ đổi sang "cổ phiếu XYZ", giữ số); tình huống Apple – Elpida – Samsung; đồ thị S&P 500/NASDAQ chỉ dùng làm khái niệm biểu đồ.

## Điểm tài liệu không dùng (mâu thuẫn/không chắc)

- CĐ4: "thâm hụt ngân sách ⇒ tài khóa thắt chặt" (ngược cách hiểu chuẩn); "suy thoái: lạm phát đạt cực đỉnh" ⇒ không ra câu.
- CĐ4 xếp **công nghệ thông tin** vào ngành phòng thủ (khác quan niệm phổ biến) ⇒ câu duy nhất dùng ý này ghi "theo chuyên đề", phương án nhiễu đều là ngành chu kỳ.
- CĐ6 ví dụ YTC (TP 5 năm, C 8%, YTM 10% nhưng P = 650$) và ví dụ lãi tích gộp (2 bản slide ra số khác nhau) không nhất quán ⇒ không dùng.
- CĐ5 slide 35 "Vòng quay vốn lưu động = Doanh thu/Tổng tài sản" (lỗi đánh máy) ⇒ không ra câu.
- CĐ7: slide 46 "giá giảm & KLGD giảm ⇒ giá tiếp tục giảm" mâu thuẫn slide 45/47; "~70% giá nằm trong dải Bollinger" ⇒ không ra câu. Phân nhóm chỉ báo (RSI/Stochastic = động lượng; chữ nhật/cái nêm = lưỡng tính) hỏi kèm "theo tài liệu".
- Phần kiến thức tài liệu chỉ nêu tên (lý thuyết cấu trúc kỳ hạn, DuPont, PVGO, thiên kiến xác nhận/hồi tưởng, quy trình đầu tư) soạn theo kiến thức chuẩn, không mâu thuẫn tài liệu.

### Bản giải / tài liệu `New/` sai — đáp án theo số tính lại (ghi trong `explain`)

- BT MSLRR bài 2: 12,64% (làm tròn tỷ trọng, ghi 15% × 0,272 = 0,04) ⇒ đúng 4.230/330 = **12,82%**. Bài 3b: cả 4 bình phương độ lệch sai (1,025; 4,431; 4,431; 9,922), Var 4,313 ⇒ đúng **4,22**, σ **2,05%**. Bài 1: đề hỏi lãi vốn/cổ tức nhưng bản giải tính bình quân, phương sai, σ ⇒ câu hỏi theo bản giải. File 3 tr. 50: −31,55% ⇒ −0,3155%.
- BT QLDM câu 7: chiết khấu P3 bằng 1,1⁴ (37.643) ⇒ đúng **40.915 đ**. Câu 12: giải theo 6% × 1,5 × 2 khác đề ⇒ ROE 19,2%, g **11,52%**. Câu 1 (GDP "đo cả sản xuất và thu nhập" là SAI): giữ đáp án tài liệu, ghi chú tranh cãi. Slide 48 FCFE: r = g = 5% giai đoạn ổn định ⇒ chỉ ra câu FCFE năm gốc và PV giai đoạn tăng trưởng.
- BT trái phiếu bài 5: D 3,677 / MD 3,226 / K 15,82 ⇒ đúng P 86,27, D **4,10**, MD **3,60**, K **17,63**. Bài 2a/2c chia 1,07¹⁸ (ra số gửi 1 lần) ⇒ câu ghi rõ gửi hằng năm. Bài 8: làm tròn x = 0,3, số TP sai đơn vị ⇒ x = 0,2937, **2.092,5 TP A / 4.822,2 TP B**. Bài 9 thiếu độ lồi ⇒ K = 9,49.
- Bài giảng TP (slide 27) và file ôn tập (slide 40): "duration càng nhỏ thì biến động giá càng lớn" ngược lý thuyết ⇒ không ra câu. File ôn tập slide 54/57 viết sai công thức g và P/E ⇒ dùng g = ROE × b, P0/E0 = (1 − b)(1 + g)/(r − g).
- Phái sinh: bảng lãi/lỗ quyền chọn bán X = 90, phí 14 tại S = 70 ghi 16 ⇒ đúng **6**.
