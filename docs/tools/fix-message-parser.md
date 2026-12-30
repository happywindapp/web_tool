# Tool: FIX Parser

> **Công tắc che dữ liệu (ADR #50):** mặc định **tắt**. Ô `Tính năng che` ở header; tắt ⇒ ẩn nút `🕶 Che dữ liệu…`, chia sẻ / lưu không hỏi, link mang nguyên dữ liệu (lựa chọn đặt mật khẩu cho link nằm trong hộp hỏi nên cũng chỉ có khi bật). Các mục về che và chia sẻ an toàn bên dưới mô tả lúc **bật**.

> File: [`tools/fix-message-parser.html`](../../tools/fix-message-parser.html) — **file sinh ra** từ
> [`src/fix-message-parser/`](../../src/fix-message-parser/) bằng `pwsh scripts/build-single-file-tool.ps1 -Tool fix-message-parser` (ADR #7).
> Luật chung mọi tool: `docs/architecture/`, `docs/security/`, `docs/decisions/`.

## 1. Người dùng & mục đích

Dev/QA/BA làm hệ thống giao dịch (Bond/Carbon của Công ty chứng khoán ↔ Server Sàn, broker ↔ sàn) cần **đọc nhanh message/log FIX**: tag nào nghĩa gì,
lệnh đi qua những message nào, message nào sai checksum/thiếu tag — **mà không dán log UAT/prod lên web công cộng**.
Tool giống fixparser.targetcompid.com nhưng chạy offline, có từ điển **Server Sàn FIX 4.4** (BCGD `35=s/t/u`, ĐTTTT `S/AI/AJ/Z`).

## 2. Review công cụ tham khảo (2026-10)

| Công cụ | Điểm mạnh | Hạn chế với nhu cầu nội bộ |
|---------|-----------|----------------------------|
| **fixparser.targetcompid.com** (free + Pro) | Timeline message (Time, Sender, Target, MsgType, ClOrdID, OrigClOrdID, OrderID, Text), lọc theo cột, ẩn session message, chọn múi giờ, theo chuỗi cancel/replace + parent/child, chi tiết tag (theo message / số tag / tên / nhóm), hover tooltip, nhận nhiều delimiter (SOH, `\|`, `^A`, space…). Pro: cột tuỳ chọn, từ điển riêng (CSV), annotation, ẩn danh hoá, xuất Excel, lưu phiên | Google Analytics + gọi ipinfo.io; Pro tính phí; không biết dialect Server Sàn (tag 2/449/640/6363/6464 bị đọc sai nghĩa) |
| **OnixS FIX Analyser** (desktop) | Query builder, regex, sort nhiều cấp, kiểm required/conditional/group/enum, theo dõi file realtime | Cài đặt, bản quyền thương mại |
| **B2BITS FIXEye / FIXGrep** | Tìm theo ngữ nghĩa (`35=D` = NewOrderSingle), file nén/mạng, cảnh báo | Windows GUI / CLI, thương mại |
| **Parser trình duyệt khác** (vd tiện ích Raycast FIX Helper, parser client-side) | Kiểm BodyLength/CheckSum, repeating group, giờ UTC→local, lọc theo ClOrdID, xuất JSON | Từ điển chuẩn, không có Server Sàn; không gom chuỗi lệnh / không che dữ liệu |

**Tool này lấy**: timeline + lọc + ẩn session + múi giờ + chuỗi lệnh + chi tiết tag (2 thứ tự) + cột thêm + che dữ liệu + xuất CSV của
targetcompid; kiểm BodyLength/CheckSum/required/kiểu/enum/group của OnixS. **Thêm**: dialect Server Sàn tự nhận, mẫu BCGD/ĐTTTT, link chia sẻ `#pako:`,
"Chép bản sửa 9/10". **Tính năng bản Pro của targetcompid** (trang `/pricing/`) đã làm: annotation, ẩn danh theo nhóm, xuất Excel giữ nguyên giá trị, cột tuỳ chọn + kéo-thả thứ tự,
lọc theo cột + khoảng giờ, từ điển riêng (CSV), chuỗi lệnh + cha–con, lưu phân tích, tra tag khi giữ Alt trên ô nhập + tô màu ô nhập, theme sáng/tối — xem mục 4 "Tính năng nâng cao".
**Cố ý bỏ**: tài khoản/đồng bộ cloud, nhiều phân tích mở song song (chỉ chuyển qua lại), streaming file rất lớn, theo dõi file realtime, TCP capture.

## 3. Contract (đổi là breaking)

| Giao diện | Hợp đồng |
|-----------|----------|
| URL `?mode=orders\|diff\|compose\|stats\|ref` | Mở thẳng chế độ **📋 Bảng lệnh** (`orders`), **⇄ So sánh** (`diff`), **🔧 Soạn / Sửa** (`compose`), **📊 Thống kê** (`stats`) hoặc **📖 Tra cứu** (`ref`); `read` = mặc định. Thanh chọn chế độ ở header (nút phân đoạn trên desktop, dropdown ở chiều rộng ≤ 1024px) |
| URL `?demo=<key>` | `bcgd` (vòng đời BCGD trong log theo quy trình CBTS 3.3.10–3.3.17: cùng công ty `s→8`, khác công ty `s→s echo→8`, đối ứng chấp nhận `s 549=3`, sửa `t 549=2`, huỷ `u→8 150=4`, Reject, h/f) · `bcgd-day` (14 báo cáo giao dịch trong ngày: cùng/khác công ty, chờ đối ứng, sửa, huỷ, reject `-31003`) · `ttdt` (ĐTTTT: S → AI → match, huỷ Z `298=4`, chấp nhận AJ) · `order` (FIX 4.4 cổ phiếu, SOH, nhóm Parties, 9/j) · `algo` (FIX 4.4: lệnh algo cha từ khách → 3 lệnh con có `583`, 1 con bị sửa, 1 con bị huỷ, 1 con có lệnh cha ngoài log) · `session-bad` (im lặng, TestRequest và ResendRequest chưa được đáp, vòng lặp Logon) · `two-logs` (gateway UTC+7 và OMS UTC, 3 message lặp) · `order-bad` (6 lệnh lỗi, 1 lệnh sửa rồi khớp đủ) · `broken` (mỗi dòng phạm 1 luật, `^A`). Nạp xong xoá `demo` khỏi URL. Mở tool không tham số ⇒ nạp sẵn mẫu `bcgd` |
| URL hash `#pako:<b64url>` | `base64url(zlib(JSON {text, opts, sel, chain, notes, filters, layout}))` — `opts` = giá trị các control `[data-opt]` (`dialect tz cols q type hideAdmin hideBc onlyBad onlyNotes order hideHdr`), `sel` = index message đang chọn, `chain` = số gốc chuỗi đang lọc, `"f:<gốc>"` / `"f:v:<id>"` khi lọc lệnh cha + con, hoặc `null`, `notes` = `{"<hash>.<n>": text}` (khoá theo nội dung message; link cũ dạng `{index: text}` vẫn đọc được), `filters` = `[{col, op: has|eq|neq|range, v, v2}]`, `layout` = thứ tự id cột. Đọc thêm `#base64:`. Mở xong xoá hash; nghe `hashchange` |
| URL hash `#enc:<b64url>` | Cùng payload với `#pako:`, dùng chung `Crypt` của One Editor (ADR #9). Nhập mật khẩu để mở. Sai mật khẩu, link bị cắt hoặc bị sửa đều báo cùng một lỗi và cho nhập lại. Huỷ giữ dữ liệu hiện tại, khi vừa mở trang thì nạp `bcgd`. |
| URL `?data=<text>` | Message/log thô (URL-encode); `pako:`/`base64:` giải như hash. **Đi qua query ⇒ lên server** — chỉ cho dữ liệu ngắn, không nhạy cảm |
| Link sang Điện MT | Nút header `↗ Điện .fin` mở `fin-message-workbench.html`. Ô dữ liệu có `{1:F01` / `{1:F21` ⇒ banner "Đây là điện MT (.fin) — Mở tool Điện MT": `fin-message-workbench.html?tab=<tab>#pako:{tab, mode: "read", text}` (`FinHandoff`, `ShareCodec` chung; `text` bỏ các dòng `8=FIX`), tab theo BIC VSD xuất hiện nhiều nhất (bằng nhau ⇒ cái đầu tiên) (`VSDSVN01/02` ⇒ bond, `VSDSVN03` ⇒ carbon, `VSDCCP68` ⇒ ccp, không có ⇒ bond). Link > 2 MB ⇒ mở tool không kèm dữ liệu + lý do. Chiều ngược lại: Điện MT mở tool này bằng `#pako:{text}` chỉ gồm dòng `8=FIX` |
| Link sang Diagram Editor | Khi đang lọc 1 chuỗi lệnh / lệnh cha–con: thẻ tóm tắt vòng đời lệnh có nút `🗺 Sơ đồ luồng` mở `diagram-editor.html#pako:` (`{code, mermaid, autoSync: true, updateDiagram: true}`) vẽ `sequenceDiagram` giữa các CompID (tô đỏ Reject/lỗi, ghi chú nếu chờ phản hồi) và nút `Chép Mermaid` (`FixMermaid`, tối đa 80 bước cho link) |
| Input | Dán / `Mở file…` (1 hay nhiều file `.log/.txt/.fix/.out/.messages/.csv/.zip/.gz`, giải nén `.zip` Store+Deflate và `.gz` trong RAM qua `DecompressionStream`, trần 5.000 file / 50 MB) / kéo-thả nhiều file. Mỗi dòng 0..n message; tiền tố log giữ lại hiển thị; dòng không có FIX bị bỏ qua (đếm ở status). Dán log bọc JSON / escape `\u0001` ⇒ hiện banner **Rút gọn log JSON** (không tự sửa âm thầm, lưu `↶`). Nút `⇅ Gộp giờ` gộp mọi dòng theo giờ log, dự phòng bằng SendingTime (52); nút `🔧 Sửa 9/10` tính lại BodyLength/CheckSum hàng loạt cho mọi message đang sai 9/10 |
| Output | `fix-messages.csv` (UTF-8 BOM, các cột đang hiển thị theo thứ tự gồm cả `Δt` + Ghi chú + Lỗi/cảnh báo gồm cả cảnh báo phiên và vòng đời + Raw, **chỉ message đang lọc**; số có 0 đầu / >15 chữ số / số lẻ có 0 cuối / giờ ghi dạng `="…"` để Excel giữ nguyên) · `fix-messages.json` · Bảng lệnh: `fix-orders.csv` + Markdown · Diff: `fix-diff.csv` + Markdown · Thống kê: `fix-stats.csv` + Markdown · clipboard: message dạng `\|` / SOH / JSON / bản sửa 9/10 / Mermaid |
| sessionStorage | `web_tool.fix-message-parser.multiLog` giữ văn bản log nhiều nguồn trong tab, kể cả tên file, múi giờ chỉnh tay và dữ liệu nhạy cảm chưa che. Bản tạm không mã hoá. F5 đọc lại văn bản nếu không có link hoặc mẫu mới. Mở một nguồn hoặc xoá nội dung sẽ bỏ bản tạm. Hết dung lượng hoặc bị chặn thì cảnh báo sao chép trước F5. |
| localStorage | Tiền tố `web_tool.fix-message-parser.`: `opts` `{dialect, tz, cols, hideAdmin, hideBc, order, hideHdr}` · `layout` (thứ tự cột) · `theme` · `customDict` (CSV) · `lifecycleRulesOff` (mảng mã luật vòng đời đã tắt, mặc định `[]`) · `maskCats` / `maskExtra` · `analyses` (≤ 30 phân tích đã lưu `{id, name, t, payload}` — **chỉ khi người dùng bấm 💾 Lưu phân tích mới lưu dữ liệu FIX vào localStorage**) · `web_tool.lang` |
| Ngôn ngữ UI | `VI \| EN` (ADR #8). Tên/ý nghĩa tag lấy từ spec (English) — là dữ liệu, không dịch; nội dung mẫu English |
| Mạng | Không request nào (ngoài GoatCounter chung); CSP `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src https://quan111.goatcounter.com` |
| Phím tắt | `Ctrl+↑/↓` (hoặc `↑/↓` khi focus bảng/chi tiết) chọn message · `F8` / `Shift+F8` nhảy tới message lỗi/cảnh báo kế tiếp/trước đó |
| Đồng bộ 3 panel | Bấm / chạm / di con trỏ (↑↓) trong ô Dữ liệu FIX ⇒ bảng + chi tiết chuyển sang message ở dòng đó; chọn hàng ở bảng (hoặc `Ctrl+↑/↓`) ⇒ ô dữ liệu tô nền message đó, đặt con trỏ + cuộn tới dòng (không focus — carousel điện thoại đứng yên) |
| ▥ 3 cột | Ô tick trên toolbar: xếp Dữ liệu FIX · Bảng message · Chi tiết thành 3 cột cạnh nhau (thay vì dữ liệu chồng trên bảng); thu gọn ô nhập ⇒ cột dữ liệu co lại; nhớ trong trình duyệt; chỉ áp dụng màn > 900px (hẹp hơn xếp dọc / carousel như cũ) |
| ↵ Xuống dòng | Ô tick trên toolbar: dòng dài xuống dòng vừa khung ở ô Dữ liệu FIX (lớp tô màu ngắt cùng chỗ với textarea nhờ `scrollbar-gutter:stable`) và các ô Bảng message (bỏ cắt `…`); chọn message vẫn cuộn đúng dòng; **mặc định bật**, bỏ tick thì nhớ trong trình duyệt; mọi kích thước màn |

## 4. Luật xử lý

### Gộp log nhiều nguồn

- Mở một file giữ nguyên văn bản. Mở nhiều file ghi tên không kèm đường dẫn ở đầu ô nhập (`// S1 = gateway.log`) và nhãn `[S1]` trên mỗi dòng. Cột **Nguồn** hỗ trợ lọc, sắp xếp và CSV. Khi xoá tên, cột dùng mã nguồn. Dòng lặp hiện mờ và chỉ tới message gốc.
- `LogLabels` và `LogSources` dùng `@include ../one-editor/js/log/log-merge-timeline-pure.js`. Thử `yyyy/MM/dd HH:mm:ss.SSSSSS` và `yyyyMMdd-HH:mm:ss.SSS` trên tiền tố trước khi tự nhận dạng. Thiếu ngày lấy mốc tag 52 gần nhất, không có mốc thì báo giả định cùng ngày.
- `⇅ Gộp giờ` hiển thị số dòng và định dạng từng nguồn. Nếu giờ chưa có múi giờ, lấy trung vị chênh lệch với tag 52 của ít nhất 5 message, làm tròn 15 phút. Ít hơn thì chọn bằng tay. Múi giờ chỉnh tay có dạng `// TZ S1 = +7` trong văn bản, đi cùng link và bản lưu.
- Mỗi dòng tính cho định dạng giờ xuất hiện sớm nhất trên dòng, định dạng được nhiều dòng nhất là giờ của nguồn. Thuộc tính JSON và dòng thụt lề (stack trace, trừ dòng mở đầu bằng mức log canh phải) không được tính là dòng có giờ, đi theo bản ghi phía trên. Rút gọn log JSON giữ nhãn nguồn.
- Gộp theo UTC, cùng giờ giữ thứ tự nguồn rồi thứ tự dòng. Dòng thiếu giờ đi theo dòng trước, phần đầu đi cùng dòng có giờ đầu tiên. Nguồn không có giờ xếp cuối kèm thông báo. Trên 20 MB hỏi trước khi gộp. Dùng `↶` để khôi phục.
- Khi có nhiều nguồn, Δt và RTT dùng giờ log nếu cả hai message cùng nguồn có giờ log, còn lại dùng tag 52. Thống kê tách số cặp theo đồng hồ. Khám phiên báo khi giờ nhận đã quy về UTC cách tag 52 từ 1 giây. Chênh lệch này có thể gồm cả thời gian truyền.


### Chia sẻ an toàn

- Mẫu nguyên bản hoặc log không còn giá trị cần che được chép ngay dưới dạng `#pako:`. Các trường hợp khác có bốn lựa chọn. **Che rồi chép link** là mặc định. **Link có mật khẩu** giữ nguyên dữ liệu và yêu cầu nhập hai lần, ít nhất 8 ký tự. Thiếu Web Crypto thì ẩn nút và báo lý do. **Vẫn chép link** giữ nguyên dữ liệu, ai có link cũng đọc được. **Huỷ** không ghi clipboard.
- Đếm từng giá trị trong tag tài khoản `1/79/440` (thêm `2` với Server Sàn), đăng nhập `553/554/925` và tag `sensitive` của từ điển riêng. Bỏ qua giá trị rỗng, toàn dấu sao hoặc kết thúc bằng ít nhất hai X hoa và dãy số.
- Chỉ che bản sao. Dùng cùng bí danh cho ô tìm, cả hai đầu bộ lọc cột và ghi chú. Gắn lại ghi chú theo thứ tự message, tính lại 9/10 cho message hợp lệ. Trong tag 58, ghi chú và log thường chỉ che chuỗi trùng với giá trị đã nhận diện từ tag. Tự kiểm tra chữ tự do và các dòng không phân tích được trước khi gửi.
- Lưu phân tích chỉ hỏi với mật khẩu chưa che ở 554 hoặc 925. Có thể che mật khẩu trên bản lưu, vẫn lưu hoặc huỷ. Bản lưu trong trình duyệt không mã hoá.

### Tách message (`FixLog.extract`)
- Mỗi dòng tìm mọi `8=FIX.x.y` / `8=FIXT.1.1` / `…SP2`; nhiều message trên 1 dòng (log SOH dính liền) được tách.
- **Delimiter** = chuỗi nằm giữa BeginString và `9=` (SOH, `|`, `^A`, `<SOH>`, `\x01`…). Dòng không có `8=` nhưng có `35=` ⇒ "mẩu" (fragment),
  delimiter = ứng viên xuất hiện nhiều nhất. Không xác định được ⇒ lỗi.
- Cắt sau `10=ddd` (bỏ đuôi log). Phần trước `8=` của message đầu dòng = tiền tố log.

### Từ điển (`FixDict`)
- **FIX 4.4 chuẩn** (QuickFIX `FIX44.xml`) + **lớp phủ Server Sàn** (chỉ các mục khác chuẩn, rút từ QuickFIX fork của sàn) + **tên tag FIX 5.0SP2** làm dự phòng (hiện nghiêng).
- Dialect `Tự nhận`: Server Sàn (`venue`) khi có message chứa `369=`, `4488=`, `6363=` hoặc `6464=`; ngược lại FIX 4.4.
- **Tên sàn lấy động từ dữ liệu**: `49` của message sàn gửi (`8 9 h f j AI`), không có thì `56` của lệnh gửi sàn (`D F G s t u S Z AJ R`), không có nữa thì "Server Sàn" (EN "Exchange server"). Tên này hiện ở nhãn từ điển (`<tên> FIX 4.4`), tooltip `Spec <tên> v1.15` và thay placeholder `{venue}` trong ghi chú spec (`FixKnow.setVenue`). Source không chứa tên sàn cố định nào.
- Khác biệt Server Sàn quan trọng: `2`=CoAccount (chuẩn AdvId), `449`=CoPartyID, `109`=TotalListingQtty, `334`=Parvalue, `117`↔`171` (QuoteID ở 171),
  `640` Price2, `6363` SettlMethod, `6464` SettlValue, `4488` OrderPartyID; header bắt buộc thêm `369`; `40=R` = BCGD outright.
- Chỉnh tay so với spec (ghi trong generator): `449` kiểu STRING (spec giữ kiểu UTCDATEONLY của tag chuẩn); ER `35=8` Server Sàn **không** bắt buộc `6` AvgPx (wire thật không gửi).
- Mã lỗi Server Sàn (`373`) tra theo **Phụ lục 01** của spec CBTS v1.15 (180 mã, vd `-32001` Thị trường chưa nhận lệnh, `-32024` Phiên giao dịch đã kết thúc nhận lệnh,
  `-34000` Trạng thái lệnh không hợp lệ hoặc SHL không tồn tại, `-34056` Thông tin lệnh không đúng hoặc lệnh đã bị sửa).

### Giải thích tag — cột "Ý nghĩa" + tooltip (`FixKnow`, `TagInfo`)
- Nguồn: **FIX Orchestra FIX44** (mô tả field / message / giá trị enum, English) + **spec của sàn "CBTS.FIX Message & Protocol for Gate v1.15" (tên sàn trong text → `{venue}`)**
  (ghi chú từng tag **theo từng message**, mục đích message, bảng mã lỗi — tiếng Việt nguyên văn, kể cả khi UI ở EN).
- ExecutionReport được spec Server Sàn mô tả riêng theo ExecType ⇒ khoá ghi chú `8/<150>` (`8/0` xác nhận đặt, `8/3` khớp, `8/4` huỷ, `8/5` sửa, `8/8` từ chối).
  Tag không có trong bảng của message đang xem ⇒ lấy ghi chú ở message khác, tooltip ghi "theo bảng của …".
- Cột **Ý nghĩa** (ưu tiên): mã lỗi Server Sàn (373) → **nghĩa giá trị theo spec Server Sàn** (danh sách `1 = …`, `R: …`, `‘0’ = …` trong ghi chú) kèm `FIX: <enum chuẩn>` mờ
  nếu khác → enum FIX → giờ quy đổi / số có phân cách → nếu không có giá trị để giải thích thì hiện **mô tả ngắn** của tag (in nghiêng: dòng đầu ghi chú spec sàn, hoặc câu đầu mô tả FIX).
- **Tooltip** (rê chuột vào dòng tag): tên + kiểu + bắt buộc/tuỳ chọn trong message (theo spec Server Sàn nếu có, không thì theo từ điển) · giá trị → nghĩa ·
  "Mô tả FIX 4.4" (synopsis + nghĩa chuẩn của giá trị) · `Spec <tên sàn> v1.15 — <message>` (ghi chú nguyên văn). Ô "Loại message" ở bảng message có tooltip mục đích message;
  đầu pane chi tiết hiện mục đích message (Server Sàn + FIX).
- Validator coi giá trị/mã lỗi có trong spec Server Sàn là "đã biết" (không báo info "không có trong từ điển").

### Kiểm tra (`FixCheck.analyse`) — mức `error` / `warn` / `info`

| Mức | Luật |
|-----|------|
| error | không xác định delimiter · mẩu không phải `tag=value` · `8` không đứng đầu · `9` không thứ 2 · `35` không thứ 3 · thiếu `10` cuối · BodyLength sai · CheckSum sai · thiếu tag header bắt buộc · mẩu message không có header (chỉ báo 1 lỗi, không kiểm 9/10) |
| warn | MsgType lạ · thiếu tag bắt buộc của message (top-level, kể cả qua component bắt buộc) · tag lặp ngoài repeating group · tag header nằm sau thân · sai kiểu (INT/QTY/PRICE/AMT/FLOAT, UTCTimestamp, ngày `YYYYMMDD`, BOOLEAN) · số phần tử nhóm ≠ NumInGroup |
| info | tag không có trong từ điển · giá trị rỗng · giá trị enum không có trong từ điển |

- BodyLength/CheckSum tính trên dạng SOH (đổi delimiter khác về SOH), đếm **byte UTF-8**.
- Repeating group: tag `NoXXX` mở scope gồm các member (gộp từ mọi message trong spec), member đầu = bắt đầu phần tử; hiển thị thụt lề + `#n`.

### Chuỗi lệnh và lệnh cha–con (`FixChain.link`, `ChainPick`)
- **Chuỗi lệnh** (huỷ/sửa): union-find các message chia sẻ **giá trị** ở tag `11 41 37 526 548 551 117 131 171 693` (Server Sàn: 41 = 526 = 37 = số hiệu lệnh của sàn nên ER nối được với lệnh gốc) — tìm được cả khi ClOrdID đổi mỗi lần sửa/huỷ.
- `35=3`/`35=j` nối với message mà `45` (RefSeqNum) trỏ tới: cùng `49` = `56` của reject, `34` = `45`, lấy message gần nhất phía trước (seq của sàn reset mỗi ngày).
- **Lệnh cha–con**: tag liên kết `583` ClOrdLinkID + các tag `link` của từ điển riêng **không gộp** chuỗi; giá trị của tag chỉ ra lệnh cha = chuỗi sở hữu ID đó. Lệnh cha không có trong log ⇒ **lệnh cha ảo** `v:<id>`. Cây nhiều tầng (con của con) được gom theo `family(key)`.
- Dropdown `⛓ Chuỗi lệnh`: `🌳 lệnh cha — k lệnh con, n message` (chọn ⇒ cả nhà) · `· chỉ lệnh cha` · `└ lệnh con` (chọn ⇒ chỉ chuỗi huỷ/sửa của con đó) · rồi các chuỗi độc lập. Pane chi tiết có thêm nút `🌳 Theo lệnh cha + con (n)`, menu chuột phải có `Theo lệnh cha + con`; chip ghi `🌳 <cha> + k lệnh con: n message`.
- Giới hạn: QuoteID ĐTTTT và OrderID BCGD cùng format nên có thể trùng giá trị ⇒ gộp nhầm (hiếm).
- Mẫu `algo`: `PARENT-7001` + 3 lệnh con (15 message), `CH-7001-2` → `CH-7001-2R` vẫn 1 chuỗi; `CH-6999-4` dưới lệnh cha ảo `PARENT-6999`.

### Bảng lệnh (`?demo=bcgd-day&mode=orders`)

- `FixOrders.build` gom một dòng cho mỗi chuỗi lệnh, kể cả lệnh gửi chưa có phản hồi. Bỏ bản lặp, cảnh báo nếu có nhiều Symbol. Mã và chiều ưu tiên message ta gửi. BCGD dùng tài khoản bán/mua `1/2`, thành viên đối ứng `449/448` theo chiều bán/mua. Số hiệu sàn lấy `548` hoặc `171`, khi khớp lấy `41` bên bán và `526` bên mua.
- FIX chuẩn đọc trạng thái lệnh từ `39`. Server Sàn dùng `150` (khớp `3`, huỷ `4`), echo `s` và `AI 537=1/3`. Cột sửa/huỷ theo dõi riêng yêu cầu cuối. `150=5 39=A` chờ duyệt, `9`, Reject trỏ tới sửa/huỷ và Server Sàn `39=9/10/C/4` là từ chối yêu cầu. Chỉ cập nhật giá và SL đặt sau khi sửa được chấp nhận.
- Giá khớp bình quân tính theo tổng `32 × 31` chia tổng `32` của các lần khớp có giá trong log, mỗi `17` một lần. SL khớp lấy số lớn hơn giữa tổng khớp quan sát được và `14` tích luỹ để đọc log bị cắt. FIX chuẩn `150=H/G` huỷ hoặc thay lần khớp ở `19`, SL khớp theo `14` của ER đó. Lệnh đã huỷ, bị từ chối hoặc hết hạn có Còn lại = 0. `39=3` là Xong trong ngày. Thẻ vòng đời và Mermaid dùng cùng dòng lệnh. Khi chọn cả nhà, thẻ tách tổng khớp con khỏi số của cha.
- Tìm mã, Symbol, tài khoản, số hiệu sàn, lọc trạng thái và sắp xếp theo tiêu đề. Cột ⚠ đếm cảnh báo vòng đời theo chuỗi. “Chỉ lệnh cần chú ý” gồm lệnh có cảnh báo vòng đời, chưa phản hồi, chờ đối ứng hoặc chờ ta, bị từ chối và yêu cầu sửa/huỷ chưa xong hoặc bị từ chối. Lệnh chờ khớp và khớp một phần bình thường không thuộc nhóm này.
- Mỗi trang 500 dòng. CSV và Markdown xuất toàn bộ kết quả đang lọc theo thứ tự hiển thị. Bấm dòng hoặc đặt focus trong bảng rồi dùng ↑/↓ và Enter để mở chuỗi trong Đọc, xoá các bộ lọc message cũ. Quay lại bảng giữ bộ lọc và vị trí cuộn.

### Khám phiên (`?demo=session-bad&mode=stats`)

Đầu thẻ Sức khoẻ phiên, `FixDoctor` gộp sự cố theo chiều 49 → 56 và luật. Mỗi dòng có số lần, vị trí đầu tiên, số liệu và gợi ý. Bấm số message để mở Đọc. F8, lọc cảnh báo và CSV dùng từng message đang hiển thị. Chép Markdown trong Thống kê giữ cả lý do không kiểm được. 0 cảnh báo chỉ áp dụng cho phần kiểm được.

- Im lặng quá 2,4 × HeartBtInt (108) chỉ tính khi phía gửi có ít nhất 3 heartbeat và trung vị khoảng cách không quá 1,5 × 108. Bỏ qua khoảng từ Logout tới Logon.
- Logout báo số thứ tự quá thấp một lần hoặc lặp từ hai lần. Giữ nguyên 58 nếu không nhận diện được. Logon lùi số trong cùng ngày thiếu 141=Y chỉ báo một lần.
- Logon cần Logon hoặc Logout, TestRequest cần heartbeat cùng 112, ResendRequest cần SequenceReset hoặc gửi lại từ số yêu cầu. Bỏ qua yêu cầu chưa có phản hồi trong 10 giây cuối log.
- Server Sàn giữ nguyên 369 qua ít nhất 3 message và 60 giây trong khi bên kia đã gửi tiếp ít nhất 5 giây trước. Phản hồi sớm từ 1 giây báo lệch đồng hồ. Tất cả cặp có độ trễ âm đều bị loại khỏi RTT và đếm riêng.

### Kiểm vòng đời lệnh (`?demo=order-bad&mode=stats`)

`FixOrderRules.check` duyệt từng chuỗi theo thứ tự log, bỏ bản lặp và bản gửi lại (`43=Y` hoặc `97=Y`) của message đã có. `FixCopies.order` xếp bản gửi lại `43=Y` không có bản gốc trong log về đúng chỗ của nó trong phiên `49→56`. `122` chỉ được tin khi sớm hơn `52` (có engine chép giờ gửi lại vào `122`), khi đó xếp theo giờ. Không có `122` tin được thì xếp theo `34` trong cùng ngày và cùng lượt đánh số, vì `34` có thể bắt đầu lại giữa ngày. Bảng lệnh, luật vòng đời và thanh tổng đều chạy trên thứ tự này, nên log mất ER rồi nhận lại cho kết quả như log đủ. Bản gửi lại không rõ vị trí (`97=Y`, thiếu `34`, hoặc thiếu `122` mà sang ngày khác) không làm lùi trạng thái lệnh và không tự gây cảnh báo. Mọi phát hiện ở mức `warn`.

| Luật | Điều kiện |
|---|---|
| `dup-exec` | Hai lần khớp cùng ExecID (17) và ngày SendingTime (52) có phần nghiệp vụ khác nhau. Chỉ đổi header không tính. ER trùng không báo thêm `cum-jump` hoặc `after-end`. |
| `cum-jump` | Đã có CumQty (14) trước đó và khối lượng tích luỹ mới không bằng số cũ cộng LastQty (32) của lần khớp. |
| `cum-down` | CumQty giảm, trừ sửa hoặc huỷ một lần khớp (`150=G/H`). Khi giảm chỉ báo luật này thay cho `cum-jump`. |
| `overfill` | CumQty vượt SL đặt hiện hành. Chỉ đổi SL khi sửa được chấp nhận. Server Sàn chỉ đọc CumQty của ER `150=3`. |
| `after-end` | Khớp hoặc trở lại trạng thái chờ sau khi huỷ, khớp đủ, từ chối đặt, hết hạn, hoặc trong cùng ngày với `39=3`. Bỏ qua `150=G/H/D/I` và Server Sàn chờ duyệt sửa (`150=5 39=A`). |
| `er-mismatch` | Cùng ClOrdID (11), so các tag có ở cả hai bên. ER so `55/54/1`, xác nhận đặt hoặc sửa so thêm `38/44`. Server Sàn bỏ `1` vì là tài khoản bán. Với `s` báo lại chỉ so `55/38/640`. |

Thống kê đếm riêng từng luật, hiện nút nhảy cho 100 cảnh báo đầu mỗi luật và nhớ lựa chọn bật/tắt trên máy. Trong Đọc, dùng **Chỉ message lỗi**, F8 hoặc Shift+F8 để duyệt toàn bộ message có cảnh báo. Bảng, Chi tiết và CSV cùng dùng các luật đang bật. Mẫu `order-bad` có 7 cảnh báo trên 6 message vì #16 sai cả Symbol và Side.

### Độ trễ, trạng thái và tổng khớp

- `Δt` là khoảng cách tới message trước trong chuỗi. Round-trip time (độ trễ khứ hồi, RTT) ghép từng yêu cầu `D F G s t u S Z AJ MA ME MC N01 N03 N05` với phản hồi đầu tiên đảo `49/56` và cùng `11`, hoặc Reject `3/j` có `45` trỏ tới `34`. Nếu `549=3`, ER cũng có thể tham chiếu `548` qua `41` hoặc `526`. Thiếu `49/56/52` thì bỏ qua. Message gửi lại (`43/97=Y`) không mở và không đo cặp nào. Cặp có thời gian âm chỉ tăng bộ đếm lệch giờ. Không có cặp thì hiện “—”. Repo chưa có mẫu hay log thật để đối chiếu.
- Server Sàn gửi `s` báo lại là đã phản hồi. Thời gian từ đó tới khớp được đo riêng. Khi chưa khớp hoặc huỷ, thẻ và Mermaid ghi “Sàn đã nhận, chờ đối ứng xác nhận”. Message do Server Sàn gửi không mở yêu cầu mới. Trạng thái ưu tiên nghĩa trong spec Server Sàn, tiếp theo là từ điển FIX, cuối cùng là mã gốc. Từ chối huỷ `35=9` hiện riêng và giữ trạng thái ER trước đó.
- Tổng khớp chỉ lấy ER có `32 > 0` và `150=3` với Server Sàn hoặc `150=1/2/F` với FIX chuẩn. Bản gửi lại không cộng lần hai, `150=G` thay và `150=H` bỏ lần khớp ở `19`. Khi không có khớp, thanh tổng dùng số đặt lệnh. Ví dụ `bcgd` khớp Mua 7.000, Bán 3.000, 8 cặp RTT trung bình 26,5 ms (hiện 27 ms).
- Message đủ `34/49/52` và giống toàn bộ các cặp tag và giá trị theo thứ tự chỉ tính một lần trong tổng, thống kê và kiểm phiên. Thanh tổng và Thống kê báo số bản lặp. Bảng message vẫn giữ các dòng gốc.
- Logon có `34` thấp hơn số chờ sẽ bắt đầu lại dãy trong phiên. Có `141=Y` thì không cảnh báo, thiếu cờ này thì cảnh báo một lần. Mẫu `algo` đếm riêng từng cặp gửi → nhận.
- Soạn / Sửa đặt Side ngoài enum trong thân trước khi tính lại `9/10` và hiển thị cả mức `info`. So sánh có bộ lọc độc lập cho A và B. Để trống sẽ ẩn message phiên và `h/f`. Gõ số dòng dạng `#301`, tên, mã hoặc nội dung để tìm trên toàn bộ log, kể cả các dòng đã ẩn. Mỗi bên hiện tối đa 200 kết quả và báo tổng nếu vượt giới hạn.

### Che dữ liệu (`FixMask.apply`)
- Hộp thoại `🕶 Che dữ liệu…` chọn nhóm (nhớ lựa chọn): tài khoản `1 79 440` (+ `2` khi dialect Server Sàn) · đăng nhập `553 554 925` · thành viên `448 449 4488` ·
  CompID `49 56 50 57 115 128` · số hiệu lệnh `11 41 37 17 526 548 551 117 131 171 693` · Text `58` + tag tự nhập + tag `sensitive` của từ điển riêng. Mặc định: tài khoản + đăng nhập.
- Đăng nhập và Text ⇒ `*`; nhóm còn lại ⇒ **bí danh cùng độ dài, nhất quán** (giữ ≤ 4 ký tự đầu + `X…` + số thứ tự: `001C000101` → `001CXXXXX1`) nên cùng giá trị ở mọi tag
  ⇒ cùng bí danh, chuỗi lệnh vẫn nối như trước. Bí danh áp cả lên dòng log thường (vd "Created session …").
- Khi chia sẻ, giá trị dưới 4 ký tự chỉ được thay trong chữ tự do khi đứng riêng thành một từ, riêng số thì bỏ qua ngày, giờ và số tag; danh sách cột giữ nguyên, số ngắn trong bộ lọc chỉ che ở cột nhạy cảm và `58`; giá trị khác được giữ khi chính cột đó còn hiện giá trị này trong log chia sẻ (vd `39 = A`).
- Message đang hợp lệ ⇒ tính lại `9/10`; message vốn lỗi giữ nguyên lỗi. Có `↶ Khôi phục bản trước` (trừ khi đang là dữ liệu mẫu).

### Tính năng nâng cao (tương đương bản Pro của targetcompid)

| Tính năng | Cách dùng / luật | Module |
|-----------|------------------|--------|
| Lọc theo cột | Bấm tiêu đề cột ⇒ popover `chứa / bằng / khác`; cột **Giờ** ⇒ khoảng `Từ – Đến` tới mili-giây, theo múi giờ đã chọn; **có thể kèm ngày** `YYYY-MM-DD HH:MM:SS.fff` (so ngày + giờ đầy đủ — log nhiều ngày), bên không ghi ngày mượn ngày của bên kia (`2026-10-28 09:00` – `09:30`); không ghi ngày ⇒ chỉ so giờ như cũ. Chuột phải vào ô ⇒ `Chỉ hiện` / `Loại trừ` giá trị đó, `Theo chuỗi lệnh`. Mỗi bộ lọc là 1 chip có ✕, cộng dồn với bộ lọc thường; lọc được cả cột thêm | `ColView` |
| Cột tuỳ chọn + thứ tự | `Cột thêm` (≤ 8 tag) như cũ; **kéo-thả tiêu đề** để đổi thứ tự cả cột có sẵn lẫn cột thêm (lưu `layout`); `↺ Cột` về mặc định | `ColView`, `Timeline.columns` |
| Ghi chú (annotation) | Ô `📝` trong pane chi tiết; **gắn theo nội dung message** (hash các cặp `tag=value`, không phụ thuộc dấu phân cách, + thứ tự nếu trùng) nên chèn/xoá dòng phía trên vẫn đúng message; che dữ liệu (đổi nội dung) chuyển ghi chú theo vị trí; dòng có ghi chú hiện 📝 ở cột `#` (tooltip = nội dung); lọc `Có ghi chú`; đi theo link chia sẻ, phân tích đã lưu, CSV (cột Ghi chú) và JSON (`note`) | `Notes` |
| Lưu phân tích | `💾 Lưu` (đặt tên) lưu `{text, opts, sel, chain, notes, filters, layout}`; chọn ở `📂 Phân tích đã lưu` để mở lại; `🗑` xoá phân tích đang mở. Tối đa 30, báo lỗi khi storage đầy/bị chặn | `Saved` |
| Chuỗi lệnh + cha–con | Dropdown dạng cây `🌳 lệnh cha → └ lệnh con` + các chuỗi độc lập; chọn lệnh cha ⇒ cả nhà, chọn lệnh con ⇒ chỉ chuỗi huỷ/sửa của nó (xem mục Chuỗi lệnh) | `ChainPick`, `FixChain` |
| Từ điển riêng | `📖 Từ điển riêng…`: CSV `tag,name,type,value,meaning,flags` (dòng có `value` = thêm ý nghĩa giá trị; flags `sensitive` / `link`) **hoặc mở trực tiếp file QuickFIX XML** (`FIX44.xml`/`FIX50.xml` — tự chuyển `<fields><field><value>` sang CSV bằng `DOMParser`), dán hoặc mở file, `Chèn ví dụ`. Áp **trên** mọi dialect (đặt tên tag, enum, không còn báo "không có trong từ điển"); tooltip ghi "từ điển riêng" | `FixCustom`, `FixXmlDict`, `FixDict.setCustom`, `Settings` |
| Ô nhập tô màu + tra tag | `<pre>` nằm dưới `<textarea>` chữ trong suốt: tag xanh, value lục, dòng không phải FIX mờ; **giữ Alt + rê chuột** lên cặp `tag=value` ⇒ tooltip đầy đủ như pane chi tiết. Tắt tô màu khi input > 300 KB | `InputView` |
| Tìm kiếm nâng cao & sắp xếp | Ô tìm kiếm `FixQuery` hỗ trợ phủ định (`!35=0`, `-55=ABC`), so sánh số (`38>1000`, `44<=99000`), tồn tại tag (`has:373`, `!has:58`), chuỗi có dấu cách trong ngoặc kép (không biên dịch regex). Tiêu đề cột có nút `⇅` sắp xếp tăng/giảm; từng dòng tag trong Chi tiết có nút `🔍` lọc nhanh; phân trang theo lô 500 dòng (`+1.000` / `Hiện tất cả`) | `FixQuery`, `Timeline`, `Detail` |
| Kiểm tra chéo & Sức khoẻ phiên | `FixCrossCheck`: ER `14+151 == 38`, `150=1/2/F` có `32>0`, `40=2` cần `44`, `59=6` cần `432/126`, `64 ≥ 75`, Server Sàn `6464 > 0` khớp `SL × Giá`. `FixSession`: phát hiện nhảy cóc/trùng/lùi `34` MsgSeqNum theo `(49→56, ngày)` (tôn trọng `43=Y` và `35=4` `36=`), trùng `11` ClOrdID, tính độ trễ `Δt` + thống kê RTT `min/avg/p95/max`, thanh tổng hợp Mua/Bán | `FixCrossCheck`, `FixSession`, `FixPanels` |
| 5 chế độ mở rộng | **📋 Bảng lệnh** (`FixOrders`, `FixOrderExport`, `FixOrdersView`) · **⇄ So sánh** (`FixDiff`, `FixDiffView` — so theo path repeating group + tag, bỏ qua tag kỹ thuật, xuất CSV/MD) · **🔧 Soạn / Sửa** (`FixComposeView` — tạo mẫu từ từ điển hoặc `✎ Sửa / Clone` từ message đang xem, tự tính `9/10`, nút `↻ Giờ UTC`/`+1 Seq`/`ClOrdID`, chèn lỗi test QA, thêm hoặc thay thế message gốc) · **📊 Thống kê** (`FixStatsView` — KPI, sức khoẻ phiên, luật vòng đời lệnh, bảng theo MsgType/Symbol/mã lỗi 373/chiều, bấm nhảy về lọc ở Đọc, xuất CSV/MD) · **📖 Tra cứu** (`FixRefView` — tra Tag/Enum, MsgType + nút Tạo mẫu, và 180 mã lỗi `373` độc lập không cần dán log) | `FixModes`, `FixDiffView`, `FixComposeView`, `FixStatsView`, `FixRefView` |
| Theme | Nút ☾/☀ cạnh `VI \| EN`; chưa bấm thì theo trang chủ, rồi theo hệ điều hành | `Settings` |
| Xuất Excel đúng giá trị | Xem Output ở mục 3 | `Timeline.csv` |

## 5. Data model

```text
item  { line, prefix, raw, delim }                         ← FixLog.extract
msg   { …item, type, level, fields[], issues[], get(tag), all(tag) }   ← FixCheck.analyse
field { tag|null, value, i, section: header|body|trailer|bad, depth, entry, first, level }
issue { level: error|warn|info, key: "<chuỗi VI cho T()>", params, tag }
dict  { dialect, fields Map<tag,{name,type,enums,fix50?}>, msgs Map<type,{name,cat,req[]}>, groups Map<countTag,member[]>, header Set, trailer Set, headerReq[] }
```

## 6. Module & luồng

`src/fix-message-parser/`: `js/dictionary/*-data.js` (sinh ra) → `fix-dictionary.js` + `tag-explanation-lookup.js` (`FixKnow`) · `js/parser/` (`fix-wire-codec`, `fix-log-extractor`, `fix-message-validator`) ·
`js/model/` (`order-chain-linker`, `fix-timestamp-time-zone-format`, `sensitive-data-mask`) · `js/samples/` (mẫu Server Sàn, mẫu FIX 4.4/lỗi, registry) ·
`js/ui/` (`message-timeline-table`, `tag-meaning-and-tooltip` (`TagInfo`), `message-detail-pane`, `share-link-demo-and-backup`, `fin-message-handoff-banner` (`FinHandoff`), `orders-mode-view`, `input-data-actions`, `fix-parser-app`) · `js/i18n/`. Module `I18n` + `ShareCodec` và
`styles/base.css` + `styles/app-bar-tabs-toolbar-surfaces.css` được `@include` thẳng từ `src/data-workbench/` (nguồn chung, không chép).

Luồng: input (debounce 250 ms) → `FixLog.extract` → chọn dialect → `FixCheck.analyse` từng message → `FixChain.link` → `Timeline.visible/render` + `Detail.render`.

**Sinh lại dictionary** (khi đổi spec):

```powershell
node scripts/generate-fix-dictionary-from-quickfix-xml.js <quickfixgo>/spec <venue-quickfix-fork>/spec/FIX44.xml src/fix-message-parser/js/dictionary <venue-name>
```

```powershell
# mô tả tag/message/giá trị + ghi chú spec sàn + mã lỗi (cbts.txt = text của PDF, lệnh pypdf ghi ở đầu script)
node scripts/generate-fix-tag-notes-from-orchestra-and-cbts.js <OrchestraFIX44.xml> <cbts.txt> src/fix-message-parser/js/dictionary <venue-name>
```

Nguồn: QuickFIX spec (quickfixgo v0.7.0, QuickFIX License 1.0 — `js/dictionary/quickfix-LICENSE.txt`; *This product includes software developed by quickfixengine.org*),
QuickFIX fork của sàn `spec/FIX44.xml` (Công ty chứng khoán), FIX Orchestra `FIX Standard/OrchestraFIX44.xml` ([FIXTradingCommunity/orchestrations](https://github.com/FIXTradingCommunity/orchestrations),
Apache-2.0 — `js/dictionary/fix-orchestra-LICENSE.txt`; nội dung FIX © FIX Protocol Ltd), spec CBTS v1.15 của sàn (PDF nội bộ `C:\_project_git\docs\`).
Build: bỏ trống `-Tool` ⇒ build/kiểm **mọi** tool (tool dùng chung module `src/data-workbench/`). Test: `node --test src/fix-message-parser/tests/*.test.js`.

## 7. Giới hạn hiệu năng

- File ~619 KiB (dictionary ~100 KB + mô tả Orchestra ~140 KB + ghi chú spec sàn ~110 KB); dữ liệu giải thích chỉ parse khi cần lần đầu.
- Ghi chú Server Sàn rút tự động từ text PDF: vài chữ còn dính/tách ("trạngthái"), ghi chú tag dài có thể gộp ngắt dòng không đẹp; quy trình (sơ đồ ảnh) không trích được — mẫu dữ liệu dựng tay theo sơ đồ.
- Bảng hiện mặc định **500** dòng đầu và cho tải thêm `+1.000` / `Hiện tất cả`; phân tích toàn bộ input mỗi lần sửa — log vài chục nghìn message vẫn ổn, file hàng trăm MB thì không (không streaming).
- Delimiter là dấu cách ⇒ giá trị có dấu cách (vd `58=Text`) bị tách sai.
- Chưa kiểm thứ tự field trong repeating group và chưa kiểm tag lạ có thuộc đúng định nghĩa message hay không.

## Điện thoại

Từ 1024px trở xuống, thanh chuyển chế độ thu gọn thành dropdown trên header (luôn hiển thị, không ẩn sau `⋯`). Từ 900px trở xuống, Bảng lệnh cuộn ngang trong khung, dòng cao tối thiểu 40px. Từ 640px trở xuống, chế độ Đọc có 3 pane `Dữ liệu FIX | Bảng message | Chi tiết message` (ADR #12), mở vào Bảng message; chạm 1 hàng thì sang Chi tiết, chạm 1 tag thì hiện tooltip. Ở các chế độ So sánh / Soạn / Thống kê / Tra cứu: các khối xếp 1 cột và cuộn dọc trong khung. Kéo-thả đổi cột không chạy trên touch (dùng được `↺ Cột` để đặt lại); menu chuột phải chỉ có khi nhấn giữ trên Android.
