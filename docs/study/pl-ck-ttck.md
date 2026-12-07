# PL-CK-TTCK — Thi thử "Pháp luật về chứng khoán và thị trường chứng khoán"

File: [`study/PL-CK-TTCK.html`](../../study/PL-CK-TTCK.html) · card trong [`study.html`](../../study.html) · playbook chung: [README.md](README.md).

## Cấu hình

`COUNT = 50` câu/đề · `MINUTES = 60` · `PASS = 5` (giữ quy ước của đề mẫu CBTTCK) ·
`KEY = "study.pl-ck-ttck.exam"` · `HKEY = "study.pl-ck-ttck.history"`.

## Nguồn (`Documents/Pháp luật về chứng khoán và thị trường chứng khoán/Phần Luật.docx`)

File `.docx` duy nhất (không có ảnh nhúng), trích text bằng `python-docx` theo thứ tự đoạn + bảng.

| Chủ đề (`topic`) | Phần trong tài liệu | Số câu |
|---|---|---|
| Khái niệm & hành vi bị cấm | Luật CK 2019 Chương I — định nghĩa, Điều 12 | 14 |
| Công bố thông tin | Luật CK + TT 96/2020 | 22 |
| Công ty đại chúng & chào mua công khai | CTĐC, chào mua công khai, cổ phiếu quỹ, hủy tư cách CTĐC | 16 |
| Chào bán chứng khoán | Chào bán ra công chúng / riêng lẻ, thời hạn chào bán | 24 |
| Trái phiếu, room ngoại, niêm yết | NĐ 155/2020 sửa đổi bởi NĐ 245/2025: trái phiếu, room ngoại, niêm yết vs UPCoM | 22 |
| Công ty chứng khoán | Chương III, TT 121/2020, TT 91/2020, Điều 88/89/91 | 23 |
| Chứng khoán phái sinh | NĐ 158/2020 (+ NĐ 306/2025) | 12 |
| Chứng chỉ hành nghề | Điều 97, 98 Luật CK | 11 |
| Sở GDCK & VSDC | Chương IV — Điều 42–67 | 16 |
| Xử phạt VPHC | NĐ 156/2020 (+ NĐ 128/2021, NĐ 306/2025) | 15 |
| Luật Doanh nghiệp | Luật DN 2020 — loại hình DN, CTCP, quản trị, công ty mẹ-con | 25 |

Tổng 200 câu, 1 câu `fixed`. Câu tính toán (trần nợ 5 lần VCSH, 1 lần VCSH/đợt, hạn BCTC năm) đã tự tính lại.

## Điểm tài liệu không dùng (mâu thuẫn/không chắc)

- Thẩm quyền CTĐC mua lại cổ phiếu quỹ: tài liệu ghi "bắt buộc ĐHĐCĐ" nhưng phần Luật DN cùng tài liệu ghi HĐQT được quyết ≤ 10%/12 tháng ⇒ không ra câu thẩm quyền, chỉ hỏi đối tượng bị cấm mua lại.
- Thẩm quyền phạt của Chánh Thanh tra UBCKNN, room cá nhân nước ngoài tại CTCK "dưới 49%", giá chào bán dưới mệnh giá "trung bình 60 phiên", mốc 220% vốn khả dụng (NĐ 306 đã bãi bỏ) ⇒ không ra câu.

## Bổ sung 2026-12-07 (`…/New/`)

Cùng nội dung ở nhiều file (`New/` và `New/Luật/`) chỉ tính 1 lần. `New/Luật/Bao đậu luật.docx` là ảnh chụp cùng cuốn sách với `Luật có đáp án (1).pdf` (+ trang "Đề cương bài tập quản lý quỹ"). `Cau hoi on tap_Luat 2.docx` trùng `Đề tham khảo Pháp luật 01.pdf`; `De thi luat Moi Gioi 11.20204 moi.docx` nằm trọn trong bản `241121 …`. `Review CCHN 29.7.2025.docx` rỗng (0 byte), `Mindmap Luật dễ nhớ.docx` chỉ có link.

| Nguồn | Số câu mới |
|---|---|
| `New/Luật/Bao đậu luật.docx` (ảnh sách, đáp án gạch chân) + `Luật có đáp án (1).pdf` | 224 + 3 |
| `LUẬT T03.2026.docx` (= `LUẬT 2026.docx`) | 140 |
| `New/Luật/241121 De thi luat Moi Gioi - QLQ - 11.20204.docx` | 129 |
| `Luat_dethi.doc` | 62 |
| `Luật bộ đề mới … T.10 - 2025….docx` | 45 |
| `Luật - Đề Thi Mới Cập Nhật.pdf` | 41 |
| `New/Luật/251009 Review đề sau thi CCHN MG.docx` · `251119 REVIEW ĐỀ THI CCHN MG - HÀ NỘI…docx` (chỉ ghi câu + đáp án, phương án nhiễu tự soạn) | 33 · 16 |
| `Đề tham khảo Pháp luật 02` · `03` · `04` · `05` (`01`, `06` trùng hết) | 9 · 11 · 19 · 23 |
| `ĐỀ+ ĐÁP ÁN THI LUẬT ANH HẢI.docx` | 22 |
| `New/Luật/Cau hoi on tap_Luat 2.docx` | 21 |
| `Luật lượm lặt.docx` · `New/Luật/CCMG_Luật_đợt 1_2025.docx` | 13 · 10 |
| `LUẬT 2024.docx` · `New/Luật/250729 Đề thi Luật T7 - 2025.docx` (`251204 Luật sát đề thi thật.pdf`, `Luật CC Con 1-04-2025.docx` trùng hết) | 4 · 4 |
| Tự soạn từ `Luat 2022 (PDF)/` cho ý chưa có câu: 1 Khái quát · 2 QLNN & thanh tra · 3 Hệ thống PL · 4 TT 96 CBTT · 5 CTĐC · 6 Giao dịch · 7 Chào bán · 8 Lưu ký · 9 XLVPHC · 10 NĐ 156 · 11 TT 121 · 12 TT 99 | 10 · 1 · 4 · 21 · 24 · 19 · 5 · 17 · 7 · 15 · 49 · 57 |

Tổng **1258 câu** (200 cũ + 1058 mới: 829 từ file đề/ôn tập, 229 tự soạn), 222 câu `fixed`, thêm chủ đề "Giao dịch chứng khoán", "Đăng ký, lưu ký, bù trừ & thanh toán", "Quỹ đầu tư & công ty quản lý quỹ", "Kiến thức nghiệp vụ (ngoài luật)" (câu nghiệp vụ trong file đề vẫn giữ). Lọc trùng ≈ 120 câu với bộ cũ và ≈ 460 câu giữa các file (Jaccard câu hỏi + phương án, đáp án số chuẩn hoá). 182 câu đề cũ ghi "(theo quy định tại thời điểm ra đề)" (Luật CK 2006/2010, NĐ 58/2012, TT 155/2015, khung phạt trước NĐ 306/2025…). 191 câu dựng từ ghi chú "câu + đáp án" (phương án nhiễu tự soạn), 35 câu file không có đáp án phải tự giải. Bộ cũ không có câu về TTCK nước ngoài ⇒ không xóa câu nào; phần lý thuyết nước ngoài bỏ qua: mô hình UBCK các nước (Trung Quốc, Ba Lan, Bungaria), mục tiêu kiểu IOSCO, niêm yết/chào bán ở nước ngoài, ủy quyền/lưu ký tài sản quỹ ở nước ngoài.

Khung pháp lý dùng để đối chiếu (đã kiểm toàn văn 2026-12-07): Luật CK 2019 Điều 11, 35, 36, 77; NĐ 155/2020 Điều 151; NĐ 156/2020 + NĐ 128/2021 + NĐ 306/2025 (hiệu lực 09/01/2026, sửa cả NĐ 156 và NĐ 158; toàn văn ở hethongphapluat.com); NĐ 158/2020; TT 91/2020; TT 96/2020; TT 98, 99/2020; Luật XLVPHC (VBHN 90/VBHN-VPQH 2026, thời hiệu chứng khoán vẫn 02 năm).

## Chỗ đã lệch khỏi tài liệu gốc (có ghi trong `explain`)

- **Câu cũ đã sửa (2026-12-07):** #40 chào mua công khai (đáp án cũ "từ 80%" ⇒ mốc 35/45/55/65/75%, Điều 35 k1); #28 mốc vay 30% VCSH là của TT 155/2015 ⇒ ghi "thời điểm ra đề". **Khung phạt tự soạn chấm theo NĐ 156 sửa đổi bởi NĐ 128 và NĐ 306** (câu ghi rõ căn cứ, explain nêu mức trước 09/01/2026): #166 thao túng không có khoản thu trái pháp luật (2–3 tỷ của NĐ 108/2013 ⇒ phạt tối đa 3 tỷ); #168 cho mượn tài khoản dẫn đến thao túng (đình chỉ 06–12 ⇒ 18–24 tháng); #169 dùng tiền, CK của khách khi chưa được ủy quyền (150–250tr ⇒ 400–500tr, không còn tước CCHN); #170 cho mượn CCHN (100–150 ⇒ 200–300tr, tước 01–03 tháng); #171 thay câu "mở tài khoản tại CTCK khác" (không có điều khoản tương ứng) bằng kiêm nhiệm sai quy định (Điều 32 k1c, 70–100tr); #174 biện pháp khắc phục CBTT sai lệch chỉ còn "buộc cải chính"; #160 sửa ngoại lệ nguyên tắc cá nhân = 1/2; #131, #173 sửa căn cứ điều khoản. Đã kiểm, giữ nguyên: #161–#165, #167, #172 và 15 câu soạn từ bài giảng NĐ 156.
- **Đáp án file đã sửa** (≈ 35): sách ảnh `E21` câu 57, 68, 77–78, 80, 131 (room cá nhân nước ngoài CTCK tối đa 49%), 147 (thưởng hoạt động: quỹ mở/ETF, TT 99 Điều 11 k9), 158; `LUẬT T03.2026` 19, 22, B-27, B-29 (TGĐ Sở GDCK do Bộ trưởng BTC bổ nhiệm), D-20; `Đề thi Mới Cập Nhật` 11, 27, 47; `241121 …` ảnh 040 (ETF 80% mức sai lệch tối đa), 048 (chỉ số khi C niêm yết mới: 113% chứ không phải 135%), 050, 103, 104, 106, 164; `Cau hoi on tap_Luat 2` 29, 32, 38, 41, 43; `Đề tham khảo 05` 21.
- Mâu thuẫn giữa các file, giữ 1 đáp án: IPO "Cả hai" (huy động vốn + cổ đông bán vốn, NĐ 155); cổ phiếu quỹ được bán ngay (Luật CK Điều 36 k7) — giữ "I, III, IV" của `Luật có đáp án (1).pdf`, ảnh sách gạch "III và IV".
- Câu từ file đề về VKD 220% khi kinh doanh phái sinh (NĐ 306/2025 đã bãi bỏ) và khung phạt Điều 32/34 đã đổi từ 09/01/2026 ⇒ ghi "(theo quy định tại thời điểm ra đề)" + mức mới trong `explain`.
- Chưa kiểm được ⇒ giữ đáp án file: VKD 180%/220% khi cho vay ký quỹ/cho vay CK (`E21#7`, `#8`), TGĐ Sở GDCK con, các con số TT 136/2025, NĐ 245/2025, TT 68/2024 có thể đã đổi.
