---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, xlsx, docx, ooxml, export, worker]
---
# Tự ghi .xlsx / .docx: các bẫy đã gặp

- **Thứ tự thẻ quan trọng hơn XML hợp lệ:** `DOMParser` và mammoth đọc được nhưng Word / Excel vẫn báo hỏng. Theo đúng thứ tự trong schema (vd `w:updateFields` đứng sau `w:defaultTabStop`), và mở thử bằng Office thật.
- **Số dài hiện sai dù giá trị đúng:** định dạng General đổi số từ 12 chữ số thành `1E+15`. Số dài hơn 10 ký tự cần định dạng `0` / `0.00…`.
- **Ký tự `_xHHHH_`:** Excel coi là mã escape, nên chuỗi gốc có dạng này phải escape dấu `_` đầu. Ký tự điều khiển không ghi thẳng vào XML 1.0 được.
- **Hai bảng Word liền nhau bị nhập làm một:** chèn đoạn trống ở giữa; ô bảng nào cũng phải kết thúc bằng một đoạn.
- **`1.000` không rõ nghĩa:** đọc theo cả cột, không theo locale của UI. Xem [[pasted-table-numbers-read-per-column-not-per-ui-locale]].
- **One Editor chung một scope:** hàm `xlsxWorkerHandlers` trùng tên với trình xem Office làm Worker báo "unknown call". Grep tên trước khi đặt.
- **Module dùng chung với FIX Parser:** khi file chung gọi thêm module mới (`FixQuery`), template của One Editor cũng phải `@include`; thiếu thì danh sách FIX trống mà build vẫn xanh.
- **"✔ Đã xuất" mà thiếu dữ liệu:** tab kết quả chỉ giữ phần đầu, trần của Worker, kết quả so bảng đã cũ, ảnh mà parser bỏ từ trước. Bộ ghi file không tự thấy được những thứ này: nơi cung cấp dữ liệu phải gửi kèm tổng số và danh sách đã bỏ.
- **Nút Dừng:** phải huỷ được cả lúc chuẩn bị dữ liệu (`Promise.race`), không chỉ lúc Worker chạy.
- **Giới hạn 63 cột của bảng Word:** Word cho máy tính mở được file 130 cột (thử 2026-12-25). Tin trên mạng nói khác thì thử trước khi sửa.
- **Kiểm bằng Office thật không cần giao diện:** PowerShell COM (`Excel.Application`, `Word.Application`, ẩn, chỉ đọc, `OpenAndRepair = $false`), xuất PDF để xem bố cục.
