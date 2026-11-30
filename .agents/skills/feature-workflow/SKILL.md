---
name: feature-workflow
description: Quy trình implement feature mới trong workspace này — đọc context/spec, implement diff hẹp, test, self-review theo code-quality-gates, cập nhật docs. Dùng khi user yêu cầu "implement", "làm feature", "thêm chức năng", "build tính năng".
---

# Feature workflow

## 1. Context (trước khi code)
- Theo bootstrap trong `AGENTS.md`. Tại hub đọc `ai-context/project-context.md` và `docs/INDEX.md`. Tại repo service, mở phần context liên quan từ các link trong block `shared:hub`.
- Service liên quan `<repo>` → đọc `<repo>/readme.md` trước khi sửa file trong repo đó.
- Tra business rules, API contracts và ADR theo task. Khi checkout thiếu tài liệu cần để quyết định contract, ghi nguồn còn thiếu.
- Thiếu acceptance criteria, quy mô dữ liệu, hoặc có ngã rẽ thiết kế → hỏi user (skill `code-quality-gates` mục C).

## 2. Implement
- YAGNI · KISS · DRY; diff hẹp, chỉ đụng dòng cần.
- Đổi contract hoặc data model → cập nhật tài liệu nguồn ở hub cùng lượt nếu hub có trong workspace. Ghi phần cần cập nhật vào bàn giao nếu phiên chỉ có repo service.
- Test luồng chính + edge cases.

## 3. Trước khi báo "xong"
- Self-review toàn diff theo skill `code-quality-gates`; báo `Self-review: N điểm — đã sửa X, còn Y (lý do)`.
- Bài học dùng chung → `ai-context/memory/` ở hub; nếu không có hub trong phiên, ghi vào bàn giao và gắn nhãn `memory-candidate` cho issue/PR.
- KHÔNG tự `git commit`/`push` — đưa lệnh + message cho user.
