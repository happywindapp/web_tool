---
applies-to: all
date: 2026-11-27
service: workspace
tags: [one-editor, qr-code, share-link, image-convert]
---
# One Editor: QR chia sẻ link · Explorer Ảnh ▸ nén / đổi định dạng / đổi cỡ — bẫy đã gặp

Phase 15e (2026-11-27). Module: `js/extras/qr-code-svg-matrix-pure.js`, `share-link-qr-dialog.js`, `image-convert-plan-pure.js`, `explorer-image-convert-resize.js`; vendor `tools/vendor/qrcode-generator-2.0.4/`.

| Triệu chứng | Nguyên nhân | Cách xử lý đúng |
|---|---|---|
| jsQR không giải được QR chụp từ trang (cả SVG lẫn PNG) dù test node giải được | SVG chỉ có `viewBox` (không `width`/`height`) decode thành ảnh 150×150; `createImageBitmap(img, { resizeWidth, resizeQuality })` phóng to từ đó ⇒ nhoè | Vẽ `drawImage(img, 0, 0, side, side)` lên canvas đúng cỡ với `imageSmoothingEnabled = false` rồi mới lấy pixel |
| Muốn kiểm QR thật nhưng không có bộ giải mã trong repo | Chrome Windows không có `BarcodeDetector`; không có cv2 / zxing | `npm pack jsqr@1.4.0` vào scratchpad, truyền `JSQR=<jsQR.js>`; giải trong node từ pixel xám (không cần bypass CSP để chèn script vào trang) |
| QR không khớp link đã chép / lộ giá trị `.env` | QR dựng lại link riêng | `ShareLoader.link(pw)` trả `{ url, masked }` dùng chung cho 🔗, ▦ QR, `#enc:` |
| Ghi đè ảnh cần 1 bước Ctrl+Z (xoá bản mới + trả bản cũ) | `ExplorerDisk.remove` không trả id thùng rác | Làm như đồng bộ folder 11e: `TrashStore.put(nodes)` trước (lỗi ⇒ dừng, chưa ghi gì) → ghi → `ExplorerUndo.push` gỡ file mới (`keep: ids`) + `TrashStore.restoreIds(ids)` |
| Test "không lộ giá trị `.env`" FAIL giả | Giá trị `staging` / `production` cũng nằm trong tên tab `.env.staging` | Loại giá trị trùng tên tab khỏi danh sách cần kiểm |
| `deepStrictEqual` báo "same structure but not reference-equal" | Mảng tạo trong context `vm` khác realm | So qua `JSON.parse(JSON.stringify(x))` |

Ghi nhớ thêm:
- Giới hạn QR byte mode bản 40: L 2.953 · M 2.331 · Q 1.663 · H 1.273 byte (UTF-8). Link dùng M, vùng chọn dùng L; quá giới hạn thì báo, không cắt.
- `qrcode-generator` mặc định mã mỗi ký tự thành 1 byte ⇒ đặt `lib.stringToBytes = lib.stringToBytesFuncs["UTF-8"]` (gói vendor phải còn bảng này — script vendor kiểm).
- `createImageBitmap(file, { imageOrientation: "from-image" })` trong Worker áp EXIF orientation (kiểm bằng JPEG chèn APP1 orientation 6: 200×100 → 100×200). Canvas luôn xoá EXIF; JPEG mất nền trong suốt (vẽ nền trắng trước).
- Hộp thoại dài trên màn thấp (844×390): hàng nút `position: sticky; bottom` để nút chính luôn thấy.
