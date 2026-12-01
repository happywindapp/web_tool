// Phase 15a + 15c + 15d + 15e demo labels; content: PowerDemos in tools/one-editor-extras.js (js/extras/text-utilities-demos.js, tables-data-15c-demos.js, api-web-15d-demos.js, qr-image-15e-demos.js, image-ocr-demos.js).
(() => {
  const LIST = {
    "case-styles": "Đổi kiểu chữ: camel · snake · CONSTANT · dot (chuột phải ▸ Aa)",
    "wrap-sql-in": "Bọc dòng: 1.200 id → SQL IN chia 2 lô 1.000",
    "extract-ips-urls": "Trích URL / email / IPv4 / IPv6 từ log lộn xộn",
    "slug-html-text": "Slug bỏ dấu tiếng Việt + HTML → văn bản",
    "number-words-vi": "Số → chữ tiếng Việt (có “đồng”)",
    "encoders-hmac-cidr": "Encoder: HMAC-SHA256 · CIDR · UUID v7 / ULID",
    "table-compare-key": "So sánh 2 bảng theo khoá: orders vs payments (khoá trùng, Match & Fill)",
    "table-pivot": "Phép bảng: pivot khối lượng theo desk × mã",
    "jsonl-lines": "JSONL: format từng dòng (1 dòng lỗi)",
    "toml-json": "TOML → JSON",
    "env-compare": "So sánh .env: dev · staging · production (che giá trị)",
    "har-viewer": "HAR: request · waterfall · Copy as cURL (che token)",
    "json-schema-validate": "Kiểm JSON theo JSON Schema (có lỗi)",
    "openapi-diff": "OpenAPI diff v1 → v2: breaking / non-breaking",
    "eml-viewer": "Email .eml: HTML + ảnh cid + đính kèm",
    "share-qr": "QR của link chia sẻ (tải PNG / SVG)",
    "image-convert": "Ảnh: nén / đổi định dạng / đổi cỡ (WebP · JPEG · PNG)",
    "image-ocr": "Ảnh: xem + lấy text (OCR) — Anh / Việt",
    "image-broken": "Ảnh hỏng: tab ảnh báo không hiển thị được (mẫu lỗi)",
  };
  for (const [k, label] of Object.entries(LIST)) DEMOS[k] = { label, lazy: true };
})();
