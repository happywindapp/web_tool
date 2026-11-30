# Máy tính bài tập chứng khoán — `tools/securities-exam-calculator.html`

## Mục đích

Giải các dạng bài **tính toán** trong 4 đề ôn thi `study/` (CBTTCK, PL-CK-TTCK, MG-DT-CK, PT-DT-CK) và tài liệu khoá học trong `Documents/`, kèm **lời giải từng bước** (công thức → thế số → kết quả). Offline, chỉ gọi GoatCounter (ADR #17).

Nguồn luật/công thức: `plans/reports/researcher-261130-1511-ptdtck-calculation-types.md` (PTĐTCK) và `plans/reports/researcher-261130-1511-trading-calculation-types.md` (giao dịch, ký quỹ, sơ cấp).

## Contract

- `?demo=<key>`: `ato-hose`, `atc-tie`, `continuous-mp`, `continuous-lo`, `ceiling-floor`, `ex-rights`, `margin-call`, `bond-ytm-semi`, `bond-duration`, `gordon-two-stage`, `portfolio-risk`, `rsi`, `gordon-error` (lỗi r ≤ g), `bad-number` (ô không phải số), `bad-book` (sai bước giá / ngoài biên độ / lô lẻ / ATO trong khớp liên tục).
- Link `🔗 Chia sẻ link`: `#pako:` (ADR #9). Payload dạng bài công thức `{ tab, calc, v: { <field>: number | number[] | string } }` (phần trăm lưu dạng phân số, 0,08 = 8%); tab Khớp lệnh `{ tab: "match", book: { mode: "call"|"cont", exch, unit: 1000|1, ref, last, minImb, rows: [{ t, name, side: "B"|"S", type, price, qty }] } }`. Đọc thêm `?data=pako:…`. Payload chỉ gán vào field đã biết, kiểm kiểu; link hỏng thì báo lỗi, giữ bài đang làm.
- Ô số đọc theo ngôn ngữ UI: VI `10,3` / `1.000` (nghìn), EN `10.3` / `1,000`; dưới ô hiện “đọc là …” khi cách đọc khác chữ gõ. Danh sách số cách nhau bằng dấu cách / xuống dòng / `;`. Ngày `dd/mm/yyyy`.

## Luật nghiệp vụ chính

- **Khớp định kỳ (ATO/ATC)** — `Book.callAuction`: KL khớp tại P = min(mua cộng dồn giá ≥ P + ATO/ATC mua, bán cộng dồn giá ≤ P + ATO/ATC bán). Chọn giá: (1) KL khớp lớn nhất → (2) trùng/gần giá khớp gần nhất, chưa có thì giá tham chiếu → (3) giá cao hơn. Tuỳ chọn “Xét KL dư nhỏ nhất” chèn trước bước (2) (quy chế HNX cũ, giáo trình không có). Phân bổ: ATO/ATC → giá tốt hơn → thời gian.
- **Khớp liên tục** — `Book.continuous`: giá khớp = giá lệnh nằm sẵn trên sổ. MP (HOSE) phần dư → LO tại giá khớp cuối ± 1 bước giá (chặn ở trần/sàn), không có đối ứng ⇒ huỷ; MTL phần dư → LO tại giá khớp cuối; MOK không đủ ⇒ huỷ cả lệnh; MAK huỷ phần dư; ATO/ATC nhập trong khớp liên tục ⇒ bị từ chối. MTL/MOK/MAK lấy theo quy chế HNX (giáo trình không có).
- **Giá** — `PriceRule`: biên độ HOSE/HNX/UPCoM 7/10/15% (ngày đầu 20/30/40%); bước giá HOSE 10/50/100đ theo vùng < 10.000 / < 50.000 / ≥ 50.000, HNX/UPCoM 100đ; trần làm tròn xuống, sàn làm tròn lên (về phía tham chiếu). Bảng này lấy từ quy chế Sở, đối chiếu lại khi quy chế đổi (KRX).
- **GDKHQ**: P_adj = (P − cổ tức tiền + P_R × r) / (1 + s + r); giá trị quyền = P_adj − P_R (theo CP mới) và × r (theo CP cũ).
- **Ký quỹ**: tỷ lệ = tài sản thực có / giá trị CK; nộp thêm = m_duy trì × V − thực có; giá call = nợ / [Q × (1 − m_duy trì)]; sức mua = (thực có − V × m_ban đầu) / m_ban đầu.
- **Trái phiếu** trả m lần/năm: r = y/m, n = năm × m; YTM năm = r × m (BEY); D năm = D kỳ / m; MD = D / (1 + y/m); độ lồi theo năm², ΔP/P ≈ −MD·Δy + ½·K·Δy².
- Mỗi dạng bài là 1 spec `Calc.add({ id, tab, title, kw, fields, solve, expect, src })`; số mặc định = ví dụ trong đề/tài liệu, `expect` = đáp án tài liệu (test kiểm lại).

## Module

`js/core/number-input-parse-and-format.js` (`Num`) · `js/core/calculator-registry-and-steps.js` (`Calc`, `R/RP/RT`) · `js/model/*` (`Fin`, `Bond`, `PriceRule`, `Book`) · `js/calcs/*` (spec theo nhóm, 8 tab) · `js/samples/demo-exercises.js` (`Demos`) · `js/ui/calculator-form-and-solution-view.js` (`CalcView`) · `js/ui/order-book-editor-view.js` (`BookView`) · `js/ui/order-book-solution-view.js` (`BookSolve`) · `js/ui/exam-calculator-app.js` (`App`).

Test: `calculator-specs-match-textbook-answers.test.js` (mọi spec, cả VI/EN), `order-matching-and-price-rules.test.js`, `i18n-dictionary-coverage.test.js`.

## Điện thoại

2 pane **Đề bài | Lời giải** trong carousel; nút `▶ Giải` và nạp mẫu/link chuyển sang pane Lời giải. Bảng sổ lệnh cuộn ngang. Không có thao tác chỉ dành cho chuột.

## Giới hạn

- Không tự làm tròn giá điều chỉnh GDKHQ theo bước giá (đề có thể yêu cầu, giáo trình không nêu quy tắc).
- Sổ lệnh tối đa 200 dòng khi nạp từ link. Lệnh sai bước giá, ngoài biên độ hoặc lô lẻ (không phải bội 100) bị báo và loại khỏi khớp.
