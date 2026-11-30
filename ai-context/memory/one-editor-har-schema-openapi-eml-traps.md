---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, har, json-schema, openapi, eml]
---
# One Editor: HAR · JSON Schema · OpenAPI diff · .eml — bẫy đã gặp

Phase 15d (2026-11-27). Module: `js/extras/har-model-pure.js`, `har-viewer-op-and-pane.js`, `json-schema-validate-*.js`, `openapi-breaking-diff-pure.js`, `openapi-diff-op-and-pane.js`, `eml-mime-parse-pure.js`, `eml-viewer-op-and-pane.js`.

| Triệu chứng | Nguyên nhân | Cách xử lý đúng |
|---|---|---|
| Cột "Loại" hiện "Exclude" khi UI English | Khoá i18n `"Loại"` đã có nghĩa "loại trừ" (data-workbench) | Dùng `"Kiểu"`; quét trùng khoá mới với mọi `js/i18n/` của one-editor + data-workbench + fix-message-parser |
| Build báo "contains '<script' – cannot inline safely" | Script build từ chối mọi file include chứa `<script`, kể cả chuỗi trong demo `.js` | Viết `"<" + "script"` trong dữ liệu mẫu |
| Lỗi schema không thành lint mark trên tab JSON | Tab JSON / YAML có linter khi gõ, `FixMarks.show` chỉ nhờ linter chạy lại (bỏ mark của phép) | `FixMarks.extra(doc, text, list)`; `DataLint.diagnosticsOf` + `FixMarks.show` gộp mark phụ khi text còn y hệt |
| Lỗi `additionalProperties: false` mất khỏi danh sách | Thư viện báo 2 lỗi: wrapper `additionalProperties` ở object cha + `"False boolean schema."` ở field | Đổi lỗi `false` con thành `notAllowed` "Property x is not allowed", rồi mới bỏ wrapper |
| `api_key` trong query không bị che | `CurlConv.SECRET` chỉ có `api-key`/`apikey` | HAR dùng thêm `/(?:api|access|private)[_-]?key|^auth|^sig$|^session/i` |
| Body base64 JSON lộ token trong link chia sẻ | Bản che chỉ sửa body dạng text | Body base64 có mime văn bản: giải → che → mã lại |
| Long task 8,8 s khi test HAR 24 MB | Do mở tab 24 MB trong editor (có sẵn), không phải ▶ HAR (~100 ms/lát) | Đo long task sau khi tab ổn định; HAR > 20 MB parse trong Blob Worker |
| Pane schema còn tiếng Việt sau khi đổi sang English | Message dịch lúc chạy rồi lưu | Dịch lúc vẽ (`SchemaOp.say(e.msg)`) |
| Email HTML tải ảnh theo dõi | `srcdoc` kế thừa CSP cha (img-src data: blob:) nhưng vẫn nên làm sạch | `DOMParser` bỏ script / on* / href / src ngoài, `cid:` → `data:`, iframe `sandbox=""`, báo số tài nguyên đã chặn |
