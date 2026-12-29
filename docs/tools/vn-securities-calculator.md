# Máy tính chứng khoán chuyên nghiệp — `tools/vn-securities-calculator.html`

> **Trạng thái:** Hoàn thiện — Phase 01–11 xong (`2026-12-28`), file build `tools/vn-securities-calculator.html` (ADR #35, #46).
> **Ngày cập nhật luật:** `2026-12-23`.
> **Nguyên tắc:** Mọi công thức, tỷ lệ, mốc ngày trong tài liệu này đều trích nguồn văn bản pháp luật, quy chế Sở/VSDC hoặc chuẩn tính toán độc lập. Các điểm chưa truy cập được toàn văn bản gốc (hoặc có thể thay đổi theo thông báo định kỳ) được gắn nhãn **`[CẦN VERIFY]`** kèm URL ở Mục 5.

---

## 1. Người dùng, mục đích & phạm vi

- **Người dùng chính (đã chốt 2026-12-23):** Nhân viên nghiệp vụ chứng khoán và dev nội bộ (UI nhiều thông tin, bám sát quy ước Sở Giao dịch Chứng khoán, VSDC và hàm chuẩn Excel).
- **Khác biệt với Bài tập chứng khoán (`tools/securities-exam-calculator.html`):** Bài tập chứng khoán giải bài thi theo mô hình kỳ đều (`n` kỳ, lãi suất `r%`). Tool này nhận **ngày lịch thực tế** (ngày giao dịch, ngày thanh toán T+n, ngày phát hành/đáo hạn, lịch nghỉ sàn 2025–2027), **quy ước đếm ngày (Day Count Convention)** và **tham số thực tế của Công ty chứng khoán (CTCK)** (biểu phí, tỷ lệ ký quỹ, ngưỡng xử lý).
- **Chạy 100% offline** (CSP `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src https://quan111.goatcounter.com` theo ADR #17; không gọi API giá thị trường).
- **Link chéo 1 chiều (chỉ `#pako:`, không gọi mạng):**
  - Từ `tools/securities-exam-calculator.html` (`ProHandoff`): dạng bài trái phiếu, HĐTL, chứng quyền, BSM, repo có nút `↗ Mở bản nghiệp vụ` mang số liệu hiện tại sang đúng tab & phép tính đích.
  - Từ `tools/vn-stock-price-board.html` (`ProCalcLink`): pane chi tiết mã có nút `🧮 Tính phí/lãi lỗ` mang mã CK + giá (quy đồng cho CP/ETF/CW, giữ điểm cho HĐTL) + sàn sang `eq-trade-fee` / `dv-cw-metrics` / `dv-futures-mtm`.
  - Từ `tools/fin-message-workbench.html` (`FinBondCalcLink`) và `tools/fix-message-parser.html` (`FixBondCalcLink`): điện trái phiếu (`MT518`/`MT540–MT547`, FIX `35=8/s/t/AE/D/G`) có nút `🧮 Đối chiếu thanh toán` đẩy chiều, SL, giá, ngày GD/thanh toán sang `bond-settlement`.
- **Tổng quy mô (2026-12-28):** **4 tab · 33 phép tính · 36 mẫu `?demo=` (31 hợp lệ + 5 lỗi)** + tiện ích dùng chung (đa gói biểu phí CTCK, hồ sơ trái phiếu `BondBook`, thanh chế độ pane Kết quả gồm `🎯 Giải ngược` · `📈 Độ nhạy` · `▦ Hàng loạt`, ghim & so sánh A vs B, lưu kịch bản cá nhân + nháp tự động `localStorage` + JSON, tra cứu nhanh `📅 Lịch T+n` kèm tra ngược T+1/T+2/T+3 và xuất lịch đáo hạn HĐTL `.ics`, `📑 Đối chiếu CSV` có đối chiếu số thực tế & gợi ý nguyên nhân, menu `⬇ Xuất ▾` gồm chép Excel TSV, công thức Excel cho ca đối chiếu chuẩn B-01–B-05 & F-05, ca kiểm thử JSON, lịch dòng tiền trái phiếu `.ics`, in/PDF):
  1. 🧾 **Trái phiếu** (`bond`, 8 calc): TPCP, TPDN niêm yết, TPRL — ngày/lịch coupon, lãi dồn tích, giá ↔ lợi suất (thêm YTM sau thuế coupon, YTC/YTW), tiền thanh toán (thêm giải ngược từ tổng tiền mục tiêu), dòng tiền (thêm Amortizing & WAL), Duration/Convexity/DV01, thả nổi, lợi suất nắm giữ, **giá theo kỳ hạn nắm giữ** (`bond-holding-term`).
  2. 📈 **Cổ phiếu** (`equity`, 10 calc): phí & thuế 1 lệnh, giá vốn bình quân **WAC / FIFO** (hỗ trợ `DIV_CASH`, `DIV_STOCK`, `RIGHTS`), **lãi/lỗ danh mục nhiều mã** (`eq-portfolio-pnl`, dán sao kê một lần không lưu, đọc CSV sổ lệnh Bảng giá CK VI/EN, xem lời giải từng bước theo mã & tổng hợp tháng/năm), điều chỉnh giá GDKHQ, trần/sàn/bước giá, ký quỹ (call/force sell), **lãi vay margin & phí UTTB T+2**, **ký quỹ đa mã (`Rtt` danh mục)**, **bình quân giá (DCA) & Position Sizing**, cổ tức.
  3. ⚖ **Phái sinh & CW** (`deriv`, 8 calc): HĐTL chỉ số (VN30F, VN100F) & HĐTL TPCP (VGB) — VM theo ngày + biểu đồ SVG payoff, IM & tỷ lệ sử dụng TSKQ, basis/giá lý thuyết, **tự động tính CF & chọn mã CTD**, **phòng vệ Beta**; CW — hoà vốn/đòn bẩy/trần-sàn + SVG payoff, thanh toán đáo hạn, Black-Scholes-Merton + **IV ngược** + **ma trận 2D Theta decay**.
  4. 🏦 **Quỹ / ETF / Repo** (`fund`, 7 calc): NAV/CCQ, phí phát hành/mua lại theo bậc nắm giữ, **bán CCQ nhiều lô FIFO (xét miễn thuế 2 năm NĐ 253)**, iNAV ETF, **tích sản định kỳ (SIP)**, TWR & MWR (XIRR), Repo trái phiếu.
- **Banner cố định trên UI:** *"Công cụ tham khảo — kết quả theo quy định tại ngày 2026-12-23, đối chiếu điều khoản thực tế của từng chứng khoán và biểu phí CTCK."*

---

## 2. Contract (URL, Share, `localStorage`, i18n, Mobile)

| Thành phần | Quy ước bắt buộc (theo `docs/architecture/README.md` mục 3) |
|---|---|
| Tên file build | `tools/vn-securities-calculator.html` từ `src/vn-securities-calculator/` · VI: *Máy tính chứng khoán chuyên nghiệp* · EN: *VN Securities Calculator* |
| Query điều hướng | `?tab=bond\|equity\|deriv\|fund`, `?calc=<id>`, `?demo=<key>` (xoá khỏi URL bằng `history.replaceState` sau khi nạp) |
| Link chia sẻ (ADR #9) | `<tool>.html?tab=<id>#pako:<base64url(zlib(JSON))>` (đọc thêm `#base64:` và `?data=`; ghi chú `?data=` gửi lên server, chỉ dùng cho chuỗi ngắn). Payload: `{ v: 1, tab, calc, inputs, cfg?, tool? }`. Khi user bỏ tick **"Kèm tham số phí CTCK"**, trường `cfg` không đưa vào link. Ở chế độ `🎯 Giải ngược`, `tool` có dạng `{ mode: "goal", out, in, target }`; ở chế độ `📈 Độ nhạy`, `tool` có dạng `{ mode: "sens", x, y, out, range }`; mở link sẽ kiểm từng trường, sai hoặc không khớp ô hiện có thì bỏ qua và mở chế độ `Kết quả` |
| `localStorage` | `vn-securities-calculator.profile` (tham số phí/ký quỹ CTCK hiện hành, có nút *Đặt lại mặc định ví dụ*) · `vn-securities-calculator.profiles` (danh sách gói biểu phí tuỳ chỉnh, tối đa 20) · `vn-securities-calculator.saved` (kịch bản cá nhân đã lưu, tối đa 40) · `vn-securities-calculator.draft` (nháp tự động, tắt trên `eq-portfolio-pnl`) · `vn-securities-calculator.bonds` (hồ sơ điều khoản cố định của từng mã trái phiếu, tối đa 500 mã, không lưu ngày GD/thanh toán, giá, lợi suất, phí) · `vn-securities-calculator.theme` (theme riêng của tool) · dùng chung toàn repo: `web_tool.lang`, `web-tool.ui-size`, `web_tool.theme` |
| Nhập/hiển thị số & ngày | Số theo locale VI (`27.500,5`) / EN (`27,500.5`) dùng module `Num` của Bài tập chứng khoán. Ngày: ô chữ `dd/mm/yyyy` + nút 📅 + dòng xem trước thứ/trạng thái giao dịch (không dùng `input[type=date]` thuần để tránh lệch locale trình duyệt). Không làm tròn trung gian; chỉ làm tròn đầu ra theo quy ước từng nhóm. Bảng / chuỗi số dán vào: xem mục 2.1 |
| Song ngữ VI \| EN (ADR #8) | Chuỗi gốc tiếng Việt, từ điển EN đầy đủ qua `I18n` + `T()`. Tên mẫu dịch theo UI; **nội dung mẫu viết bằng English, dữ liệu giả hoàn toàn** |
| Hai tầng màu (ADR #10) | Header teal `#164e63` + hàng tab `.wb-nav` + toolbar nền tint accent 10% (`app-bar-tabs-toolbar-surfaces.css`) |
| Điện thoại (ADR #12) | 4 dải (`>900px`, `641–900px`, `≤640px`, `max-height:500px & pointer:coarse`). Trên phone: 2 pane **Đầu vào \| Kết quả** (`PhoneLayout`); bấm Tính hoặc nạp mẫu/link tự chuyển sang pane Kết quả; bảng dòng tiền/giao dịch cuộn ngang; không thao tác chỉ có trên hover/chuột phải |

### 2.1. Đọc bảng dán từ Excel / OMS (`PasteTable`)

Áp cho mọi ô bảng và chuỗi số: Đối chiếu CSV (cổ phiếu, trái phiếu), giá vốn, ký quỹ đa mã, danh sách CTD, giá thanh toán HĐTL, chỉ số 30 phút cuối, 5 giá đóng cửa CW, rổ ETF, bậc phí quỹ, lô CCQ, XIRR, chuỗi NAV, chuỗi lợi suất, coupon nắm giữ, lịch trả gốc, lãi suất các kỳ đã chốt của trái phiếu thả nổi.

Dấu ngăn được hiểu theo **cả cột**, không theo ngôn ngữ UI. Đọc khác ngôn ngữ UI, hoặc dấu và độ lớn của các số trong cột mâu thuẫn nhau, thì kết quả có ghi chú "Đã đọc “…” là …" kèm cách gõ lại. Không chắc thì báo lỗi, không đoán. Ô chuỗi số (vd lãi suất các kỳ đã chốt) hiện thêm dòng "đọc là …" ngay dưới ô.

#### 2.1.1. Tách cột

| Tình huống | Cách đọc |
|---|---|
| Dấu ngăn cột | Từng dòng: Tab → `;` → `,`. Dòng không có dấu phẩy, hoặc mọi dấu phẩy đều nằm trong con số, thì tách theo khoảng trắng |
| Ô trong ngoặc kép · ô chỉ có `-` · cột Excel trống bên trái | Giữ nguyên (chuẩn CSV) · là ô trống · bỏ cột đó |
| `AAA, 1,500, 35,000` | Dấu phẩy dính liền thuộc về con số, miễn là còn đủ cột: `AAA` · 1.500 · 35.000 |
| `35 000` trong một ô (dấu cách hoặc NBSP) | Một số: 35 nghìn |
| `AAA,BUY,HOSE,1,500,35,000` · `15/06/2026, BUY, 1000, 35000,0` | Không biết là một số hay hai cột ⇒ lỗi dòng |
| `01/01/2026, 26000,0` ở chuỗi NAV | Đọc được, vì cột cuối là tuỳ chọn và 0 nghĩa là "không có" nên hai cách hiểu cho cùng kết quả (`PasteTable.orZero`) |
| Số dòng trong câu lỗi | Đếm cả dòng trống, khớp với ô văn bản |

#### 2.1.2. Đọc số

| Tình huống | Cách đọc |
|---|---|
| Cột tiền, giá, khối lượng | `35,000` và `35.000` đều là 35 nghìn. Chỉ là số thập phân khi có số khác trong cột chắc chắn dùng dấu đó làm dấu thập phân, đồng thời số đó cũng có 3 chữ số lẻ (`985.125` cạnh `1001.375`) hoặc cách đọc thập phân không nhỏ hơn các số khác quá khoảng 30 lần (`985.125` cạnh `1190.5`). Còn `1.215` cạnh `1190.5` thì đọc là 1215, kèm ghi chú |
| Cột %, số năm | Một dấu luôn là thập phân: `1,5` = 1,5; `5,500` = 5,5; `5,7375` = 5,7375 |
| Số âm | `-1`, `−1` (dấu trừ Unicode), `(10,000,000)` kiểu kế toán |
| Ngày, giờ, tỷ lệ `10:1`, khoảng `35000-36000`, `15%` hoặc hai số trong một ô tiền | Lỗi dòng |
| Dãy giá ngăn toàn bằng dấu cách | `985 990 987 991` là 4 giá. Hỏi lại khi dãy có thể là số hàng nghìn viết cách: số sau gấp hơn 10 lần số trước (`1 243,6`), nửa sau bắt đầu bằng 0 (`158 050`), hoặc đọc rời ra giá dưới 100 hay chênh nhau quá 1,5 lần (`98 785 102 460`). Viết liền `98785` hoặc ngăn bằng `;` thì hết mơ hồ |
| Số tool ghi lại vào ô văn bản | Theo dấu của ngôn ngữ UI; `35,125` ghi thành `35,1250` để lần đọc sau không thành 35 nghìn |

#### 2.1.3. Cột có luật riêng

| Cột | Cách đọc |
|---|---|
| "Phí riêng (%)" của giá vốn | `0.1` = 0,1%; số trần dưới `0.01` là tỷ lệ (`0.0015` = 0,15%); số trần trên 1 phải ghi rõ `%`; trên 10% báo lỗi |
| "Giá chặn" của ký quỹ đa mã | Trống hoặc 0 = không có; không đọc được hoặc dưới 1/10 giá thị trường ⇒ lỗi dòng |
| Bậc phí quỹ | Thiếu dòng `+` ⇒ dùng mức của bậc cuối cho thời gian nắm giữ dài hơn, kèm cảnh báo |
| Chiều, sàn, loại trái phiếu, ngày không nhận ra | Lỗi dòng, không gán giá trị mặc định (riêng sàn để trống = HOSE) |
| Chữ `B` ở cột chiều | Cùng cột có `M` / `MUA` / `BÁN` ⇒ `B` = Bán; có `S` / `SELL` / `BUY` ⇒ `B` = Buy. Tiêu đề `Mua/Bán` không phải bằng chứng. Cả cột chỉ có `B`: Đối chiếu CSV báo lỗi dòng; giá vốn hiểu là mua, vì không thể có danh sách chỉ toàn lệnh bán |
| Lệnh không theo thứ tự ngày (giá vốn) | Xếp lại cũ → mới rồi mới tính, kèm ghi chú (sao kê thường để lệnh mới nhất ở trên). Có dòng thiếu ngày thì giữ thứ tự dòng và cảnh báo |

Văn bản dán còn lỗi thì lưới nhập bên cạnh bị khoá (mờ), để sửa lưới cũ không ghi đè lên bảng vừa dán. Đối chiếu CSV có dòng lỗi vẫn tính các dòng còn lại, nhưng dòng tổng và thông báo khi tải / chép đều ghi số dòng chưa tính.

#### 2.1.4. Tiêu đề, ngày và đơn vị

- Đối chiếu CSV nhận tiêu đề tiếng Việt hoặc tiếng Anh trong 5 dòng đầu, khi ít nhất 2 ô khớp tên cột và không ô nào là ngày. Có thể đảo cột, ví dụ `Giá;KL;Mã;Chiều;Sàn`. Cột lạ được liệt kê rồi bỏ qua. Thiếu cột bắt buộc, tiêu đề trùng hoặc dòng lệch số cột đều báo lỗi kèm số dòng. Không có tiêu đề thì dùng thứ tự ghi ở hộp thoại.
- Ngày ISO `yyyy-mm-dd` giữ nguyên. Với ngày dạng `a/b/yyyy`, nếu có b > 12 thì đọc cả cột theo tháng/ngày và ghi chú. Có a > 12 thì đọc ngày/tháng. Hai dấu hiệu cùng xuất hiện thì báo lỗi dòng. Khi cả hai đều ≤ 12, mặc định ngày/tháng và nhắc kiểm tra nếu bảng dùng dấu phẩy ngăn nghìn.
- Ô tiền nhận hậu tố `đ`, `₫`, `VND` hoặc `VNĐ`. Nếu cách đọc dấu ngăn nghìn ở ô có hậu tố mâu thuẫn với dấu thập phân của cột thì báo lỗi. Với `k`, `tr`, `tỷ`, đúng 3 chữ số lẻ như `1,250tr` là mơ hồ. Nhập `1,25tr` cho 1.250.000 đ hoặc `1250tr` cho 1.250.000.000 đ. Kết quả giống nhau ở VI và EN.
- Đối chiếu cổ phiếu, giá vốn, ký quỹ đa mã và rổ ETF cảnh báo khi giá dưới 100 đ hoặc có phần lẻ và dưới 1.000 đ. Với sàn `CW` chỉ xét phần lẻ dưới 1.000 đ. Giá giữ nguyên, không nhân 1.000.


#### 2.1.5. Đối chiếu số thực tế trong 📑 Đối chiếu CSV

| Bảng | Cột thêm theo thứ tự khi không có tiêu đề |
|---|---|
| Cổ phiếu, sau Ngày GD | `CP cổ tức` (Dividend shares), `Phí TT` (Actual fee), `Thuế TT` (Actual tax), `Tiền TT` (Actual cash) |
| Trái phiếu, sau Basis | `AI/TP TT` (Actual AI/bond), `Phí TT`, `Thuế TT`, `Tiền TT` |

Giữ ô trống cho cột bỏ qua hoặc dùng tiêu đề để đảo và bỏ cột. Ví dụ `AAA;SELL;HOSE;1000;38000;;;38000;88000;37905000`. CP cổ tức là số nguyên trong khoảng 0 đến số cổ phiếu bán. Thuế 5% dùng chung `EquityFeesWac.dividendTax` với WAC, kể cả khi giá bán dưới mệnh giá. Giá sạch 20–300 với mệnh giá ≥ 10.000 đ bị báo lỗi dòng vì có thể là % mệnh giá.

- Lệch = thực tế trừ số tính. Tiền mua lấy trị tuyệt đối khi so, vẫn giữ dấu gốc trong cột thực tế. Ô trống bỏ qua, số 0 có so. Khớp khi từng khoản có số đều nằm trong dung sai (mặc định 1 đ). Thiếu số khi cả dòng không có khoản nào để so. Tổng tiền lệch cộng chênh lệch Tiền TT trên toàn bảng theo hướng lợi/thiệt: bán nhận ít hơn hoặc mua trả nhiều hơn đều là số âm.
- Chỉ tính gợi ý sau khi hiện bảng, theo mẻ cho dòng lệch. Mỗi câu bắt đầu bằng “Có thể do” và gom các phương án tính lại khớp trong dung sai. Không khớp phương án nào thì ghi “Chưa rõ nguyên nhân”. Đây là các giả thuyết cần đối chiếu lại với sao kê.
- Thử phí môi giới theo bước 0,005% trong phạm vi 0–10%, cách thu phí Sở, sàn khác và làm tròn theo lần khớp (thử chia gần đều 2–12 lần cho chênh lệch đến 5 đ). Thử thuế cổ tức, chưa trừ thuế, bỏ phí hoặc thuế, đảo dấu phí và đảo chiều lệnh. Lãi dồn tích thử basis 0–4 từ ngày thanh toán −1 đến +2 ngày và làm tròn cả lô.
- “Chỉ dòng lệch” lọc cả bảng và dữ liệu xuất. CSV/TSV xuất theo yêu cầu sau khi tính xong gợi ý. Hộp thoại không đưa số thực tế vào snapshot chia sẻ, nháp hay bộ nhớ lưu trữ. Đóng hộp sẽ xoá dữ liệu đối chiếu.

### Danh sách key `?demo=` chính thức (36 mẫu: 31 hợp lệ + 5 lỗi, dữ liệu giả, nội dung English)

- **Tab `bond` (9 mẫu — 7 hợp lệ, 2 lỗi):** `bond-tpcp-price` (TPCP chuẩn trả lãi năm TT 107), `bond-tbill` (tín phiếu Kho bạc 182 ngày zero coupon — basis 3, giá `98.044,48`), `bond-tpdn-yield` (TPDN bán niên — YTM từ ngày GD + T+1), `bond-tprl-settle` (TPRL thanh toán T+0 — phí Sở QĐ 1541 & thuế bán NĐ 253), `bond-tprl-float` (TPRL lãi thả nổi + kỳ trả rơi cuối tuần), `bond-odd-first` (kỳ đầu lẻ short stub — lịch dòng tiền & CSV), `bond-holding-term` (trái phiếu kỳ hạn 12 tháng — mẫu D-Bond 2022, bảng 4 kỳ hạn), `bond-bad-dates` (mẫu lỗi: ngày đáo hạn trước ngày thanh toán), `bond-bad-price` (mẫu lỗi: giá trái phiếu âm).
- **Tab `equity` (10 mẫu — 9 hợp lệ, 1 lỗi):** `eq-trade-fee` (mua/bán HOSE T+2 — E-01), `eq-wac-pnl` (bảng nhiều lệnh giá vốn bình quân WAC — E-02), `eq-portfolio-pnl` (sao kê danh mục nhiều mã kiểu CSV Bảng giá CK — 3 mã `AAA`/`BBB`/`CCC`), `eq-ex-rights` (điều chỉnh giá GDKHQ nhiều quyền — E-03), `eq-ex-rights-cw` (điều chỉnh giá GDKHQ kèm 2 CW mã giả, cổ tức CP 10%), `eq-margin-call` (ký quỹ: call margin & force sell — E-05), `eq-dividend-cash` (cổ tức tiền mặt sau thuế 5% — E-06), `eq-bad-tick` (mẫu lỗi: giá đặt sai bước giá HOSE), `eq-uttb-tet` (UTTB T+2 xuyên Tết 2026), `eq-portfolio-rtt` (ký quỹ đa mã có giá chặn).
- **Tab `deriv` (9 mẫu — 8 hợp lệ, 1 lỗi):** `dv-vn30f-mtm` (VN30F chuỗi giá thanh toán nhiều ngày — D-01), `dv-vn30f-margin` (VN30F tỷ lệ sử dụng TSKQ & cảnh báo mức 1 — D-02), `dv-vn30f-basis` (VN30F basis, đáo hạn qua Tết 02/2026 & FSP — D-03, D-05), `dv-vgb-invoice` (HĐTL TPCP VGB 5Y — VM & Invoice Price với CF — D-04), `dv-cw-settle` (CW thanh toán đáo hạn 5 phiên — D-06), `dv-cw-bsm` (CW định giá Black-Scholes-Merton & Delta — D-07), `dv-bad-ratio` (mẫu lỗi: tỷ lệ chuyển đổi CW ≤ 0), `dv-vgb-ctd` (VGB tự động tính CF & chọn mã CTD), `dv-beta-hedge` (phòng vệ Beta danh mục 2 tỷ bằng VN30F).
- **Tab `fund` (8 mẫu — 7 hợp lệ, 1 lỗi):** `fn-nav-open-fund` (mua CCQ quỹ mở 100 triệu, phí 1% — F-01), `fn-open-fund-2y` (bán CCQ quỹ mở nắm giữ ≥ 2 năm miễn thuế NĐ 253 — F-02), `fn-etf-inav` (rổ ETF tính iNAV & thặng dư — F-03), `fn-xirr` (hiệu suất MWR/XIRR nhiều dòng tiền — F-05), `fn-repo-tpcp` (repo TPCP có haircut 5%, 14 ngày Act/365F — F-06), `fn-bad-cf` (mẫu lỗi: XIRR toàn dòng tiền cùng dấu), `fn-fifo-lots` (bán CCQ nhiều lô FIFO xét miễn thuế 2 năm NĐ 253), `fn-sip-10y` (tích sản SIP 5 triệu/tháng trong 10 năm).

---

## 3. Luật nghiệp vụ theo nhóm

### 3.1. Trái phiếu (TPCP · TPDN niêm yết · TPRL)

#### 3.1.1. Quy ước đếm ngày (Day Count Conventions)

| Mã (`basis`) | Quy ước | Công thức phân số năm / tỷ lệ kỳ | Nguồn | Hiệu lực |
|---|---|---|---|---|
| `0` | **US (NASD) 30/360** | Ngày `d1=31 → 30`; nếu `d2=31` và `d1 ≥ 30` thì `d2=30` (quy tắc đầy đủ EOM tháng 2 theo Excel `basis=0`); `days = 360(y2−y1) + 30(m2−m1) + (d2−d1)`, mẫu `360` (hoặc `360/f` mỗi kỳ) | Microsoft Learn — Excel `PRICE` / `YIELD` / `ACCRINT` / `COUPDAYS` (`basis=0`) | Chuẩn Excel |
| `1` | **Actual/Actual (ICMA)** | Trong mỗi kỳ coupon: `A = Act(PCD, Settle)`, `E = Act(PCD, NCD)`, tỷ lệ kỳ = `A / E`; `DSC = E − A`. Chuẩn cho TPCP kỳ hạn còn lại ≥ 1 năm tại HNX và hàm Excel `basis=1` | Microsoft Learn (`basis=1`); Thông tư 30/2019/TT-BTC Điều 19; Thông tư 107/2020/TT-BTC Điều 13 | 15/07/2019 (TT 30); 05/02/2021 (TT 107) |
| `2` | **Actual/360** | Tử = số ngày lịch thực tế `Act(d1, d2)`; mẫu năm = `360` | Microsoft Learn (`basis=2`) | Chuẩn Excel |
| `3` | **Actual/365 Fixed (Act/365F)** | Tử = số ngày lịch thực tế `Act(d1, d2)`; mẫu năm = `365` (kể cả năm nhuận). Chuẩn cho TPCP kỳ hạn còn lại < 1 năm, tín phiếu Kho bạc, và phần lớn thông báo trả lãi TPDN/TPRL tại VSDC | Microsoft Learn (`basis=3`); Quy chế giao dịch công cụ nợ HNX; thông lệ thanh toán lãi trái phiếu VSDC | Hiện hành `[CẦN VERIFY số QĐ HNX]` |
| `4` | **European 30/360 (30E/360)** | Nếu `d1=31 → 30`; nếu `d2=31 → 30`; `days = 360(y2−y1) + 30(m2−m1) + (d2−d1)`, mẫu `360` | Microsoft Learn (`basis=4`) | Chuẩn Excel |

> **Lưu ý biến thể Act/Act:** Hệ thống dùng **Act/Act (ICMA)** cho trái phiếu trả lãi định kỳ (khớp Excel `PRICE`/`YIELD`/`COUPDAYS` với `basis=1` và công thức `d / E` của Thông tư 107/2020/TT-BTC), khác với Act/Act ISDA (tách theo năm 365/366 ngày). Khi kỳ đầu lẻ dài/ngắn, tách kỳ giả định (quasi-coupon period) để tính `E` theo chuẩn ICMA.

#### 3.1.2. Công thức định giá, lãi dồn tích, lịch coupon & quy ước thị trường Việt Nam

| Luật nghiệp vụ | Công thức / Quy định | Nguồn | Hiệu lực |
|---|---|---|---|
| **Giá sạch (Clean Price) theo chuẩn Excel `PRICE`** | Với `N > 1` kỳ còn lại: $P_{\text{dirty}} = \frac{R}{(1 + y/f)^{N - 1 + DSC/E}} + \sum_{k=1}^{N} \frac{100 \cdot c / f}{(1 + y/f)^{k - 1 + DSC/E}}$; $AI = \frac{100 \cdot c}{f} \cdot \frac{A}{E}$; $P_{\text{clean}} = P_{\text{dirty}} - AI$. Với `N = 1` (kỳ cuối): chiết khấu lãi đơn $P_{\text{clean}} = \frac{R + 100 c / f}{1 + (y/f)(DSC/E)} - AI$ | Microsoft Learn — `PRICE` function (`learn.microsoft.com` / `support.microsoft.com`) | Chuẩn Excel |
| **Lợi suất đáo hạn (YTM) theo chuẩn Excel `YIELD`** | Nghiệm `y` của phương trình $P_{\text{clean}}(y) = P_{\text{thị trường}}$ (dùng Newton-Raphson + bisection dự phòng). Với `N = 1`: nghiệm đóng $y = \left(\frac{R + 100c/f}{P_{\text{clean}} + AI} - 1\right) \cdot f \cdot \frac{E}{DSC}$ | Microsoft Learn — `YIELD` function | Chuẩn Excel |
| **Giá gộp lãi danh nghĩa TPCP (`GG`) — kỳ đều** | TPCP trả lãi định kỳ (`f = 1` hoặc `f = 2`, kỳ đều): chiết khấu dòng tiền gốc $MG$ và coupon $C = MG \cdot L_c / f$ theo lãi suất chiết khấu/YTM $L_t$ trên đường cong lợi suất HNX với số ngày thực tế $d = DSC$ và số ngày kỳ $E$: $GG = \sum_{k=1}^{t} \frac{C}{(1 + L_t/f)^{k - 1 + d/E}} + \frac{MG}{(1 + L_t/f)^{t - 1 + d/E}}$. Với TPCP không trả lãi định kỳ (> 1 năm): $GG = MG \cdot (1 + L_t)^{-(t - 1 + a/E)}$. **`GG` làm tròn xuống đơn vị đồng** | Thông tư 107/2020/TT-BTC Điều 13 (sửa đổi bởi Thông tư 12/2023/TT-BTC); Thông tư 30/2019/TT-BTC Điều 20 | 05/02/2021 (TT 107); 10/03/2023 (TT 12) `[CẦN VERIFY toàn văn công thức kỳ đầu lẻ]` |
| **Giá thực hiện TPCP trên HNX (Outright)** | $G_M = G_G$ (giá gộp lãi gồm giá sạch + lãi dồn tích, làm tròn đến 1 đồng). Kỳ hạn còn lại ≥ 1 năm: `Act/Act`; < 1 năm & tín phiếu: `Act/365` | Thông tư 30/2019/TT-BTC Điều 19–20; Quy trình/Quy chế giao dịch công cụ nợ HNX | 15/07/2019 `[CẦN VERIFY số QĐ HNX hiện hành]` |
| **Lãi dồn tích (Accrued Interest)** | Chuẩn coupon theo kỳ: $AI = \frac{MG \cdot c}{f} \cdot \frac{A}{E}$ (Act/Act) hoặc $AI = MG \cdot c \cdot \frac{\text{Act}(PCD, Settle)}{365}$ (Act/365F — thông lệ VSDC cho TPDN/TPRL). Làm tròn tiền lãi thực nhận: nửa lên đến hàng đơn vị đồng ($\ge 0,5 \rightarrow +1$) | Thông báo thực hiện quyền trả lãi trái phiếu VSDC; Microsoft Learn `ACCRINT` | Hiện hành |
| **Đặc thù sản phẩm TPCP / TPDN niêm yết / TPRL** | **TPCP:** mệnh giá 100.000đ, thanh toán **T+1**, biên độ không áp dụng. **TPDN niêm yết (HNX):** mệnh giá 100.000đ, thanh toán **T+1**, biên độ không áp dụng. **TPRL (HNX):** mệnh giá chuẩn **100.000.000đ** (hoặc bội số 100tr), KL tối thiểu **1 trái phiếu**, bước giá **1 đồng**, thanh toán **T+0** (DVP 09h00–16h00: tức thời hoặc cuối ngày), biên độ không áp dụng | Nghị định 153/2020/NĐ-CP; Nghị định 65/2022/NĐ-CP; Thông tư 30/2023/TT-BTC; Quy chế giao dịch TPRL HNX | 16/09/2022 (NĐ 65); 01/07/2023 (TT 30/2023) `[CẦN VERIFY số QĐ HNX TPRL]` |
| **Ngày đăng ký cuối cùng (Record Date) & ngày không hưởng lãi** | Người sở hữu tại ngày ĐKCC nhận toàn bộ coupon kỳ đó. Nếu ngày thanh toán giao dịch (Settlement) sau ngày ĐKCC (vùng ex-interest): người mua **không** nhận coupon sắp tới ⇒ công thức điều chỉnh bỏ kỳ coupon sắp tới (hoặc lãi dồn tích âm tùy điều khoản) | Quy chế thực hiện quyền VSDC (TCPH gửi hồ sơ trước ≥ 08 ngày làm việc so với ngày ĐKCC); Điều 13 TT 107/2020/TT-BTC | Hiện hành `[CẦN VERIFY quy ước negative AI cho TPRL]` |
| **Xử lý ngày trả coupon trùng ngày nghỉ** | Theo thông lệ VSDC: ngày chi trả thực tế dời sang **ngày làm việc kế tiếp** (`Following`), **không điều chỉnh tăng tiền lãi** (`Unadjusted`) cho các ngày nghỉ phát sinh (trừ khi điều khoản trái phiếu ghi rõ `Adjusted`). Tool hỗ trợ chọn cả `Following`, `Modified Following`, `Preceding` + cờ `Adjusted / Unadjusted` | Thông báo thanh toán lãi trái phiếu VSDC | Hiện hành |
| **Trái phiếu lãi suất thả nổi (Floating Rate Note)** | $c_k = r_{\text{tham chiếu}, k} + \text{spread}$ (thường tham chiếu bình quân lãi suất tiết kiệm 12 tháng của nhóm NHTM quy định tại bản công bố thông tin, chốt tại ngày xác định lãi trước đầu kỳ). Các kỳ tương lai chưa biết lãi suất dùng giả định người dùng nhập (mặc định bằng lãi kỳ hiện tại) | Phương án phát hành / thông báo lãi suất định kỳ TPDN trên HNX | Theo điều khoản từng mã |
| **Duration, Convexity & DV01** | Macaulay Duration (năm): $D_{\text{Mac}} = \frac{1}{P_{\text{dirty}}} \sum_{k=1}^{N} t_k \cdot PV(CF_k)$ với $t_k = \frac{k - 1 + DSC/E}{f}$. Modified Duration: $D_{\text{Mod}} = \frac{D_{\text{Mac}}}{1 + y/f}$. Convexity (năm²): $K = \frac{1}{P_{\text{dirty}}(1 + y/f)^2} \sum_{k=1}^{N} t_k \left(t_k + \frac{1}{f}\right) PV(CF_k)$. $DV01 = P_{\text{dirty}} \cdot D_{\text{Mod}} \cdot 0,0001$. Xấp xỉ đổi giá: $\frac{\Delta P}{P} \approx -D_{\text{Mod}}\Delta y + \frac{1}{2} K (\Delta y)^2$ | Microsoft Learn — `DURATION` & `MDURATION` functions; chuẩn CFA / Fixed Income | Chuẩn quốc tế & Excel |
| **Lợi suất nắm giữ (Horizon Return)** | $FV_{\text{tổng}} = P_{\text{bán, dirty}} + \sum CF_i (1 + r_{\text{tái ĐT}})^{t_{\text{bán}} - t_i}$; lợi suất năm hoá $R_{\text{ann}} = \left(\frac{FV_{\text{tổng}}}{P_{\text{mua, dirty}}}\right)^{1 / \Delta t} - 1$ với $\Delta t$ tính theo day count đã chọn | Chuẩn Fixed Income (`bond-duration-and-horizon-return-calculators.js`) | Chuẩn tài chính |
| **Giá trái phiếu theo kỳ hạn nắm giữ (`bond-holding-term`)** | Mặc định **lãi đơn `/365`, không tái đầu tư coupon** (khớp biểu D-Bond 2022): Tiền vào $= Q \cdot P_{\text{mua}}(1 + f_{\text{mua}})$; Coupon ròng $= \sum CF_i(1 - t_c)$ (nhận theo ngày ĐKCC từ `CouponSchedule.generate`, `recordDaysBefore = 0` lấy ngày trả khớp `BondRisk.horizonReturn`); Tiền bán cần nhận $= \text{Tiền vào}(1 + y \cdot d/365) - \text{Coupon ròng}$; $P_{\text{bán}} = \lfloor \text{Tiền bán cần nhận} / (Q(1 - f_{\text{bán}} - t_{\text{bán}})) \rfloor$. Chiều ngược tính $P_{\text{mua}}$. Làm tròn xong luôn tính lại lợi suất thật hiện cạnh lợi suất mong muốn. Tuỳ chọn lãi kép `/365` tái ĐT coupon khớp `BondRisk.horizonReturn` khi phí/thuế bằng 0. Ngày bán rơi ngày nghỉ dời sang phiên kế tiếp (`Following`) và tính `d` theo ngày đã dời | Quy ước sản phẩm trái phiếu kỳ hạn cá nhân · NĐ 253/2026/NĐ-CP | Hiện hành |
| **Phí giao dịch Sở & lưu ký VSDC (trái phiếu)** | Giao dịch tại Sở: **TPCP / công cụ nợ `0,0042%`**, **TPDN & TPRL `0,0054%`** giá trị giao dịch (chưa VAT). Chuyển quyền ngoài sàn TPRL: `0,005%`. Lưu ký VSDC: TPDN `0,18đ/TP/tháng` (tối đa 2tr/mã), công cụ nợ `0,14đ/đv/tháng` (tối đa 1,4tr/mã) | Thông tư 83/2024/TT-BTC; Quyết định 1541/QĐ-BTC | 10/01/2025 (TT 83); 29/04/2025 (QĐ 1541) |
| **Thuế TNCN trái phiếu** | **Bán / chuyển nhượng (kể cả TPCP/TPDN/TPRL):** `0,1%` trên giá chuyển nhượng từng lần. **Nhận lãi coupon:** TPDN/TPRL chịu **`5%`** (thu nhập đầu tư vốn); **lãi TPCP được miễn thuế (`0%`)** | Luật Thuế TNCN số 109/2025/QH15; Nghị định 253/2026/NĐ-CP Điều 54; Thông tư 111/2013/TT-BTC Điều 3 & Điều 10 | 01/07/2026 (Luật 109 & NĐ 253) |

---

### 3.2. Cổ phiếu (HOSE · HNX · UPCoM)

| Luật nghiệp vụ | Công thức / Quy định | Nguồn | Hiệu lực |
|---|---|---|---|
| **Biên độ, bước giá, lô & giá tham chiếu** | **HOSE:** biên độ `±7%` (ngày đầu niêm yết / nghỉ > 25 phiên: `±20%`); bước giá CP/CCQ đóng: `<10.000đ → 10đ`, `10.000–49.950đ → 50đ`, `≥50.000đ → 100đ`; ETF/CW: `10đ`; thỏa thuận: `1đ`; ref = giá đóng cửa phiên trước. **HNX:** `±10%` (ngày đầu `±30%`), bước `100đ` (thỏa thuận `1đ`), ref = giá đóng cửa phiên trước. **UPCoM:** `±15%` (ngày đầu `±40%`), bước `100đ` (thỏa thuận `1đ`), ref = bình quân gia quyền khớp lệnh liên tục phiên trước. **Lô chẵn:** 100 CP; **lô lẻ:** 1–99 CP. Khớp `exchange-price-rules-tick-and-limits.js` | Bộ 5 Quy chế nghiệp vụ VNX cho hệ thống KRX (HOSE, HNX, UPCoM) | 05/05/2025 (KRX go-live) `[CẦN VERIFY số hiệu 5 QĐ VNX 2025]` |
| **Làm tròn trần / sàn** | Trần = $\lfloor \text{ref}(1+b) \rfloor_{\text{tick}}$ (làm tròn **xuống** theo bước giá của chính vùng giá trần). Sàn = $\lceil \text{ref}(1-b) \rceil_{\text{tick}}$ (làm tròn **lên** theo bước giá của vùng giá sàn). Nếu trần ≤ ref ⇒ `ref + 1 bước`; nếu sàn ≥ ref ⇒ `max(ref − 1 bước, bước tối thiểu)` | Quy chế giao dịch chứng khoán niêm yết VNX/HOSE (KRX 2025) | 05/05/2025 |
| **Chu kỳ thanh toán cổ phiếu** | **T+2** (ngày làm việc theo lịch sàn): VSDC/NHTT hoàn tất thanh toán tiền và chứng khoán vào **11h00–11h30** (chậm nhất 12h00) ngày T+2; CTCK phân bổ cho nhà đầu tư trước 13h00 để giao dịch chiều T+2 | Quyết định 109/QĐ-VSD ngày 19/08/2022 | 29/08/2022 |
| **Phí giao dịch Sở & CTCK** | **Phí Sở (đã nằm trong phí CTCK hoặc thu riêng tùy biểu phí):** CP niêm yết HOSE/HNX **`0,027%`**, UPCoM **`0,018%`**, ETF/CW **`0,018%`** giá trị giao dịch (chưa VAT). Lưu ký VSDC: `0,27đ/CP/tháng`. **Gói phí thấp hơn phí Sở (kể cả 0%):** phí gộp lấy mức **cao hơn** giữa phí môi giới và phí Sở, vì CTCK vẫn thu hộ khoản này; `EquityFeesWac.sideBreakdown` dùng chung cho phép tính 1 lệnh và Đối chiếu CSV, CW đáo hạn tính cùng quy tắc. Phép tính không có ô sàn (giá vốn, hoà vốn vay margin, bình quân giá) giữ số đã nhập và cảnh báo khi dưới `0,018%`. **Phí môi giới CTCK:** không còn trần nhà nước (Thông tư 42/2025/TT-BTC đã bãi bỏ Thông tư 102/2021/TT-BTC vốn có trần 0,45%) ⇒ để ô nhập tham số CTCK (mặc định ví dụ `0,15%`) | Quyết định 1541/QĐ-BTC; Thông tư 83/2024/TT-BTC; Thông tư 42/2025/TT-BTC | 29/04/2025 (QĐ 1541); 02/08/2025 (TT 42) |
| **Thuế TNCN bán cổ phiếu & cổ tức** | **Bán cổ phiếu:** `0,1% × Giá trị bán` (áp dụng bất kể lãi hay lỗ). **Cổ tức tiền mặt:** `5% × Cổ tức tiền` (khấu trừ tại nguồn). **Cổ tức bằng cổ phiếu / CP thưởng:** chưa nộp khi nhận; khi bán nộp `0,1%` chuyển nhượng **và** thuế đầu tư vốn `5% × số CP × 10.000đ` (giá bán thấp hơn mệnh giá thì theo giá bán). CP cổ tức / thưởng được tính là **bán trước** cho tới khi hết; CP mua theo quyền mua không chịu khoản này; CTCK khai và nộp thay. Ô `divTaxRate` của phép giá vốn dùng cho cả cổ tức tiền (tổ chức nhập `0`) | Luật Thuế TNCN 109/2025/QH15; Nghị định 253/2026/NĐ-CP Điều 52 khoản 4, Điều 54, Điều 55 (đã đọc bản Công báo 25/12/2026); Nghị định 126/2020/NĐ-CP | 01/07/2026 |
| **Điều chỉnh giá ngày GDKHQ** | $P_{\text{adj}} = \frac{P_{t-1} - D_{\text{tiền}} + P_R \cdot r}{1 + s + t + r}$ với $D_{\text{tiền}}$ = cổ tức tiền/CP, $s$ = tỷ lệ cổ tức CP, $t$ = tỷ lệ CP thưởng, $r$ = tỷ lệ quyền mua (`a:b` ⇒ `b/a`), $P_R$ = giá phát hành quyền. Giá trị quyền trên 1 CP mới = $P_{\text{adj}} - P_R$; trên 1 CP cũ = $(P_{\text{adj}} - P_R) \cdot r$. **Không điều chỉnh theo quyền mua** (lấy $r = 0$, giá trị quyền = 0) khi $P_R \ge \frac{P_{t-1} - D_{\text{tiền}}}{1 + s + t}$, tức giá phát hành cao hơn hoặc bằng giá đóng cửa đã điều chỉnh các quyền khác. Tách/gộp: $P_{\text{adj}} = P_{t-1} \cdot \frac{\text{CP cũ}}{\text{CP mới}}$ | Quy chế niêm yết và giao dịch chứng khoán niêm yết VNX (QĐ 17/QĐ-HĐTV ngày 31/03/2022, Điều 32 khoản 4); Quy định giao dịch HOSE cho KRX (đăng website 04/2025) giữ nguyên ngoại lệ này; `researcher-261130-1511-trading-calculation-types.md` | Hiện hành `[CẦN VERIFY quy tắc làm tròn P_adj về bước giá trên HOSE/HNX]` |
| **Giá vốn bình quân gia quyền (Weighted Average Cost — WAC)** | Sau mỗi lệnh **mua** $(q_i, p_i, f_i)$: $Q_{\text{mới}} = Q_{\text{cũ}} + q_i$, $\text{Tổng giá vốn}_{\text{mới}} = \text{Tổng giá vốn}_{\text{cũ}} + q_i p_i + f_i$, $WAC = \text{Tổng giá vốn} / Q$. Khi **bán** $(q_s, p_s, f_s, \text{tax}_s)$: $WAC$ giữ nguyên; lãi/lỗ đã thực hiện = $(q_s p_s - f_s - \text{tax}_s) - q_s \cdot WAC$ với $\text{tax}_s$ gồm cả `5%` của CP cổ tức / thưởng được bán; lãi/lỗ chưa thực hiện tại giá thị trường $P_m$ = $Q_{\text{còn}}(P_m - WAC)$ (tuỳ chọn trừ phí/thuế bán dự kiến) | Thông lệ kế toán & hạch toán tài khoản chứng khoán tại CTCK | Thông lệ chuẩn |
| **Ký quỹ cổ phiếu (Margin)** | **Sàn pháp lý UBCKNN:** tỷ lệ ký quỹ ban đầu tối thiểu **`50%`** (`IMR ≥ 50%`), tỷ lệ ký quỹ duy trì tối thiểu **`30%`** (`MMR ≥ 30%`). Thực tế CTCK dùng thêm tham số **tỷ lệ cho vay tối đa từng mã**, **giá chặn (ceiling valuation price)**, **ngưỡng gọi ký quỹ (call)**, **ngưỡng xử lý (force sell)** và **tỷ lệ tài khoản `Rtt`** = $\frac{\text{Tổng TS quy đổi}}{\text{Dư nợ thực tế}}$ (hoặc tỷ lệ thực có $m = \frac{V - D}{V}$). Từ $m = \frac{Q \cdot P - D}{Q \cdot P}$: giá chạm ngưỡng $m^*$ là $P^* = \frac{D}{Q(1 - m^*)}$; tiền cần nộp bổ sung về $m_{\text{dt}}$ là $\Delta C = m_{\text{dt}} \cdot V - (V - D)$ (khi tiền nộp vào làm giảm nợ hoặc cộng thực có — ghi rõ cả 2 biến thể) | Quyết định 87/QĐ-UBCK (25/01/2017); Quyết định 1205/QĐ-UBCK (27/12/2017); thông lệ tham số CTCK | 01/04/2017 (QĐ 87); 02/01/2018 (QĐ 1205) |

---

### 3.3. Phái sinh (VN30F · VN100F · VGB) & Chứng quyền (CW)

#### 3.3.1. Hợp đồng tương lai (Futures) trên HNX / VSDC

| Thông số / Luật | VN30F | VN100F | VGB (HĐTL TPCP 5Y / 10Y) | Nguồn & Hiệu lực |
|---|---|---|---|---|
| **Tài sản cơ sở** | Chỉ số VN30 (HOSE) | Chỉ số VN100 (HOSE) | TPCP giả định 5 năm / 10 năm, mệnh giá 100.000đ, coupon **5,0%/năm** trả lãi hằng năm | Mẫu hợp đồng HNX; VN100F ra mắt **10/10/2025** |
| **Hệ số nhân & quy mô** | **`100.000đ` / điểm** | **`100.000đ` / điểm** | **`10.000`** (quy mô danh nghĩa **1 tỷ đồng**/HĐ) | Mẫu hợp đồng HNX |
| **Bước giá & biên độ** | `0,1` điểm (`10.000đ`/HĐ); **`±7%`** | `0,1` điểm (`10.000đ`/HĐ); **`±7%`** | `1` đồng (`10.000đ`/HĐ); **`±3%`** | Quy chế giao dịch HĐTL HNX (KRX 05/05/2025) |
| **Tháng đáo hạn** | Tháng hiện tại, kế tiếp, 2 tháng cuối 2 quý kế tiếp | Giống VN30F | 3 tháng cuối của 3 quý gần nhất (T3, T6, T9, T12) | Mẫu hợp đồng HNX |
| **Ngày giao dịch cuối cùng (Đáo hạn)** | **Thứ Năm tuần thứ ba** trong tháng đáo hạn (trùng ngày nghỉ ⇒ **lùi về ngày giao dịch liền trước**) | **Thứ Năm tuần thứ ba** (trùng nghỉ ⇒ ngày GD liền trước); thanh toán cuối cùng = ngày làm việc liền sau | **VGB 5Y:** **ngày 15** tháng đáo hạn · **VGB 10Y:** **ngày 25** tháng đáo hạn (trùng nghỉ ⇒ ngày GD liền trước) | Mẫu hợp đồng HNX (`hnx.vn`) |
| **Phương thức thanh toán & FSP** | **Tiền mặt.** `FSP` = bình quân số học chỉ số VN30 trong **30 phút cuối** ngày đáo hạn (15 phút khớp liên tục + 15 phút ATC), **loại trừ 3 giá trị cao nhất và 3 giá trị thấp nhất** của phiên liên tục | **Tiền mặt.** Giống VN30F: bình quân chỉ số VN100 trong 30 phút cuối, loại trừ 3 giá trị cao nhất & 3 giá trị thấp nhất phiên liên tục | **Chuyển giao vật chất.** $\text{Invoice Price} = FSP \times 10.000 \times CF + AI$ với $CF$ là hệ số chuyển đổi theo lãi suất danh nghĩa giả định 5% | Quy chế bù trừ & thanh toán phái sinh VSDC (`vsdc.vn`) |
| **Ký quỹ ban đầu (IM) & Tỷ lệ sử dụng TSKQ** | $IM = F \times \text{mult} \times N \times r_{IM}$. VSDC công bố định kỳ (tham chiếu phổ biến **`17%`** cho VN30F, **`2,5%`** cho VGB `[CẦN VERIFY mức hiện hành 12/2026]`). Tỷ lệ sử dụng TSKQ = $\frac{\text{KQ yêu cầu}}{\text{TSKQ hợp lệ}}$. **3 mức VSDC:** Mức 1 **`80%`** (cảnh báo), Mức 2 **`90%`** (cảnh báo cao), Mức 3 **`100%`** (đình chỉ mở mới). CTCK thường cài force sell sớm hơn (tham số nhập) | Giống cơ chế VSDC | Giống cơ chế VSDC (thêm ký quỹ giao nhận gần đáo hạn) | Quy chế bù trừ thanh toán phái sinh VSDC |
| **Lãi / lỗ vị thế hằng ngày (Variation Margin — VM)** | $VM_t = (P_{\text{tt}, t} - P_{\text{tt}, t-1}) \times \text{mult} \times N \times s$ ($s = +1$ Long, $-1$ Short; ngày mở thay $P_{\text{tt}, t-1}$ bằng giá khớp mở). Làm tròn đồng | Giống VN30F | Giống VN30F | Quy chế bù trừ VSDC |
| **Phí Sở & VSDC phái sinh** | Giao dịch HNX: **`2.700đ/HĐ`** (chỉ số); **`4.500đ/HĐ`** (TPCP). Quản lý vị thế qua đêm VSDC: **`2.550đ/HĐ/TK/ngày`** (bù trừ `2.550đ/HĐ`). Chưa gồm phí môi giới CTCK (tham số nhập) & VAT | `2.700đ/HĐ` + VSDC `2.550đ` | `4.500đ/HĐ` + VSDC `2.550đ` | Quyết định 1541/QĐ-BTC (hiệu lực **29/04/2025**) `[CẦN VERIFY phí quản lý TSKQ VSDC]` |
| **Thuế TNCN phái sinh** | $\text{Thuế} = 0,1\% \times \left(P_{\text{tt}} \times \text{mult} \times N \times \frac{r_{IM}}{2}\right)$ cho từng lần chuyển nhượng (mở/đóng/đáo hạn) | Giống VN30F | Giống VN30F | Thông tư 111/2013 & hướng dẫn thuế phái sinh; NĐ 253/2026/NĐ-CP Điều 54 khoản 5 giao Bộ Tài chính quy định riêng thuế phái sinh `[CẦN VERIFY thông tư mới; tool giữ công thức /2]` |
| **Basis & Giá lý thuyết (Cost-of-carry)** | $\text{Basis} = F - S$ (hoặc $S - F$, hiển thị rõ dấu). Giá lý thuyết: $F^* = S \cdot e^{(r - q)T}$ (gộp liên tục) hoặc $F^* = S \cdot [1 + (r - q)T]$ (lãi đơn) với $T = \text{days}/365$ | Giống VN30F | Giá lý thuyết trái phiếu: $F^* = \frac{B_0(1+r)^T - FV(C)}{CF}$ | Chuẩn giáo trình Phái sinh (Hull) |

#### 3.3.2. Chứng quyền có bảo đảm (Covered Warrant — CW) trên HOSE

| Luật nghiệp vụ | Công thức / Quy định | Nguồn | Hiệu lực |
|---|---|---|---|
| **Bước giá & biên độ trần/sàn CW** | Bước giá cố định **`10đ`**. $\text{Trần CW} = \lfloor \text{Ref}_{\text{CW}} + (\text{Trần}_{\text{CKCS}} - \text{Ref}_{\text{CKCS}})/k \rfloor_{10}$; $\text{Sàn CW} = \max\left(10,\ \lceil \text{Ref}_{\text{CW}} - (\text{Ref}_{\text{CKCS}} - \text{Sàn}_{\text{CKCS}})/k \rceil_{10}\right)$ với $k$ là tỷ lệ chuyển đổi (`k` CW : 1 CP) | Quy chế giao dịch chứng khoán niêm yết HOSE/VNX | 05/05/2025 (kế thừa quy chế HOSE) |
| **Giá trị nội tại, hoà vốn, đòn bẩy, premium** | Call: $IV = \frac{\max(S - K, 0)}{k}$; $\text{Hoà vốn} = K + P_{\text{CW}} \cdot k$; Đòn bẩy = $\frac{S}{P_{\text{CW}} \cdot k}$; $\text{Premium} = \frac{\text{Hoà vốn} - S}{S}$. (Put đối xứng: $K - S$, $\text{Hoà vốn} = K - P_{\text{CW}} \cdot k$) | Thông tư 107/2016/TT-BTC; tài liệu HOSE | 01/01/2017 |
| **Giá thanh toán khi đáo hạn (kiểu Châu Âu, thanh toán tiền)** | $S_{\text{tt}} = \frac{1}{5} \sum_{i=1}^{5} P_{\text{đóng cửa}, i}$ của **05 ngày giao dịch liền trước ngày đáo hạn** (không tính ngày đáo hạn; điều chỉnh nếu có GDKHQ trong 5 ngày này). Tiền thanh toán trước thuế = $Q \cdot \frac{\max(S_{\text{tt}} - K, 0)}{k}$ (Call) | Thông tư 107/2016/TT-BTC | 01/01/2017 |
| **Phí & thuế TNCN CW** | Phí Sở HOSE: **`0,018%`** giá trị giao dịch (QĐ 1541/QĐ-BTC). Thuế TNCN chuyển nhượng: **`0,1%`** trên giá bán từng lần. Khi đáo hạn thực hiện quyền: `0,1%` trên giá trị thanh toán `[CẦN VERIFY căn cứ tính 0,1% đáo hạn: trên tiền thanh toán hay trên giá CKCS × Q/k theo NĐ 253/2026]` | Quyết định 1541/QĐ-BTC (29/04/2025); Nghị định 253/2026/NĐ-CP (01/07/2026) | 29/04/2025 & 01/07/2026 |
| **Điều chỉnh CW khi CKCS chốt quyền (HOSE)** | QĐ 34/QĐ-SGDHCM Điều 9: khi CKCS trả cổ tức tiền, cổ tức CP, tăng vốn từ VCSH hoặc phát hành thêm, $K_{\text{mới}} = K_{\text{cũ}} \times (\text{Ref}_{\text{adj}} / \text{Ref}_{\text{before}})$ và $k_{\text{mới}} = k_{\text{cũ}} \times (\text{Ref}_{\text{adj}} / \text{Ref}_{\text{before}})$, dùng **giá tham chiếu đã làm tròn bước giá**; $K$ làm tròn đến đồng, tỷ lệ đến 4 số lẻ. Khi có nhiều sự kiện liên tiếp **không làm tròn $K$/tỷ lệ ở giữa**. Trường hợp tách/gộp: quy chế không nêu, theo quyết định riêng của Sở. Tổ chức phát hành công bố trong 24 giờ (mẫu NY.CW-05). **Trong 5 phiên tính giá thanh toán (Điều 12 khoản 1):** giá đóng cửa các phiên trước ngày GDKHQ “được điều chỉnh tương ứng”; tool áp cùng hệ số $\text{Ref}_{\text{adj}} / \text{Ref}_{\text{before}}$ `[CẦN XÁC NHẬN]` và hiện cảnh báo rõ trên UI | Quyết định 34/QĐ-SGDHCM ngày 20/01/2021 (Điều 9, Điều 12 khoản 1) | 20/01/2021 `[CẦN XÁC NHẬN công thức từng phiên Điều 12.1]` |
| **Định giá tham khảo Black-Scholes-Merton (BSM)** | Với cổ tức liên tục $q$ (hoặc trừ $PV(D)$ vào $S_0$): $d_1 = \frac{\ln(S^*/K) + (r - q + \sigma^2/2)T}{\sigma\sqrt{T}}$, $d_2 = d_1 - \sigma\sqrt{T}$. Call trên 1 CP: $C = S^* e^{-qT} N(d_1) - K e^{-rT} N(d_2)$. Giá lý thuyết 1 CW = $C / k$; $\text{Delta}_{\text{CW}} = \frac{e^{-qT} N(d_1)}{k}$ (tuỳ chọn cắt ở Phase 06 nếu thiếu thời gian) | Chuẩn Black-Scholes-Merton (đã kiểm ở `derivatives-option-pricing-and-otc-rate-calculators.js`) | Chuẩn tài chính |

---

### 3.4. Quỹ mở · Quỹ ETF · Giao dịch Repo

| Luật nghiệp vụ | Công thức / Quy định | Nguồn | Hiệu lực |
|---|---|---|---|
| **NAV & NAV/CCQ (Quỹ mở / Quỹ đóng)** | $\text{NAV} = \text{Tổng tài sản} - \text{Tổng nợ phải trả}$; $\text{NAV/CCQ} = \frac{\text{NAV}}{\text{Tổng số CCQ lưu hành}}$. Chiết khấu/thặng dư quỹ đóng & ETF = $\frac{P_{\text{thị trường}} - \text{NAV/CCQ}}{\text{NAV/CCQ}}$ | Thông tư 98/2020/TT-BTC Điều 2 & Điều 20 | 01/01/2021 |
| **Giá phát hành & số CCQ nhận (Quỹ mở)** | Theo Thông tư 98/2020/TT-BTC: Giá phát hành = $\text{NAV/CCQ} + \text{Phí phát hành}$. Trên thực tế bản cáo bạch các quỹ mở dùng 1 trong 2 cách (tool cho chọn): (1) **Trừ phí trên tiền nộp:** $\text{Phí} = M \cdot f_{\text{mua}}$, $N_{\text{CCQ}} = \frac{M - \text{Phí}}{\text{NAV/CCQ}}$; (2) **Cộng phí vào giá:** $N_{\text{CCQ}} = \frac{M}{\text{NAV/CCQ} \cdot (1 + f_{\text{mua}})}$ | Thông tư 98/2020/TT-BTC; thông lệ Bản cáo bạch quỹ mở | 01/01/2021 |
| **Giá mua lại & bậc phí theo thời gian nắm giữ** | $\text{Giá trị bán} = N_{\text{bán}} \cdot \text{NAV/CCQ}$; $\text{Phí mua lại} = \text{Giá trị bán} \cdot f_{\text{bán}}(\text{số ngày nắm giữ})$ (bậc phí là tham số nhập theo Bản cáo bạch). Tiền thực nhận = $\text{Giá trị bán} - \text{Phí mua lại} - \text{Thuế TNCN}$ | Thông tư 98/2020/TT-BTC | 01/01/2021 |
| **Thuế TNCN Quỹ mở (mốc 2 năm)** | **Nắm giữ < 2 năm:** thuế chuyển nhượng **`0,1%`** trên giá trị bán. **Nắm giữ từ đủ 2 năm trở lên (áp dụng từ 01/07/2026, tính cả CCQ mua trước 01/07/2026):** **miễn thuế TNCN (`0%`)**; nhiều đợt mua xác định thời gian nắm giữ theo nguyên tắc **FIFO** (mua trước bán trước). Lợi tức chia từ quỹ ĐTCK/quỹ BĐS được giảm 50% thuế | Luật Thuế TNCN 109/2025/QH15; Nghị định 253/2026/NĐ-CP Điều 43 | **01/07/2026** |
| **iNAV ETF** | $\text{iNAV} = \frac{\sum (q_i \cdot P_i) + \text{Tiền mặt} - \text{Nợ phải trả}}{\text{Số CCQ trong 1 lô ETF}}$ (cập nhật tham khảo trong phiên tối thiểu 15 giây/lần; không dùng làm giá hoán đổi chính thức). Phí Sở ETF trên HOSE: `0,018%` | Thông tư 98/2020/TT-BTC Khoản 5 Điều 2; QĐ 1541/QĐ-BTC | 01/01/2021 (TT 98); 29/04/2025 (QĐ 1541) |
| **Hiệu suất TWR & MWR (XIRR)** | **TWR (Time-Weighted Return):** $R_{\text{TWR}} = \prod_{i=1}^{k} (1 + r_i) - 1$ với $r_i = \frac{V_i^{\text{cuối}} - V_i^{\text{đầu}}}{V_i^{\text{đầu}}}$ giữa các lần nạp/rút. **MWR / XIRR:** nghiệm $r$ của $\sum_{i=0}^{m} \frac{CF_i}{(1 + r)^{(d_i - d_0)/365}} = 0$ (khớp tuyệt đối hàm Excel `XIRR`) | Chuẩn GIPS / CFA; Microsoft Learn — Excel `XIRR` function | Chuẩn quốc tế & Excel |
| **Repo trái phiếu** | **Lần 1:** $V_1 = GG \cdot (1 - H) \cdot KL$ với $H$ = tỷ lệ phòng vệ rủi ro (haircut; Thông tư 107/2020 quy định TPCP kỳ hạn còn lại `< 5 năm`: **`5%`**, `≥ 5 năm`: **`10%`**; giao dịch thị trường tự thoả thuận nhập tay). **Lần 2:** $L = V_1 \cdot r_{\text{repo}} \cdot \frac{\text{days}}{B}$, $V_2 = V_1 + L$ ($B = 365$ cho Act/365F, hoặc Act/Act theo TT 30/2019 Điều 19). Tính ngược lãi suất: $r_{\text{repo}} = \frac{V_2 - V_1}{V_1} \cdot \frac{B}{\text{days}}$. Coupon phát sinh trong kỳ thuộc bên bán (trừ khi thoả thuận khác) | Thông tư 30/2019/TT-BTC Điều 19–20; Thông tư 107/2020/TT-BTC Điều 12–13 (sửa bởi TT 12/2023/TT-BTC) | 15/07/2019 (TT 30); 05/02/2021 (TT 107) `[CẦN VERIFY phí Sở repo theo kỳ hạn trong QĐ 1541]` |

---

### 3.5. Bảng ngày nghỉ sàn 2025–2027 & Quy tắc lịch giao dịch `T+n`

#### 3.5.1. Quy tắc chung cho module `TradingDays` (Phase 02)

- **Ngày giao dịch hợp lệ:** Thứ Hai đến Thứ Sáu và **không** nằm trong bảng ngày nghỉ sàn `CLOSED[year]`.
- **Ngày làm bù rơi vào Thứ Bảy** (ví dụ `2025-04-26`, `2026-01-10`, `2026-08-22`): các Sở Giao dịch Chứng khoán (HOSE/HNX) **không tổ chức giao dịch** ⇒ vẫn là `weekend` (`ok: false`).
- **Năm nằm ngoài bảng `CLOSED` (trước 2025 hoặc từ 2028 trở đi):** suy dự kiến từ `Holidays.of(...)` (các ngày nghỉ luật định: `01/01`, Giao thừa–Mùng 3 Tết ÂL + bổ sung đủ 5 ngày làm việc Tết, Giỗ Tổ `10/3 ÂL`, `30/04`, `01/05`, `27/07` từ 2027, `02/09` + 1 ngày liền kề, `24/11` từ 2026) + nghỉ bù Thứ Hai khi rơi vào Thứ Bảy/Chủ Nhật, và gắn cờ `estimated: true` (UI hiển thị dấu `*` + ghi chú "dự kiến").
- **Quy ước điều chỉnh ngày nghỉ (`adjust(jd, rule)`):**
  - `following`: lùi sang ngày giao dịch kế tiếp gần nhất.
  - `modified-following`: như `following`, nhưng nếu ngày đó nhảy sang tháng dương lịch mới thì tiến về ngày giao dịch liền trước trong cùng tháng.
  - `preceding`: tiến về ngày giao dịch liền trước gần nhất (dùng cho ngày đáo hạn HĐTL VN30F/VN100F/VGB).

#### 3.5.2. Bảng ngày nghỉ sàn chính thức 2025–2027 (chỉ liệt kê ngày Thứ Hai–Thứ Sáu; Thứ Bảy/Chủ Nhật tự loại)

| Năm | Ngày ISO (`YYYY-MM-DD`) | Thứ | Dịp lễ / Lý do | Ghi chú & Nguồn |
|---|---|---|---|---|
| **2025** | `2025-01-01` | Tư | Tết Dương lịch 2025 | Thông báo lịch nghỉ GD 2025 của HOSE/HNX (`hnx.vn`); GD lại `2025-01-02` |
| **2025** | `2025-01-27` .. `2025-01-31` (5 ngày) | Hai–Sáu | Tết Nguyên đán Ất Tỵ (28 Chạp – Mùng 3 Tết) | Thông báo HOSE/HNX (`hnx.vn`, `thuvienphapluat.vn`); nghỉ liền 9 ngày gồm cuối tuần; GD lại `2025-02-03` |
| **2025** | `2025-04-07` | Hai | Giỗ Tổ Hùng Vương 10/3 ÂL (đúng ngày lễ) | Thông báo HOSE/HNX; GD lại `2025-04-08` |
| **2025** | `2025-04-30`, `2025-05-01`, `2025-05-02` (3 ngày) | Tư–Sáu | 30/4 & 1/5 + hoán đổi ngày `02/05` | Thông báo HOSE/HNX (`hnx.vn`); làm bù T7 `2025-04-26` **không GD**; GD lại `2025-05-05` |
| **2025** | `2025-09-01`, `2025-09-02` (2 ngày) | Hai–Ba | Lễ Quốc khánh 2/9 | Thông báo HOSE/HNX (`nhandan.vn`); GD lại `2025-09-03` |
| **2026** | `2026-01-01`, `2026-01-02` (2 ngày) | Năm–Sáu | Tết Dương lịch 2026 + hoán đổi ngày `02/01` | Thông báo điều chỉnh HOSE/HNX (`hnx.vn`, `vietstock.vn`, `cafef.vn`); làm bù T7 `2026-01-10` **không GD**; GD lại `2026-01-05` |
| **2026** | `2026-02-16` .. `2026-02-20` (5 ngày) | Hai–Sáu | Tết Nguyên đán Bính Ngọ (29 Chạp – Mùng 4 Tết) | Thông báo HOSE/HNX (`hnx.vn`, `vietstock.vn`); GD lại `2026-02-23` |
| **2026** | `2026-04-27` | Hai | Giỗ Tổ Hùng Vương 10/3 ÂL (nghỉ bù CN 26/04) | Thông báo HOSE/HNX (`hnx.vn`); GD lại `2026-04-28` |
| **2026** | `2026-04-30`, `2026-05-01` (2 ngày) | Năm–Sáu | 30/4 & 1/5 | Thông báo HOSE/HNX (`hnx.vn`); GD lại `2026-05-04` |
| **2026** | `2026-08-31`, `2026-09-01`, `2026-09-02` (3 ngày) | Hai–Tư | Lễ Quốc khánh 2/9 + hoán đổi ngày `31/08` | Thông báo HOSE/HNX (`hnx.vn`); làm bù T7 `2026-08-22` **không GD**; GD lại `2026-09-03` |
| **2026** | `2026-11-24` | Ba | Ngày Văn hóa Việt Nam | Thông báo bổ sung HOSE/HNX (`hnx.vn`); GD lại `2026-11-25` |
| **2027** | `2027-01-01` | Sáu | Tết Dương lịch 2027 | Thông báo HOSE/HNX (`hnx.vn`); GD lại `2027-01-04` |
| **2027** | `2027-02-04`, `2027-02-05`, `2027-02-08`, `2027-02-09`, `2027-02-10` (5 ngày) | Năm–Sáu, Hai–Tư | Tết Nguyên đán Đinh Mùi (28 Chạp – Mùng 5 Tết) | Thông báo HOSE/HNX (`hnx.vn`, `cafef.vn`); T7 06/02 & CN 07/02 tự loại; GD lại `2027-02-11` |
| **2027** | `2027-04-16` | Sáu | Giỗ Tổ Hùng Vương 10/3 ÂL | Thông báo HOSE/HNX (`hnx.vn`, `cafef.vn`); GD lại `2027-04-19` |
| **2027** | `2027-04-30`, `2027-05-03` (2 ngày) | Sáu, Hai | 30/4 & nghỉ bù 1/5 (1/5 rơi vào T7 `2027-05-01`) | Thông báo HOSE/HNX (`hnx.vn`, `cafef.vn`); GD lại `2027-05-04` |
| **2027** | `2027-07-27` | Ba | Ngày Tổ quốc tri ân và Ngày Thương binh, liệt sĩ | Thông báo HOSE/HNX (`hnx.vn`, `cafef.vn`) `[CẦN VERIFY công văn gốc trên hsx.vn]` |
| **2027** | `2027-09-02`, `2027-09-03` (2 ngày) | Năm–Sáu | Lễ Quốc khánh 2/9 | Thông báo HOSE/HNX (`hnx.vn`, `cafef.vn`); GD lại `2027-09-06` `[CẦN VERIFY có hoán đổi thêm không]` |
| **2027** | `2027-11-24` | Tư | Ngày Văn hóa Việt Nam | Thông báo HOSE/HNX (`hnx.vn`, `cafef.vn`) |

#### Dữ liệu chuẩn `CLOSED` cho Phase 02 (`trading-days-vn.js`)

```text
2025 (12 ngày): 2025-01-01, 2025-01-27, 2025-01-28, 2025-01-29, 2025-01-30, 2025-01-31,
                2025-04-07, 2025-04-30, 2025-05-01, 2025-05-02, 2025-09-01, 2025-09-02
2026 (14 ngày): 2026-01-01, 2026-01-02, 2026-02-16, 2026-02-17, 2026-02-18, 2026-02-19,
                2026-02-20, 2026-04-27, 2026-04-30, 2026-05-01, 2026-08-31, 2026-09-01,
                2026-09-02, 2026-11-24
2027 (13 ngày): 2027-01-01, 2027-02-04, 2027-02-05, 2027-02-08, 2027-02-09, 2027-02-10,
                2027-04-16, 2027-04-30, 2027-05-03, 2027-07-27, 2027-09-02, 2027-09-03,
                2027-11-24
```

---

## 4. Ca đối chiếu (Independent Test Benchmarks)

> Các phase 02–07 chuyển trực tiếp từng ca dưới đây thành automated unit test (`node --test`). Sai số mặc định: `≤ 1e-6` cho hàm chuẩn Excel/tỷ lệ, `≤ 1 đồng` cho số tiền VND làm tròn.

### 4.1. Nhóm Trái phiếu (9 ca)

| Mã ca | Bài toán | Đầu vào | Đáp số kỳ vọng | Nguồn độc lập |
|---|---|---|---|---|
| **B-01** | `PRICE` (Clean, Dirty, AI — basis 0) | Settle `2008-02-15`, Mat `2017-11-15`, `c = 5,75%`, `y = 6,50%`, `R = 100`, `f = 2`, `basis = 0` (US 30/360) | Clean = **`94,634362`** (`$94,63`); AI = `1,437500`; Dirty = `96,071862` (`N=20, A=90, E=180`) | Microsoft Support — `PRICE` function official example |
| **B-02** | `YIELD` (tính ngược YTM — basis 0) | Settle `2008-02-15`, Mat `2016-11-15`, `c = 5,75%`, Clean = `95,04287`, `R = 100`, `f = 2`, `basis = 0` | YTM = **`6,5000%`** (`0,065`, sai số `≤ 1e-5`) | Microsoft Support — `YIELD` function official example |
| **B-03** | `ACCRINT` (lãi dồn tích — basis 0) | Issue `2008-03-01`, First Int `2008-08-31`, Settle `2008-05-01`, `c = 10%`, Par = `1.000`, `f = 2`, `basis = 0` | AI = **`16,666667`** (`$16,67`) | Microsoft Support — `ACCRINT` function official example |
| **B-04** | `COUPPCD / COUPNCD / COUPDAYS / COUPNUM` (basis 1) | Settle `2007-01-25`, Mat `2008-11-15`, `f = 2`, `basis = 1` (Act/Act) | `PCD = 2006-11-15`; `NCD = 2007-05-15`; `COUPDAYS = 181`; `COUPNUM = 4` | Microsoft Support — `COUPDAYS`, `COUPNCD`, `COUPPCD`, `COUPNUM` official examples |
| **B-05** | `DURATION` & `MDURATION` (basis 1) | Settle `2008-01-01`, Mat `2016-01-01`, `c = 8%`, `y = 9%`, `f = 2`, `basis = 1` | Macaulay = **`5,993775`** năm; Modified = **`5,735670`** năm (`5,735669813`) | Microsoft Support — `MDURATION` / `DURATION` official example |
| **B-06** | TPCP trả lãi hằng năm (`GG` theo TT 107/2020) | MG `100.000đ`, `c = 6,0%`, `f = 1`, Issue `2024-06-15`, Mat `2029-06-15`, Settle `2026-09-15`, `YTM = 5,5%`, Act/Act | `A = 92`, `E = 365`, `DSC = 273`, `N = 3`; AI = `1.512,33đ`; Clean = `101.213,63đ`; Dirty = `102.725,96đ`; **`GG` làm tròn xuống = `102.725đ`** | Điều 13 Thông tư 107/2020/TT-BTC (kiểm khớp `PRICE` basis 1) |
| **B-07** | TPRL lãi dồn tích Act/365F + phí Sở QĐ 1541 | MG `100.000.000đ`, `c = 9,5%`, `f = 2`, PCD `2026-03-15`, Settle T+0 `2026-06-19` (Thứ Sáu, `96` ngày), Act/365F; bán 10 TP tại giá sạch `100.500.000đ` | AI/TP = `2.498.630,14đ` → làm tròn **`2.498.630đ`**; Dirty/TP = `102.998.630đ`; Tổng GTGD = `1.029.986.300đ`; Phí Sở `0,0054%` = **`55.619đ`**; Thuế bán `0,1%` = **`1.029.986đ`** | Thông lệ VSDC (Act/365F); QĐ 1541/QĐ-BTC; NĐ 253/2026/NĐ-CP |
| **B-08** | Trái phiếu thả nổi + coupon rơi vào Thứ Bảy | MG `100.000.000đ`, `r_ref = 6,5%`, `spread = 2,5%` ⇒ `c = 9,0%`, kỳ `2026-02-15` → `2026-08-15` (`181` ngày), Act/365F; ngày đến hạn `2026-08-15` rơi vào Thứ Bảy, quy tắc `Following Unadjusted` | Coupon kỳ = `100.000.000 × 9% × 181 / 365` = `4.463.013,70đ` → làm tròn **`4.463.014đ`**; ngày chi trả thực tế dời sang **`2026-08-17` (Thứ Hai)** nhưng tiền lãi không tăng thêm | Thông lệ thanh toán lãi VSDC |
| **B-09** | Giá theo kỳ hạn nắm giữ (D-Bond 2022, lãi đơn `/365`) | Mẫu `?demo=bond-holding-term` (5.000 TP, MG `100.000đ`, mua `102.049đ`, phí mua `0,2%`, coupon ròng `49.875.000đ`, kỳ hạn `365` ngày, lợi suất mục tiêu `8,80%`, phí bán `0,1%`, thuế bán `0,1%`) | Tiền vào **`511.245.000đ`**, coupon ròng **`49.875.000đ`**, tiền bán cần nhận **`506.359.560đ`**, giá bán **`101.373,285` → `101.373đ/TP`**, thực nhận **`506.358.135đ`**, lợi suất thật **`8,7997%`** (`8,80%`) | Biểu mẫu D-Bond 2022 (`bond-price-by-holding-term.test.js`) |

### 4.2. Nhóm Cổ phiếu (9 ca)

| Mã ca | Bài toán | Đầu vào | Đáp số kỳ vọng | Nguồn độc lập |
|---|---|---|---|---|
| **E-01** | Phí, thuế & lãi ròng 1 vòng mua–bán HOSE | Mua 1.000 CP @ `35.000đ` (phí CTCK `0,15%`, trong đó Sở `0,027%`); bán 1.000 CP @ `38.000đ` (phí `0,15%`, thuế `0,1%`) | Tiền mua gồm phí = **`35.052.500đ`** (phí `52.500đ`, Sở `9.450đ`); Tiền bán ròng = **`37.905.000đ`** (phí `57.000đ`, thuế `38.000đ`); Lãi ròng = **`2.852.500đ`** (`+8,1378%`) | QĐ 1541/QĐ-BTC; Điều 54 NĐ 253/2026/NĐ-CP |
| **E-02** | Giá vốn bình quân (WAC) & lãi/lỗ thực hiện | Mua 1.000 @ `20.000` (phí `0,15%`); mua 2.000 @ `23.000` (phí `0,15%`); bán 1.500 @ `25.000` (phí `0,15%`, thuế `0,1%`) | Tổng vốn 3.000 CP = `66.099.000đ` ⇒ `WAC` = **`22.033đ/CP`**; Thu ròng bán 1.500 CP = `37.406.250đ`; Lãi đã thực hiện = **`4.356.750đ`**; Còn 1.500 CP giá vốn `22.033đ` | Chuẩn WAC |
| **E-03** | Điều chỉnh giá ngày GDKHQ (3 sub-case) | (a) `P = 54.000`, cổ tức tiền `750đ`, thưởng `2:1` (`0,5`). (b) `P = 81.000`, tiền `1.000đ`, thưởng `10:2`, quyền mua `10:8` giá `30.000đ`. (c) `P = 20.000`, quyền mua `2:1` giá `25.000đ` (cao hơn thị giá) | (a) `P_adj` = **`35.500đ`**. (b) `P_adj` = **`52.000đ`**, giá trị quyền/CP mới = **`22.000đ`**, trên 1 CP cũ = **`17.600đ`**. (c) Không điều chỉnh: **`20.000đ`**, trần/sàn **`21.400 / 18.600`**, giá trị quyền `0đ` | (a)(b) Đề chuẩn `DACB C17` & `OT01 C61` (đã xác minh ở `researcher-261130-1511-trading-calculation-types.md`); (c) QĐ 17/QĐ-HĐTV Điều 32 khoản 4 |
| **E-04** | Trần · sàn · bước giá HOSE / HNX / UPCoM | (a) HOSE `ref = 78.800` (±7%); (b) HOSE qua ranh giới bước giá `ref = 9.950` (±7%); (c) HNX `ref = 12.300` (±10%); (d) UPCoM `ref = 10.000` (±15%) | (a) **`84.300 / 73.300`**; (b) `rawC=10.646,5` (bước 50) → trần **`10.600`**, `rawF=9.253,5` (bước 10) → sàn **`9.260`**; (c) **`13.500 / 11.100`**; (d) **`11.500 / 8.500`** | Quy chế VNX/HOSE KRX 05/05/2025; `T-RND-1` CĐ4 VHM; `PriceRule` |
| **E-05** | Ký quỹ cổ phiếu: call, bổ sung & force sell | 2.000 CP mua @ `100.000đ`, `IMR = 50%` (nợ `100.000.000đ`), `MMR = 30%`, `force sell = 25%`; giá hiện tại `70.000đ` | Tài sản thực có = `40tr`, tỷ lệ thực tế = **`28,5714%`** (`< 30%`); Nộp bổ sung về 30% = **`2.000.000đ`**; Giá call = **`71.428,57đ`**; Giá force sell = **`66.666,67đ`** | QĐ 87/QĐ-UBCK; `OT01 C4` (`T-MG-2`) |
| **E-06** | Cổ tức tiền mặt sau thuế TNCN 5% | 5.000 CP, tỷ lệ cổ tức `15%` mệnh giá `10.000đ` (`1.500đ/CP`), thuế `5%` | Trước thuế = `7.500.000đ`; Thuế TNCN = **`375.000đ`**; Thực nhận = **`7.125.000đ`** | Luật Thuế TNCN 109/2025/QH15; TT 111/2013 Điều 10 |
| **E-07** | Bán CP nhận từ cổ tức bằng cổ phiếu | Mua 1.000 CP @ `30.000đ`, nhận 1.000 CP cổ tức, bán 2.000 CP @ `35.000đ`; phí `0%`, thuế bán `0,1%`, thuế cổ tức `5%` | Thuế = `70.000đ` + 1.000 × `10.000đ` × `5%` = **`570.000đ`**; Lãi đã thực hiện = **`39.430.000đ`** (WAC và FIFO bằng nhau). Bán 600 CP trước thì cả 600 là CP cổ tức | NĐ 253/2026/NĐ-CP Điều 52 khoản 4 |
| **E-08** | Gói môi giới 0% | Mua 1.000 CP @ `35.000đ`, bán @ `38.000đ` trên HOSE, phí môi giới `0%` (gồm phí Sở) | Phí mua = **`9.450đ`**, phí bán = **`10.260đ`** (đúng bằng phí Sở `0,027%`), khớp Đối chiếu CSV | QĐ 1541/QĐ-BTC |
| **E-09** | Đối chiếu số thực tế & gợi ý nguyên nhân kiểm lại | Lệnh bán HOSE 1.000 CP @ `38.000đ` (phí `0,15%` = `57.000đ`, thuế `0,1%` = `38.000đ`, tiền ròng `37.905.000đ`); thay `Phí TT` = `76.000đ` (tương ứng `0,20%`) hoặc `AI/TP TT` TPRL theo basis khác / ngày khác | Báo `Lệch`, `Δ = +19.000đ`; gợi ý “Có thể do mức phí 0,200%” (chỉ nêu phương án tính lại khớp trong dung sai `1 đ`; không khớp ghi “Chưa rõ nguyên nhân”) | `batch-actual.test.js` (VI/EN) |

### 4.3. Nhóm Phái sinh & Chứng quyền (8 ca)

| Mã ca | Bài toán | Đầu vào | Đáp số kỳ vọng | Nguồn độc lập |
|---|---|---|---|---|
| **D-01** | VN30F — IM & VM luỹ kế nhiều ngày | Long `2` HĐ VN30F @ `1.200,0`, `mult = 100.000đ`, `IM = 17%`; đóng ngày 1 = `1.215,5`, đóng ngày 2 = `1.190,0` | `IM` = **`40.800.000đ`**; `VM1` = **`+3.100.000đ`**; `VM2` = **`-5.100.000đ`**; Luỹ kế = **`-2.000.000đ`** | CCTC tr.39 (`dv-futures`); Quy chế VSDC |
| **D-02** | VN30F — Tỷ lệ sử dụng TSKQ, thuế & phí QĐ 1541 | `5` HĐ @ `1.300,0`, `IM = 17%`, `TSKQ = 125.000.000đ` | `IM` = `110.500.000đ`; Tỷ lệ sử dụng = **`88,40%`** (**Cảnh báo mức 1**, `≥ 80%`); Thuế 1 chiều = **`55.250đ`**; Phí Sở HNX = **`13.500đ`**; Phí QL vị thế VSDC = **`12.750đ/ngày`** | Quy chế VSDC (80%/90%/100%); QĐ 1541/QĐ-BTC |
| **D-03** | VN30F — Ngày đáo hạn rơi vào Tết & FSP | (a) Kỳ hạn `2026-02` (T5 tuần 3 là `2026-02-19` = Mùng 3 Tết Bính Ngọ). (b) Chuỗi 10 chỉ số phiên liên tục `[1298, 1299, 1300, 1301, 1302, 1303, 1304, 1305, 1306, 1320]` + ATC `1304` (bỏ 3 cao nhất `1320,1306,1305` và 3 thấp nhất `1298,1299,1300` ⇒ còn 4 điểm + 1 ATC) | (a) Đáo hạn lùi về **`2026-02-13` (Thứ Sáu)**; (b) `FSP` = `(1301+1302+1303+1304+1304)/5` = **`1.302,80`** | Mẫu hợp đồng HNX; Quy chế VSDC; lịch nghỉ HNX 2026 |
| **D-04** | VGB 5Y — IM, VM & Invoice Price với CF | Long `3` HĐ @ `105.000đ`, `mult = 10.000`, `IM = 2,5%`, giá đóng = `105.450đ`; giao hàng: `FSP = 105.500đ`, `CF = 1,0425`, `AI = 25.000.000đ/HĐ` | `IM` = **`78.750.000đ`**; `VM` = **`+13.500.000đ`**; Invoice Price / 1 HĐ = **`1.124.837.500đ`** | Mẫu HĐTL TPCP HNX & Quy chế thanh toán VSDC |
| **D-05** | Basis & Giá lý thuyết HĐTL chỉ số | `S = 1.300`, `F_tt = 1.308`, `r = 5%`, `q = 2%`, `45` ngày (`T = 45/365`) | Basis `(F − S)` = **`+8,0`**; Giá lý thuyết gộp liên tục = **`1.304,82`**; lãi đơn = **`1.304,81`** | Chuẩn Cost-of-carry (Hull) |
| **D-06** | CW — Hoà vốn, đòn bẩy, trần/sàn & thanh toán đáo hạn | Call `K = 50.000`, `k = 5`, `P_CW = 2.000`, `S = 56.000` (HOSE ref `56.000` → trần `59.900`, sàn `52.100`), `Q = 1.000`; 5 giá đóng cửa trước đáo hạn `[58.000, 59.000, 60.000, 61.000, 62.000]` | Nội tại = **`1.200đ`**; Hoà vốn = **`60.000đ`**; Đòn bẩy = **`5,60×`**; Premium = **`7,1429%`**; Trần/sàn CW = **`2.780 / 1.220đ`**; `S_tt = 60.000` ⇒ Tiền đáo hạn trước thuế = **`2.000.000đ`**, thuế `0,1%` = `2.000đ`, thực nhận **`1.998.000đ`** | Thông tư 107/2016/TT-BTC; Quy chế HOSE; `dv-cw` |
| **D-07** | CW — Giá lý thuyết Black-Scholes-Merton & Delta | `S0 = 92.500`, `K = 100.000`, `r = 12%`, `σ = 52,3%`, `T = 1/12` năm, `q = 0`, tỷ lệ `k = 4` | Call 1 CP = **`3.082,06đ`** (`d1 = -0,3786`, `d2 = -0,5296`, `N(d1) = 0,3525`); Giá lý thuyết 1 CW = **`770,52đ`**; `Delta_CW` = **`0,0881`** | Giáo trình Phái sinh (`ps-bsm`, `expect: 3082.06`) |
| **D-08** | CW — Điều chỉnh K & tỷ lệ chuyển đổi (QĐ 34/QĐ-SGDHCM) | (a) `31.850 → 28.950`, `K = 29.000`, `k = 2`. (b) Liên tiếp 2 sự kiện: tiền `500đ` (`27.850 → 27.350`, 11/05/2026) rồi CP `10%` (`26.350 → 23.950`, 25/05/2026), `K = 29.500 / 32.999 / 28.000`, `k = 4` | (a) `K = 26.359đ`, `k = 1,8179`. (b) `K = 26.332 / 29.455 / 24.993đ`, `k = 3,5704` (nối bằng số chính xác; làm tròn giữa bước cho `26.331`) | Số đối chiếu thực tế theo QĐ 34/QĐ-SGDHCM Điều 9 (mẫu NY.CW-05) |

### 4.4. Nhóm Quỹ / ETF / Repo (6 ca)

| Mã ca | Bài toán | Đầu vào | Đáp số kỳ vọng | Nguồn độc lập |
|---|---|---|---|---|
| **F-01** | NAV/CCQ & mua CCQ quỹ mở | (a) TS `1.500.000.000đ`, Nợ `500.000.000đ`, `2.000.000` CCQ. (b) Mua `100.000.000đ` tại `NAV/CCQ = 25.000đ`, phí phát hành `1%` | (a) `NAV = 1 tỷ`, `NAV/CCQ` = **`500đ`**. (b) Cách 1 (trừ phí từ tiền nộp): phí `1.000.000đ`, nhận **`3.960,00` CCQ**; Cách 2 (cộng vào giá): giá phát hành `25.250đ`, nhận **`3.960,40` CCQ** | `DACB C24` (`T-NAV-1`); Thông tư 98/2020/TT-BTC |
| **F-02** | Phí mua lại theo bậc & miễn thuế ≥ 2 năm | Bán `4.000` CCQ tại `NAV = 28.000đ` (GT `112.000.000đ`), bán ngày `2026-08-03` (Thứ Hai): (a) giữ `200` ngày (bậc `< 1 năm`: phí `1,5%`, thuế `0,1%`); (b) giữ `750` ngày (`≥ 2 năm`: phí `0%`, thuế `0%`) | (a) Phí `1.680.000đ`, thuế `112.000đ`, thực nhận **`110.208.000đ`**; (b) Phí `0đ`, thuế **`0đ`** (miễn theo NĐ 253), thực nhận **`112.000.000đ`** | Thông tư 98/2020/TT-BTC; Điều 43 Nghị định 253/2026/NĐ-CP |
| **F-03** | iNAV ETF & thặng dư thị trường | 1 lô = `100.000` CCQ; rổ: `20.000×30.000 + 30.000×40.000 + 10.000×50.000 = 2.300.000.000đ`, tiền mặt `+200.000.000đ`, nợ `-50.000.000đ`; giá thị trường `24.800đ` | `NAV` lô = `2.450.000.000đ`; `iNAV` = **`24.500đ/CCQ`**; Thặng dư (premium) = **`+1,2245%`** | Thông tư 98/2020/TT-BTC Khoản 5 Điều 2 |
| **F-04** | Hiệu suất TWR | 3 tiểu kỳ lợi suất `+5,0%`, `-2,0%`, `+8,0%` | `TWR` = **`+11,1320%`** (`0,11132`) | Chuẩn GIPS / CFA (`perf-ratios`) |
| **F-05** | Hiệu suất MWR / `XIRR` | Dòng tiền `[-10000, 2750, 4250, 3250, 2750]` tại các ngày `['2008-01-01', '2008-03-01', '2008-10-30', '2009-02-15', '2009-04-01']` | `XIRR` = **`37,336254%`** (`0,373362535`, sai số `≤ 1e-6`) | Microsoft Support — `XIRR` function official example |
| **F-06** | Repo trái phiếu (2 sub-case) | (a) TPCP `GG = 102.500đ`, kỳ hạn còn lại 4 năm ⇒ `H = 5%`, `KL = 10.000`, `r_repo = 4,5%`, `14` ngày, Act/365F. (b) `V1 = 10 tỷ`, `r = 5%`, `73` ngày, Act/365F | (a) `V1` = **`973.750.000đ`**, lãi repo = **`1.680.719đ`**, `V2` = **`975.430.719đ`**. (b) `L = 0,1 tỷ`, `V2` = **`10,1 tỷ`** (tính ngược `r = 5,00%`) | Thông tư 107/2020/TT-BTC Điều 12–13; `dv-repo` |

### 4.5. Nhóm Lịch giao dịch `T+n` & Ngày nghỉ sàn 2025–2027 (6 ca)

| Mã ca | Bài toán | Đầu vào | Đáp số kỳ vọng | Nguồn độc lập |
|---|---|---|---|---|
| **C-01** | T+1 / T+2 xuyên Tết Ất Tỵ 2025 | `T = 2025-01-24` (Thứ Sáu, phiên cuối trước Tết) | `T+1 = 2025-02-03` (Thứ Hai); `T+2 = 2025-02-04` (Thứ Ba) | Thông báo lịch nghỉ 2025 HOSE/HNX |
| **C-02** | Hoán đổi 30/4–1/5/2025 & Thứ Bảy làm bù | `T = 2025-04-29` (Thứ Ba); kiểm `isTradingDay('2025-04-26')` | `T+1 = 2025-05-05` (Thứ Hai); `T+2 = 2025-05-06` (Thứ Ba); `2025-04-26` ⇒ `ok: false, reason: 'weekend'` | Thông báo lịch nghỉ 2025 HOSE/HNX |
| **C-03** | Hoán đổi Tết Dương lịch 2026 (`02/01` nghỉ) | `T = 2025-12-31` (Thứ Tư); kiểm `isTradingDay('2026-01-10')` | `T+1 = 2026-01-05` (Thứ Hai); `T+2 = 2026-01-06` (Thứ Ba); `2026-01-10` ⇒ `ok: false` | Thông báo điều chỉnh lịch nghỉ 2026 HOSE/HNX |
| **C-04** | Tết Bính Ngọ 2026 & Ngày Văn hóa VN `24/11/2026` | (a) `T = 2026-02-13` (T6); (b) `T = 2026-11-23` (T2) | (a) `T+1 = 2026-02-23`, `T+2 = 2026-02-24`; (b) `T+1 = 2026-11-25`, `T+2 = 2026-11-26` | Thông báo lịch nghỉ 2026 HOSE/HNX |
| **C-05** | Hoán đổi Quốc khánh 2026 (`31/08–02/09`) & Đếm ngày GD | `T = 2026-08-28` (T6); `countTradingDays('2026-08-28', '2026-09-04')` | `T+1 = 2026-09-03` (Thứ Năm); `T+2 = 2026-09-04` (Thứ Sáu); số ngày giao dịch bước qua = **`2`** | Thông báo lịch nghỉ 2026 HOSE/HNX |
| **C-06** | Tết Đinh Mùi 2027, ngày nghỉ mới `27/07` & `adjust()` | (a) `T = 2027-02-03` (T4); (b) `adjust('2027-07-27', 'following')`; (c) `adjust('2027-01-01', 'preceding')`; (d) `adjust('2026-01-31', 'modified-following')` | (a) `T+1 = 2027-02-11`, `T+2 = 2027-02-12`; (b) `2027-07-28`; (c) `2026-12-31`; (d) **`2026-01-30`** (Thứ Sáu vì T2 `2026-02-02` sang tháng mới) | Thông báo lịch nghỉ 2027 HOSE/HNX; chuẩn ISDA Business Day Convention |

---

## 5. Nguồn chính thức & URL cần người dùng mở trực tiếp (khi trang chặn bot / cần đối chiếu bản gốc)

Một số cổng văn bản và trang Sở/VSDC chặn truy cập trực tiếp hoặc chỉ cho tải PDF đính kèm. Khi cần xác minh các mục `[CẦN VERIFY]`, người dùng mở trực tiếp các URL gốc sau:

- **Văn bản pháp luật (Cổng TTĐT Chính phủ / Bộ Tài chính / UBCKNN):**
  - Thông tư 30/2019/TT-BTC (giao dịch công cụ nợ): `https://vanban.chinhphu.vn` (tra số hiệu `30/2019/TT-BTC`)
  - Thông tư 107/2020/TT-BTC & Thông tư 12/2023/TT-BTC (mua lại có kỳ hạn TPCP, công thức `GG` Điều 13): `https://vanban.chinhphu.vn` (tra `107/2020/TT-BTC`, `12/2023/TT-BTC`)
  - Thông tư 83/2024/TT-BTC & Quyết định 1541/QĐ-BTC (biểu giá dịch vụ Sở/VSDC từ 2025): `https://ssc.gov.vn` (tra `1541/QĐ-BTC`)
  - Thông tư 42/2025/TT-BTC (bãi bỏ TT 102/2021/TT-BTC): `https://vanban.chinhphu.vn` (tra `42/2025/TT-BTC`)
  - Luật Thuế TNCN 109/2025/QH15 & Nghị định 253/2026/NĐ-CP (hiệu lực 01/07/2026): `https://vanban.chinhphu.vn` (tra `253/2026/NĐ-CP`); bản Công báo số 402 ngày 16/07/2026: `https://congbaocdn.chinhphu.vn/180507251028987904/2026/7/16/469959-1784171413_v1_1784174315_signed.pdf`
- **Quy chế Sở & VSDC (thường yêu cầu tải PDF trực tiếp trên trình duyệt):**
  - Bộ 5 Quy chế VNX cho KRX (05/05/2025) & Lịch nghỉ giao dịch HOSE: `https://www.hsx.vn` (mục *Văn bản pháp quy* và *Thông báo lịch nghỉ giao dịch*)
  - Quy chế công cụ nợ, TPRL, HĐTL VN30F/VN100F/VGB & Lịch nghỉ HNX: `https://www.hnx.vn` (mục *Văn bản pháp quy* và *Tin tức – Thông báo*)
  - Quy chế bù trừ thanh toán phái sinh, mức ký quỹ IM hiện hành & thực hiện quyền trái phiếu: `https://www.vsdc.vn`
- **Hàm tài chính Excel chuẩn đối chiếu:**
  - `https://support.microsoft.com/en-us/office/price-function-3ea9deac-8dfa-436f-a7c8-17ea02c21b0a`
  - `https://support.microsoft.com/en-us/office/yield-function-f5f5ca43-c4bd-434f-8bd2-ed3c9727a4fe`
  - `https://support.microsoft.com/en-us/office/accrint-function-fe45d089-6722-4fb3-9379-e1f911d8dc74`
  - `https://support.microsoft.com/en-us/office/duration-function-b254ea57-eadc-4602-a86a-c8e369334038`
  - `https://support.microsoft.com/en-us/office/mduration-function-b3786a69-4f20-469a-94ad-33e5b90a763c`
  - `https://support.microsoft.com/en-us/office/coupdays-function-cc64380b-315b-4e7b-950c-b30b0a76f671`
  - `https://support.microsoft.com/en-us/office/xirr-function-de1242ec-6477-445b-b11b-a303ad9adc9d`

---

## 6. Chưa hỗ trợ (Ngoài phạm vi)

Các nội dung sau **không** nằm trong phạm vi bản hiện tại và phải hiển thị rõ trên UI (kèm banner tham khảo):

1. **Lấy giá thị trường trực tuyến / realtime** — người dùng tự nhập hoặc dán chuỗi/CSV từ `tools/vn-stock-price-board.html` (không thêm ngoại lệ gọi mạng).
2. **Trái phiếu cấu trúc phức tạp:** trái phiếu có quyền chọn mua lại/bán lại (callable/putable cần OAS / cây lãi suất binomial), trái phiếu chuyển đổi (convertible bond), trái phiếu bảo đảm bằng tài sản (MBS/ABS), trái phiếu trả gốc nhiều kỳ kiểu amortizing theo lịch tuỳ biến phức tạp (bản v1 chỉ hỗ trợ trả gốc 1 lần lúc đáo hạn).
3. **Định giá đường cong lợi suất (yield curve bootstrapping)**, z-spread, zero-coupon spot curve.
4. **Lịch nghỉ riêng của từng ngân hàng thanh toán hoặc trường hợp tạm ngừng giao dịch đột xuất** (bão, sự cố kỹ thuật) ngoài lịch nghỉ sàn chính thức; năm ngoài `2025–2027` chỉ là **dự kiến**.
5. **Quyền chọn niêm yết (Listed Options)** và sản phẩm phái sinh OTC phức tạp (FRA/Swap/Cap/Floor — đã có ở Bài tập chứng khoán nếu cần học thuật).
6. **Kê khai/quyết toán thuế TNCN theo năm, thuế TNDN tổ chức và thuế nhà đầu tư nước ngoài theo hiệp định tránh đánh thuế hai lần.**
7. **Mô phỏng sổ lệnh khớp lệnh ATO/ATC/liên tục** (đã có riêng tại tab Khớp lệnh của `tools/securities-exam-calculator.html`).

---

## 7. Câu hỏi mở (đã chốt ngày 2026-12-23)

Tất cả 6 câu hỏi mở đã được người dùng chốt dứt điểm làm chuẩn triển khai cho Phase 02–07:

1. **Quy tắc làm tròn `P_adj` (giá tham chiếu điều chỉnh GDKHQ) trên HOSE/HNX/UPCoM dưới KRX — ĐÃ CHỐT:**
   - Hiển thị **cả giá trị thô chưa làm tròn** và **giá làm tròn về bước giá gần nhất** (tính trần/sàn từ giá đã làm tròn), kèm tuỳ chọn tắt làm tròn.
2. **Thuế TNCN khi đáo hạn Chứng quyền (CW) và thuế phái sinh theo Nghị định 253/2026/NĐ-CP — ĐÃ CHỐT:**
   - (a) CW đáo hạn mặc định tính `0,1%` trên **giá trị thanh toán thực nhận** `Q × (S_tt − K)/k`, có tuỳ chọn chuyển sang `0,1% × Q × S_tt / k`;
   - (b) Phái sinh giữ công thức `0,1% × F × mult × N × (r_IM / 2)` và cho phép sửa hệ số thuế suất trong bộ tham số CTCK.
3. **Trái phiếu giao dịch trong vùng sau ngày ĐKCC (Ex-interest), kể cả TPRL T+0 — ĐÃ CHỐT:**
   - Khi `Ngày thanh toán > Ngày ĐKCC` và `< Ngày trả lãi`: engine mặc định **bỏ kỳ coupon sắp tới** khỏi dòng tiền người mua nhận và tính **lãi dồn tích âm (negative accrued interest)**, kèm cảnh báo rõ trên UI.
4. **HĐTL chỉ số VN100 (`VN100F`) & ngày giao dịch cuối cùng VGB 5Y/10Y — ĐÃ CHỐT (đã xác minh nguồn HNX/VSDC):**
   - Đưa luôn preset `VN100F` (hệ số nhân `100.000đ`, bước `0,1`, biên độ `±7%`, đáo hạn Thứ Năm tuần 3, FSP 30 phút cuối loại 3 cao/3 thấp giống VN30F) cạnh `VN30F` và `VGB 5Y/10Y` ở Phase 06; mọi tỷ lệ `IM` là ô nhập sửa được có nhãn ví dụ.
   - Tách rõ ngày giao dịch cuối cùng: **VGB 5 năm = ngày 15**, **VGB 10 năm = ngày 25** tháng đáo hạn (trùng ngày nghỉ lùi về ngày giao dịch liền trước).
5. **Bảng ngày nghỉ sàn 2027 (`CLOSED[2027]`) — ĐÃ CHỐT:**
   - Giữ nguyên bảng đã tổng hợp: **12 ngày (2025)**, **14 ngày (2026)**, **13 ngày (2027)** (gồm `27/07/2027` và `24/11/2027`) làm đầu vào chính thức cho Phase 02.
6. **Phạm vi kỳ đầu lẻ (Odd First Coupon) trái phiếu ở Phase 03 — ĐÃ CHỐT:**
   - Hỗ trợ kỳ đầu ngắn/dài chuẩn ICMA ngay trong v1 (chưa làm kỳ cuối lẻ).
   - Quy tắc cuối tháng xét theo ngày đáo hạn (30/06 của trái phiếu đáo hạn 30/12 lùi về 30/12, không phải 31/12). Số mũ chiết khấu theo định nghĩa `ODDFPRICE` của Microsoft: mỗi kỳ giả định trọn vẹn tính là 1, kỳ đang chạy tính `DSC/E`.

> **Ghi chú bảo trì:** Một số mã số văn bản phụ gắn `[CẦN VERIFY]` trong bảng Mục 3 (số hiệu 5 QĐ VNX 2025, phí repo theo kỳ hạn trong phụ lục QĐ 1541, thông tư thuế phái sinh theo NĐ 253) không chặn tiến độ code (đều là ô tham số hoặc chú thích trích dẫn) và có thể bổ sung số hiệu khi mở bản PDF gốc ở Mục 5.

---

## 8. Module & luồng

### 8.1. Luồng xử lý chung

```text
URL (?tab / ?calc / ?demo / #pako: / ?data=) hoặc tương tác form
  │
  ▼
SecApp (router tab + sổ đăng ký SecApp.registerTab)
  ├── SecLink (giải mã/mã hoá #pako:, giữ backup cho ↶ Khôi phục, sanitizeInputs)
  ├── SecProfile (tham số CTCK trong localStorage + override tạm thời + dialog ⚙)
  ├── Tab partial (bond · equity · deriv · fund)
  │     ├── Form helper (*Form: ô ngày dd/mm/yyyy + 📅, bảng/CSV, syncBadFields, CSV BOM)
  │     ├── Engine thuần (DayCount/CouponSchedule/BondPricing/BondRisk · EquityFeesWac/EquityActions · DerivFutures/DerivBasis/DerivCw · FundNav/FundPerfRepo)
  │     └── Module dùng chung @include ../ (Num, Calc, Fin, PriceRule, LunarCal, Holidays, TradingDays)
  ▼
SecView.solution (thẻ kết quả + lời giải từng bước + renderExtra bảng/CSV/cảnh báo/nguồn luật)
```

### 8.2. Danh sách module

**Dùng chung qua `@include ../` (không chép code):**
- `../data-workbench/js/core/*` + `styles/{base,app-bar-tabs-toolbar-surfaces,theme-filter-popover-chips,phone-portrait-layout}.css`: `I18n`, `ShareCodec`, `TextUtil`, `Dom`/`Store`, `ThemePicker`, `UiSize`, `PhoneLayout`.
- `../securities-exam-calculator/js/core/*` & `js/model/*`: `Num` (parse/format số VI/EN), `Calc`/`R`/`RP`/`RT`, `Fin` (`solve` chia đôi/Newton), `PriceRule` (biên độ/bước giá HOSE·HNX·UPCoM/CW).
- `../vietnamese-lunar-calendar/js/calendar/*`: `LunarCal`, `Holidays`, `TradingDays` (bảng nghỉ sàn `CLOSED` 2025–2027, `isTradingDay`, `addTradingDays`, `countTradingDays`, `adjust`).

**Shell & app (`src/vn-securities-calculator/`):**
- `vn-securities-calculator.template.html` + `styles/vn-securities-calculator.css` + `js/i18n/{en-vn-securities-calculator-shell-strings,en-enhancements-strings,en-shared-foundation-strings,en-batch-actual-strings}.js`.
- `js/app/broker-profile-storage-and-dialog.js` (`SecProfile`): đa gói biểu phí CTCK (preset Khách lẻ / VIP / Tự doanh + gói tuỳ chỉnh trong `vn-securities-calculator.profiles`), `shareIncludeCfg`, nút *Đặt lại mặc định ví dụ*.
- `js/app/scenario-compare-and-saved-presets.js` (`SecTools`) so sánh theo nhãn ô và hiển thị tỷ lệ theo %. Lưu và nhập JSON hỏi trước khi loại kịch bản vượt giới hạn 40, nêu tên các bản bị loại. Nếu ghi thất bại, hộp thoại báo lỗi và giữ nguyên danh sách.
- `js/app/pasted-table-headers-and-dates.js` (`PasteColumns`) và `js/app/pasted-table-cells-and-numbers.js` (`PasteTable`): tách ô và đọc số cho mọi bảng / chuỗi dán (mục 2.1). Parser mới phải dùng module này, không gọi thẳng `Num.read` trên từng ô.
- `js/app/trading-calendar-and-export-tools.js` (`SecUtil`): tiện ích tra cứu nhanh `📅 Lịch T+n` (gồm tra ngược `reverseTPlus` / `reverseLookup` cho T+1/T+2/T+3) + lịch đáo hạn HĐTL cả năm kèm xuất `.ics`, mặc định năm hiện tại trong khoảng 2025–2027, chép TSV cho Excel, in/PDF. Giữ tên hàm đối chiếu cũ qua `SecBatch`.
- `js/app/ics-calendar-export.js` (`SecIcs`): sinh file lịch `.ics` RFC 5545 (sự kiện cả ngày `DTSTART;VALUE=DATE`, `UID` ổn định — với trái phiếu gồm ngày đáo hạn, coupon, tần suất và mệnh giá, cùng ngày trả lãi gốc trước khi dời ngày nghỉ; không gồm số thứ tự kỳ (số này đếm lại theo ngày thanh toán), nên xuất lại sau khi lưu hồ sơ hoặc đổi ngày thanh toán không nhân đôi sự kiện; chỉ thêm mã TP khi có hồ sơ lưu trước đó trùng cả bốn điều khoản, `DTSTAMP`, CRLF, gập dòng 75 byte UTF-8 an toàn không cắt ký tự, qua `SecTable.guard` rồi thoát `, ; \`) cho dòng tiền trái phiếu và đáo hạn HĐTL.
- `js/app/excel-and-test-case-export.js` (`SecExport`): menu `⬇ Xuất ▾` ở pane Kết quả (gom TSV, công thức Excel `excel(vals, res, ctx, sep)` chỉ cho ca có đối chiếu Excel chuẩn B-01–B-05 và F-05 với ô chọn `;`/`,`, ca kiểm thử JSON chưa làm tròn cho cả 33 phép tính, lịch `.ics`, in/PDF).
- `js/app/batch-order-check.js` (`SecBatch`) đối chiếu cổ phiếu và trái phiếu (bảng trái phiếu có tiêu đề `Mã TP` tự lấy Loại, Mệnh giá, Coupon%, f, Đáo hạn, Basis, Ngày phát hành, Ngày trả lãi đầu từ `BondBook`; ô trong bảng dán ưu tiên hơn hồ sơ; thiếu coupon hoặc f ở cả hai nơi ⇒ lỗi dòng, thiếu basis ⇒ dùng mặc định kèm ghi chú). `batch-actual-compare.js` so số thực tế, `batch-difference-causes.js` tính lại các giả thuyết, `batch-results.js` dựng bảng và chuẩn bị xuất. `js/app/result-table-and-file-export.js` (`SecTable`) dựng bảng, chặn công thức trong ô xuất CSV và TSV.
- `js/app/calculator-form-and-solution-view.js` (`SecView`, từ khoá tối đa 2 ký tự khớp nguyên từ, hỗ trợ YTC, WAL, amortizing, IV, implied volatility, VN30F, tín phiếu, T-bill, zero coupon), `js/app/en-dict-capture.js` (`SecEnDict` — ghi nhớ từ điển VI→EN khi `I18n.add` chạy để khớp tiêu đề song ngữ bất kể ngôn ngữ UI), `js/app/calculation-runner.js` (`CalcRunner` — chạy trên bản sao input, gộp `spec.run`/`Calc.run`, liệt kê ô `num`/`pct` đang hiện và kết quả số), `js/app/goal-seek-solver.js` (`GoalSeek` — quét từ `x0` đến ±10×, chia đôi 80 bước, làm tròn số nguyên `approx`, luôn chạy lại hàm thật để kiểm nghiệm), `js/app/line-chart-svg.js` (`LineChartSvg` — vẽ SVG đường dùng chung cho biểu đồ payoff HĐTL/CW và đường độ nhạy 1 biến), `js/app/sensitivity-grid.js` (`Sensitivity` — bảng độ nhạy 1 biến tối đa 11 điểm / 3 kết quả và 2 biến 7×7/9×9/11×11, chạy theo mẻ 12 ms có huỷ lượt cũ), `js/app/batch-run-current-calculator.js` (`BatchRun` — chạy hàng loạt phép tính đang mở tối đa 2.000 dòng theo mẻ 12 ms, khớp nhãn VI/EN hoặc khoá ô, ô hệ số `rate: true` đọc kiểu tỷ lệ, ô sai báo lỗi dòng không lấy số form, xuất CSV/TSV qua `SecTable`), `js/app/result-pane-modes.js` (`ResultModes` — thanh chế độ `#outModes` dưới `.bar` của pane Kết quả, nhận đăng ký chế độ và `tool` link chia sẻ), `js/ui/goal-seek-view.js` (`GoalSeekView` — chế độ `🎯 Giải ngược`, áp dụng có lưu backup `↶`, tắt nút trên `fn-performance`), `js/ui/sensitivity-view.js` (`SensView` — chế độ `📈 Độ nhạy`, lưới cuộn ngang cột đầu đứng yên, tô màu chênh so với hiện tại, xuất Excel/CSV qua `SecTable`, tắt nút trên `fn-performance`), `js/ui/batch-run-view.js` (`BatchRunView` — chế độ `▦ Hàng loạt`, chỉ lưu RAM, không vào `#pako:` hay `localStorage`, có nút Dừng giữ phần đã xong), `js/app/share-link-and-url-intake.js` (`SecLink`), `js/app/securities-calculator-app-and-tab-registry.js` (`SecApp`, gồm `openCalc` mở phép tính liên tab), `js/app/placeholder-tabs.js`. Dùng chung giữa `equity` và `deriv`: `js/derivatives/covered-warrant-corporate-action.js` (`CwAdjust` — điều chỉnh K/tỷ lệ và 5 phiên đáo hạn CW theo QĐ 34/QĐ-SGDHCM). i18n thêm `js/i18n/en-goal-seek-strings.js`, `js/i18n/en-sensitivity-strings.js`, `js/i18n/en-batch-run-strings.js`, `js/i18n/en-cw-adjustment-strings.js`, `js/i18n/en-export-and-tbill-strings.js`.

**4 tab đăng ký độc lập qua `partials/tab-{bond,equity,deriv,fund}-includes.html`:**
- **Quy tắc dữ liệu thiếu / đã cũ (review 2026-12-28, test `review-261228-defect-fixes.test.js`):**
  - Lấy điều khoản từ hồ sơ TP: điều khoản tuỳ chọn không có trong hồ sơ ⇒ xoá trống, quy tắc ngày nghỉ/ĐKCC ⇒ về mặc định, điều khoản lõi thiếu ⇒ giữ giá trị form và báo tên ô.
  - `▦ Hàng loạt`: tiêu đề gần giống nhãn hoặc khoá một ô (sai 1 ký tự) ⇒ báo lỗi, không coi là cột tên; có cột `Cảnh báo` khi dòng nào đó có cảnh báo; đổi form hoặc ô dán sau khi chạy ⇒ hiện nhắc tính lại.
  - `📈 Độ nhạy`: dải mặc định tự theo giá trị form tới khi người dùng sửa dải; ô % không xuống dưới 0 khi giá trị gốc ≥ 0.
  - `🎯 Giải ngược`: `GoalSeek.solveChunked` chạy theo mẻ, huỷ được; giá trị đang nhập chỉ là nghiệm khi khớp đúng hoặc không còn nghiệm nào khác; cả một đoạn giá trị cùng khớp đích ⇒ gộp thành 1 nghiệm gần số đang nhập nhất, kèm khoảng đã thử.
  - Giá theo kỳ hạn: ngày bán gốc sau đáo hạn hoặc ngày mua trước phát hành ⇒ lỗi (đáo hạn rơi ngày nghỉ, dời sang phiên sau thì vẫn tính).
  - Danh mục nhiều mã: bảng đọc theo nghìn đồng mà cổ tức tiền cao hơn mọi giá của mã ⇒ lỗi, nhắc ghi cùng đơn vị.
  - Công thức Excel: kỳ đầu lẻ dùng `ODDFPRICE`/`ODDFYIELD`; Excel không nhận bộ ngày, ngày trả lãi đầu lệch chu kỳ tính từ ngày đáo hạn hoặc `DURATION` không mô tả được trái phiếu ⇒ có ghi chú số có thể khác; 12 kỳ/năm ⇒ ghi chú Excel báo `#NUM!`; lãi dồn tích bằng 0 ⇒ xuất `=0` thay cho `ACCRINT`.
  - `⚙ Tham số`: trình duyệt không lưu được ⇒ vẫn áp dụng trong phiên và báo rõ.
- **Trái phiếu (`bond`, 8 calc):** `js/bond/{day-count-conventions,coupon-schedule,accrued-interest-and-price-yield,duration-convexity-and-floating,bond-terms-book,bond-price-by-holding-term}.js` (`DayCount`, `CouponSchedule`, `BondPricing`, `BondRisk`, `BondBook`, `BondHoldingTerm`); UI `js/ui/{bond-date-input-and-csv,bond-pricing-fields,bond-terms-book-bar-and-dialog,bond-calc-specs-pricing,bond-calc-specs-cashflow-and-duration,bond-calc-specs-floating-and-horizon,bond-calc-specs-holding-term,bond-tab-register}.js` (dải `Mã TP` chỉ tự điền lần đầu mở phép tính với giá trị mặc định, khác hồ sơ chỉ báo và chờ người dùng bấm); CSS `styles/bond-tab.css`; i18n `en-bond-engine-strings.js`, `en-bond-ui-strings.js`, `en-bond-terms-book-strings.js`, `en-holding-term-strings.js`.
- **Cổ phiếu (`equity`, 10 calc):** `js/equity/{parse-equity-trades,equity-wac-and-pnl,equity-fees-and-wac,portfolio-profit-and-loss,equity-rights-limits-margin-dividend,equity-margin-cost-portfolio-dca}.js` (`EquityFeesWac`, `PortfolioPnl`, `EquityActions`, `EquityAdvanced`); UI `js/ui/{equity-form-and-csv,equity-calc-specs-trading,equity-calc-specs-portfolio-pnl,equity-calc-specs-market,equity-calc-specs-advanced,equity-tab-register}.js`; CSS `styles/equity-tab.css`; i18n `en-equity-strings.js`, `en-portfolio-pnl-strings.js`. (`eq-portfolio-pnl` gắn `noDraft: true` và `shareWarn` trước khi chép link vì sao kê không tự lưu — khác sổ giao dịch lưu trữ dài hạn của Bảng giá CK, xem ADR #46.)
- **Phái sinh & CW (`deriv`, 8 calc):** `js/derivatives/{futures-contracts-mtm-and-margin,futures-basis-expiry-and-fsp,covered-warrant-pricing-and-bsm,futures-cf-and-beta-hedge}.js` (`DerivFutures`, `DerivBasis`, `DerivCw`, `DerivAdvanced`); UI `js/ui/{derivatives-form-and-csv,derivatives-calc-specs-futures,derivatives-calc-specs-cw,derivatives-calc-specs-advanced,derivatives-tab-register}.js`; CSS `styles/derivatives-tab.css`; i18n `en-derivatives-strings.js`.
- **Quỹ / ETF / Repo (`fund`, 7 calc):** `js/fund/{parse-fund-tables,fund-nav-redemption-and-inav,fund-performance-and-repo,fund-fifo-and-sip}.js` (`FundNav`, `FundPerfRepo`, `FundAdvanced`); UI `js/ui/{fund-form-and-csv,fund-calc-specs-nav-inav,fund-calc-specs-perf-repo,fund-calc-specs-advanced,fund-tab-register}.js`; CSS `styles/fund-tab.css`; i18n `en-fund-strings.js`.

**Link chéo từ tool khác (chỉ tạo `#pako:`, không gọi mạng):**
- `src/securities-exam-calculator/js/ui/pro-calculator-handoff-link.js` (`ProHandoff`) → nút `↗ Mở bản nghiệp vụ` ở dạng bài trái phiếu, HĐTL, CW, BSM, Repo.
- `src/vn-stock-price-board/js/ui/pro-calculator-handoff-link.js` (`ProCalcLink`) → nút `🧮 Tính phí/lãi lỗ` trên thanh tiêu đề pane chi tiết mã.
- `src/fin-message-workbench/js/ui/bond-calc-handoff-link.js` (`FinBondCalcLink`) → nút `🧮 Đối chiếu thanh toán` ở điện trái phiếu (`MT518`, `MT540–MT547`).
- `src/fix-message-parser/js/ui/bond-calc-handoff-link.js` (`FixBondCalcLink`) → nút `🧮 Đối chiếu thanh toán` ở message `35=8/s/t/AE/D/G`.

**Build & test:**
- Build: `pwsh scripts/build-single-file-tool.ps1 -Tool vn-securities-calculator` (và `-Check` không `-Tool` khi sửa module dùng chung).
- Test: `node --test src/vn-securities-calculator/tests/*.test.js` (38 ca đối chiếu, bảng dán VI/EN, 4 tab UI, share privacy, i18n coverage, link chéo, xử lý lỗi đầy bộ nhớ/huỷ mẻ, không trùng global `const`).
- Sửa spec (thêm, bỏ, đổi tên phép tính) ⇒ chạy `node scripts/build-home-feature-catalog.js` rồi build `-Tool home-page`, vì ô tìm ở trang chủ lấy danh sách phép tính từ đây.

---

## 9. Điện thoại

Áp dụng 4 dải kích thước theo ADR #12 (`phone-portrait-layout.css` + `PhoneLayout`):
- **Desktop rộng (`> 900px`):** 2 pane cạnh nhau (`Đầu vào` bên trái, `Kết quả` bên phải), thanh header teal + hàng tab `.wb-nav` + toolbar đủ nút.
- **Tablet / desktop hẹp (`641–900px`):** 2 pane xếp dọc, mỗi pane giữ chiều cao tối thiểu để không co về 0 khi toolbar xuống dòng.
- **Điện thoại dọc (`≤ 640px`):** carousel ngang 2 pane **Đầu vào | Kết quả** (`scroll-snap`), header gọn 1 hàng + nút `⋯` mở việc phụ (`🔗 Chia sẻ link`, `⚙ Tham số`, Giao diện, `VI | EN`), toolbar cuộn ngang với nút `▶ Tính` ghim trái. Ô nhập chữ/số/ngày cỡ `16px` tránh iOS tự zoom.
- **Điện thoại ngang (`max-height: 500px` và `pointer: coarse`):** trang cuộn dọc, mỗi pane cao ~85 dvh.
- **Khi nào tự chuyển pane:** bấm `▶ Tính` (`data-pane-go="1"`), chọn mẫu trong `Samples`, hoặc mở link `?demo=` / `#pako:` ⇒ tự chuyển sang pane `Kết quả` (`PhoneLayout.showLast()`); bấm `↺ Mặc định` (`data-pane-go="0"`) ⇒ về pane `Đầu vào`.
- **Thao tác trên cảm ứng:** không tính năng nào phụ thuộc hover hay chuột phải; bảng dòng tiền, bảng WAC, bảng MTM, rổ ETF, bảng XIRR đều bọc `.tbl-wrap` cuộn ngang; nhập bảng nhiều dòng có cả ô sửa trực tiếp lẫn nút `📋 Dán / Sửa CSV`; chọn ngày hỗ trợ gõ `dd/mm/yyyy` hoặc bấm `📅` mở picker gốc.
- **Lưu ý kiểm thử:** đã kiểm tự động bằng Chrome headless đủ 9 viewport Desktop/Mobile; **chưa kiểm trên thiết bị iOS / Android thật**.

---

## 10. Giới hạn hiệu năng & dung lượng

- **Dung lượng build:** `tools/vn-securities-calculator.html` ~1,14 MB raw (`1.143 KB`, tăng từ `799 KB` trước phase 01–10; 1 file tự chứa, 0 file phụ nạp lười — rất xa trần 9,9 MB của ADR #24).
- **Thời gian khởi động (CPU chậm 4×, `file://`):** context mới (cold): `~1,93 s` (`dcl 1,86 s`, ngang baseline `securities-exam-calculator.html` `2,01 s`); context đang mở (warm): **`509–747 ms`** (trung vị `548 ms`) — đều dưới mức cảnh báo `~2 s`.
- **Độ ổn định bộ giải số học:** YTM (`BondPricing.yieldFromPrice`) và XIRR (`FundPerfRepo.calcXirr`) dùng Newton-Raphson kết hợp dự phòng chia đôi (`Fin.solve`, giới hạn vòng lặp) ⇒ không treo trình duyệt và không trả `NaN` với đầu vào vô lý (giá âm, dòng tiền cùng dấu, kỳ quá ngắn).
- **Chặn payload quá lớn từ link chia sẻ:** mọi `sanitize()` giới hạn độ dài chuỗi (≤ 200.000 ký tự cho ô bảng/CSV, ≤ 120 ký tự cho ô thường) và kiểm kiểu chặt chẽ; bảng dòng tiền/giao dịch nhiều trăm dòng vẫn mượt nhưng không thiết kế cho danh mục hàng chục nghìn giao dịch.
- **Bảo mật & riêng tư:** CSP `default-src 'none'` (chỉ ngoại lệ GoatCounter theo ADR #17, không `'unsafe-eval'`); xuất CSV tự chống formula injection (`'=` / `'+` / `'@` / `'-` phi số); tham số CTCK chỉ lưu `localStorage` và không vào `#pako:` khi người dùng bỏ tick.

---

## 11. Bảo trì hằng năm

Các dữ liệu sau phụ thuộc thông báo định kỳ của Sở Giao dịch Chứng khoán, VSDC và văn bản pháp luật — cần rà soát ít nhất **1 lần/năm (tháng 11–12)** và mỗi khi có thông tư/quyết định mới:

1. **Lịch nghỉ giao dịch sàn năm mới (tháng 11–12 hằng năm):**
   - Nguồn: thông báo lịch nghỉ giao dịch trên `hsx.vn` và `hnx.vn` (đặc biệt ngày hoán đổi làm bù Thứ Bảy — sàn **không** giao dịch Thứ Bảy làm bù).
   - Cập nhật bảng `CLOSED[year]` trong `src/vietnamese-lunar-calendar/js/calendar/trading-days-vn.js` (cả `LAST_OFFICIAL_YEAR` tự tính từ `Object.keys(CLOSED)`).
   - Thêm ca test Tết + lễ hoán đổi năm mới vào `src/vietnamese-lunar-calendar/tests/trading-days-vn.test.js` và cập nhật bảng Mục 3.5 của file này + `docs/tools/vietnamese-lunar-calendar.md`.
   - Build lại **cả hai** tool: `pwsh scripts/build-single-file-tool.ps1 -Tool vietnamese-lunar-calendar` và `-Tool vn-securities-calculator`, sau đó kiểm `pwsh scripts/build-single-file-tool.ps1 -Check` (mọi tool) và chạy test cả 2 tool.
2. **Biểu giá dịch vụ Sở / VSDC & Thuế TNCN (khi BTC / Quốc hội / Chính phủ ban hành văn bản mới):**
   - Đối chiếu Quyết định `1541/QĐ-BTC` (phí TPCP `0,0042%`, TPDN/TPRL `0,0054%`, CP HOSE/HNX `0,027%`, UPCoM/ETF/CW `0,018%`, HĐTL chỉ số `2.700đ`, VGB `4.500đ`, QL vị thế VSDC `2.550đ`) và Luật Thuế TNCN `109/2025/QH15` / Nghị định `253/2026/NĐ-CP` (thuế bán `0,1%`, cổ tức/lãi TPDN `5%`, miễn thuế CCQ quỹ mở ≥ 2 năm).
   - Cập nhật hằng số tương ứng trong `js/bond/accrued-interest-and-price-yield.js`, `js/equity/equity-fees-and-wac.js`, `js/derivatives/futures-contracts-mtm-and-margin.js`, `js/fund/fund-nav-redemption-and-inav.js`.
   - Cập nhật ngày hiệu lực trên banner `#refBanner` trong `vn-securities-calculator.template.html` (và bản EN trong `en-vn-securities-calculator-shell-strings.js`), Mục 3 & Mục 4 của file doc này, rồi chạy lại test đối chiếu.
3. **Tỷ lệ ký quỹ ban đầu (`IM`) VSDC & sản phẩm phái sinh mới:**
   - Khi VSDC điều chỉnh tỷ lệ `IM` (`17%` VN30F / `2,5%` VGB) hoặc HNX ra mắt HĐTL mới: cập nhật giá trị ví dụ mặc định trong `js/app/broker-profile-storage-and-dialog.js` và `js/derivatives/futures-contracts-mtm-and-margin.js`.
4. **Hợp đồng link chéo:**
   - Nếu đổi `id` của tab, `calc`, hoặc tên field `inputs` trong `vn-securities-calculator`, kiểm tra và cập nhật đồng thời `src/securities-exam-calculator/js/ui/pro-calculator-handoff-link.js`, `src/vn-stock-price-board/js/ui/pro-calculator-handoff-link.js` và test `tests/cross-tool-handoff-links.test.js`.
