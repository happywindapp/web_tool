# Trang chủ

> **Công tắc che dữ liệu (ADR #50):** mặc định **tắt**. Ô “Che dữ liệu nhạy cảm trong các công cụ” ở chân trang, khoá `web-tool.data-masking` nằm trong nhóm “Trang chủ” của file sao lưu.

`index.html` ở root, **file sinh ra** từ `src/home-page/` (ADR #42). Ngoài danh sách tool, trang chủ tìm được từng tính năng, nhận nội dung dán hoặc thả rồi mở đúng tool, hiện thông tin trong ngày và sao lưu dữ liệu của mọi tool.

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool home-page          # ghép → index.html
pwsh scripts/build-single-file-tool.ps1 -Tool home-page -Check   # báo STALE nếu quên build
node scripts/build-home-feature-catalog.js                       # sinh lại danh mục tìm kiếm (--check để kiểm)
node --test src/home-page/tests/*.test.js
```

Module dùng chung với tool được `@include ../<tool>/…`, không chép. Vì vậy sửa `PasteDetect`, `LangDetect`, `FinHandoff`, `TradingDays`, `QuoteModel` hay `ProfileFile` ở tool gốc thì `index.html` cũng STALE: chạy build không có `-Tool`.

## Contract

| Giao diện | Dạng |
|---|---|
| Phím | `/` hoặc `Ctrl+K` vào ô tìm · `↑` `↓` chọn · `Enter` mở cùng tab · `Ctrl+Enter` mở tab mới · `Esc` xoá ô tìm |
| `localStorage` | `web_tool.home` = `{ pins, seen, view?, facts?, today? }` · `web_tool.theme` = `light` \| `dark` · `web_tool.lang` |
| File sao lưu | `app: "web_tool.hub"`, `version: 1`, xem `docs/api-contracts/README.md` |

`HomeState` đọc lại khoá trước mỗi lần ghi, nên hai tab mở cùng lúc không xoá ghim của nhau.

## Tìm theo tính năng

Ba nguồn, gộp trong `FeatureSearch.build`:

| File trong `js/data/` | Nội dung | Cách sửa |
|---|---|---|
| `tool-cards.js` | Mỗi tool: nhóm, từ khoá, có gọi mạng không, ngày ra mắt (`since`, 30 ngày đầu có nhãn "Mới") | Viết tay |
| `feature-list-other-tools.js` | Tính năng của các tool không có danh mục máy đọc được | Viết tay |
| `feature-list-generated.js` | Phép tính của hai máy tính và các việc trong `task-guide-data.js` của One Editor | `build-home-feature-catalog.js` sinh ra, không sửa tay |

Mỗi mục là `[đuôi link, câu tiếng Việt, câu tiếng Anh, từ tìm thêm không dấu, mẫu, "net"]`. Viết câu theo việc người dùng muốn làm ("Tính ngày đáo hạn VN30F"), không theo tên module. Mục có `"net"` khi riêng phần đó cần mạng.

- Kết quả phải khớp nhiều từ nhất trong câu gõ. Từ nằm trong câu mô tả nặng điểm hơn từ tìm thêm. Từ dưới 3 ký tự chỉ khớp đầu từ. Tối đa 8 kết quả, tối đa 4 của mỗi tool khi còn tool khác.
- `tests/tool-link-targets.test.js` kiểm mọi `?tab=`, `?calc=`, `?mode=`, `?demo=`, `?panel=` và `run:` có thật trong mã nguồn.
- Phép One Editor cần dữ liệu thì link mở mẫu, vì trên tab trống nó chỉ báo "không có dữ liệu". Danh sách phép chạy được trên tab trống là `READY` trong script sinh.

**Thêm tool mới:** thẻ trong `home-page.template.html`, mục trong `TOOL_CARDS`, vài mục tìm kiếm, bản EN trong `en-home-strings.js`, khoá lưu trữ trong `storage-registry.js`. Thiếu mục nào thì test báo.

## Dán, thả hoặc mở file

`ContentRouter.route(text, name)` là hàm thuần, trả nhãn và danh sách tool phù hợp, tốt nhất đứng đầu. Trang chủ luôn hỏi trước khi mở.

| Nội dung | Tool |
|---|---|
| FIX · điện MT | FIX Parser · Điện MT. Log có cả hai thì mời cả hai, loại nhiều hơn đứng đầu |
| JSON, XML, HTML · YAML, TOML, JSONL · CSV, TSV | Data Workbench: tab Format · Chuyển đổi · Bảng CSV |
| Mermaid, PlantUML, draw.io, DBML, D2, Structurizr, Graphviz | Diagram Editor |
| Còn lại: code, log, ảnh, PDF, folder, file không phải UTF-8 | One Editor |

- Văn bản đi bằng link `#pako:` của tool đích. File nhị phân và folder đi bằng handle qua IndexedDB của One Editor (`FileHandoff`).
- Chưa từng mở One Editor, hoặc nội dung quá dài cho link: chép vào clipboard, mở One Editor và nhắc `Ctrl+V`.
- `.env`, HAR, khoá riêng (kể cả nằm trong JSON) và dòng dạng `password=…`, `token=…` **không bao giờ vào link**, vì link nằm lại trong lịch sử trình duyệt. JWT và cURL vẫn đi bằng link.
- One Editor nhận mỗi file chuyển sang đúng một lần, trong 2 phút. Bảng gợi ý tự làm mới link khi còn mở.
- File sao lưu của chính bộ công cụ thì mở màn hình nhập lại, không mời mở bằng Data Workbench.
- Đuôi `.txt` không nói gì về nội dung nên bị bỏ qua khi nhận dạng.
- Dán một câu ngắn vào ô tìm vẫn là tìm kiếm.

## Dải "Hôm nay"

`TodayFacts.of(now)` tính ngày âm, trạng thái phiên HOSE, ngày thanh toán `T+2`, ngày đáo hạn phái sinh và kỳ nghỉ sàn sắp tới từ `TradingDays` và `QuoteModel`. Giờ luôn là UTC+7, không theo múi giờ của máy. Không gọi mạng. Lịch nghỉ của năm chưa có thông báo chính thức kèm chữ "(dự kiến)". Ẩn dải được, lựa chọn nằm ở `web_tool.home.today`.

## Sao lưu tất cả

- `storage-registry.js` khai báo khoá nào thuộc tool nào, khoá có tiền tố dài nhất thắng. `tests/hub-backup.test.js` quét `src/` và `study/`, tool mới quên khai thì test đỏ.
- Giá trị được chép nguyên chuỗi, không parse. Cache tải lại được thì bỏ qua (`skip`).
- One Editor đi bằng file profile của chính nó, không kèm key Google Drive. Nhập lại phần này gồm 2 bước: tải profile từ hộp thoại, rồi mở bằng nút nhập trong One Editor.
- Nhập: chọn từng nhóm, mặc định không ghi đè giá trị khác. Bộ nhớ đầy giữa chừng thì trả lại nguyên trạng: xoá hết khoá vừa đổi rồi mới ghi lại giá trị cũ. Giá trị nào vẫn không ghi lại được thì tải về thành file `web-tool-rescue-….json`. Có nút hoàn tác; khoá mà tool vừa sửa sau lúc nhập thì giữ giá trị mới.
- Hộp thoại báo khi One Editor còn thay đổi chưa ghi xong, hoặc còn tab file chưa lưu: hai phần này không có trong file.
- File không mã hoá, hộp thoại nói rõ trước khi tải.

## Theme

Theme chọn ở trang chủ (`web_tool.theme`) là mặc định cho tool nào chưa có lựa chọn riêng. Đổi theme trong một tool chỉ đổi tool đó. Hai bảng giá vẫn mặc định tối khi trang chủ chưa chọn.

## Điện thoại

- Lần mở đầu trên màn hình hẹp dùng bản gọn: mỗi thẻ chỉ còn biểu tượng, tên và nhãn mạng. Nút Gọn / Đầy đủ nhớ lựa chọn.
- Dưới 1100 px, nút mở file chỉ còn biểu tượng. Không có kéo-thả trên cảm ứng, dùng nút này hoặc dán vào ô tìm.

## Giới hạn

- `index.html` ≤ 300 KB (đo 2026-12-25: khoảng 250 KB).
- Firefox và Safari không có `getAsFileSystemHandle`, nên file nhị phân và folder phải mở trong One Editor.
