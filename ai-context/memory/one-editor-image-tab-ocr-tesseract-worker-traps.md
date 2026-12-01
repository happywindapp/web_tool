---
applies-to: all
date: 2026-12-01
service: workspace
tags: [one-editor, ocr, tesseract, blob-worker, headless]
---
# One Editor tab ảnh + Quét text (OCR) — bẫy khi làm

## Triệu chứng
1. OCR trong trình duyệt treo ở status "MAX_PX is not defined", test node vẫn xanh.
2. `api.delete is not a function` khi đổi ngôn ngữ OCR.
3. Headless ma trận điện thoại báo nút thanh công cụ nằm ngoài màn hình, chạy riêng thì không.
4. Đổi UI sang English mà lỗi "ảnh hỏng" vẫn tiếng Việt.
5. Tesseract bỏ mất dòng chữ trắng trên thanh tiêu đề màu (PSM, đảo màu, lề trắng, biến `textord_*` đều không cứu).
6. Ctrl+Z trên tab ảnh không tới handler của tab.
7. Cắt hình mất ~1 s dù vẽ + mã hoá đo riêng chỉ ~15 ms.

## Nguyên nhân / cách xử lý
1. Hàm gửi vào Blob Worker bằng `"" + fn` mất closure: `OcrPlan.scale` dùng hằng ngoài hàm. Hàm stringify phải tự chứa (hằng làm tham số mặc định) và test bằng `vm.runInNewContext("(" + fn + ")(…)")`. Test node chỉ gọi `read` nên không đụng `scale`.
2. `tesseract.js-core` dùng WebIDL binder, không phải embind: không có `.delete()`, chỉ `End()`. Hộp từng chữ lấy bằng `GetTSVText(0)` (level 5 = word, cột 2–4 = block/par/line).
3. Carousel điện thoại còn trượt sau `PhoneLayout.show` ⇒ đo vị trí phải chờ `settled(page)` của harness chung.
4. Lưu lỗi dạng chuỗi đã `T()` thì đổi ngôn ngữ không dịch lại ⇒ lưu thunk `() => T(...)`, gọi khi vẽ.
5. Lỗi phân đoạn trang chứ không phải màu: OCR riêng dải đó thì đọc chuẩn. `OcrPlan.bands` chia ảnh theo hàng ở chỗ nền đổi (trung vị độ sáng mỗi hàng) và OCR từng dải. Đảo màu cục bộ theo trung bình vùng thì chập chờn — đừng thử lại.
6. `ExplorerUndo` nghe Ctrl+Z ở window capture cho mọi `.fi` — tab mới dùng lại class `.fi` phải được loại khỏi `inScope` (`.fi:not(.imt)`).
7. Chrome hoãn mã hoá bất đồng bộ (`canvas.toBlob`, `OffscreenCanvas.convertToBlob`) ~1 s ngay sau thao tác chuột ⇒ ảnh nhỏ (≤ 4 MP) dùng `toDataURL` đồng bộ. Đo trong trang bằng `performance.now()` quanh từng bước, ngay sau thao tác chuột thật (gọi riêng từ `evaluate` không tái hiện).

## Ghi chú
- Engine vendor: `scripts/vendor-one-editor-tesseract-ocr.ps1` (core simd-lstm + eng/vie `4.0.0_best_int`, ~9,8 MB, không tính ngân sách). OCR thật chạy được trong node vm (test `image-ocr-pure-modules`).
- Dòng chữ tiếng Việt vẽ trong ảnh demo không phải UI ⇒ thêm vào `KEEP` của `i18n-dictionary-coverage.test.js`.
