# Máy tính bài tập chứng khoán — `tools/securities-exam-calculator.html`

## Mục đích

Giải các dạng bài **tính toán** trong 7 đề ôn thi `study/` (CBTTCK, PL-CK-TTCK, MG-DT-CK, PT-DT-CK, QLQ, PS, PT-BC-TC-DN) và tài liệu khoá học trong `Documents/`, kèm **lời giải từng bước** (công thức → thế số → kết quả). Offline, chỉ gọi GoatCounter (ADR #17).

Nguồn luật/công thức: `plans/reports/researcher-261130-1511-ptdtck-calculation-types.md` (PTĐTCK) và `plans/reports/researcher-261130-1511-trading-calculation-types.md` (giao dịch, ký quỹ, sơ cấp); môn QLQ: tài liệu `Documents/Quan ly quy/` (danh sách nguồn ở [`docs/study/qlq.md`](../study/qlq.md)); môn PS: `Documents/Phai sinh/` + bảng công thức phát khi thi (nguồn ở [`docs/study/ps.md`](../study/ps.md)); môn PT-BC-TC-DN: `Documents/Phân tích Báo Cáo Tài Chính Doanh Nghiệp/` (nguồn ở [`docs/study/pt-bc-tc-dn.md`](../study/pt-bc-tc-dn.md)).

## Contract

- `?demo=<key>`: `ato-hose`, `atc-tie`, `continuous-mp`, `continuous-lo`, `ceiling-floor`, `ex-rights`, `margin-call`, `bond-ytm-semi`, `bond-duration`, `gordon-two-stage`, `portfolio-risk`, `index-futures-hedge` (điều chỉnh beta bằng HĐTL chỉ số), `immunization` (phòng vệ lãi suất 2 trái phiếu), `var` (VaR tham số), `futures-mtm` (ký quỹ HĐTL theo giá thanh toán hằng ngày), `binomial-option` (định giá quyền chọn nhị thức), `reverse-liquidity` (tính ngược doanh thu, HTK, kỳ thu tiền từ hệ số thanh toán), `cfo-indirect` (lưu chuyển tiền HĐKD gián tiếp, mã 08/20), `chain-substitution` (thay thế liên hoàn), `rsi`, `gordon-error` (lỗi r ≤ g), `bad-number` (ô không phải số), `bad-book` (sai bước giá / ngoài biên độ / lô lẻ / ATO trong khớp liên tục).
- Link `🔗 Chia sẻ link`: `#pako:` (ADR #9). Payload dạng bài công thức `{ tab, calc, v: { <field>: number | number[] | string } }` (phần trăm lưu dạng phân số, 0,08 = 8%); tab Khớp lệnh `{ tab: "match", book: { mode: "call"|"cont", exch, unit: 1000|1, ref, last, minImb, rows: [{ t, name, side: "B"|"S", type, price, qty }] } }`. Đọc thêm `?data=pako:…`. Payload chỉ gán vào field đã biết, kiểm kiểu; link hỏng thì báo lỗi, giữ bài đang làm.
- **Lọc theo môn** (select `#subject` cạnh `▶ Giải`): mặc định **Tất cả môn**; chọn 1 môn thì chỉ hiện tab + dạng bài + kết quả tìm kiếm của môn đó, tab không còn dạng bài nào bị ẩn. Nhãn có số dạng bài; môn chưa có dạng bài nào bị disable (PL-CK-TTCK hiện 0). Lựa chọn lưu `localStorage` (`securities-exam-calculator.subject`), không đưa vào link chia sẻ; nạp link / `?demo=` tới dạng bài ngoài môn đang lọc ⇒ tự về **Tất cả môn**.
- Ô số đọc theo ngôn ngữ UI: VI `10,3` / `1.000` (nghìn), EN `10.3` / `1,000`; dưới ô hiện “đọc là …” khi cách đọc khác chữ gõ. Danh sách số cách nhau bằng dấu cách / xuống dòng / `;`. Ngày `dd/mm/yyyy`.

## Luật nghiệp vụ chính

- **Khớp định kỳ (ATO/ATC)** — `Book.callAuction`: KL khớp tại P = min(mua cộng dồn giá ≥ P + ATO/ATC mua, bán cộng dồn giá ≤ P + ATO/ATC bán). Chọn giá: (1) KL khớp lớn nhất → (2) trùng/gần giá khớp gần nhất, chưa có thì giá tham chiếu → (3) giá cao hơn. Tuỳ chọn “Xét KL dư nhỏ nhất” chèn trước bước (2) (quy chế HNX cũ, giáo trình không có). Phân bổ: ATO/ATC → giá tốt hơn → thời gian.
- **Khớp liên tục** — `Book.continuous`: giá khớp = giá lệnh nằm sẵn trên sổ. MP (HOSE) phần dư → LO tại giá khớp cuối ± 1 bước giá (chặn ở trần/sàn), không có đối ứng ⇒ huỷ; MTL phần dư → LO tại giá khớp cuối; MOK không đủ ⇒ huỷ cả lệnh; MAK huỷ phần dư; ATO/ATC nhập trong khớp liên tục ⇒ bị từ chối. MTL/MOK/MAK lấy theo quy chế HNX (giáo trình không có).
- **Giá** — `PriceRule`: biên độ HOSE/HNX/UPCoM 7/10/15% (ngày đầu 20/30/40%); bước giá HOSE 10/50/100đ theo vùng < 10.000 / < 50.000 / ≥ 50.000, HNX/UPCoM 100đ; trần làm tròn xuống, sàn làm tròn lên (về phía tham chiếu). Bảng này lấy từ quy chế Sở, đối chiếu lại khi quy chế đổi (KRX).
- **GDKHQ**: P_adj = (P − cổ tức tiền + P_R × r) / (1 + s + r); giá trị quyền = P_adj − P_R (theo CP mới) và × r (theo CP cũ).
- **Ký quỹ**: tỷ lệ = tài sản thực có / giá trị CK; nộp thêm = m_duy trì × V − thực có; giá call = nợ / [Q × (1 − m_duy trì)]; sức mua = (thực có − V × m_ban đầu) / m_ban đầu.
- **Trái phiếu** trả m lần/năm: r = y/m, n = năm × m; YTM năm = r × m (BEY); D năm = D kỳ / m; MD = D / (1 + y/m); độ lồi theo năm², ΔP/P ≈ −MD·Δy + ½·K·Δy².
- **Quản lý quỹ (QLQ)**: phòng ngừa HR = ρ·σΔS/σΔF, N = HR·Q/k; HĐTL chỉ số N = (β\* − β)·V/(F·k); HĐTL trái phiếu N = (D\* − DP)·P/(DCTD·F); giá HĐTL = S(1 + r·t) + lưu kho − thu nhập (lãi đơn như tài liệu); VaR = z·σ·V·√ngày; mô hình chỉ số đơn σᵢ² = βᵢ²σM² + σ²(eᵢ), Cov = βᵢβⱼσM²; U = E − ½·A·σ², y\* = (E − Rf)/(A·σ²); M² = Rf + (Rp − Rf)·σM/σp − Rm; TWR = Π(1 + rᵢ) − 1, Dietz = (V₁ − V₀ − ΣCF)/(V₀ + ½ΣCF); DGAP = DA − DL·L/A, ΔE = −DGAP·A·Δy/(1 + y). Phương sai/độ lệch chuẩn bài thầy Trí là **tổng thể** (chia n).
- **Phái sinh (PS)**: ký quỹ HĐTL theo giá thanh toán hằng ngày (số dư < duy trì ⇒ nộp về mức ban đầu); tỷ lệ sử dụng TSKQ = KQ yêu cầu / TSKQ, nộp thêm = KQ/tỷ lệ mục tiêu − TSKQ; thứ tự bù đắp TVBT mất khả năng thanh toán: ký quỹ → QBT của TV → QBT TV khác → quỹ dự phòng → vốn CCP; Vt = St − F/(1 + r)^(T−t); giá HĐTL gộp lãi f = (S0 + U − I)(1 + r − q)^T hoặc e^((r−q)T); tiền tệ f = S0(1 + rd)^T/(1 + rf)^T; trái phiếu f = [B0(1 + r)^T − FV(CI)]/CF; nhị thức 1–2 giai đoạn π = (e^(rΔt) − d)/(u − d); BSM (N(x) xấp xỉ Abramowitz–Stegun, cổ tức rời rạc trừ PV vào S0); cận dưới call S0 − PV(D) − PV(K) và ngang giá put–call; FRA FR = [(1 + rL·DL/B)/(1 + rS·DS/B) − 1]·B/(DL − DS), VF = (rtc − rFRA)·M·T/B ÷ (1 + rtc·T/B); cap/floor max(L − R, 0)·D/B·P; swap thanh toán ròng; chiến lược quyền chọn (covered call, protective put, bull/bear spread, straddle, strangle) tính lãi/lỗ tối đa và hoà vốn tại các điểm gãy.
- **Phân tích BCTC (PT-BC-TC-DN)**, tab "Phân tích BCTC": ô tổng tài sản / VCSH / HTK / phải thu nhận 1 số hoặc 2 số đầu kỳ, cuối kỳ (⇒ bình quân, theo bảng công thức đề thi 21/08/2024); năm 360 ngày (đổi được); vòng quay HTK = giá vốn / HTK, số ngày tồn kho = 360 × HTK / giá vốn (dạng tính ngược dùng doanh thu / HTK như bài tập); ROI = EBIT / tổng vốn bình quân; khả năng trả lãi = (LNST/(1 − t) + lãi vay) / lãi vay; tăng trưởng bền vững g = P × R × A × T (= ROE × R, không dùng dạng ROE·b/(1 − ROE·b)); CFO gián tiếp theo TT200 (cổ tức, lãi nhận loại khỏi HĐKD; trừ lãi vay đã trả, thuế đã nộp); EPS dùng số cổ phiếu bình quân, cổ phiếu thưởng tính từ đầu năm (VAS 30); LTTM = giá phí − % sở hữu × tài sản thuần hợp lý, phân bổ ≤ 10 năm, âm ⇒ ghi thu nhập; AFN = ΔTS − Δnợ chu kỳ − LN giữ lại năm dự báo; thay thế liên hoàn thay lần lượt theo thứ tự nhân tố nhập.
- Mỗi dạng bài là 1 spec `Calc.add({ id, tab, title, kw, fields, solve, expect, src })`; số mặc định = ví dụ trong đề/tài liệu, `expect` = đáp án tài liệu (test kiểm lại).
- **Môn học (`src`)**: mã đề `study/<MA_DE>.html`, 1 chuỗi hoặc mảng nếu dạng bài thuộc nhiều môn (vd `["CBTTCK", "MG-DT-CK"]`). Danh sách môn = `Calc.SUBJECTS` (`js/core/calculator-registry-and-steps.js`, nhãn = tên môn trên card `study.html`); tab không có spec (Khớp lệnh) khai báo môn ở `Calc.TAB_SRC`. Test chặn `src` lạ, mã môn không có file `study/` và file `study/*.html` chưa có trong `Calc.SUBJECTS` (thêm đề mới mà quên filter ⇒ test fail).

### Thêm môn mới (bắt buộc khi có đề `study/` mới)

1. Thêm `["<MA_DE>", "<tên môn>"]` vào `Calc.SUBJECTS` + chuỗi EN tên môn ở `js/i18n/en-calculator-shell-strings.js`.
2. Dạng bài mới của môn: `src: "<MA_DE>"`. Dạng bài đã có mà môn mới cũng thi ⇒ đổi `src` thành mảng thêm mã môn mới (không tạo spec trùng). Môn mới thi khớp lệnh ⇒ thêm mã vào `Calc.TAB_SRC.match`.
3. Build + `-Check` + test; mở tool chọn môn mới thấy đúng tab/dạng bài.

## Module

`js/core/number-input-parse-and-format.js` (`Num`) · `js/core/calculator-registry-and-steps.js` (`Calc`, `R/RP/RT`) · `js/model/*` (`Fin`, `Bond`, `PriceRule`, `Book`) · `js/calcs/*` (spec theo nhóm, 9 tab) · `js/samples/demo-exercises.js` (`Demos`) · `js/ui/calculator-form-and-solution-view.js` (`CalcView`) · `js/ui/order-book-editor-view.js` (`BookView`) · `js/ui/order-book-solution-view.js` (`BookSolve`) · `js/ui/exam-calculator-app.js` (`App`).

Test: `calculator-specs-match-textbook-answers.test.js` (mọi spec, cả VI/EN), `order-matching-and-price-rules.test.js`, `i18n-dictionary-coverage.test.js`.

## Điện thoại

2 pane **Đề bài | Lời giải** trong carousel; nút `▶ Giải` và nạp mẫu/link chuyển sang pane Lời giải. Bảng sổ lệnh cuộn ngang. Không có thao tác chỉ dành cho chuột.

## Giới hạn

- Không tự làm tròn giá điều chỉnh GDKHQ theo bước giá (đề có thể yêu cầu, giáo trình không nêu quy tắc).
- Sổ lệnh tối đa 200 dòng khi nạp từ link. Lệnh sai bước giá, ngoài biên độ hoặc lô lẻ (không phải bội 100) bị báo và loại khỏi khớp.
