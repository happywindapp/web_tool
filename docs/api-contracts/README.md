# API Contracts — web_tool

> Không expose REST/gRPC. "Contract" = các giao diện mà người dùng/link ngoài có thể phụ thuộc vào —
> đổi chúng là breaking. Contract riêng từng tool (URL param, tên file tải về…) nằm trong `docs/tools/<tool>.md`.

## Contract chung mọi tool

| Giao diện | Hợp đồng |
|-----------|----------|
| Đường dẫn | `tools/<ten-tool>.html` là URL người dùng bookmark/chia sẻ → đổi tên/di chuyển là breaking |
| Trang chủ | `index.html` ở root liệt kê mọi tool, nhận nội dung dán / thả (bên dưới) |
| Mạng | **Không có request nào** — là cam kết hiển thị trên UI |

## Trang chủ → tool: mở kèm nội dung

Trang chủ mở `tools/<tool>.html<search>#pako:<base64url(zlib(JSON))>`. Đổi payload của một tool thì phải sửa `src/home-page/js/model/content-router.js` cùng lúc.

| Tool | `search` | JSON |
|---|---|---|
| Data Workbench | `?tab=format\|convert\|csv\|diff` | `{ tab, text, text2?, opts? }` |
| Diagram Editor | `?tab=<engine>`, Mermaid bỏ trống | `{ tab, code, fromSql? }` (`fromSql: true` trên `dbml` gọi `DbmlSql.importSql()` đổi SQL DDL sang DBML và giữ thông báo số bảng/quan hệ/mục bỏ qua qua `holdFlash`; lỗi cú pháp giữ nguyên SQL và báo lỗi) |
| FIX Parser | trống | `{ text }` |
| Điện MT | `?tab=<bond\|carbon\|ccp>` (+ `&mode=diff`) | `{ tab, mode: "read", text }` hoặc `{ tab, mode: "diff", a, b }` |
| One Editor | trống | `{ v: 1, views: [[{ n, l, t }], ...], layout?, compare?, run?, opts? }` |

**File và folder sang One Editor:** ghi `{ id, handle, dir, at }` (1 mục) hoặc `{ id, handles: [{ handle, dir }], at }` (nhiều mục) vào mảng ở IndexedDB `web_tool.one-editor` / store `meta` / khoá `handoff`, rồi mở `one-editor.html?open=<id>`. One Editor nhận trong 120 giây. DB thuộc One Editor: bên ghi mở không kèm số phiên bản, không tạo, không nâng cấp, đóng ngay sau khi ghi.

**File Excel (`.xlsx`/`.xlsm`) sang Data Workbench:** ghi `{ id, handle, dir: false, at }` vào IndexedDB `web_tool.dw-handoff` / store `meta` / khoá `handoff` (tạo on-demand khi cần), rồi mở `data-workbench.html?tab=csv&open=<id>`. Data Workbench đọc và xoá ngay trong 120 giây.

## File sao lưu của trang chủ

```json
{ "app": "web_tool.hub", "version": 1, "exportedAt": "2026-12-25T03:00:00.000Z", "origin": "https://…",
  "tools": { "<nhóm>": { "<khoá localStorage>": "<chuỗi nguyên văn>" } },
  "oneEditor": { "app": "one-editor-profile" } }
```

Bản mã hoá mật khẩu (opt-in, AES-GCM 256 / PBKDF2-SHA-256):

```json
{ "app": "web_tool.hub", "version": 1, "encrypted": true,
  "kdf": "pbkdf2-sha256", "iter": 600000, "salt": "<b64u>", "iv": "<b64u>", "ct": "<b64u>" }
```

- `oneEditor` không bắt buộc, là file profile của One Editor, giữ nguyên định dạng của nó.
- Đọc được cả file tiến độ ôn thi (`app: "web_tool.study"`).
- `iter` khi giải mã chỉ chấp nhận trong `[100.000, 2.000.000]`.
- Đổi cấu trúc thì tăng `version`. Bản cũ từ chối file có `version` lớn hơn nó.
