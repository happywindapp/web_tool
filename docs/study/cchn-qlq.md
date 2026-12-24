# CCHN-QLQ — Thi thử "Chứng chỉ hành nghề Quản lý quỹ"

File: [`study/CCHN-QLQ.html`](../../study/CCHN-QLQ.html) · sơ đồ ôn tập: [`study/CCHN-QLQ-flowchart.html`](../../study/CCHN-QLQ-flowchart.html) (nút `Study Flowchart` cạnh `Ôn Bài Tập`) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

Đề chia **2 phần thi** như kỳ sát hạch CCHN quản lý quỹ (user chốt 2026-12-08): màn `#start` có 2 nút **Phần Luật** (50 câu, 60 phút, chỉ lấy câu thuộc chủ đề `Luật – …`) và **Phần Chuyên môn** (50 câu, 90 phút, các chủ đề còn lại). Cấu hình `PARTS = { law: {count: 50, minutes: 60}, pro: {count: 50, minutes: 90} }` thay cho `COUNT`/`MINUTES`; `PASS = 5` (như CBTTCK) · `KEY = "study.cchn-qlq.exam"` · `HKEY = "study.cchn-qlq.history"`. Bài dở lưu `part`; lịch sử có cột **Phần thi**; ô lọc chủ đề ở màn Ôn tập chia `optgroup` theo phần. Tên môn user gõ không dấu ("Chung chi hanh nghe…") ⇒ dùng tên có dấu ở title, h1, phụ đề, `.print-only`, card.

## Nguồn (`Documents/Chung chi hanh nghe Quản lý quỹ/`)

File đề / câu hỏi ôn tập / bài tập ⇒ lấy hết câu, không lọc phạm vi. File lý thuyết (slide 8 buổi ôn của cô Phương, ghi chú luật, tổng hợp công thức) ⇒ soạn thêm câu cho phần chưa có câu hỏi, tập trung TTCK Việt Nam. Text trích bằng script scratchpad (đánh dấu in đậm / tô sáng / gạch chân / màu chữ); file scan, ảnh chụp đề đọc bằng ảnh trang.

| Nguồn | Mã `src` | Câu từ file | Tự soạn |
| --- | --- | --- | --- |
| `Thi sát hạch QLQ 06.2023/CHAU.MTM 10.2024/ON THI SAT HACH QLQ.docx` + 4 bản khác của bộ 172 câu Luật (`REVIEW CCHN 2024.xlsx`, `File xịn nè.docx`, `TÀI LIEU ON THI CCHN.pdf`, `Tai lieu on thi chứng chỉ - Duy vũ.pdf`) | CHLT (L172) | 173 | — |
| `QLQ 2026/Tổng hợp Phương Tài Chính PDF.pdf` | PT05 | 153 | 92 |
| `QLQ 2026/Tài liệu ôn tập QLQ/REVIEW CCHN 2024.xlsx` (sheet ngoài bộ 172 câu) | RV24 | 159 | 25 |
| `QLQ 2026/Luat QLQ EL.docx` (57 ảnh E-learning) | LEL | 87 | — |
| `QLQ 2026/sat hanh 04.2026/coi ky de thi nay.pdf` (scan, lời giải tay) | CK26 | 83 | 8 |
| `…/CHAU.MTM 10.2024/ON THI SAT HACH QLQ-BÀI TẬP.docx` + ảnh `Quản lý quỹ 09_2022` | CHBT, J22 | 84 | 6 |
| `thi sat hach 2007/06. HOC TAP/Dap an de thi CK -QLQ ngay 25-12-2007.pdf` | DA07 | 79 | — |
| `…/QLQ LỚN/241121 De thi luat Moi Gioi - QLQ - 11.20204 - Rút gọn.docx` | ML24 | 45 | 30 |
| `QLQ 2026/2022 QLQ sat hach/Thi Luật Sát hạch QLQ _ Đề thi 2022.docx` | L22 | 72 | — |
| `QLQ 2026/tổng hợp các dạng bài tập QLQ2025.pdf` | DB25 | 54 | 16 |
| `thi sat hach 2007/…/SRTC - De thi 01/02/03.pdf` (font TCVN3) | S01–S03 | 114 | — |
| `…/Sát hạch QLQ T4.2026 HCM - Luật/` (Tổng hợp đề Luật T07-2025 `.xlsx`, Đề thi Luật T7-2025, Review Luật 9.10.2025) | LX7, LT7, LDB | 67 | 8 |
| `QLQ 2026/sat hanh 04.2026/` (bảo lãnh – công thức tài trợ vốn / chính sách cổ tức, Ôn sát hạch Luật, Tổng hợp đề T04.2026) | BLT, BLC, LM26, TH26 | 110 | 4 |
| `QLQ 2026/ĐỂ THI SAT HẠCH CHUYÊN MÔN THANG 11.2024.docx` + `Chuyên Môn GPHN QLQ/241121 De thi chuyên môn… .docx` | SH24, CM01 | 54 | 14 |
| `QLQ 2026/Tài liệu ôn tập QLQ/` (AMEI tự luật, NOTE MÔN LUẬT, Buổi 1–4 ôn CC QLQ) | AM, NML, B1–B4 | 55 | 84 |
| `QLQ 2026/8 buoi on thi -phuong/` (slide buổi 1–4.2, QLQ 2025, Ôn tập Chuyên môn, Lộ trình ôn tập) | PH1–PH4, PH42, PHQ, PHC, PHL | 54 | 118 |
| `QLQ 2026/QLQ1.pdf` + `TÀI LIEU ON THI CCHN.pdf` (phần Chuyên môn) | Q1, TL | 41 | — |
| `QLQ 2026/` review đề sau thi (PTTC 250731, 251010, 251118; QLQ 251010, 251118) | PT01–PT04, R01, R02 | 72 | — |
| `Tài liệu all môn…/QLQ LỚN/` (Review đề QLQ 21.04.2026, Review sát hạch T4.2026 `.xlsx`, Review PTTC & QLQ T04.2026, Review PTTC đợt 1.2026, De thi chuyen mon QLQ.pdf) | RQ26, RX26, PR26, RP26, DCM | 69 | 1 |
| `Chuyên Môn GPHN QLQ/Đáp án câu hỏi ôn tập lớp QLQ gửi lớp 2025.docx` | CM02 | 30 | — |
| `QLQ 2026/40 câu hỏi trắc nghiệm Pháp luật về giao dịch chứng khoán.docx` | L40 | 25 | — |
| `QLQ 2026/ĐỀ THI CCHN QLQ T10.25.docx`, `Thi sát hạch QLQ 06.2023/đề thi.docx`, ảnh đề 2023 | T1025, DT23, J23 | 36 | — |
| `QLQ 2026/Thi CCHN QLQ chuyen mon (1).pdf`, `Cau hoi sat hach QLQ.docx`, `Ontap_lt-bt.pptx`, `Đề thi Phân tích BCTC (chị Na).png`, `On thi sat hach Bai tap va loi giai PTTC-QLQ.pdf` | TC1, CH01, OT, PNA, BT01 | 38 | 13 |
| `QLQ 2026/cong thuc tcdn.pdf` (công thức) | TCDN | — | 5 |

Tổng **2162 câu** (1750 từ file đề, 412 tự soạn), 18 chủ đề (8 chủ đề Luật = 998 câu cho Phần Luật, 10 chủ đề chuyên môn = 1164 câu), 211 câu `fixed`, 660 câu tính toán. 4049 câu thô ⇒ bỏ 1887 câu trùng giữa các file (Jaccard câu hỏi/phương án + chuẩn hoá đáp án số, bỏ số 0 đầu "05 lần" = "5 lần" + tập số trong đề; ưu tiên đề thi/bộ câu hỏi có đáp án in sẵn > review đề > slide/ghi chú > tự soạn; bản đã sửa đáp án thắng bản gốc chưa sửa; bộ L172 thắng các bản chép lại).

File không ra câu riêng (lọc trùng mức file): `Vở viết tay QLQ.pdf`, `Ôn QLQ con.pdf`, `Tập ôn lý thuyết và đề độc lạ QLQ.pdf`, `Công thức chép tay QLQ.pdf` = trang của PT05; Buổi 5–6 = Buổi 4; `QLQ (1).docx` = CHBT; `Thi CCHN QLQ chuyen mon.docx` = ảnh chụp TC1; `Thi hanh nghe 25-11-2007.pdf` = DA07 (giữ 1 câu TH07#III.3); `Công thức bài tập quỹ`, `Cấu trúc đề thi GPHN QLQ`, `Key công thức`, `key Luật` = bảng công thức/cấu trúc đề; Buổi 7 = link Drive/YouTube.

### Bộ 172 câu Luật (L172)

5 bản (CHLT, RV24, FX, TL, DV) lệch đáp án ở nhiều câu ⇒ 1 agent đối chiếu từng câu với cả 5 bản + toàn văn Luật CK 2019, NĐ 155/2020, NĐ 156/2020, NĐ 128/2021, TT 91/2020, TT 99/2020, TT 118/2020, Luật DN 2020, ra 1 bộ duy nhất. Phiếu TL của nhóm G16 chép theo RV24; ảnh scan TL gạch chân trùng CHLT/FX/DV ở các câu tranh chấp.

## Đáp án tài liệu đã sửa (`explain` ghi "File chọn …, nhưng …")

- **L172** (khác ít nhất 1 bản file): #19 (mốc 01 năm), #27, #48, #57 (II, III — Luật CK Đ78.2), #70, #101 (I–IV, NĐ 156 Đ47.2), #109 ("Cả B và D"), #110 ("I và IV", NĐ 155 Đ23.2), #111 (I, III, IV), #124 (LDN Đ198.4), #126 (thêm "Cả A, B và C", LDN Đ135.2), #131 (49%, file "Trên 49%"), #139, #143 (120 ngày), #147 (quỹ ETF), #151 (thứ 6, TT 91 Đ12.2), #154, #157, #164, #165 (80%, TT 98/2020); sửa lời dẫn giữ đáp án #32, #61, #158; #49 phương án đúng sửa "từ 50% trở lên" ⇒ "trên 50%" theo nguyên văn NĐ 155/2020.
- **Câu file khác** (117 câu `changed`): DA07 #13, #36, #37, #43, #58, #60, #II-14; CHLT #PTTC-2; LT7 #6; CH01 #2.14, #2.18, #3.18; RV24 #SB-R64, #SB-R133, #SB-R161, #SB-R162, #TH-R120, #IMG-image14, #IMG-image17; LM26 #4, #25, #29, #46; CK26 #p1-02, #p13-36, #p15-41, #p18-50, #p30-73; T1025 #24; NML #4; R02 #cb7; PH1 #s6; ML24 #46, #image170; S02 #8, #12, #tr6-Câu4; S03 #1, #7, #tr5-Câu6, #tr5-Câu7, #tr9-Câu16, #tr11-Câu41; CM01 #02, #04, #71, #90; SH24 #29, #199; Q1 #p4-15 (CAPM 17,4% > 12% ⇒ bán khống), #p8-26, #p18-4, #p20-17, #p21-18, #p22-26, #p23-29, #p24-33, #p24-34, #p25-38, #p25-40, #p25-41, #p25-42, #p26-46, #p27-49; L22 #23, #36, #VD6, #img3b; AM #67; PH3 #s7, #s44; TC1 #p5-26; DCM #on10, #on11, #on15; CHBT #BT42; PT05 #p057, #p059, #p060, #p064, #p065, #p068, #p082, #p083, #p084, #p088, #p090, #p093, #p111, #p113; RQ26 #1, #3; CM02 #44; J23-05 #11; DB25 #p4-4, #p9-13, #p11-19b; B4 #Bai1, #Bai2b; TL #p25-39; B3 #21; PT03 #16.
- **Câu cần review với luật mới** (user chốt 2026-12-08: giữ đáp án hiện tại, cuối `explain` thêm "⚠ Đáp án cần review thêm với luật mới: …" kèm lý do; tìm ở màn Ôn tập bằng từ khoá `can review`): 7 câu L172 chưa chắc — #143 (gộp vào LT7#6, 120 hay 90 ngày), #27 (TT 119/2020), #164, #129 (LDN Đ117.2.c), #12, #165 (TT 98/2020), #158 (thêm "NGOẠI TRỪ"); 14 câu hạn mức đầu tư CTCK theo TT 121/2020 Điều 28 (20/15/10/5%, 15%/70%/20% VCSH, trái phiếu DN 70%: PT05#p4, RV24#TomTat-R1, LDB#7 ×5, AM#24 ×2, L22#L82, PT02#9, ML24#24, CHLT#11, CHLT#12) chưa đối chiếu văn bản hợp nhất sau TT 68/2024, TT 08/2026 — dòng giải của `law-ctck-invest-limits` trên máy tính cũng có cảnh báo này; cặp LEL#4-1 ("III và IV", E-learning) / DA07#II-20 ("Chỉ IV", đề 2007) cùng tình huống bảo lãnh, mỗi câu ghi đáp án của câu kia.
- Bản dịch sai đề Bodie PT05#p14 ("mức sinh lời của một cổ phiếu 15%", file chọn mua) bỏ, giữ Q1#p4-15 đã làm rõ đề.
- Câu dựa văn bản hết hiệu lực ⇒ cuối câu thêm "(theo quy định tại thời điểm ra đề)", `explain` nêu quy định hiện hành khi chắc.
- **Đồng bộ NĐ 306/2025** (sửa NĐ 156/2020, hiệu lực 09/01/2026; user chốt 2026-12-08, khớp PL-CK-TTCK và CCHN-PTTC), chỉ số `BANK`: #886, #899 cho mượn tài khoản dẫn đến thao túng ⇒ đình chỉ giao dịch 18–24 tháng (cũ 6–12); #878, #893, #900 mượn/cho mượn CCHN ⇒ 200–300 triệu (mức tổ chức, cũ 100–150) + tước CCHN 01–03 tháng; #896 đổi ví dụ sang điểm b khoản 6 (điểm a không còn tước CCHN). Câu tổ hợp I–V chép từ file #911, #912, #917 giữ đáp án, thêm "(theo quy định tại thời điểm ra đề)" + mức mới trong `explain`.

Kiểm lại toàn bộ 660 câu tính bằng 3 agent độc lập (giải lại từ `q`, không dựa `explain`, tính bằng node/python): PHQ#C9 sửa phương án tự dựng 112,9% ⇒ 112,8% (2,57^0,8 − 1); PH2#s17 làm rõ "Lợi nhuận ròng **trước thuế**" như bản gốc CK26 (đáp án 1.550 trừ thuế đã nộp); CK26#p32-79 giữ 750 theo file ("học đáp án"), `explain` ghi dãy cộng trừ in trong file ra 1.550; LEL#4-1 giữ "III và IV" của hệ thống E-learning, `explain` ghi đề 2007 cùng tình huống (DA07#II-20) chọn "Chỉ IV" theo quy định cũ.

## Không ra câu / bỏ (lý thuyết nước ngoài, lỗi thời, thiếu dữ kiện)

- Slide PH4 s68–72 (FED, lạm phát Mỹ, khủng hoảng SVB), ví dụ pull-to-par trái phiếu USD, lịch sử mô hình DuPont ở Mỹ, ví dụ USD trong ghi chú quyền chọn (B3 — câu tự soạn đổi sang VND, phái sinh dùng VN30), thao tác bấm máy BA II/Casio.
- Câu file đề về TTCK nước ngoài vẫn giữ (vd S&P 500, Philip Morris, câu tính bằng USD) — quy tắc lấy hết câu file đề.
- Câu file không có đáp án/nội dung, đáp án chép từ ChatGPT/Google AI không kiểm được, câu cụt, mất ý, 2 đáp án đúng (vd RV24 SB 23 dòng, ML24 #1, #2, #10…, LX7 ~40 dòng chỉ có chủ đề, L40 #7, #10, #13–15… mốc KRX chưa xác minh, DV #109, #131, #158, CH01 4.15–4.20, PHQ đề nhớ chỉ có chủ đề).

## Bài tập chứng khoán

Môn `CCHN-QLQ` có trong bộ lọc môn của [`tools/securities-exam-calculator.html`](../tools/securities-exam-calculator.md): tab Khớp lệnh + 99 spec. 9 dạng mới: quy đổi σ/phương sai/Sharpe theo √T (`risk-time-scaling`, `?demo=sigma-annualize`), khoảng tin cậy μ ± zσ (`risk-normal-interval`), IR & hệ số an toàn Roy (`perf-ir-roy`), bảo hiểm danh mục bằng put chỉ số (`hedge-portfolio-put`), CPPI (`alloc-cppi`), hạn mức đầu tư CTCK (`law-ctck-invest-limits`, `?demo=ctck-invest-limits`), hạn mức bảo lãnh phát hành (`law-underwriting-limit`), EOQ/Baumol/Miller–Orr (`adv-eoq-baumol-miller`), chu kỳ tiền mặt & chi phí tín dụng thương mại (`adv-cash-cycle-trade-credit`); 90 dạng có sẵn gắn thêm `src`.
