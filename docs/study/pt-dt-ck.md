# PT-DT-CK — Thi thử "Phân tích và đầu tư chứng khoán"

File: [`study/PT-DT-CK.html`](../../study/PT-DT-CK.html) · sơ đồ ôn tập: [`study/PT-DT-CK-flowchart.html`](../../study/PT-DT-CK-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` ·
`KEY = "study.pt-dt-ck.exam"` · `HKEY = "study.pt-dt-ck.history"`.

## Nguồn (`Documents/Phân tích và đầu tư chứng khoán/`)

`.ppt`/`.doc` cũ chuyển sang `.pptx`/`.docx` bằng COM PowerPoint/Word (Office có sẵn trên máy), rồi trích bằng `python-pptx`/`python-docx`; PDF bằng `pdftotext`.

| Chủ đề (`topic`) | Nguồn | Số câu (đợt đầu → 12/07 → 12/08) |
| --- | --- | --- |
| Tổng quan phân tích & đầu tư CK | `CĐ 1+2…Tổng quan về PTĐTCK.pptx`, `ÔN TẬP & BT_2026.ppt` | 18 → 18 → 32 |
| Giá trị tiền tệ, mức sinh lời & rủi ro | `CĐ 1+2…pptx`, `CĐ 3. Mức sinh lời yeu cau.pptx`, `Bảng công thức…pdf`, `Vi du on tap - update.docx` + `New/` | 32 → 98 → 224 |
| Thị trường hiệu quả & tài chính hành vi | `CĐ 3. Gia thuyet thi truong hieu qua & TCHV.pptx` | 35 → 35 → 43 |
| Phân tích kinh tế | `CĐ 4. Chuyên đề phân tích kinh tế (Gv Đức).pdf` + `New/` | 40 → 44 → 60 |
| Phân tích & định giá cổ phiếu | `CĐ 5.Phân tích định giá Cổ phiếu.ppt`, ôn tập phần III + `New/` | 50 → 102 → 267 |
| Trái phiếu: đặc điểm, rủi ro & lợi suất | `CĐ 6. (1)…ppt`, `C.Hương/…phần 1 update T10 2025.pptx`, `Tong loi tuc ky dau tu…doc` + `New/` | 45 → 51 → 71 |
| Trái phiếu: định giá, duration & lãi suất | `CĐ 8 (1)+(2) Chuong 6 dinh gia TP.pdf`, `CĐ 6. (2)…pdf`, `Cánh tính Macaulay D.doc` + `New/` | 35 → 77 → 166 |
| Phân tích kỹ thuật | `CĐ 7.(1)(2)(3) Phân tích kỹ thuật.ppt` + `New/` | 45 → 80 → 105 |
| Quản lý danh mục đầu tư | `New/` (CML/SML, CAL, định lý quỹ tương hỗ) | 0 → 8 → 61 |
| Chứng khoán phái sinh | `New/` (quyền chọn, put–call parity, nhị thức, Black–Scholes, HĐTL VN30, chứng quyền) | 0 → 36 → 49 |

Tổng **1078 câu** (300 đợt đầu + 249 bổ sung 2026-12-07 + 529 bổ sung 2026-12-08), 23 câu `fixed`.
Sau đợt sắp `Documents/` 2026-12-08, các file `New/…` nằm ở `PTDTCK 2022 (PDF)/` và `Giai BT PTDT (PDF)/` ngay dưới thư mục môn.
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

### Bổ sung 2026-12-08 — `Phân tích đầu tư/`, `Tài liệu all môn…`, `thi sat hach 2007/`

Trích: `.docx` bằng `python-docx` (giữ đậm/màu/tô sáng để lấy đáp án), `.doc`/`.wbk`/`.xls`/`.ppt` qua COM Word/Excel/PowerPoint, PDF bằng `pdftotext` (bản đáp án in đậm: `extract-pdf-text-bold-or-images-for-quiz.py`), PDF scan và đề dạng ảnh đọc qua ảnh. Font VNI và TCVN3 (`BT_phan_tich.doc`, `800 cau…doc`) đổi sang Unicode. 8 nhóm subagent soạn, gộp lọc trùng chéo nhóm (256 câu), 361 câu tính được 2 verifier giải lại từ đề: 0 sai đáp án, sửa 6 làm tròn + 5 thiếu quy ước (D0, EBIT, vốn vay).

| Nguồn | Câu từ file | Tự soạn |
| --- | --- | --- |
| `Phân tích đầu tư/250708 ĐỀ ÔN THI…docx` (đề 04/06/2025, toàn ảnh; 2 bản `Backup….wbk` là tập con), `PTĐT_Các câu vào thuộc bộ đề 38 câu….docx` | 32 | 1 |
| `Tài liệu all môn…/1.1 PTĐT_All tests có đáp án.docx`, `Tổng hợp câu hỏi PTDTCK 0530 re.docx`, `File2_Ôn_tập_PTĐTCK.pdf` (cùng 1 bộ) | 81 | 0 |
| `2.Tài liệu ôn chuẩn top 2….docx`, `251111 PT Lý Thuyết 1.docx`, `251111 Lý thuyết PT 2.docx` (slide ảnh), `View đề … T.12-2024.docx` (ghi chú đề ⇒ dựng câu) | 39 | 2 |
| `PT cau hoi ra ngay 11.06.2025.docx` (câu trùng hết, chỉ dựng từ mục "Những câu khác") | 0 | 4 |
| `CÂU HỎI PHÂN TÍCH BÁO CÁO TÀI CHÍNH NĂM 2025.docx` (phương án nhiễu gốc quá hiển nhiên ⇒ thay nhiễu, giữ câu + đáp án) | 49 | 0 |
| `PTĐTCK.pdf` (scan), `Đề-Phân-tích-1.pdf`, `DEPHANTICH_DAPAN (1).pdf` + `thi sat hach 2007/` `# De thi PT va DTu CK.doc`, `Bai tap on thi.doc`, `Câu hỏi lý thuyết ôn thi.doc` | 52 | 0 |
| `800 cau…doc` (bản đáp án ở thư mục Cơ bản) phần Phân tích câu 1–216 (lặp nhiều, ~58 ý; `Ð  Thi Phân Tích.doc` 200 câu trùng hết) | 24 | 0 |
| `thi sat hach 2007/Ð  Thi Phân Tích.doc` phần bài tập + các bộ đề, `BT_phan_tich.doc` | 94 | 0 |
| `Giai bai tap phan tich.docx`, `Bai tap on tap .docx` (trùng), `Sưu tầm cách làm các bài tập định giá….docx`, `Tóm tắt công thức hay thi.docx` | 54 | 2 |
| `thi sat hach 2007/`: `On tap Phan tich dau tu chung khoan.ppt/.pdf`, `bai_tap_phan_tich_CK1/2.pdf` (scan), `BAI TAP & KEY (9 - 2007).xls`, `CHUYEN DE 2 - VI DU.xls`, `BAI TAP DM 6.xls`, `Chi so gia chung khoan.doc`, `CTYCP VIET HUNG….doc` | 70 | 25 |

- Không dùng: `thi sat hach 2007/` sách/ebook nước ngoài (Graham, Murphy…), giáo trình/slide 2007 chỉ lặp lý thuyết đã có, `BAi tap on tap.pdf` (trùng slide ôn tập), `800CAUHOITTCK.pdf` (bản không đáp án của `800 cau…doc`); `Bảng công thức…` ở `Tài liệu all môn…` trùng file đã dùng.
- Câu MA cắt đường giá/VN-Index thống nhất theo câu chữ: **MA cắt từ dưới lên** (MA vượt lên trên đường giá) ⇒ Bán; **từ trên xuống** ⇒ Lên/Mua. Các file đánh lệch nhau (800 câu đánh ngược) — ghi trong `explain`. Câu "RSI cắt đường 0", "tỷ lệ cổ tức tăng ⇒ giá cùng chiều" (không điều kiện) bỏ vì mơ hồ; giữ bản có điều kiện ROE > r.
- Đáp án file sửa theo lý thuyết (ghi `explain`): tương quan 0 < ρ < 1 vẫn giảm rủi ro danh mục; quỹ sợ lãi suất tăng phải **bán** HĐTL lãi suất; WMA dồn trọng số cho giá gần nhất; giá TP bán lại > thường > mua lại; P3 = 67,29 (file chọn P2 = 62,88); β có thể âm; phương sai cũng là thước đo rủi ro; trả trước 10% ≡ trả sau 11,1%; biên độ giá HĐTL do Sở giao dịch quy định (Đúng).
- Lời giải tài liệu 2007/BT sai số (đáp án theo số tính lại): ROE 5 chỉ tiêu key xls lấy "thu nhập hoạt động" làm EBIT (đúng 11,95% / 13,64%); σ DPC 10,65% (file 3,32%); σ VN-Index 3,69%; Cov/ρ bài A–B (+63,36; ρ ≈ 0,95); số TP miễn nhiễm 70 A / 51 B (file 754/505); D_B ≈ 2,70 (slide 2,20); giá CP 48 USD (file 64,5).
- Câu SML–CML "giống nhau ở chỗ": giữ "Cả I, II và III" theo `Câu hỏi lý thuyết ôn thi.doc`; bản 800 câu đánh "I và III", DEPHANTICH đánh "đều không đúng".
- User đã chốt 2026-12-08: quy ước MA, ρ > 0, SML–CML, biên độ HĐTL do Sở quy định, thay phương án nhiễu bộ BCTC 2025.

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
