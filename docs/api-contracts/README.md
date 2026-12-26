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
| Data Workbench | `?tab=format\|convert\|csv` | `{ tab, text }` |
| Diagram Editor | `?tab=<engine>`, Mermaid bỏ trống | `{ tab, code }` |
| FIX Parser | trống | `{ text }` |
| Điện MT | `?tab=<bond\|carbon\|ccp>` | `{ tab, mode: "read", text }` |
| One Editor | trống | `{ v: 1, views: [[{ n, l, t }], []], run?, opts? }` |

**File và folder sang One Editor:** ghi `{ id, handle, dir, at }` vào mảng ở IndexedDB `web_tool.one-editor` / store `meta` / khoá `handoff`, rồi mở `one-editor.html?open=<id>`. One Editor nhận trong 120 giây. DB thuộc One Editor: bên ghi mở không kèm số phiên bản, không tạo, không nâng cấp, đóng ngay sau khi ghi.

## File sao lưu của trang chủ

```json
{ "app": "web_tool.hub", "version": 1, "exportedAt": "2026-12-25T03:00:00.000Z", "origin": "https://…",
  "tools": { "<nhóm>": { "<khoá localStorage>": "<chuỗi nguyên văn>" } },
  "oneEditor": { "app": "one-editor-profile" } }
```

- `oneEditor` không bắt buộc, là file profile của One Editor, giữ nguyên định dạng của nó.
- Đọc được cả file tiến độ ôn thi (`app: "web_tool.study"`).
- Đổi cấu trúc thì tăng `version`. Bản cũ từ chối file có `version` lớn hơn nó.
