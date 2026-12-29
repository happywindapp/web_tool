---
applies-to: all
date: 2026-12-29
service: workspace
tags: [data-workbench, log, performance, mobile, css]
---
# LogPayload 2 MB & tràn ngang mobile từ flex `nowrap`

- **Triệu chứng:** (1) Danh sách payload trong log trên mobile 390px làm trình duyệt nới `window.innerWidth` lên 497px dù `.log-prev` đã có `text-overflow: ellipsis`. (2) Quét log 2 MB nhiều `{` hoặc `<tag>` không đóng dễ chậm khi `closeAt` / `tag.exec` quét lại tới EOF nhiều lần.
- **Nguyên nhân:** (1) Cha `.subbars` / `.subbar` / `.log-list` / `.log-item` thiếu `min-width: 0; max-width: 100%`, nên `white-space: nowrap` đẩy rộng cả flex container. (2) Không có ngân sách tổng ký tự quét hỏng và không cache tên thẻ không có thẻ đóng `</tag>`.
- **Cách xử lý đúng:**
  - Đặt `min-width: 0; max-width: 100%` ở mọi tầng flex/grid bọc phần tử `text-overflow: ellipsis`, và `flex: none` cho nhãn ngắn đứng cạnh.
  - Với bộ quét log: dùng `MAX_FAIL_CHARS` (3 MB) + `noClose` Set kiểm `indexOf("</" + name, offset)` + `buildLineStarts` tìm nhị phân O(log L) thay vì quét từ 0 mỗi mục → log 2 MB mọi ca đều ~5–40 ms.
