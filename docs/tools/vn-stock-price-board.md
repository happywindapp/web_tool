# Tool: Bảng giá chứng khoán

> File: [`tools/vn-stock-price-board.html`](../../tools/vn-stock-price-board.html) — **file sinh ra** từ
> [`src/vn-stock-price-board/`](../../src/vn-stock-price-board/) bằng `pwsh scripts/build-single-file-tool.ps1 -Tool vn-stock-price-board` (ADR #7).
> Ngoại lệ gọi mạng: ADR #13 (giá VPS) + ADR #14 (nến lịch sử VNDirect, thư viện Lightweight Charts) + ADR #15 (tab chi tiết: VNDirect finfo). Luật chung mọi tool: `docs/architecture/`, `docs/decisions/`.

## 1. Mục đích

Xem bảng giá cổ phiếu Việt Nam (HOSE · UPCOM), ETF, trái phiếu niêm yết, chứng quyền, phái sinh theo kiểu bảng giá của các công ty chứng khoán, trong 1 file HTML:
không đăng nhập, không quảng cáo, có danh mục ★ riêng, chia sẻ được bằng link. Dữ liệu **thật** từ API công khai của VPS
(user chốt không làm chế độ mô phỏng). Chỉ để tham khảo, không đặt lệnh.

## 2. Review công cụ tham khảo (2026-11)

| Bảng giá | Điểm lấy | Ghi chú |
|----------|----------|---------|
| **SSI iBoard** | Thanh chỉ số có sparkline + số mã tăng/giảm, tab sàn/rổ/ngành/CW/ETF, danh mục yêu thích, popup chi tiết mã | API `iboard-query.ssi.com.vn` chỉ cho origin SSI (CORS) |
| **VNDirect** (banggia.vndirect.com.vn) | Header nhóm Bên mua / Khớp lệnh / Bên bán, cột ĐTNN, đổi đơn vị KL | `finfo-api` không trả header CORS |
| **CafeF liveboard** | Bảng gọn, cột TC/Trần/Sàn đầu bảng, màu tím/xanh lơ/vàng | Không có API mở |
| **Vietstock** | Sort theo cột, tuỳ chọn ẩn/hiện nhóm cột | Không có API mở |
| **VPS SmartOne / banggia.vps.com.vn** | Datafeed `bgapidatafeed.vps.com.vn` trả `Access-Control-Allow-Origin: *` | Nguồn dữ liệu của tool này |

**Tool lấy**: màu chuẩn VN (trần tím · sàn xanh lơ · TC vàng · tăng xanh lá · giảm đỏ), header 2 tầng, 3 bước giá, flash ô đổi giá,
thanh chỉ số, tab sàn/rổ, danh mục ★, pane chi tiết (sổ lệnh, chart trong ngày, lịch sử khớp, mua/bán chủ động). **Chưa làm**: tab ngành
(API không có phân ngành — dùng mẫu danh mục theo ngành thay thế), lô lẻ (VPS có `getliststockdataoddlot` nhưng ngoài phiên trả rỗng, chưa xác minh định dạng — hoãn 2026-11-16), thoả thuận. Phái sinh VN30F: đã có (tab Phái sinh).

## 3. Contract (đổi là breaking)

- **Nguồn dữ liệu** (`Feed`, chỉ GET, CSP `connect-src https://bgapidatafeed.vps.com.vn`):
  `getlistckindex/<VN30|VN100|hose|upcom|VNMID|VNSML|VNDIAMOND|VNFINLEAD|VNX50>` · `getliststockdata/<mã,…>` (tối đa 300 mã/request) ·
  `getlistindexdetail/10,11,02,03` · `getliststocktrade/<mã>` · `getlistallstock` (cache localStorage theo ngày VN — tên công ty, sàn, loại `S/E/W/D`) ·
  `getpsalldatalsnapshot/<mã,…>` cho hợp đồng tương lai VN30 (mã KRX bắt đầu bằng số, vd `41I1GB000`; `Feed.quotes` tự tách theo `isFuture`).
- **Nến lịch sử** (`History`, CSP `connect-src https://dchart-api.vndirect.com.vn`): `dchart/history?resolution=<1|5|15|30|60|D>&symbol=&from=&to=` → `{t,o,h,l,c,v,s}`, cache 60s trong bộ nhớ.
- **Tab** (`?tab=`): `watch` (★ Danh mục) · `VN30` · `VN100` · `hose` · `upcom` · `ETF` · `BOND` (Trái phiếu) · `CW` · `PS` (Phái sinh) · `market` · `screener` · `flows` (Dòng tiền) · `earnings` (Mùa BCTC) · `strength` (Sức mạnh) + rổ khác `VNMID VNSML VNDIAMOND VNFINLEAD VNX50`. Tab cũ `hnx`, `HNX30` vẫn được nhận và mở sang `hose` kèm thông báo.
- **Ngoại lệ có chủ đích với checklist "Dữ liệu mẫu"**: tool **không** có dropdown `Samples` trên toolbar (user yêu cầu bỏ 2026-11-14, toolbar dành cho danh mục / lọc); dữ liệu mẫu chỉ còn qua `?demo=<key>` — đừng thêm lại dropdown.
- **`?demo=`**: `banks` · `brokers` · `realestate` · `materials` · `energy` · `consumer` · `broken` (có token sai `12`, `VN-30` + mã không tồn tại `XYZ`, `NOTREAL1` ⇒ footer báo lỗi). Mẫu thay danh mục, giữ bản cũ cho `↶ Khôi phục danh mục trước`.
- **`?demo=ledger`** (xem thử sổ giao dịch, mở thẳng hộp 💼): `SampleLedger.on` ⇒ `Prefs` chạy trên bộ nhớ, chỉ đọc `theme` từ `localStorage` và không ghi gì; có thanh báo + nút **Thoát xem thử** (tải lại trang là về dữ liệu của người dùng). Giá mua / bán mẫu là giá đóng cửa thật của ngày đó để sự kiện quyền và so với VNINDEX có nghĩa; dòng cuối luôn là phiên liền trước để thấy "chờ về". Module mới cần lưu dữ liệu cá nhân phải đi qua `Prefs`, không gọi thẳng `localStorage`.
- **Link chia sẻ** `#pako:` payload `{ tab, watch: [mã], opts: { rate, unit, hl, fr, compact, tg, pos }, sort: { key, dir }, sym, chart: { range, interval, type, scale, volume, compare, ind: [{ id, p }], layout: 1|2|4, cells: [{ sym, interval }] ×3 }, dtab, fin: { kind, period } }` (**không** kèm dữ liệu vị thế/cảnh báo/nét vẽ); `?data=VNM,FPT` = danh mục thô (đi lên server, chỉ dùng cho dữ liệu ngắn).
  Payload không tin cậy: mã phải khớp `^[A-Z0-9]{3,10}$` (tối đa 300), tab/sort/option chỉ nhận giá trị đã biết. Link hỏng ⇒ báo lỗi, giữ danh mục.
- **localStorage** (`web_tool.vn-stock-price-board.*`): `watch`, `watchBackup`, `lists`, `opts`, `tab`, `theme`, `universe`, `chart`, `dtab`, `fin`, `scr`, `alerts`, `alertSound`, `alertLog` (100 lần báo gần nhất), `notes`, `ledger` (sổ giao dịch), `tradeFee` (phí % gõ gần nhất, mặc định 0,15), `corpEvents` (sự kiện quyền đã tải trong ngày), `corpSkip` (id sự kiện đã bỏ qua), `cal` (phạm vi, số ngày, loại sự kiện đang tắt của 📅), `ixvYears` (khoảng xem định giá VNINDEX), `positions` (chỉ còn là bản lưu của phiên bản cũ), `posNetFee`, `posAlloc`, `drawings`, `market.*`, `flowDays`, `flowFloor`, `flowMode` (net / pt), `ptMin` (GT thoả thuận tối thiểu, tỷ), `earn` (bộ lọc và cột sắp xếp của tab Mùa BCTC), `strength` (mục đang mở, bộ lọc, cột sắp xếp của tab Sức mạnh), `breadth` (kết quả độ rộng VN100 gần nhất, ~10 KB), `corrPeriod`. **CSV**: `bang-gia-<tab>-<yyyymmdd>.csv` (EN `price-board-…`), UTF-8 BOM, cột = cột đang hiện.

## 4. Luật xử lý

- Giá đơn vị **nghìn đồng**; KL của feed là **lô 10 cổ phiếu** (cả HOSE/HNX/UPCOM, cả `fBVol`/`fSVolume`) — tuỳ chọn `KL: Cổ phiếu` nhân 10. `fRoom` hiển thị dạng rút gọn như feed.
- `ot`/`changePc` của mã và `ot` của chỉ số là **không dấu** ⇒ tự tính `chg = last − ref` (so bằng cent, tránh lỗi float). Chỉ số: `oIndex` = đóng cửa hôm trước.
- Màu (`QuoteModel.tone`): ≥ trần tím · ≤ sàn xanh lơ · = TC vàng · > TC xanh · < TC đỏ; giá `ATO/ATC` trong sổ lệnh giữ nhãn.
- Phiên (`QuoteModel.phase`, theo giờ VN UTC+7, dùng chung lịch nghỉ sàn 2025–2027 `TradingDays` từ Lịch vạn niên): ngày nghỉ lễ trả `"holiday"` (không poll live / không bắn nhầm cảnh báo); ngày thường `<9:00` chưa mở · ATO · liên tục · nghỉ trưa 11:30–13:00 · ATC 14:30–14:45 · PLO · đóng cửa ≥15:00. Header chi tiết hiện ngày thanh toán **T+2** (`QuoteModel.settlementDate`).
- Cột bảng giá bổ sung: **GTGD (tỷ)** (`val`, sort được), **NN Ròng** (`fNet = fBuy − fSell`, nhóm ĐTNN, sort được), nhóm **Chứng quyền** (tự động ở tab CW: CK cơ sở +%Δ, Điểm hoà vốn, Độ lệch Premium %, Trạng thái ITM/ATM/OTM, Đòn bẩy, Ngày còn lại + thanh lọc theo CK cơ sở & tổ chức phát hành), cột **Còn (phiên)** ở tab Phái sinh, và nhóm **Vị thế** (`pos`: SL, Lãi/Lỗ %). Thanh tiêu đề bảng có dòng tóm tắt nhanh (số mã tăng/đứng/giảm, tổng GTGD, tổng NN ròng); nút `↻` làm mới tay ngay lập tức; tab `★ Danh mục` hỗ trợ kéo-thả sắp xếp thứ tự khi chưa bật sort cột.
- Poll: chu kỳ 3/5/10/30s hoặc tạm dừng; ngoài phiên giãn 60s; tab trình duyệt ẩn thì dừng, hiện lại thì poll ngay. Đổi tab bảng huỷ kết quả poll cũ (`gen`). **Tạm dừng** chỉ dừng vẽ bảng: mã có cảnh báo vẫn được kiểm mỗi 60 s. Link chia sẻ không đổi chu kỳ làm mới của người nhận.
- Mã mở từ ô tìm, hộp thoại hoặc link (`S.pin`) được poll cùng bảng dù không thuộc tab đang xem, tới khi chọn mã khác trong bảng hoặc đổi tab.
- Trang mở qua đêm: sang ngày VN mới (`Board.checkDay`, `Universe.stale`) thì tải lại danh sách mã, danh bạ, vốn hoá và P/E.
- Chứng quyền: `getlistallstock` còn mã đã hết hạn ⇒ lấy quote 1 lần, giữ mã có `CWLastTradingDate ≥ hôm nay`. `CWUnderlying` và `CWIssuerName` có thể rỗng (28/12/2026: cả 522 mã) ⇒ CK cơ sở lấy từ mã (`CACB2515` → `ACB`), menu Tổ chức PH ẩn khi không mã nào có dữ liệu. Giá CK cơ sở được poll kèm ở mọi tab (`withBases`), nên chứng quyền trong Danh mục hoặc mở từ ô tìm vẫn đủ Độ lệch / Trạng thái / Đòn bẩy. Nút **🧮 Tính hoà vốn** mở `dv-cw-metrics` kèm giá CK cơ sở và giá tham chiếu của cả 2 mã; thiếu giá CK cơ sở thì ẩn nút để máy tính không điền số mẫu.
- **Trái phiếu** (tab `BOND`, `BondMath` pure + `BondInfo` + `BondView`): trái phiếu doanh nghiệp niêm yết trên HNX. Danh bạ loại `T` có khoảng 390 mã, lấy quote 1 lần và chỉ giữ mã VPS còn báo giá (28/12/2026: 105 mã); chưa sort thì mã có tổng GTGD + thoả thuận lớn đứng trước. Không có TPCP và TPRL vì VPS không báo giá 2 loại này.
  - Quote `marketId: HCX`, `sType: T`: KL là **số trái phiếu** (không nhân ×10), giá có 3 số lẻ và đã gồm lãi dồn tích, trần gửi `999999.999` = không có trần. Mọi phép tính KL dùng `QuoteModel.lotOf(q)` (10 với cổ phiếu, 1 với phái sinh và trái phiếu).
  - Cột **Thoả thuận (tỷ)** (`q.ptVal`, `PtView.decorateBonds`) và tổng thoả thuận ở dòng tóm tắt: phần lớn trái phiếu giao dịch thoả thuận (25/12/2026: 528 tỷ so với 16,8 tỷ khớp lệnh). Tab Khớp lệnh của mã có từng lệnh trong phiên gần nhất; không có lịch sử vì VNDirect không có dữ liệu này.
  - Cột riêng (opt `bond`): Lãi suất · Loại lãi · LS/giá (coupon một năm ÷ giá) · Đáo hạn · Còn (năm) · TCPH, từ VNDirect `bonds?q=code:<mã,…>` (1 lần/ngày, lỗi thì 60 giây sau thử lại). Coupon ≥ 30% (nguồn có dòng ghi 7375) hoặc mệnh giá 0 ⇒ để trống, không đoán. Bảng ẩn trần/sàn và bước giá 2–3.
  - Pane chi tiết chỉ có tab Tổng quan và Khớp lệnh (VNDirect không có nến, định giá, BCTC của trái phiếu); ô ghi chú & giá mục tiêu nằm trong Tổng quan. Giá trung bình hiện 2 số lẻ vì VPS đã làm tròn. Badge **T+1**, nút **🧮 Tính lợi suất** mở `bond-yield-from-price` của Máy tính CK chuyên nghiệp với đủ điều khoản; thiếu một điều khoản thì ẩn nút để máy tính không điền số mẫu. Sổ giao dịch tính trái phiếu mua về sau T+1. Cảnh báo chỉ nhận loại giá, % trong ngày, lãi / lỗ vị thế, sự kiện quyền (`AlertRule.fits`). `Feed.isBond` nhận mã theo mẫu 3–4 ký tự + 5–6 chữ số.
- Lịch sử khớp: tải khi chọn mã; tự tải lại khi Tổng KL đổi và lần tải trước ≥ 20s; nút ↻ tải ngay. `side` B = mua chủ động, S = bán chủ động.
- Danh mục: thêm từ ô "Lọc / thêm mã" (Enter / `★ Thêm`), sao ☆ trên từng hàng / pane chi tiết; mã không có dữ liệu ⇒ footer + nút "Bỏ các mã này khỏi danh mục".

### Biểu đồ kỹ thuật (`ChartCtl`, `TechChart`, `ChartDraw`, `Indicators`, `TA`)

- 2 chỗ, chung 1 trạng thái `chart`: chart gọn trong pane chi tiết (khoảng · khung nến · kiểu, chỉ báo overlay, không pane riêng) và cửa sổ lớn
  (nút 📈 ở tiêu đề mã, ⛶ trên chart gọn, hoặc nháy đúp 1 hàng bảng giá; Esc đóng).
- Khoảng `1W 1M 3M 6M 1Y 3Y 5Y 10Y ALL (Tất cả)` × khung nến `5m 15m 30m 1h 1D 1W 1M`; tổ hợp không hợp lệ bị khoá, đổi khoảng thì khung nến tự về mặc định (`ChartRange.DEFAULT`).
  5m ≤ 1 tháng · 15m ≤ 3 tháng · 30m ≤ 6 tháng · 1h ≤ 1 năm; 1W cần ≥ 1 tháng, 1M ≥ 3 tháng. Nến tuần (thứ Hai) / tháng gộp từ nến ngày; nến phút đổi sang giờ VN.
  Nến ngày tải thêm 300 ngày trước khoảng xem để MA dài có dữ liệu khởi đầu.
- Kiểu: Nến · Heikin-Ashi · OHLC · Đường · Vùng · Baseline; thang Giá / Log / % thay đổi; Khối lượng; So với VNINDEX (ép thang %).
- 18 chỉ báo, thêm nhiều lần với tham số riêng (tối đa 12): trên giá SMA · EMA · WMA · Bollinger · Donchian · Ichimoku · Parabolic SAR · VWAP (chỉ nến phút, reset mỗi phiên);
  khung riêng RSI · MACD · Stochastic · ADX (+DI/−DI) · ATR · CCI · Williams %R · MFI · OBV · ROC (có đường mức 30/70, 20/80…). Pane giá luôn ≥ 1/2 chiều cao.
- Vẽ (chart lớn, lưu theo mã trong `localStorage` `drawings`, tối đa 50 mã × 30 nét, xuất/nhập cùng file JSON danh mục): đường ngang · xu hướng · **vùng giá hỗ trợ/kháng cự (▭)** · Fibonacci thoái lui (0–100%) · thước đo (Δ giá, %, số nến) · **↩ hoàn tác nét cuối** · xoá. Legend OHLC + %, KL, giá trị chỉ báo theo crosshair; ⤢ xem toàn bộ; 📷 PNG.
- Nến ngày cuối cập nhật theo quote mỗi lần poll (khung 1D; Heikin-Ashi không cập nhật trực tiếp).
- Tool tự bắt `click` gốc trên vùng chart (thư viện nuốt click thứ 2 nhanh ở điểm khác như double-click); kéo > 6px không tính là click.

### Các tab của pane chi tiết (`DetailTabs`, `TabHtml`, `FinView`, `FinTable`, `Finfo`)

| Tab | Nội dung | Nguồn |
|-----|----------|-------|
| Tổng quan | Trần/sàn/TC, sổ lệnh 3 bước, hiệu suất giá, khối ngoại + chỉ số cơ bản: vốn hoá, P/E, P/B, P/S, EPS, BVPS, ROE, ROA, ROIC, tỷ suất cổ tức, Beta, CP lưu hành, KL TB 10 phiên, cao/thấp 52 tuần | VPS + `ratios/latest` |
| Định giá | Snowflake 5 trục, giá hợp lý (Graham, P/E, P/B, DCF sửa được), P/E–P/B 5 năm, Piotroski, Altman Z | `ratios`, `ratios/latest`, BCTC năm, dự phóng, cổ tức |
| Kỹ thuật | Chart kỹ thuật gọn (chỉ tải khi tab mở hoặc cửa sổ lớn mở) | VNDirect dchart |
| Khớp lệnh | Diễn biến trong ngày, mua/bán chủ động, lịch sử khớp | VPS |
| Tin tức | 10 tin/lần + "Xem thêm", nguồn, giờ, tóm tắt; tiêu đề mở bài gốc ở tab mới (`noopener`) | `news` (chỉ tiếng Việt) |
| Tài chính | KQKD / Cân đối / Lưu chuyển tiền tệ × Quý (8 quý) / Năm (8 năm), đơn vị tỷ đồng, EPS giữ đồng, rê chuột xem % so với kỳ trước | `financial_models` + `financial_statements` |
| Sự kiện | Cổ tức, cổ phiếu thưởng, phát hành thêm, ĐHCĐ: ngày công bố, GDKHQ, ngày thực hiện | `events` (`VN` / `EN_GB`) |
| Hồ sơ | Tên, sàn, ngày thành lập, MST, địa chỉ, điện thoại, website, email, số nhân viên, giới thiệu + 15 cổ đông lớn | `company_profiles` + `shareholders` |
| Khuyến nghị | **Khuyến nghị của tool** (`TradePlan` pure + `TradePlanView`): thời điểm mua/bán (8 hành động từ xu hướng tuần × ngày + RSI, điều kiện mua/bán cụ thể, giao cắt `ChartCrosses` 10 phiên gần nhất) · bảng giá mua/chốt lời/dừng lỗ/R:R cho Hôm nay (pivot + ATR ngày, kẹp sàn–trần, làm tròn bước giá HOSE/HNX/UPCOM), Trung hạn (pivot + ATR tuần), Dài hạn (biên an toàn 15% dưới giá hợp lý hoặc MA250, mục tiêu = TB giá hợp lý + đồng thuận CTCK 12 tháng) · lưu ý khác (tỷ trọng theo rủi ro 1% vốn, thanh khoản 20 phiên, biến động năm, định giá / P/E percentile, Altman, Piotroski, sát đỉnh/đáy 52 tuần, lệch khung, đồng thuận CTCK, sàn–trần + T+2). Dùng lại dữ liệu tab Kỹ thuật / Định giá nếu đã tải. **Kiểm chứng quá khứ** (nút, `PlanBacktest` + `PlanBacktestView`, test `trade-plan-backtest-replay.test.js`): phát lại `TradePlan` trên nến ngày đã hoàn tất (cửa sổ 600 phiên tại mỗi bước, không nhìn trước), hôm nay / trung hạn mỗi phiên ~500 phiên gần nhất, dài hạn mỗi 5 phiên trên toàn lịch sử (chỉ mốc MA250 — không có giá hợp lý / mục tiêu CTCK theo thời gian; không áp trần / sàn). Lệnh mua: chờ chạm vùng mua 3 / 15 / 60 phiên, vào ở min(giá mở cửa, đỉnh vùng); bán được từ T+2; thoát ở dừng lỗ / mục tiêu 1 (cùng phiên ⇒ dừng lỗ, gap ⇒ giá mở cửa) hoặc sau 5 / 40 / 250 phiên; phí mua 0,15 %, bán 0,25 % (gồm thuế); lệnh không chồng nhau. Khuyến nghị bán: % lần giá thấp hơn sau 5 / 20 / 250 phiên. Bảng: mô phỏng / tổng, vào lệnh, tỷ lệ thắng, lãi TB, lệnh tệ nhất, lãi gộp vs mua & giữ, sụt giảm tối đa, giữ TB, kiểu thoát + lệnh gần nhất. Cache 30 phút / mã, ~1,3 s với 11 năm dữ liệu. Phần mô phỏng lệnh `PlanSim` (`plan-backtest-trade-simulator.js`) dùng chung với Bảng giá Crypto. **Kiểm chứng tín hiệu** (`SignalBacktest` pure + `SignalBacktestView`): 5 năm nến ngày đã hoàn tất (bỏ nến hôm nay), bộ chỉ báo cố định SMA 20/50 · RSI 14 · MACD 12-26-9 · Stoch 14 · ADX 14 · SAR qua `ChartCrosses.detect`; mỗi loại giao cắt: số lần, lãi/lỗ TB + tỷ lệ đúng hướng sau 5/20/60 phiên (giao cắt cảnh báo không có hướng ⇒ chỉ TB), dòng tham chiếu = mọi phiên, câu tóm tắt tín hiệu đáng tin nhất (≥ 55 % sau 20 phiên, ≥ 5 lần). Phía dưới: giá mục tiêu TB, bảng đơn vị / đánh giá / giá mục tiêu | `recommendations` + dchart + finfo định giá |

- Mẫu BCTC tự chọn theo mã: trong các mẫu cùng loại lấy mẫu có `note` thông tư (doanh nghiệp 1/2/3, ngân hàng 101/102/103, chứng khoán 89/90/91, bảo hiểm 411/412/413).
- Đổi mã ⇒ bỏ kết quả của mã cũ (`seq`); đổi ngôn ngữ ⇒ vẽ lại từ bộ nhớ, riêng Sự kiện tải lại theo locale. Tab đang mở + tuỳ chọn BCTC nằm trong link chia sẻ (`dtab`, `fin`) và localStorage (`dtab`, `fin`).
- `ownershipPct` của cổ đông đã là %, còn ROE/ROA/tỷ suất cổ tức của `ratios` là tỷ lệ (× 100 khi hiện).

### Tab Định giá + bổ sung Đợt 1 (`ValTab`, `ValHtml`, `Valuation`, `Health`, `VSvg`, `OverviewExtra`)

Plan: [`plans/261114-2305-vn-stock-board-advanced-features/plan.md`](../../plans/261114-2305-vn-stock-board-advanced-features/plan.md) (F1–F9). Mọi số liệu do tool tự tính, chỉ để tham khảo.

| Khối | Tab | Công thức / nguồn |
|------|-----|-------------------|
| Hiệu suất giá (F9) | Tổng quan | %Δ giá đóng cửa phiên cuối so với phiên ≤ ngày bắt đầu kỳ (1T 7 ngày · 1Th 30 · 3Th 91 · YTD = phiên cuối năm trước · 1N · 3N · 5N), nến ngày VNDirect đã điều chỉnh; cột Chênh lệch = mã − VNINDEX |
| Khối ngoại (F6) | Tổng quan | `foreigns` 120 phiên: cột mua/bán ròng (tỷ) + đường luỹ kế, chọn 20 / 60 / 120 phiên; room còn = `currentRoom / totalRoom` |
| Snowflake (F3) | Định giá | 5 trục, mỗi trục = round(số tiêu chí đạt / số tiêu chí có dữ liệu × 6); tiêu chí thiếu dữ liệu không tính. **Định giá**: P/E < trung vị 5 năm · P/B < trung vị 5 năm · giá < giá hợp lý TB · P/E < 15 · PEG (P/E ÷ CAGR LNST 3 năm) < 1. **Tương lai**: dự phóng VNDirect năm sau BCTC năm gần nhất: doanh thu > +10 % · LNST > +10 % · LNST > +20 %. **Quá khứ**: ROE > 15 % · ROA > 7 % (tài chính > 1 %) · LNST năm gần nhất tăng · CAGR LNST 3 năm > 10 % · LNST tăng sau 5 năm. **Sức khoẻ**: doanh nghiệp thường — thanh toán hiện hành > 1 · (vay ngắn + dài hạn) / VCSH < 1 · EBIT / lãi vay > 3 · CFO > 0 · Altman Z an toàn · Piotroski ≥ 6; ngân hàng/CK/bảo hiểm — VCSH / tổng tài sản > 7 % · có lãi. **Cổ tức**: tỷ suất > 2 % · > 4 % · trả tiền 3 năm liền · năm gần nhất không giảm · cổ tức đã trả / LNST trong 0–80 % |
| Giá hợp lý (F2) | Định giá | Graham = √(22,5 × EPS × BVPS) · P/E trung vị 5 năm × EPS · P/B trung vị 5 năm × BVPS · DCF 2 giai đoạn: FCF₀ = TB 3 năm (CFO + mua sắm TSCĐ), tăng g % trong 5 năm (mặc định CAGR LNST 3 năm, kẹp 0–20 %), sau đó tg = 3 %, chiết khấu WACC = 12 %, trừ nợ vay ròng (vay ngắn + dài − tiền), chia số CP lưu hành. g / WACC / tg sửa được trên giao diện (không lưu). DCF bỏ qua với tài chính hoặc FCF ≤ 0 |
| Định giá lịch sử (F1) | Định giá | `ratios` P/E, P/B theo ngày 5 năm: TB, ±1σ, thấp/cao nhất, phân vị của hôm nay (thấp = rẻ so với chính nó) |
| Piotroski / Altman (F8) | Định giá | Piotroski 9 tiêu chí trên 2 BCTC năm gần nhất (ROA > 0, CFO > 0, ΔROA > 0, CFO > LNST, Δ nợ dài hạn/TS ≤ 0, Δ thanh toán hiện hành > 0, số CP (≈ LNST/EPS) không tăng quá 2 %, Δ biên gộp > 0, Δ vòng quay TS > 0). Altman Z = 1,2·(TSNH − NNH)/TS + 1,4·LNCPP/TS + 3,3·EBIT/TS + 0,6·vốn hoá/nợ phải trả + doanh thu/TS (> 2,99 an toàn · 1,81–2,99 xám · < 1,81 nguy cơ). Cả hai chỉ cho doanh nghiệp thường |
| Biểu đồ tài chính (F4) | Tài chính | Nút Bảng / Biểu đồ: KQKD = doanh thu (ngân hàng: tổng thu nhập hoạt động) + LNST công ty mẹ + đường biên LNST; Cân đối = tổng TS, nợ phải trả, VCSH; LCTT = dòng tiền KD / đầu tư / tài chính |
| Dự phóng vs thực hiện (F5) | Tài chính | Dự phóng năm nay (`reportType:ESTIMATION`, của VNDirect, không phải consensus) vs tổng các quý đã báo cáo trong năm |
| Cổ tức (F7) | Sự kiện | Cổ tức tiền theo năm (`events type:DIVIDEND`, cộng các đợt), tỷ suất trên giá hiện tại, số năm trả liên tục |

Mã khoản mục dùng chung (`Health.C`): 11000 TSNH · 11100 tiền · 13100 nợ ngắn hạn · 13110 vay ngắn hạn · 13340 vay dài hạn · 13000 nợ phải trả · 14000 VCSH · 14200 LNST chưa phân phối · 14400 tổng TS · 21001 doanh thu thuần (ngân hàng 421701) · 23100 LN gộp · 23800 LNTT · 23000 LNST công ty mẹ · 23001 EPS · 22509 chi phí lãi vay · 32000 CFO · 32100 mua sắm TSCĐ (âm) · 33600 cổ tức đã trả (âm).

### Đợt 2 — toàn thị trường (`Market`, `Mkt`, `MarketView`, `ScreenView`, `MarketTabs`)

- **Dữ liệu chung** (`Market`): danh sách mã 3 sàn (VPS `getlistckindex`), ICB 3 cấp (`industry_classification`, cache localStorage theo ngày VN),
  chỉ số `MARKETCAP, P/E, P/B, ROE, DIVIDEND_YIELD` của ~1.500 mã qua `ratios/latest?where=code:…` (cụm 100 mã, 6 song song, ~15–30 s lần đầu mỗi ngày,
  có tiến trình; cụm lỗi bị bỏ qua, chỉ cache khi đủ). Tab toàn thị trường poll ~1.500 quote (≈ 1,5 MB) tối thiểu 30 s.
- **Tab Thị trường**: độ rộng 3 sàn (trần/tăng/đứng/giảm/sàn + GTGD), heatmap treemap squarified theo ICB cấp 1 (ô = vốn hoá, chưa có vốn hoá thì GTGD;
  màu −7 %…+7 %, trần tím, sàn xanh lơ; chọn sàn + Top 100/200/400; bấm ô mở mã), sức mạnh ngành ICB cấp 2 (%Δ theo vốn hoá, bấm mở bảng giá ngành),
  top tăng / giảm (GTGD > 1 tỷ), GTGD lớn nhất, NN mua / bán ròng (`(fBuy − fSell) × 10 × giá TB`).
- **Tab Bộ lọc**: sàn, ngành ICB cấp 2, vốn hoá ≥, P/E từ–đến, P/B ≤, ROE ≥, cổ tức ≥, %Δ hôm nay từ–đến, GTGD ≥; ô trống = không giới hạn, mã thiếu chỉ số trượt tiêu chí đó.
  Bộ lọc mẫu: Giá trị · Chất lượng · Cổ tức cao · Giảm mạnh nền tốt · Thanh khoản cao. Sắp xếp theo cột, ☆ từng mã, "★ Thêm tất cả" (hỏi xác nhận), CSV. Lưu `scr` trong localStorage.
- **Tab ngành**: ô "Ngành…" trên thanh tab (ICB cấp 2) → bảng giá các mã trong ngành; tab id `icb:<mã ngành>` (dùng được trong `?tab=` và link chia sẻ).
- **So sánh cùng ngành** (cuối tab Định giá): mã cùng ICB cấp 3 (cấp 2 nếu < 3 mã), top 10 theo vốn hoá + chính mã + dòng trung vị ngành.

### Đợt 3 — tiện ích cá nhân (`AlertRule`, `Alerts`, `AlertsUI`, `Notes`, `PersonalUI`)

- **🔔 Cảnh báo** (nút header + 🔔 cạnh tên mã): Giá ≥ / Giá ≤ (nghìn đồng) / Tăng ≥ % / Giảm ≥ %; kiểm sau mỗi lần poll (mã ngoài tab được poll kèm), mỗi cảnh báo báo 1 lần / ngày VN,
  hiện ở footer + Notification của trình duyệt khi đã cho phép. Chỉ chạy khi trang mở; tối đa 100 cảnh báo; localStorage `alerts`.
- **Cảnh báo tín hiệu kỹ thuật** (cùng hộp 🔔, nhóm "Tín hiệu kỹ thuật"): giá cắt lên / xuống MA n (2–250) · RSI 14 vượt lên / xuống dưới ngưỡng (1–99) · MACD cắt lên / xuống đường tín hiệu · giá vào vùng mua hôm nay · giá thủng dừng lỗ trung hạn (vùng của `TradePlan`).
  So **giá đóng cửa hôm qua** với **giá khớp hiện tại** (`SignalState`: nến ngày đã hoàn tất + 1 nến live) ⇒ chỉ báo khi giao cắt xảy ra trong phiên hôm nay. Nến ngày của các mã có cảnh báo tín hiệu do `SignalBars` tải nền (2 năm, 1 lần mỗi ngày VN, lỗi thì thử lại sau 5 phút); chưa tải xong thì chưa báo. Kỳ MA phải là số nguyên. Ngày GDKHQ (HOSE): nến chưa điều chỉnh được nhân theo giá tham chiếu (`AlertMath.exFactor`) rồi mới tính chỉ báo. Mã chưa đủ lịch sử giá thì hộp 🔔 ghi rõ.
- **Cảnh báo khối lượng, đỉnh, vị thế, quyền** (cùng hộp 🔔; `AlertMath` pure, `AlertCtx` tải dữ liệu, test `smart-alerts.test.js`). Áp cho 1 mã hoặc **Mọi mã đang nắm** (`sym: "*POS"`, "đã báo" ghi theo từng mã, trừ Giá ≥ / Giá ≤):
  - *Giá chạm trần / sàn*: so theo cent với giá khớp hiện tại.
  - *KL hôm nay ≥ k lần TB 20 phiên*: KL bảng giá × 10 (hợp đồng tương lai giữ nguyên) so với trung bình 20 phiên đã xong; cộng dồn từ đầu phiên, không nội suy theo giờ nên thường báo muộn trong ngày.
  - *Giảm ≥ x% từ đỉnh kể từ ngày đặt* (`since`): đỉnh tính lại mỗi lần từ nến ngày đã điều chỉnh, không lưu. Ngày đặt chỉ tính giá thấy được sau khi đặt (tải lại trang trong ngày đó thì tính lại từ giá lúc tải), hôm sau dùng giá đóng cửa của ngày đặt (đặt ngày nghỉ: giá đóng cửa phiên liền trước). Nến chưa điều chỉnh ở ngày GDKHQ được nhân theo giá tham chiếu (chỉ HOSE, vì tham chiếu UPCOM là giá bình quân). Với mọi mã đang nắm: tính từ ngày mở vị thế nếu muộn hơn ngày đặt.
  - *Vị thế lỗ / lãi ≥ x%*: cùng số với 💼 (theo tuỳ chọn trừ phí + thuế bán). Mã có sự kiện quyền chưa ghi vào sổ thì tạm dừng và ghi rõ trong hộp; số dư đầu không ghi ngày mà mã có sự kiện trong 1 năm qua cũng tạm dừng tới khi trả lời câu hỏi trong 💼. Hết vị thế thì tự nghỉ. Không tải được sự kiện quyền thì vẫn báo (có thể sai đúng ngày GDKHQ) và thử tải lại sau 5 phút.
  - *Còn ≤ n phiên tới ngày GDKHQ*: `Finfo.eventsBetween` 60 ngày tới, 1 request mỗi ngày; nhắc mỗi ngày 1 lần tới hết ngày GDKHQ, không cần mã đã khớp lệnh.
  - Nhiều cảnh báo trong 1 lần poll gộp thành 1 thông báo. **Nhật ký** 100 lần báo gần nhất ở `alertLog`, xem và xoá trong hộp. File xuất danh mục giữ `since` và cảnh báo `*POS`. Nến của cảnh báo tải tối đa 6 mã cùng lúc.
- **Ghi chú & giá mục tiêu** (đầu tab Định giá): giá mục tiêu riêng + ghi chú ≤ 2.000 ký tự / mã, localStorage `notes`; ô "Mục tiêu" trên toolbar bật 2 cột "Mục tiêu · Còn %" trong bảng giá.
- **So sánh nhiều mã** (chart): ô "So sánh" nhận tối đa 5 mã/chỉ số (VNINDEX, VN30, mã bất kỳ), thang % chỉ áp cho pane giá; cấu hình cũ `compare: true` tự đổi thành `["VNINDEX"]`.
- **📅 Lịch sự kiện** (`CalRows` pure + `CalDlg`): phạm vi **★ Danh mục / Đang nắm / Toàn thị trường**, 7 / 30 / 90 ngày tới, luôn kèm 3 ngày vừa qua. `Finfo.eventsBetween` tải cả thị trường bằng **1 request** (UI EN: 2, ghép bản `EN_GB` theo id, dòng thiếu hoặc lỗi thì dùng chữ VN); đổi bộ lọc không tải lại.
  - Loại: cổ tức tiền (`DIVIDEND`, `ADPAYDATE`) · cổ tức CP / thưởng · phát hành · họp / lấy ý kiến cổ đông · cảnh báo, chuyển sàn (mọi loại còn lại) · niêm yết bổ sung (`LISTED`). Mặc định tắt `LISTED`; ở Toàn thị trường tắt thêm "cảnh báo, chuyển sàn" (đợt chuyển HNX → HOSE sinh ~900 dòng). Số trong ngoặc của mỗi loại đếm cả loại đang tắt.
  - Tỷ suất = `dividend / (giá × 1000)`, trước thuế, chỉ cho `DIVIDEND`; mã chưa có giá được tải qua `Feed.quotes`. **Mua chậm nhất** = phiên liền trước GDKHQ (`TradingDays`, tính cả nghỉ lễ). Ước tính tiền cổ tức: GDKHQ đã tới thì lấy số CP nắm trước ngày đó trong sổ, chưa tới thì lấy số đang nắm.
  - Sắp xếp theo cột (dòng thiếu giá trị luôn ở cuối), 200 dòng mỗi lần, CSV toàn bộ dòng đang lọc, báo khi VNDirect trả thiếu (`total > data.length`), bấm dòng mở mã.

### 📋 Tóm tắt phiên (`Recap`, `RecapDlg`)
- Nút **📋 Tóm tắt phiên** mở hộp 6 khối: chỉ số · mã và ngành dẫn dắt VNINDEX · khối ngoại & tự doanh · danh mục của bạn · phiên tới · tin khác (độ rộng, thoả thuận, LNST quý vừa có từ 1 tỷ). `Recap` pure (dữ liệu → khối), `RecapDlg` tải; màn hình, văn bản chép và bản in vẽ từ **cùng** các khối; test `session-recap.test.js`.
- **Nhãn thời gian** chốt lúc bấm mở / tải lại: 9:00–15:00 ngày giao dịch "tạm tính lúc hh:mm"; sau 15:00 "số cuối phiên"; trước giờ mở và ngày nghỉ ghi ngày phiên gần nhất (`PtStore.session`). VPS đã xoá số phiên cũ trước giờ mở ⇒ ghi "chưa có số của phiên", không hiện 0%.
- **Khối ngoại**: sau phiên lấy số VNDirect đúng ngày phiên; trong phiên hoặc chưa công bố thì ước tính KL × giá TB từ bảng giá và ghi "(ước tính)". Chỉ tính cổ phiếu, nên khác "NN ròng" ở thẻ chỉ số. **Tự doanh** luôn ghi ngày dữ liệu, lệch ngày phiên thì có dòng ⚠.
- 9 nguồn tải độc lập (`Recap.SOURCES`): nguồn nào lỗi chỉ báo ở khối đó. Nút Chép / In mở khi mọi nguồn đã xong (được hoặc lỗi).
- **Ẩn số tiền** bật sẵn mỗi lần mở, áp cho cả màn hình, văn bản và bản in: chỉ còn % và điểm % đóng góp. Không lưu lựa chọn này, không lưu lịch sử tóm tắt.
- **In / lưu PDF**: `beforeprint` đổ khối vào `#recapPrint`, class `print-recap` trên `<html>` ẩn phần còn lại; đóng hộp thì trang in như thường.

### Gợi ý mua / bán (tab Thị trường — `PicksView`, `Picks`)

Bấm **🔍 Phân tích** (phạm vi VN30 · VN100 · ★ Danh mục, tối đa 300 mã): tải 2 năm nến ngày từng mã (6 song song), chấm `TechOutlook` khung ngày + tuần,
MA200, %Δ 1 năm; P/E trung vị theo ICB cấp 3 từ chỉ số toàn thị trường. Kết quả cache localStorage `picks` theo ngày VN + phạm vi. Top 8 mỗi danh sách, GTGD hôm nay ≥ 1 tỷ. Có mã không tải được nến hoặc thiếu chỉ số thì vẫn hiện kết quả nhưng không lưu cho cả ngày; hỏng quá nửa thì báo lỗi.

| Danh sách | Điều kiện | Điểm xếp hạng |
|-----------|-----------|---------------|
| Mua ngắn hạn | điểm ngày ≥ 15 và RSI < 70, hoặc RSI ≤ 32 khi điểm tuần > 0 (hồi từ quá bán) | điểm ngày (hoặc 40 khi hồi) + 10 nếu tuần > 0 + 10 nếu rẻ |
| Mua trung hạn | điểm tuần ≥ 15 và điểm ngày > −15 | điểm tuần + 15 nếu trên MA200 + 10 nếu rẻ |
| Mua dài hạn | ROE ≥ 15 %, P/E > 0 và ≤ 1,1 × P/E ngành | ROE + (P/E ngành ÷ P/E − 1) × 40 (kẹp −20…40) + 3 × tỷ suất cổ tức + 5 nếu trên MA200 |
| Bán ngắn hạn | điểm ngày ≤ −15 hoặc RSI ≥ 75 | −điểm ngày + 20 nếu RSI ≥ 75 + 10 nếu tuần < 0 |
| Bán trung hạn | điểm tuần ≤ −15 và điểm ngày < 15 | −điểm tuần + 15 nếu dưới MA200 + 10 nếu đắt |
| Bán dài hạn | dưới MA200 và (đắt hoặc ROE < 8 %) | (P/E ÷ P/E ngành − 1) × 40 (kẹp 0…60; lỗ = 40) + 2 × (10 − ROE) + 10 nếu %Δ 1 năm < 0 |

"Rẻ" = P/E < 0,85 × P/E ngành; "đắt" = P/E ≤ 0 (lỗ) hoặc > 1,4 × P/E ngành. Một mã có thể nằm ở cả mua dài hạn và bán ngắn hạn. Không phải khuyến nghị đầu tư.

### Nhận định kỹ thuật tự động (tab Kỹ thuật — `TechOutlook`, `OutlookView`)

Dựa trên quy tắc + thống kê lịch sử của chính mã (không dùng AI / server); nến ngày VNDirect ~10 năm, gộp tuần / tháng như chart.
- **Điểm −100…+100** mỗi khung Ngày (MA 20/50/200) · Tuần (MA 10/20/40) · Tháng (MA 6/12/24) = bình quân có trọng số các phiếu −1…+1: giá vs MA ngắn (1) / vừa (1) / dài (2),
  thứ tự MA (1), độ dốc MA vừa 5 nến (1), RSI 14 (≥ 70 −0,5 · ≤ 30 +0,5 · ≥ 50 +1 · < 50 −1), MACD vs signal (1), histogram tăng/giảm (0,5), ADX ≥ 25 theo +DI/−DI (1),
  %B Bollinger > 1 −1 / < 0 +1 (0,5), KL > 1,5× TB20 theo chiều nến (0,5). Nhãn: ≥ 50 Tăng mạnh · ≥ 15 Tăng · > −15 Đi ngang · > −50 Giảm · còn lại Giảm mạnh.
- **Năm**: %Δ 12 tháng, giá vs MA250 phiên, cách đỉnh/đáy 52 tuần, σ năm (độ lệch chuẩn log-return 252 phiên × √252).
- **Phán đoán**: Ngày mai (khung ngày, vùng close ± ATR14, pivot S1/P/R1) · Tuần tới (khung tuần, ± ATR tuần, pivot tuần) · Tháng tới (khung tháng, ± ATR tháng) ·
  Năm tới (khung tháng, ± 1σ năm) · Dài hạn (CAGR 5 năm, sụt giảm tối đa 5 năm, cách đỉnh lịch sử; Tích cực khi CAGR > 5 % và giá trên MA250).
- **Lịch sử khi tín hiệu tương tự**: mọi nến quá khứ cùng nhóm điểm → % lần giá cao hơn sau 1 nến (ngày/tuần/tháng) hoặc 12 tháng, trung vị, P25–P75;
  < 20 mẫu thì gộp mọi nhóm cùng chiều ("gộp mọi mức cùng chiều"), < 8 mẫu không hiện P25–P75, < 20 ghi "ít mẫu". Không phải khuyến nghị.

### Giải thích trên Full chart (`ChartEvents`, `ChartHelp`)

- Rê chuột lên mục trong legend → giải thích nến / từng đường (SMA, BB, Ichimoku, SAR…); rê vào pane chỉ báo → ý nghĩa + diễn giải giá trị tại nến đó (RSI 72: quá mua…).
- Điểm cần lưu ý tự dò trong khoảng đang xem (tối đa 80, mới nhất): đỉnh / đáy (cực trị trong cửa sổ ±k nến, k = n/40 kẹp 3–12, nổi bật ≥ 2 ATR), cao nhất / thấp nhất của khoảng,
  MA ngắn nhất cắt MA dài nhất trong các SMA/EMA/WMA đang bật (giao cắt vàng / tử thần), MACD cắt tín hiệu, RSI vào > 70 / < 30, đóng cửa ngoài dải Bollinger, KL ≥ 2,5× TB20.
  Điểm chính (đỉnh, đáy, cao/thấp nhất, giao cắt MA) = mũi tên + chữ; tín hiệu phụ = chấm nhỏ. Rê tới nến có dấu → hộp giải thích. Chart gọn trong pane chi tiết không vẽ dấu.
- Toolbar Full chart: **+ Chỉ báo…** đứng đầu hàng (điện thoại: panel `position:fixed` ngay dưới nút, rộng hết màn hình, vì toolbar cuộn ngang sẽ cắt panel); khoảng thời gian (1 tuần … Tất cả) và khung nến (5m … 1M) là 2 select dùng chung `timeSels` với toolbar mini, khung nến không hợp với khoảng thì bị disable.
- Mở Full chart từ tab bất kỳ luôn tải dữ liệu (trước đây mở từ tab khác "Kỹ thuật" có thể báo không có dữ liệu).

### Thẻ chỉ số (VNINDEX · VN30 · UPCOM)

- Dòng 1: điểm, ±, % (VPS `getlistindexdetail`). Dòng 2: GT (tỷ) · KL · NN ròng (VNDirect `foreigns?q=code:<INDEX>` phiên gần nhất, tooltip ghi ngày).
- Chart `IndexCardSvg` (pure, `js/model/index-intraday-card-svg.js`): 2 phiên gần nhất nến 1 phút dchart — phiên trước xám, phiên mới xanh/đỏ quanh tham chiếu (clip-path), đường tham chiếu vàng nét đứt, cột KL 5 phút, trục 09:30 · 11:30 · ngày · 11:30 · 14:30; rê chuột = Thời gian · Chỉ số · Khối lượng. Phiên hôm nay nối thêm điểm live từ VPS.
- `IndexData` (`js/data/index-intraday-and-foreign-loader.js`): tải nến 1 phút mỗi 60 s khi đang giao dịch / 10 phút ngoài giờ, khối ngoại mỗi 30 phút.
- Dòng cuối: ⤒ trần · ↑ tăng · — đứng · ↓ giảm · ⤓ sàn + trạng thái phiên. Trần/sàn không có trong feed chỉ số ⇒ đếm từ bảng giá khi tab đang mở đúng rổ (HOSE→VNINDEX, VN30, UPCOM; tab Thị trường/Bộ lọc → cả 2 sàn), giữ số gần nhất, chưa có thì "–".

### Đợt 4 — dòng tiền, phái sinh, tương quan, nhiều biểu đồ (2026-11-16)

- **Tab Dòng tiền** (`FlowRank` pure + `FlowsView`): top 15 mua ròng / bán ròng của **khối ngoại** và **tự doanh CTCK** trong 1 / 5 / 10 / 20 phiên, lọc sàn, tổng ròng · mua · bán, giá + % hiện tại (tab chỉ poll các mã đang hiện — `FlowsView.symbols()`, không tải cả thị trường; thẻ chỉ số không đếm trần/sàn từ tab này), bấm mã mở chi tiết; tải lỗi ⇒ thử lại sau ≥ 60 s. Số liệu quá 30 phút thì tải lại, trong lúc tải hoặc khi lỗi vẫn giữ bản đang có.
- **Tab Dòng tiền → Thoả thuận** (`PutThrough` pure + `PtStore` + `PtView`): GT, KL, giá bình quân, % so với tham chiếu, tỷ trọng so với khớp lệnh theo mã; lọc sàn và GT tối thiểu; phiên gần nhất bấm số lệnh để xem từng lệnh, 20 phiên trước chỉ có tổng theo mã.
  - Phiên gần nhất: VPS `getlistpt` (~400 KB, không nén, cả thị trường). Chỉ tải khi đang mở mục này hoặc tab Khớp lệnh; trong phiên tối đa 1 lần / phút, sau giờ đóng cửa tải thêm đúng 1 lần, lỗi thì thử lại sau 1 phút và giữ dữ liệu cũ. Feed không có ngày ⇒ tool suy ra phiên theo giờ VN và lịch nghỉ.
  - Phiên trước: VNDirect `stock_prices` (`ptVolume`, `ptValue`, `nmValue`). Đối chiếu 25/12/2026: 73/73 cổ phiếu và ETF có tổng trùng giữa 2 nguồn (chứng quyền chỉ có ở VPS).
  - **Đơn vị**: `getlistpt.volume` là CP (không phải lô 10 như bảng giá), `value` là nghìn đồng; `ptValue`, `nmValue` là đồng. `PutThrough` đổi hết về CP + đồng. Bỏ `DVX` (phái sinh); `HCX` (trái phiếu) để riêng ở `PtStore.bonds()`, không cộng vào tổng cổ phiếu; khoá dòng `transId`.
- **Tab Khớp lệnh của mã**: khối gập "Thoả thuận phiên dd/mm" (từng lệnh trong phiên + cột GT 60 phiên), không có với phái sinh.
- **Tab Mùa BCTC** (`Earnings` pure + `EarnView`): LNST công ty mẹ (item `23000`) của cả thị trường trong 1 quý so với cùng quý năm trước, 1 request (~300 KB, giữ trong bộ nhớ 30 phút), chọn được 8 quý đã kết thúc. Quý mặc định là quý gần nhất đã kết thúc ít nhất 14 ngày.
  - Tăng trưởng % chỉ tính khi cùng kỳ > 0; còn lại ghi nhãn Lỗ → lãi · Lãi → lỗ · Giảm lỗ · Tăng lỗ. Thiếu cùng kỳ hoặc cùng kỳ = 0 ⇒ "–". Trùng mã + kỳ thì lấy dòng có `modifiedDate` mới nhất.
  - Tổng hợp theo ICB cấp 2: tổng LNST của mọi mã đã có số liệu; tăng trưởng và "Mã tăng" chỉ tính trên mã có đủ hai kỳ. Bấm tên ngành để lọc.
  - Cột "Ngày cập nhật" là `createdDate`, tức ngày VNDirect nhập số liệu, **không phải** ngày công bố. Lọc: phạm vi mã, sàn, ngành, LNST tối thiểu, cập nhật trong 7 ngày; sắp xếp theo cột, CSV, 100 dòng mỗi lần; bấm mã mở tab Tài chính.
- **Tab Sức mạnh** (3 mục, `StrengthView` + `BreadthView`):
  - *Xếp hạng mã* (`RelStrength` pure, `PriceMarks` tải): giá đóng cửa điều chỉnh (`adClose`) của cả thị trường ở phiên gần nhất và 4 mốc 30 / 91 / 182 / 365 ngày trước, **1 request nhiều ngày** (`Finfo.closesOn`, ~50 KB nén), giữ 30 phút. Mốc dùng cùng quy tắc với mục "Hiệu suất giá" nên hai chỗ ra cùng một số. RS = phân vị 1–99 của `0,2 × 1T + 0,4 × 3T + 0,2 × 6T + 0,2 × 1N`; mã thiếu 1 mốc không xếp hạng; cả một mốc thiếu số liệu (< nửa thị trường) thì bỏ kỳ đó và báo.
  - Phiên gần nhất chỉ tính hôm nay từ 15:30; VNDirect chưa có đủ giá thì lùi 1 phiên. Lọc thanh khoản bằng GTGD khớp lệnh trung bình 20 phiên (ratio `NMVALUE_AVG_CR_20D`), không tải được thì tạm bỏ lọc và báo.
  - *Nhóm ngành*: trung vị của ngành ICB cấp 2 (≥ 3 mã, sau lọc GTGD), trừ VNINDEX, xếp 4 nhóm theo dấu của 3T và 1T. Đây không phải RRG (Relative Rotation Graph).
  - *Độ rộng VN100* (`BreadthHistory` pure, `DailyBars` tải): bấm **Phân tích** mới tải ~100 chuỗi nến, 6 luồng, huỷ được; chỉ lưu kết quả tổng. Dùng thành phần VN100 hiện tại cho cả quá khứ nên có survivorship bias (thiên lệch mã còn sống). `DailyBars` dùng chung với Gợi ý mua / bán.
- **Cổ phiếu HNX chuyển sang HOSE từ 28/12/2026** (ngừng giao dịch trên HNX từ 24/12): danh bạ VPS đã ghi `HOSE` trước, VNDirect vẫn ghi `HNX`. Tool đã bỏ hẳn tab HNX, HNX30 và mọi lựa chọn HNX (lọc sàn, độ rộng, heatmap, thẻ chỉ số, phạm vi HNX30 ở Bộ lọc và Gợi ý mua / bán); `Universe.floors()` cố định HOSE + UPCOM vì danh bạ VPS còn sót vài dòng cổ phiếu ghi HNX không có giá (28/12/2026: 9 mã). Lựa chọn đã lưu quay về mặc định. Dòng tiền và Thoả thuận xếp mã theo sàn **hiện tại**, vì dòng dữ liệu cũ còn ghi sàn của ngày đó và khoảng nhiều phiên sẽ bị cộng thiếu.
- **Tab chỉ poll mã đang hiện**: khai trong `OWN` của `MarketTabs` (hiện có `flows`, `earnings`, `strength`); mã mới hiện do dữ liệu về muộn được `pollNew()` lấy giá ngay; view phải có `html(quotes)`, `act(el)`, `symbols()`, `onChange(f)`. Các tab này không dùng để đếm trần / sàn cho thẻ chỉ số.
  Dữ liệu cuối ngày VNDirect: `foreigns?q=tradingDate:gte:<ngày>~type:STOCK` (≈ 1.500 dòng/phiên, 20 phiên ≈ 3 MB) và `proprietary_trading?q=date:gte:<ngày>~type:STOCK` (công bố trễ ~1 ngày, chủ yếu HOSE); ngày giao dịch lấy từ dòng `foreigns` của VNINDEX.
- **Tab Phái sinh** (`PS`): 4 hợp đồng VN30F từ `Universe` loại `D` — từ cuối 2026 `getlistallstock` không còn liệt kê phái sinh nên `Universe` tự thêm 4 mã sinh theo ngày (`DerivMath.vn30Contracts`: `41I1` + chữ cái năm, G = 2026, H = 2027 + tháng hệ 16 + `000`; tháng này, tháng sau, 2 tháng cuối quý kế tiếp); giá từ `getpsalldatalsnapshot`; thêm cột **OI · Basis · Đáo hạn** (opt `fut`, chỉ ở tab này), basis = giá HĐ − VN30 (cập nhật mỗi lần poll), KL là số hợp đồng (không nhân ×10). Pane chi tiết thêm HĐ mở, basis, ngày đáo hạn; chart kỹ thuật dùng dchart với chính mã KRX.
- **🔗 Tương quan** (nút header, `Correlation` pure + `CorrelationUI`): ma trận Pearson của % thay đổi giá ngày giữa VNINDEX và tối đa 20 mã đầu ★ Danh mục (bỏ mã phái sinh), 3 tháng / 6 tháng / 1 năm, chỉ tính phiên cả hai mã cùng có giá (≥ 20 phiên); TB tương quan giữa các mã (không tính VNINDEX) + nhận xét đa dạng hoá, 3 cặp đi cùng nhau nhất / bù trừ tốt nhất.
- **Bố cục nhiều biểu đồ** (Full chart, select ▢ 1 · ▥ 2 · ▦ 4 biểu đồ — `ChartGrid`): ô 1 là biểu đồ chính như cũ; mỗi ô phụ có ô nhập mã (trống = mã đang xem) + select khung nến, vẽ gọn (giá + chỉ báo trên biểu đồ giá + KL, cùng kiểu nến / thang), khoảng thời gian = khoảng của biểu đồ chính nếu hợp khung nến, không thì mặc định theo khung (5m→1 tuần … 1M→10 năm).
  Tải lại ô phụ khi dữ liệu > 60 s; giữ zoom khi vẽ lại cùng dữ liệu. Desktop 2 ô cạnh nhau / 2×2; ≤ 900px 2 ô xếp dọc; điện thoại 4 ô = 2×2.

### Full chart của chỉ số

- Bấm (hoặc Enter) thẻ VNINDEX / VN30 / UPCOM ở dải chỉ số ⇒ `ChartCtl.openDialog(code)` mở Full chart của chỉ số đó (dchart dùng đúng các mã này); header lấy giá trị + thay đổi từ `IndexStrip.find`. Đóng dialog ⇒ quay lại mã đang chọn (`home`), mini chart vẽ lại mã đó.

### Menu "+ Chỉ báo…" và hướng dẫn chỉ báo (`IndGuide`, `IND_GUIDE`, `IndIllus`)

- Mỗi dòng: checkbox (đang hiện trên chart = tích; `(n)` khi bật nhiều bộ tham số) · rê chuột = giải thích ngắn (`ChartHelp.desc`) · nút **?** mở hộp hướng dẫn chi tiết.
- Chỉ báo quan trọng (`Indicators.CORE` = SMA, EMA, BB, RSI, MACD) có ★, viền trái + nền màu accent.
- Checkbox "Đánh dấu Đỉnh / Đáy" (`st.peaks`, mặc định tắt, lưu trong Prefs "chart") ẩn/hiện marker `swingHigh`/`swingLow`; Cao nhất/Thấp nhất của khoảng và các tín hiệu khác vẫn hiện.
- Checkbox "Điểm giao cắt quan trọng" (`st.crosses`, mặc định bật): `ChartCrosses.detect` (pure, `js/model/chart-line-crosses-detector.js`) tìm MA nhanh × MA chậm, giá × MA dài nhất, Tenkan × Kijun, đảo chiều SAR, MACD × Signal / × 0, ROC × 0, +DI × −DI, ADX × 25, %K × %D trong vùng 20/80, vào/rời vùng quá mua–quá bán (RSI, CCI, %R, MFI); bỏ cắt lặp trong 3 nến (whipsaw). `ChartCrossUI` (`js/ui/chart-cross-points.js`) vẽ chấm `atPriceMiddle` ngay trên đường bị cắt và giải thích chi tiết khi rê chuột / chạm trong 16 px. Chỉ bật khi controller truyền `s.crosses` ⇒ Bảng giá Crypto (dùng chung `technical-chart-view.js`) không bị ảnh hưởng.
- Khung riêng bật bao nhiêu cũng được (tổng ≤ `Indicators.MAX` = 12): Full chart giữ khung giá ≥ 340 px, mỗi pane chỉ báo ≥ 130 px; không đủ chỗ thì vùng chart cuộn dọc
  (lăn chuột trên pane chỉ báo = cuộn, trên khung giá = zoom như cũ; điện thoại vuốt dọc), mỗi pane có nhãn tên ở góc trên-trái. Đủ chỗ thì giữ bố cục cũ (khung giá ≥ ½ chiều cao).
- Hộp hướng dẫn (`#indHelpDlg`, mở chồng lên Full chart, Esc chỉ đóng hộp này): **Là gì · Cách đọc · Ví dụ minh họa (có số liệu) · Phối hợp với chỉ báo khác · Lưu ý**,
  checkbox "Bật trên biểu đồ", ‹ › hoặc phím ←/→ duyệt cả 18 chỉ báo; menu chỉ báo phía sau giữ nguyên trạng thái mở.
- Hình minh họa vẽ SVG trên chuỗi giá giả lập cố định 160 nến (tăng → đỉnh → giảm → đi ngang → bứt phá; VWAP dùng 4 phiên × 40 nến 5 phút, có vạch ngăn phiên):
  MA vẽ cặp 20/50 (SMA), 12/26 (EMA), 10/30 (WMA) để thấy giao cắt; đánh dấu tín hiệu từ `ChartEvents` (giao cắt MA, MACD, RSI, Bollinger; chỉ báo khác = đỉnh / đáy), tối đa 6 dấu.
- Nội dung tiếng Việt ở `js/ui/indicator-guide-content.js`, English ở `js/i18n/en-indicator-guide-strings.js`; test `indicator-guide-and-illustration.test.js`
  bắt buộc mọi id trong `Indicators.DEFS` có đủ 5 mục (≥ 2 ví dụ, ≥ 2 cách phối hợp) và hình không có NaN — thêm chỉ báo mới phải viết hướng dẫn.

### Đợt 5 — danh mục vị thế, khớp lệnh nâng cao, tác động VNINDEX, CW/Basis, bộ lọc kỹ thuật, so sánh & UX (2026-12)

- **💼 Danh mục nắm giữ & Lãi/Lỗ realtime** (`PortfolioMath` pure + `Portfolio`): lưu số CP & giá vốn theo mã ở `localStorage` (`positions`, **không** vào `#pako:`, có trong Xuất/Nhập JSON), tính NAV, tổng vốn, Lãi/Lỗ tạm tính (tuỳ chọn trừ phí bán 0,15% + thuế bán 0,1%), Lãi/Lỗ hôm nay, thanh phân bổ theo mã / theo ngành ICB, nút "+ Ghi lệnh mua/bán", form nhập nhanh ngay trong Tổng quan và banner tổng hợp trên đầu `★ Danh mục`; tự ước tính tiền cổ tức sắp nhận (sau thuế 5%) trong `📅 Lịch sự kiện`. Lãi/Lỗ hôm nay: CP mua trong phiên tính từ **giá mua** (`Ledger.boughtOn`), CP có từ trước (kể cả số dư đầu ghi ngày hôm đó) tính từ tham chiếu; CP đã bán trong phiên không tính. Hộp đang mở tự cập nhật giá theo poll.
- **Sổ giao dịch là nguồn vị thế** (`Ledger`, `LedgerMerge` pure + `LedgerStore`, plan `plans/261225-0147-stock-board-ledger-market-insights/`): `ledger` = `{ v: 1, entries: [{ id, sym, date, type, qty, price, fee, tax, note?, eventId?, eventSig?, wait?, since? }] }`, `type` = `OPEN · BUY · SELL · DIV_CASH · DIV_STOCK · RIGHTS`, giá nghìn đồng/CP, phí/thuế đồng, tối đa 5.000 dòng. Giá vốn bình quân WAC gồm phí mua, cổ tức tiền là thu nhập (không trừ giá vốn) — cùng quy ước với `docs/tools/vn-securities-calculator.md`, có test đối chiếu. Cùng ngày: sự kiện quyền áp trước lệnh.
  Lần mở đầu tiên, `positions` cũ chuyển thành dòng `OPEN` không ngày; key cũ giữ nguyên. Form nhanh chỉ sửa được mã chỉ có `OPEN`; mã đã có lệnh thì mở mục Sổ lệnh. Sổ hỏng hoặc `v` lạ ⇒ chỉ đọc, không ghi đè; dòng không hợp lệ không tính nhưng vẫn giữ; bộ nhớ đầy ⇒ báo, giữ tạm tới khi đóng trang (lần lưu sau gộp cả dòng tab khác đã ghi); sửa làm bán quá số đang giữ ⇒ từ chối.
- **Hộp 💼 có 3 mục** (`PortfolioDlg` là khung, bấm qua `data-pf`; `LedgerView` qua `data-lg` — `PersonalUI` cùng nghe `#toolDlg` nên không dùng lại `data-x`):
  - **Đang giữ**: thêm cột **Bán được** + "+N về dd/mm". Lệnh mua về tài khoản sau 2 phiên theo `TradingDays` (`PerfMath.settle`). CP từ sự kiện quyền có GDKHQ trong 120 ngày gần đây ghi "+N chờ về" (`wait`), chưa tính là bán được cho tới khi bấm **đã về**; dòng gõ tay hoặc nhập CSV coi là về ngay.
  - **Sự kiện quyền** (`CorpAction` pure + `CorpStore` + `CorpView`, khung trong mục Đang giữ, nút qua `data-ca`): tải `events` của mọi mã trong sổ (`Finfo.rights`, chỉ gửi mã và ngày bắt đầu, 1 lần / ngày VN) rồi **đề xuất** dòng sổ; không có gì được ghi nếu chưa bấm. Số chờ xử lý hiện trên nút 💼 và banner; mã đang chờ có nhãn "chưa điều chỉnh quyền".
    | Loại API | Dòng sổ | Tính trên số CP giữ cuối ngày trước GDKHQ |
    |---|---|---|
    | `DIVIDEND` | `DIV_CASH` | × `dividend`, trừ thuế 5%; giá vốn không đổi |
    | `STOCKDIV`, `KINDDIV` | `DIV_STOCK` | ⌊× tỷ lệ / 100⌋ CP giá 0; hiện phần lẻ, không quy tiền |
    | `ISSUE` | `RIGHTS` | Người dùng nhập số CP (tối đa ⌊× tỷ lệ⌋), giá lấy từ `price`; ghi vào ngày GDKHQ |
    Ngày ghi sổ = GDKHQ (không phải ngày trả). Sự kiện sau lần chia cổ phiếu chưa xử lý thì phải chờ; nút **Áp dụng n sự kiện cổ tức** làm lần lượt từ cũ tới mới, bỏ qua quyền mua và mọi dòng cần người xem.
    Chống trùng: `id` dòng suy ra từ `eventId` nên 2 tab / 2 máy vẫn ra 1 dòng; dòng cổ tức gõ tay gần ngày đó ⇒ hỏi "đã ghi rồi?"; API ghi 2 lần giống hệt ⇒ cảnh báo. `eventSig` nhớ sự kiện + số CP hưởng lúc ghi: API sửa hoặc bổ sung lệnh cũ ⇒ **Tính lại / Giữ số đã ghi**; số người dùng tự sửa không bị nhắc.
    `OPEN` không ngày ⇒ hỏi ngày mua hoặc "chỉ xét từ hôm nay" (`since`).
    CP quyền mua chỉ được hưởng sự kiện sau hạn nộp tiền; CP thưởng được hưởng ngay từ GDKHQ của nó dù chưa về (sai với sao kê thì bấm **Sửa số**).
    Bẫy API: `ADPAYDATE` lặp lại `DIVIDEND` (bỏ qua); tỷ lệ làm tròn 2 số lẻ nên quyền 3:2 thành 66.67 có thể lệch 1 CP (đọc `note` khi chính xác hơn); không có ngày CP về tài khoản; sự kiện bị huỷ biến mất khỏi API thì tool không tự nhận ra.
  - **Sổ lệnh** (`TradeInput` pure + `LedgerView`): ghi / sửa / xoá, ↶ hoàn tác tối đa 20 bước (mất khi tải lại trang; gồm cả thao tác ở khung Sự kiện quyền, không gồm lưu / xoá vị thế ở mục Đang giữ), lọc theo mã · loại · ngày. Phí / thuế gõ `0,15%` hoặc số đồng, để trống = mặc định (phí `tradeFee`, thuế bán 0,1%, thuế cổ tức tiền 5%). Bán CP cổ tức / thưởng: thuế mặc định cộng thêm 5% × mệnh giá 10.000 đ (hoặc giá bán nếu thấp hơn), CP này được tính là bán trước, CP còn "chờ về" chưa tính — cùng luật với `vn-securities-calculator.md`; chỉ áp cho form, lệnh nhập CSV thiếu cột thuế chỉ tính 0,1%. Cổ tức tiền gõ theo **đồng/CP**. Bán vượt số đã về ⇒ vẫn ghi, có cảnh báo; bán vượt số đang giữ ⇒ từ chối.
  - **Nhập CSV** (`TradeCsv` pure + `LedgerImport`): dấu `,` `;` hoặc tab, có hay không có dòng tiêu đề (không có ⇒ thứ tự Ngày, Loại, Mã, Số CP, Giá, Phí, Thuế), tiêu đề VN / EN, số kiểu VN / EN. Luôn xem trước từng dòng: hợp lệ · đã có trong sổ (đếm số lần, nên 2 lệnh giống hệt trong 1 file vẫn đủ 2) · lỗi + lý do. Đơn vị giá tự nhận theo tiêu đề hoặc độ lớn, không chắc thì báo và cho chọn; giá trái phiếu không quyết định đơn vị của cổ phiếu (BAF126003 giá 104.657 nghìn đồng). Chữ `B` hiểu là Bán trong file M/B, là Buy trong file B/S, đứng một mình ⇒ báo lỗi; "Cổ tức" không ghi tiền hay CP ⇒ báo lỗi. Cột giống nhau: ưu tiên "khớp" / "ngày giao dịch", bỏ "giá vốn". File có lệnh mua của mã đang có số dư đầu ⇒ cảnh báo tính trùng + ô **Thay số dư đầu bằng lệnh trong file** (mặc định tắt). File xuất CSV (VI / EN) nhập lại được đúng nguyên bản.
  - **Hiệu suất** (`PerfMath` pure + `PerfView`): lãi/lỗ đã chốt + tạm tính + cổ tức; **tỷ lệ lệnh bán có lãi** = số lệnh bán có tiền thu sau phí thuế > giá vốn bình quân / tổng số lệnh bán; theo mã, theo tháng.
  - **So với VNINDEX**: mỗi khoản tiền mua / bán được đưa vào / rút khỏi VNINDEX theo giá đóng cửa ngày đó (ngày nghỉ ⇒ phiên gần nhất trước đó, nến VNDirect). Bỏ qua và nêu tên mã thiếu ngày mua, thiếu giá, hoặc có lệnh lỗi. VNINDEX là chỉ số giá, chưa gồm cổ tức.
- **Khớp lệnh nâng cao** (`TradeAnalysis` pure + `DetailView`): biểu đồ ngang **Phân bổ KL theo mức giá (Volume-by-Price)** tách Mua chủ động / Bán chủ động / ATO-ATC + điểm kiểm soát `POC`, và **Lọc lệnh lớn (Whale Tape)** (`≥ 200tr / 500tr / 1 tỷ / 2 tỷ / 5 tỷ`) so sánh tỷ lệ Mua/Bán chủ động giữa lệnh lớn và lệnh nhỏ.
- **Tổng quan mở rộng**: thêm biểu đồ **Tự doanh CTCK 20/60 phiên** cho từng mã (`Finfo.proprietary`), hệ số **KL / TB 10 phiên**, và **Biểu đồ Basis trong ngày (VN30F − VN30)** (`DerivMath.basisSeries/basisSvg`) khi xem hợp đồng phái sinh.
- **Tác động VNINDEX** (`Mkt.indexImpact` + `MarketView`): biểu đồ Top 10 kéo tăng / kéo giảm điểm VNINDEX trên tab `Thị trường` (ước lượng theo vốn hoá toàn phần HOSE).
- **Định giá VNINDEX so với quá khứ** (`IndexRange` pure + `IndexVal`, tab `Thị trường`): P/E và P/B hiện tại, trung bình, trung vị, ±1σ, thấp / cao nhất, "thấp hơn x% số phiên" (làm tròn xuống) trong 1 / 3 / 5 năm hoặc từ 12/2017. Mỗi chỉ số 1 request (~2.250 phiên; gộp chung sẽ chạm trần `size=5000`), mở lại tab sau 30 phút thì tải lại; bỏ giá trị ≤ 0 hoặc thiếu; dưới 20 phiên thì không vẽ. Không đưa khuyến nghị mua bán.
- **Bộ lọc Kỹ thuật + Cơ bản kết hợp** (`TechScreen` pure + `ScreenView`): mở rộng tab `Bộ lọc` thêm phạm vi quét nến ngày (kết quả lọc cơ bản ≤ 200 mã / VN30 / VN100 / ★ Danh mục), tiêu chí RSI, xu hướng MA20/50/200, KL ≥ × TB20, tín hiệu trong N phiên (Golden/Death Cross, vượt/thủng MA200, MACD, vượt đỉnh/thủng đáy 20 phiên, KL đột biến) và 5 mẫu kỹ thuật.
- **⚖ So sánh 2–4 mã song song** (`CompareUI`): hộp thoại so sánh đối chiếu định giá, giá hợp lý, phân vị P/E, ROE/ROA/ROIC, cổ tức, điểm Snowflake, Piotroski, Altman Z, hiệu suất 1M–3Y kèm tô sáng chỉ tiêu tốt nhất từng hàng.
- **Tiện ích UX**: tìm nhanh `/` hoặc `Ctrl+K` với autocomplete không dấu theo cả mã và tên công ty (`Universe.search`, mở thẳng pane chi tiết mã bất kỳ qua `Board.selectAny`), **📰 Tin DM** gom tin mới của tối đa 30 mã trong `★ Danh mục`, **cảnh báo âm thanh** Web Audio API (offline) + nút điền nhanh (`Giá TT / +3% / -3% / Trần / Sàn`).

### Lưu / nhập / xuất danh mục (`WatchIO`, `WatchFile`)

- Toolbar: **💾 Lưu danh mục** (đặt tên, lưu ★ danh mục hiện tại; dùng chung module `SavedSessions`, localStorage `lists`, ≤ 30 bản) · **📂 Đã lưu** (mở lại → thay danh mục, có ↶ Khôi phục) · **🗑** xoá bản đang mở.
- **⬇ Xuất danh mục**: `danh-muc-<yyyymmdd>.json` (EN `watchlist-…`) = `{ app: "vn-stock-price-board", version: 1, exported, watch: [mã], notes: { mã: { text, target } }, alerts: [{ sym, type, value, since? }] }` — chỉ ghi chú / cảnh báo của các mã trong danh mục, thêm cảnh báo áp cho mọi mã đang nắm.
  Thêm `ledger` = **toàn bộ** sổ (cả mã không còn trong danh mục) và `positions` cho bản cũ đọc. Nhập: gộp dòng theo `id`; mã đang có dữ liệu khác với file ⇒ hỏi trước khi thay.
- **⬆ Nhập**: JSON của tool (khôi phục cả ghi chú + cảnh báo, bỏ cảnh báo trùng) · mảng JSON mã · TXT (mọi token) · CSV/TSV nhiều dòng (chỉ cột đầu, vd file ⬇ CSV của bảng giá). Mã đang có ghi chú / giá mục tiêu khác với file ⇒ hỏi trước khi thay.
  Mã không có trong danh bạ VPS bị chuyển sang "Bỏ qua", tối đa 300 mã; nhập = thay danh mục (↶ Khôi phục được).

### Khi tải hoặc lưu bị lỗi

- **Thiếu giá**: mã đang nắm chưa có giá thì nêu tên và ghi "tạm tính theo giá vốn"; không mã nào có giá thì lãi/lỗ và giá trị hiện "–", không hiện 0 hay một khoản lỗ phí.
- **Sổ không đọc được** (`locked`): cả 3 mục của 💼 chỉ hiện lý do, không hiện "chưa có lệnh". **Không lưu được** (đầy bộ nhớ): cảnh báo, ghi chú, danh mục, bỏ qua sự kiện quyền đều báo `Portfolio.FAIL.storage`.
- **Danh bạ mã** (`Universe`) lỗi hoặc rỗng: không lưu cache, mỗi lần poll thử lại (`Controls.loadDirectory`); chưa có danh bạ thì tạm bỏ lọc sàn. **Phân ngành** lỗi: báo và tự thử lại. **Vốn hoá, P/E thiếu một phần** (`ratios().partial`): ghi chú ở Thị trường, Bộ lọc, Mùa BCTC. **Vốn hoá, P/E hỏng hẳn** (`Market.ratiosFailed`): báo ở Thị trường và Bộ lọc, tự thử lại mỗi phút (`Market.retry`). **Quét kỹ thuật** thiếu nến: báo số mã, bấm quét lại chỉ tải mã còn thiếu.

## 5. Data model

`QuoteModel.quote(row)` ⇒ `{ sym, ex, type, ceil, floor, ref, bids[3], asks[3] ({p, v}), last, lastVol, chg, pct, totVol, open, high, low, avg, fBuy, fSell, room, cw, fut, bond }`
(map field VPS: `c f r lastPrice lastVolume lot g1–g3 (mua) g4–g6 (bán) "giá|KL|màu" openPrice highPrice lowPrice avePrice fBVol fSVolume fRoom sType CW*`).
`QuoteModel.index(row)` ⇒ `{ name, value, ref, chg, pct, vol, valueMil, up, down, same, time }` (`ot` = `chg|pct%|giá trị triệu đồng|tăng|giảm|đứng`).

## 6. Module & luồng

```text
model/  watchlist-symbol-parser (WatchParse) · quote-price-model (QuoteModel) · board-columns-and-format (Fmt, BoardCols) · intraday-chart-svg (ChartSvg)   ← thuần, có test node
data/   vps-datafeed-client (Feed, Universe)
        chart-ranges-and-resample (ChartRange) · technical-indicators-trend-and-bands + technical-indicators-oscillators (TA) · indicator-catalog (Indicators)
data/   + vndirect-ohlc-history-client (History)
lib/    lightweight-charts-5.2.1.standalone.production.js (+ LICENSE)
ui/     watchlist-store (Prefs, Watch) · board-table-view (BoardView) · index-strip-view (IndexStrip) · symbol-detail-view (DetailView)
        technical-chart-view (TechChart) · technical-chart-drawing-tools (ChartDraw) · technical-chart-toolbar (ChartBar) · technical-chart-controller (ChartCtl)
        board-share-link-and-demo (ShareDemo) · board-app (Board: state + poll) · board-controls (Controls: DOM, status, start)
```

`Controls.start` → đọc hash/`?data`/`?demo`/`?tab` → `Board.setTab` → `symbolsFor(tab)` → `tick()` (quotes + chỉ số song song) → `BoardView.render`
(cùng tập mã ⇒ chỉ đổi ô có chữ khác + flash, đổi thứ tự bằng di chuyển `<tr>`) → `IndexStrip.render` → `DetailView` → `schedule()`.
Test: `node --test src/vn-stock-price-board/tests/*.test.js` (model + phủ từ điển EN).

## Điện thoại

- ≤ 640px: carousel 2 pane **Bảng giá · Chi tiết mã**; chạm 1 hàng (trừ ô ☆) ⇒ tự sang pane Chi tiết; link chia sẻ có `sym` cũng mở pane Chi tiết.
- Cột ☆ + Mã ghim trái khi cuộn ngang bảng; toolbar cuộn ngang, `★ Thêm` ghim trái; màn ≤ 700px cao ẩn sparkline chỉ số.
- Cửa sổ desktop thấp (≤ 600px) và điện thoại ngang: trang cuộn, pane cao 85dvh. Không có thao tác chỉ-hover; ↑/↓ chọn mã chỉ có ở bàn phím.
- Chart lớn: toàn màn hình, thanh công cụ + chip chỉ báo cuộn ngang, legend chỉ hiện dòng OHLC; kéo / chụm 2 ngón để cuộn / phóng to; vẽ bằng chạm.
- Đã kiểm headless ma trận `1440×900 · 1024×768 · 800×700 · 1200×480 · 320×568 · 390×844 · 430×932 · 844×390 · 568×320`; chưa kiểm trên máy iOS/Android thật.

## 7. Giới hạn

- File ~1,1 MB. Đo 2026-12-27, CPU 4×: tương tác được sau ~1,2–1,6 s; sổ 1.000 lệnh tính trong ~4 ms, kết quả được giữ lại tới khi sổ đổi.
- Khung bảng giá cuộn cả thanh 💼 khi màn thấp; bảng luôn cao ít nhất 240px (trước đó về 0 ở 360×740 khi nắm từ 5 mã).
- API **không chính thức**: VPS đổi định dạng/chặn CORS là tool trống (báo "Mất kết nối tới VPS"). Không có SLA, có thể trễ vài giây.
- Không gzip: HOSE ~390 KB/lần poll, UPCOM ~850 KB, lịch sử khớp 1 mã thanh khoản cao tới ~3,5 MB.
- Sparkline chỉ số chỉ có điểm từ lúc mở trang (feed không có lịch sử chỉ số trong ngày); mở sau giờ ⇒ đường thẳng TC → đóng cửa.
- Nến lịch sử: ngày từ 2013-01 ("Tất cả" = toàn bộ), phút từ ~2021-11 và thưa ngoài vài tháng; VNDirect chặn User-Agent `HeadlessChrome` (403).
- Lịch nghỉ sàn chính thức phủ 2025–2027 qua `TradingDays` (năm khác ước tính theo ngày lễ luật định). Thanh chỉ số có 3 mã (`10` VNINDEX, `11` VN30, `03` UPCOM; `02` HNX đã bỏ); mã `12`, `20`–`26` chưa rõ là chỉ số nào nên chưa hiện.
