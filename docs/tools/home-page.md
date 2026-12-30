# Trang chủ

> **Công tắc che dữ liệu (ADR #50):** mặc định **tắt**. Có nút bật/tắt nhanh `🛡 Che` ở góc trên-phải đồng bộ 2 chiều với ô “Che dữ liệu nhạy cảm trong các công cụ” ở chân trang, khoá `web-tool.data-masking` nằm trong nhóm “Trang chủ” của file sao lưu.

`index.html` ở root, **file sinh ra** từ `src/home-page/` (ADR #42). Ngoài danh sách tool, trang chủ tìm được từng tính năng (gồm cả `study.html`), nhận dán hoặc thả 1 hay nhiều file rồi mở đúng tool, hiện thông tin thị trường + nhắc việc cá nhân trong ngày, điều chỉnh cỡ chữ chung (`UiSize`) và sao lưu dữ liệu của mọi tool (tuỳ chọn mã hoá AES-GCM).

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool home-page          # ghép → index.html
pwsh scripts/build-single-file-tool.ps1 -Tool home-page -Check   # báo STALE nếu quên build
node scripts/build-home-feature-catalog.js                       # sinh lại danh mục tìm kiếm (--check để kiểm)
node --test src/home-page/tests/*.test.js
```

Module dùng chung với tool được `@include ../<tool>/…`, không chép. Vì vậy sửa `PasteDetect`, `LangDetect`, `FinHandoff`, `TradingDays`, `AnnualEvents`, `QuoteModel`, `UiSize`, `Crypt` hay `ProfileFile` ở tool gốc thì `index.html` cũng STALE: chạy build không có `-Tool`.

## Contract

| Giao diện | Dạng |
|---|---|
| Phím | `/` hoặc `Ctrl+K` vào ô tìm (hiện tác vụ đã ghim & vừa dùng khi ô trống) · `↑` `↓` chọn · `Enter` mở cùng tab · `Ctrl+Enter` mở tab mới · `Esc` xoá ô tìm / đóng gợi ý |
| `localStorage` | `web_tool.home` = `{ pins, seen, view?, facts?, today?, pinOps?, recentOps?, backupAt?, backupSnooze? }` · `web_tool.theme` = `light` \| `dark` · `web_tool.lang` · `web-tool.ui-size` = `small` \| `medium` \| `large` · `web-tool.data-masking` = `on` \| `off` |
| File sao lưu | `app: "web_tool.hub"`, `version: 1` (thường hoặc vỏ `encrypted: true` AES-GCM), xem `docs/api-contracts/README.md` |

`HomeState` đọc lại khoá trước mỗi lần ghi, nên hai tab mở cùng lúc không xoá ghim của nhau.

## Tìm theo tính năng

Ba nguồn, gộp trong `FeatureSearch.build`:

| File trong `js/data/` | Nội dung | Cách sửa |
|---|---|---|
| `tool-cards.js` | Mỗi tool: nhóm, từ khoá, có gọi mạng không, ngày ra mắt (`since`, 30 ngày đầu có nhãn "Mới") | Viết tay |
| `feature-list-other-tools.js` | Tính năng của các tool không có danh mục máy đọc được | Viết tay |
| `feature-list-generated.js` | Phép tính của hai máy tính, các việc trong `task-guide-data.js` của One Editor, và nhóm `study` (11 đề + sơ đồ + ôn câu sai + 12 trò chơi quét từ `study.html`) | `build-home-feature-catalog.js` sinh ra, không sửa tay |

Mỗi mục là `[đuôi link, câu tiếng Việt, câu tiếng Anh, từ tìm thêm không dấu, mẫu, "net"]`. Viết câu theo việc người dùng muốn làm ("Tính ngày đáo hạn VN30F"), không theo tên module. Mục có `"net"` khi riêng phần đó cần mạng.

- Kết quả phải khớp nhiều từ nhất trong câu gõ. Từ nằm trong câu mô tả nặng điểm hơn từ tìm thêm. Từ dưới 3 ký tự chỉ khớp đầu từ. Tối đa 8 kết quả, tối đa 4 của mỗi tool khi còn tool khác. Khi đang chọn bộ lọc nhóm (`cat !== "all"`), đầu danh sách hiện chú thích “Kết quả trên tất cả công cụ” kèm nút “Hiện tất cả thẻ”.
- Nhóm `study` chỉ có trong tìm kiếm (không thêm card vào lưới `<main>`, giữ đúng quy ước `AGENTS.md`).
- **Lối tắt tác vụ:** mỗi kết quả có nút `☆`/`★` để ghim (tối đa 8) và tự ghi tối đa 6 tác vụ mở gần đây; khoá lưu là `tool|go|vi` (tránh trùng khi nhiều việc chung `go`, khoá cũ không khớp được bỏ qua và không chiếm chỗ). Focus vào ô tìm trống sẽ hiện danh sách này (không tự chọn dòng đầu nên nhấn `Enter` lúc ô trống vẫn không tự nhảy trang). Bấm `☆`/`★` hoặc “Xoá gần đây” giữ/trả focus về `#q` trên desktop (không bật bàn phím ảo nếu trước đó `#q` không focus trên cảm ứng).
- `tests/tool-link-targets.test.js` kiểm mọi `?tab=`, `?calc=`, `?mode=`, `?demo=`, `?panel=` và `run:` có thật trong mã nguồn.
- Phép One Editor cần dữ liệu thì link mở mẫu, vì trên tab trống nó chỉ báo "không có dữ liệu". Danh sách phép chạy được trên tab trống là `READY` trong script sinh.

**Thêm tool mới:** thẻ trong `home-page.template.html`, mục trong `TOOL_CARDS`, vài mục tìm kiếm, bản EN trong `en-home-strings.js`, khoá lưu trữ trong `storage-registry.js`. Thiếu mục nào thì test báo.

## Dán, thả hoặc mở file

`ContentRouter.route(text, name)` là hàm thuần, trả nhãn và danh sách tool phù hợp, tốt nhất đứng đầu. Trang chủ luôn hỏi trước khi mở.

| Nội dung | Tool |
|---|---|
| FIX · điện MT | FIX Parser · Điện MT. Log có cả hai thì mời cả hai, loại nhiều hơn đứng đầu |
| JSON, XML, HTML · YAML, TOML, JSONL · CSV, TSV · SQL `INSERT` · bảng Markdown | Data Workbench: tab Format · Chuyển đổi · Bảng CSV |
| Mermaid, PlantUML, draw.io, DBML, D2, Structurizr, Graphviz · SQL DDL (`CREATE TABLE`) | Diagram Editor (SQL DDL tự đổi sang DBML qua `fromSql: true`, báo số bảng/quan hệ và danh sách mục bỏ qua bằng `holdFlash`; Markdown/Python nhắc `create table` không bị bắt nhầm) |
| File nhị phân `.xlsx`/`.xlsm` | Data Workbench (tab Bảng CSV qua IndexedDB `web_tool.dw-handoff`) + One Editor (chưa từng chạy One Editor thì ghi rõ cần thả lại file nếu chọn One Editor) |
| File nhị phân khác (`.pdf`, `.docx`, ảnh, `.sqlite`, nén, folder) · URL đơn · code/log | One Editor (URL chỉ mở tab text kèm gợi ý, không tự gọi mạng) |
| Thả 2+ file cùng lúc (tối đa 20) | 2 file `.fin` → Điện MT Diff · 2 file CSV/JSON/XML → Data Workbench Diff · 2+ log FIX → FIX Parser · 2 file code → One Editor 2 cột so sánh · nhiều file nhị phân → One Editor nhiều tab qua `handles[]` |

- Văn bản đi bằng link `#pako:` của tool đích. File nhị phân và folder đi bằng handle qua IndexedDB (`FileHandoff`: `web_tool.one-editor` cho One Editor và `web_tool.dw-handoff` cho `.xlsx` sang Data Workbench).
- Chưa từng mở One Editor, hoặc nội dung quá dài cho link: chép vào clipboard, mở One Editor và nhắc `Ctrl+V`.
- `.env`, HAR, khoá riêng, dòng `KEY=…` nhạy cảm, URL đơn có tham số nhạy cảm sau `?`/`&`/`#` (`password`, `passwd`, `pwd`, `token`, `access_token`, `refresh_token`, `api_key`, `apikey`, `secret`, `client_secret`…), JSON có khoá nhạy cảm mang chuỗi khác rỗng, YAML `password: …` (chỉ khi nhận là YAML) và connection string `;Password=`/`;Pwd=` **không bao giờ vào link** (kể cả lẫn trong nhóm nhiều file), vì link nằm lại trong lịch sử trình duyệt. Không bắt nhầm giá trị rỗng/`null`, `${BIẾN}`, `{{biến}}`, toàn dấu `*`, tên cột CSV, `<input type="password">`, TypeScript hay schema OpenAPI. JWT và cURL vẫn đi bằng link theo luật cũ.
- One Editor nhận mỗi file chuyển sang đúng một lần, trong 2 phút. Bảng gợi ý tự làm mới link khi còn mở.
- File sao lưu của chính bộ công cụ thì mở màn hình nhập lại, không mời mở bằng Data Workbench.
- Đuôi `.txt` không nói gì về nội dung nên bị bỏ qua khi nhận dạng.
- Dán một câu ngắn vào ô tìm vẫn là tìm kiếm.

## Dải "Hôm nay"

`TodayFacts.of(now)` tính ngày âm, trạng thái phiên HOSE, ngày thanh toán `T+2`, ngày đáo hạn phái sinh và kỳ nghỉ sàn sắp tới từ `TradingDays` và `QuoteModel`. Giờ luôn là UTC+7, không theo múi giờ của máy. Không gọi mạng. Lịch nghỉ của năm chưa có thông báo chính thức kèm chữ "(dự kiến)".

Khi có dữ liệu cá nhân trong `localStorage`, `TodayPersonal.collect` hiển thị thêm ở cuối dải (người mới không thấy rối): bài thi đang làm dở (`study.*.exam`), tổng câu ôn đến hạn khử trùng lặp (`study.*.wrong` + `*.srs`), số dạng bài tập đến hạn (`study.calc.mastery`), ngày giỗ / sinh nhật / kỷ niệm âm–dương sắp tới trong 7 ngày (`annualEvents` qua `AnnualEvents`) và ghi chú hôm nay (`dayNotes`). Khi công tắc `Che dữ liệu nhạy cảm` đang bật, tiêu đề sự kiện cá nhân được ẩn thành số đếm chung.

Ẩn dải được (`✕`), lựa chọn nằm ở `web_tool.home.today`; khi ẩn, nút `📅 Hôm nay` hiện ngay trên thanh công cụ để bật lại 1 chạm (kể cả trên điện thoại).

## Sao lưu tất cả

- `storage-registry.js` khai báo khoá nào thuộc tool nào, khoá có tiền tố dài nhất thắng. `tests/hub-backup.test.js` quét `src/` và `study/`, tool mới quên khai thì test đỏ.
- Giá trị được chép nguyên chuỗi, không parse. Cache tải lại được thì bỏ qua (`skip`).
- **Đồng hồ dung lượng:** hộp thoại hiển thị tổng dung lượng `localStorage` đang dùng theo **số ký tự** (`khoá + giá trị`, khớp cách đo ~5,2 triệu ký tự của Chrome — không nhân 2 UTF-16, tách rõ cache) và dung lượng IndexedDB ước tính qua `navigator.storage.estimate()`.
- **Nhắc sao lưu định kỳ:** khi có dữ liệu cá nhân thật (bỏ qua khoá chỉ là cài đặt giao diện khai báo `prefs` trong `storage-registry.js`, giá trị rỗng, và DB One Editor chỉ có `prefs` — đọc sau khi trang rảnh, không tạo/nâng cấp DB) mà chưa từng sao lưu hoặc đã ≥ 14 ngày, hiện thanh nhắc gọn có nút “⬇ Sao lưu ngay” và “Nhắc lại sau 7 ngày” (`backupSnooze`). File sao lưu vẫn chứa đủ các khoá cài đặt như cũ. Chỉ cập nhật mốc `backupAt` và xoá `backupSnooze` khi chọn đủ mọi nhóm có dữ liệu cá nhân (không tính “Lịch sử file”); sao lưu một phần vẫn tải file bình thường.
- **Mã hoá mật khẩu (opt-in):** mặc định xuất JSON không mã hoá (có cảnh báo). Có tuỳ chọn đặt mật khẩu (≥ 8 ký tự) mã hoá AES-GCM 256 / PBKDF2-SHA-256 600.000 vòng (`Crypt` của One Editor) thành file `.enc.json` vẫn giữ `"app": "web_tool.hub"` ở vỏ để kéo-thả nhận ra ngay. Mật khẩu được xoá khỏi mọi ô nhập ngay khi hộp thoại đóng (Esc, bấm nền, nút Đóng).
- One Editor đi bằng file profile của chính nó, không kèm key Google Drive. Nhập lại phần này gồm 2 bước: tải profile từ hộp thoại, rồi mở bằng nút nhập trong One Editor.
- Nhập: chọn từng nhóm, mặc định không ghi đè giá trị khác. Bộ nhớ đầy giữa chừng thì trả lại nguyên trạng: xoá hết khoá vừa đổi rồi mới ghi lại giá trị cũ. Giá trị nào vẫn không ghi lại được thì tải về thành file `web-tool-rescue-….json`. Có nút hoàn tác; khoá mà tool vừa sửa sau lúc nhập thì giữ giá trị mới.
- Hộp thoại báo khi One Editor còn thay đổi chưa ghi xong, hoặc còn tab file chưa lưu: hai phần này không có trong file.

## Theme & cỡ chữ

Theme chọn ở trang chủ (`web_tool.theme`) là mặc định cho tool nào chưa có lựa chọn riêng. Đổi theme trong một tool chỉ đổi tool đó. Hai bảng giá vẫn mặc định tối khi trang chủ chưa chọn. Cỡ chữ (`web-tool.ui-size`: `small | medium | large`) dùng chung mọi tool trên desktop qua `UiSize`.

## Điện thoại

- Lần mở đầu trên màn hình hẹp dùng bản gọn: mỗi thẻ chỉ còn biểu tượng, tên và nhãn mạng. Nút Gọn / Đầy đủ nhớ lựa chọn.
- Dưới 1100 px, nút mở file chỉ còn biểu tượng. Không có kéo-thả trên cảm ứng, dùng nút này hoặc dán vào ô tìm.

## Giới hạn

- `index.html` ≤ 350 KB (đo 2026-12-30: khoảng 341 KB; CPU chậm 4× sẵn sàng gõ ~330–393 ms).
- Firefox và Safari không có `getAsFileSystemHandle`, nên file nhị phân và folder phải mở trong One Editor (hoặc thả lại vào Data Workbench với `.xlsx`).
