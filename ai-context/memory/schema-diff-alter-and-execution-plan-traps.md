---
applies-to: all
date: 2026-12-25
service: workspace
tags: [one-editor, sql, ddl, schema-diff, execution-plan, showplan, explain]
---
# So schema, sinh `ALTER` và đọc execution plan: các bẫy đã gặp

One Editor phase 30. Lõi ở `src/one-editor/js/core/` (`sql-ddl-*`, `schema-*`), Diagram Editor dùng chung bộ đọc DDL: sửa ở đó thì build lại **cả hai** tool.

**Đọc DDL**
- `'ORD-'::text || f()` không phải chuỗi `'ORD-'`. Chỉ coi cast là hằng khi kiểu kết thúc đúng cuối biểu thức.
- `WHERE (a) AND (b)` của index: đọc tới hết, không dừng ở ngoặc đầu. `USING gin`, operator class, `NULLS LAST`, `CLUSTERED` đều đổi ý nghĩa index.
- `nextval('t_id_seq')` là số tự tăng, `nextval('shared_seq')` và `NEXT VALUE FOR` là `DEFAULT`.
- T-SQL `IDENTITY` luôn `NOT NULL`. Cột tính toán của T-SQL không có kiểu và `NULL` để so, của PostgreSQL thì có.
- `INFORMATION_SCHEMA` có thể thiếu công thức cột tính toán ⇒ không so, không sinh câu chạy được.

**Sinh `ALTER`**
- `ALTER COLUMN` của T-SQL phải ghi lại `NOT NULL` và `COLLATE`, không ghi thì mất.
- `rowversion` không đổi kiểu tại chỗ được, cũng không điền dữ liệu được. Cột khoá chính phải bỏ khoá trước rồi mới cho `NULL`.
- `numeric(10,0)` → `int` là thu hẹp: `int` chỉ tới 2.147.483.647.
- Tên có xuống dòng làm lọt câu ra ngoài comment ⇒ gộp dòng ở mọi chỗ ghi comment.
- Cách kiểm mạnh nhất không cần database: áp script lên DDL cũ bằng chính bộ đọc rồi so lại, chạy với vài trăm cặp schema ngẫu nhiên. Cách này **không** bắt được phần bộ đọc bỏ sót (cả hai phía cùng sót), phần đó cần ca viết tay.

**Execution plan**
- PostgreSQL: thời gian node = thời gian × `loops`, trừ node con. Worker song song chạy cùng lúc nên không nhân. CTE và InitPlan tính ở nơi đọc giá trị.
- SQL Server: row mode là thời gian cộng dồn, batch mode là thời gian riêng. Node không có bộ đếm thì lấy của node con, nếu không cha bị tính thừa.
- Plan dạng chữ bị cắt cụt vẫn đọc được như một cây hợp lệ. Kiểm số node con tối thiểu theo loại node (Join cần 2, Sort cần 1), không đủ thì từ chối.
- Che dữ liệu: ngoài tham số và chuỗi còn có tên server / database, chuỗi `"…"` của T-SQL, comment lồng nhau, dòng dữ liệu `COPY`. Link chia sẻ phải nhận ra plan ở mọi dạng `EXPLAIN` (JSON, XML, YAML, chữ), kể cả khi nằm giữa file.
