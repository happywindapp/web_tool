---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, sql, t-sql, postgresql, tokenizer, preview]
---
# Tách câu SQL không có dấu chấm phẩy: các bẫy làm mất câu DELETE

- **Bài toán:** kiểm tĩnh script SQL và dựng câu SELECT xem trước. T-SQL không bắt buộc `;`, nên ranh giới câu phải đoán theo từ khoá.
- **Tách thiếu (nguy hiểm hơn, vì im lặng):** `SET NOCOUNT ON`, `EXEC p @x OUTPUT`, `SET a = DEFAULT`, nhãn `fail:` đứng ngay trước một câu làm câu đó bị nuốt.
- **Tách thừa:** `ELSE` trong `CASE … END` ở ngoài ngoặc cắt câu và làm rơi WHERE.
- **Tên cột trùng từ khoá:** `limit`, `output`, `option` chỉ là mệnh đề khi từ trước và từ sau cùng hợp. `IS DISTINCT FROM` không phải FROM.
- **Bảng đích trong FROM:** PostgreSQL không bao giờ lấy bảng đích từ FROM. T-SQL có, nhưng `Orders` và `archive.Orders` thì không chắc ⇒ từ chối dựng, không đoán.
- **Bọc BEGIN TRAN … ROLLBACK:** script có `GO` cần `IF @@TRANCOUNT = 0 SET NOEXEC ON` sau mỗi batch; `END;` ở PostgreSQL là COMMIT; `EXEC('COMMIT')` cũng thoát ra ngoài.
- **Cách phòng:** có lưới an toàn. Từ khoá ghi không gắn được vào câu nào thì báo "không đọc được", không báo "không thấy gì".
