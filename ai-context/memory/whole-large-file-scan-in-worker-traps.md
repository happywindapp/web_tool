---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, log, worker, blob, headless]
---
# Quét cả file lớn trong Worker: xin từng bước, và các bẫy ở ranh giới lát

- **Bài toán:** lọc / cắt log hàng GB trong browser, có tiến độ, dừng được, ghi dần ra đĩa, và file có thể đang được ghi thêm.
- **Cách làm chạy tốt:** trang **xin** Worker từng bước ~150 ms thay vì để Worker tự chạy rồi bắn tiến độ. Dừng, ghi dần (không dồn RAM) và đọc tiếp chung một vòng lặp; bước nào không trả lời thì bỏ Worker.
- **Bẫy:**
  - Chuỗi con ngắn cắt ra từ khối 4 MB giữ cả khối đó trong RAM: phải tạo bản sao phẳng `(" " + s).slice(1)` cho dòng giữ lại.
  - Nhận dạng bảng mã trên phần đầu file phải cắt ở dấu xuống dòng, không thì ký tự UTF-8 bị cắt đôi làm nhận sai.
  - File bị ghi sau khi lấy `File` ⇒ `NotReadableError`. Chỉ đọc tiếp khi `getFile()` mới còn đúng phần đầu và phần vừa đọc.
  - Thay nội dung một tab chỉ đọc bằng transaction vẫn bật cờ "đã sửa" ⇒ đóng tab để lại ghi chú rác.
  - `n & ~1` đổi sang int32: offset ≥ 2 GB thành số âm và `Blob.slice` đếm từ cuối file. Dùng `n - n % 2`; test bằng file ảo có `size` + `slice`, không cần file thật.
  - Tìm nhị phân theo giờ: lát không có dòng nào mang giờ là **thân của sự kiện phía trên**, không được lấy làm mốc cuối.
  - Tab dẫn xuất từ ghi chú có mật khẩu phải mang dấu riêng, vì luật đi theo tab nguồn mất tác dụng khi nguồn đóng.
- **Headless:** muốn file đổi đúng giữa lượt quét thì mở `createWritable({ keepExistingData: true })` và ghi **trước**, chỉ `close()` trong lúc quét; tạo writable lúc quét thì bản sao vài chục MB xong sau khi quét xong, test đạt mà không kiểm gì.
