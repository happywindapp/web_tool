---
name: code-quality-gates
description: Checklist bắt buộc trước khi báo "xong" một task code và khi review PR — self-review diff, checklist backend/API (phân trang DB, che lỗi, không trả entity, naming theo cột, Validate() + guard nil, tách DDL/backfill, index), ngã rẽ thiết kế phải hỏi user. Dùng khi vừa viết/sửa code backend/API, trước khi bàn giao, khi review PR, khi thiết kế API/migration.
---

# Code Quality Gates

> Nguồn gốc: review một PR backend ra 11 comment đều là lỗi lẽ ra tự bắt được — lộ lỗi DB ra client, trả entity,
> lọc/phân trang in-memory không scale, dereference con trỏ không kiểm nil, chuỗi toàn khoảng trắng vẫn lưu,
> tên tham số lệch cột, migration gộp DDL + backfill, thiếu index.
> Nguyên nhân: bỏ self-review; chép pattern cũ kể cả pattern có vấn đề; tự chọn ở ngã rẽ thiết kế; đẩy từ vựng UI xuống API/DB.

## A. Self-review trước khi báo "xong"
- Build + test pass chưa phải xong. Review toàn bộ diff theo checklist B (tool có reviewer agent thì chạy), sửa rồi mới báo.
- Báo cáo cuối ghi: `Self-review: N điểm — đã sửa X, còn Y (lý do)`. Không bỏ qua vì task "nhỏ".

## B. Checklist backend / API
1. Hỏi quy mô dữ liệu, ai gọi API, chuẩn API trước khi thiết kế; danh sách không giới hạn ⇒ filter + phân trang ở DB.
2. Usecase/service log lỗi gốc (kèm id), trả lỗi đã che; không đẩy lỗi bind/validator/DB ra client; không `fmt.Errorf("%w")` vào message trả client.
3. Không trả ORM entity (`id`, `created_at`, `deleted_at`...); map DTO ở lớp handler (`ToResponse`); domain không mang tag `json` chỉ để phục vụ API; list rỗng ⇒ `[]`.
4. Tên tham số/field = tên cột/field domain; ghi/đọc cùng tên; cùng field cùng ngữ nghĩa (`null` vs `""`) ở mọi API; từ vựng UI dừng ở FE/BFF.
5. Request DTO có `Validate()`: trim + kiểm định dạng/ràng buộc chỉ cần request; handler gọi ngay sau bind. Usecase giữ luật cần dữ liệu/trạng thái + guard `nil` con trỏ. Trim rồi mới kiểm rỗng. Handler trả lỗi theo cách chung của project: lỗi `Validate()` (message tự viết) ⇒ trả được; lỗi bind ⇒ message chung `"invalid request data"`; lỗi usecase ⇒ message cố định, chi tiết chỉ log.
6. Migration: tách DDL khỏi backfill (backfill idempotent); query path mới có index; tránh `IN` hàng chục nghìn id (dùng JOIN/CTE).
7. Code cũ là tham khảo, không phải chuẩn — thấy pattern có vấn đề (lộ lỗi, trả entity, `POST /update`, tên lệch cột) thì hỏi, không nhân bản.
8. Đổi route/param/field liên service ⇒ liệt kê bên bị ảnh hưởng + cặp/thứ tự deploy trong PR description.

## C. Ngã rẽ thiết kế ⇒ hỏi user, đưa phương án Recommended + trade-off
Convention cũ vs chuẩn mới · diff nhỏ/tái dùng vs scale · quy mô chưa rõ · breaking giữa service · nghiệp vụ chưa rõ (field, default, quyền).
Không hỏi điều đã có trong code/docs/memory hoặc có default hiển nhiên — ghi lựa chọn vào báo cáo.

## D. Review PR (của mình hoặc người khác)
1. Lấy đúng phiên bản PR (head commit, threads); review diff từ merge-base + file untracked liên quan; không in token.
2. Vệ sinh commit: nội dung khớp message; không lọt env/config chứa secret/giá trị local; file mới (migration, test) đã add; số migration không trùng/nhảy. Lọt secret ⇒ blocker đầu tiên.
3. Áp checklist B; đổi status code/dạng response ⇒ kiểm bên gọi (BE/FE) còn đọc đúng.
4. Tách lỗi PR tạo ra vs pattern có sẵn (pre-existing ⇒ tech-debt, không bắt sửa trong PR, trừ khi PR nhân bản nó).
5. Verify từng finding trên code (kể cả của agent): `file:line` + kịch bản lỗi cụ thể; không chắc ⇒ ghi "cần verify".
6. YAGNI: không đề xuất kiểm tra phòng thủ cho đường không có caller thực / hậu quả vô hại.
7. Báo cáo: blocker → bảng theo mức độ → "đã ổn" → câu hỏi cần chốt. Review ≠ sửa: chỉ sửa sau khi user chốt; không commit/push.
