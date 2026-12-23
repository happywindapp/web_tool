---
applies-to: all
date: 2026-12-23
service: workspace
tags: [fin-message-workbench, swift-mt, review, catalog, headless, i18n]
---
# Review Điện MT sau 7 phase: lỗi nằm ở trạng thái cũ và ở tham chiếu chưa đối chiếu kho thật

- **Triệu chứng:** 154 test node và mọi script headless đều pass, nhưng review vẫn tìm ra 10 lỗi:
  - Trần mềm của thư mục: bấm Huỷ thì đọc 0 file.
  - Quét lại xoá phần user đã sửa mà không có `↶`.
  - Tạo điện tiếp theo / Sửa gửi lại NAK ghi đè nháp không hỏi.
  - Đổi BIC ⚙ nhưng chế độ đang mở không vẽ lại.
  - Nút quick-fix cũ (do phân tích debounce) xoá nhầm `}` thật.
  - CSV đối soát khi che dữ liệu vẫn chứa lý do NAK 405.
  - ACK 177 dạng `YYMMDDHHMM` bị đọc thành `YYYYMMDD`.
  - `rule=` khớp chuỗi con, nên số điện lọc ra từ Thống kê lệch với số đếm.
  - `links` + sample 544/546 để RELA = SEME của 518.
- **Nguyên nhân:**
  - Test chỉ chạy đường "lần đầu". Các nhánh xảy ra khi đã có dữ liệu thì không được thử: draft có sẵn, text đã sửa, phân tích đang chờ debounce, BIC đổi khi đang ở mode khác.
  - Catalog `links`/sample được viết theo spec. Kho thật lại cho thấy `:20C::RELA` của MT544/546 = `:20C::TRRF` của MT518 (Bond 97/99, Carbon 135/137, không lần nào là SEME). `reply.map` thì đã đúng.
- **Cách làm đúng:**
  - Test lại mỗi fix trên bản build đã commit (`git show <sha>:tools/<tool>.html > file` bằng `cmd /c`, không qua pipe PowerShell vì làm hỏng UTF-8, rồi chạy với `HTML=`). Test phải FAIL trên bản cũ mới tính là bắt được lỗi.
  - Kiểm quick-fix cũ: chỉ đổi offset thôi thì chưa đủ, vì `FinQuickFix.edit` tự kiểm ký tự tại vị trí sửa. Phải dựng kịch bản trong đó ký tự hợp lệ của luật trôi vào đúng cột cũ, ví dụ gõ đè `}` thừa ⇒ `}` của block 2 dịch sang phải 1 cột.
  - Tham chiếu chéo giữa các loại điện (`links`, `reply.map`, sample) phải được thống kê trên kho thật trước khi tin spec. Script chỉ in số đếm, không in dữ liệu.
  - Dạng query tiện cho người (chuỗi con) khác dạng máy sinh (khớp đúng): drill-down dùng `rule==id`, và `FinQuery.mask` phải cho qua dạng `==`.
- **Còn mở:** EN vẫn lọt chữ Việt trong trích nguồn spec của luật lệch spec (`ref`/`spec`/`code` trong catalog, ví dụ "bảng 58"). Lỗi có từ `d502798`, làm `hl-header-syntax` FAIL.
