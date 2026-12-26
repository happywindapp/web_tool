---
applies-to: all
date: 2026-12-27
service: workspace
tags: [fin-message-workbench, review, stale-state, print, one-editor]
---
# Điện MT phase 08–10: bẫy trạng thái cũ xuyên tab và in A4 gọn

- **Triệu chứng:**
  - Mở thư mục ở tab Carbon khi đang bật Tự quét ở tab Bond ⇒ quay lại Bond bị tạm dừng giả vì tưởng đang sửa ô dữ liệu.
  - Từ chế độ Đọc/Đối soát đổi tab rồi bấm `⇄ So sánh` ⇒ mở màn hình So sánh trống và ghi đè mất cặp ở tab cũ.
  - Đổi tab khi ở `So sánh → 2 thư mục` để lại nút `← Quay lại so 2 thư mục` và áp `scrollTop` của tab cũ.
  - Bản in MT518 ban đầu tràn đúng 1 dòng cảnh báo sang trang A4 thứ 2 vì lặp lại `<thead>` cho mỗi sequence.
- **Nguyên nhân:**
  - Mode không đang mở (`unmount`) vẫn giữ `curTab` cũ và biến module (`lastScroll`, `fromFolders`); listener toàn cục `onFolderOpened` không kiểm `tab === watchTab`; `restore(extra)` của link chia sẻ không ép về `view = "pair"`.
  - PDF Chrome 157 nén catalog bằng ObjStm nên đếm `/Type /Page` trên bytes raw trả `0`; nên đo thêm chiều cao `#printSheet` ở media `print` và mở PDF kiểm tra trực quan.
- **Cách xử lý đúng:**
  - Hàm vào mode từ bên ngoài (`openPair`, `restore`) phải đồng bộ `curTab = FinApp.state().tab` và đặt lại `view`/`fromFolders` rõ ràng; state UI theo tab (`lastScroll`) đặt trong `stateOf(tab)`; hook toàn cục (`onFolderOpened`) bỏ qua khi `enabled && tab !== watchTab`.
  - Bản in diễn giải MT518 dùng 1 `<table>` duy nhất với dòng `<tr class="ps-seq-row"><th colspan="4">...` thay vì lặp `<thead>` từng sequence ⇒ MT518 nằm gọn 1 trang A4 dọc (`770px`).
  - Demo `swift-mt540` của One Editor trên màn hình hẹp tự focus tab `output` JSON ⇒ `OpenInTool.source()` chỉ lùi từ tab `preview` chứ không lùi từ tab `output` (hành vi có chủ đích để user vẫn gửi được JSON kết quả sang Data Workbench).
