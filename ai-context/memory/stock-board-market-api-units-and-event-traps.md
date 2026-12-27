---
applies-to: all
date: 2026-12-27
service: workspace
tags: [vn-stock-price-board, vps, vndirect, api, headless]
---
# API công khai VPS / VNDirect: đơn vị, giá điều chỉnh, dòng lặp

- **Triệu chứng:** khối lượng lệch 10 lần, lãi/lỗ sai sau ngày chia cổ phiếu, cổ tức ghi hai lần, tab trống mà không báo lỗi.
- **Nguyên nhân:**
  - Khối lượng bảng giá VPS là lô 10 CP; `getlistpt` và nến VNDirect là CP. `getlistpt`: `price` và `value` là nghìn đồng, không có ngày phiên.
  - `adClose` và nến VNDirect đã điều chỉnh lùi theo quyền; giá người dùng nhập và giá VPS thì chưa.
  - `events`: `ADPAYDATE` lặp lại `DIVIDEND`, một cổ tức có thể mang 2 id, `ratio` là % đã làm tròn 2 số lẻ, giá quyền mua nằm ở `note`, sự kiện bị huỷ biến mất.
  - Danh bạ `getlistallstock` của VPS không còn hợp đồng tương lai, nhưng hỏi đúng mã (`41I1…`) vẫn có giá.
  - VPS xoá số phiên cũ trước giờ mở cửa ⇒ giá bằng 0, không phải thay đổi 0%.
- **Cách xử lý đúng:** ghi đơn vị cạnh hàm đọc API; so giá mua cũ bằng giá chưa điều chỉnh; bỏ `ADPAYDATE`, chống trùng theo id lẫn nội dung; phân biệt "tải lỗi" với "không có dữ liệu"; kiểm trước 9:00 và trong phiên, không chỉ sau phiên. Chi tiết: `docs/tools/vn-stock-price-board.md`.
- **Headless:** VNDirect trả 403 cho User-Agent `HeadlessChrome`; mở quá nhiều trang cùng lúc thì VNDirect bỏ bớt phản hồi ⇒ tối đa 3 tiến trình.
