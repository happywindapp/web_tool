# 0004 — Memory dùng chung trong `ai-context/memory/`, trạng thái task ở tracker

- **Status:** accepted (template 1.1.0; 1.2.0 thêm frontmatter `service`/`tags`)

## Context

Mỗi tool có bộ nhớ riêng (thư mục memory của Claude, memory của Codex, Copilot, Antigravity) mà tool khác không đọc được. Log tiến độ ghi vào file chung gây merge conflict khi nhiều agent chạy song song.

## Decision

- Bài học dùng chung: 1 file/bài học trong `ai-context/memory/`, frontmatter `applies-to`, `date`, `service`, `tags`, có mục lục; validator kiểm format.
- Trạng thái task và bàn giao: issue/PR trên tracker ngoài. `issues-open.md` chỉ chứa link; `sprint-current.md` chỉ giữ bối cảnh sprint.
- Bài học phát hiện ở repo service hoặc cloud: gắn nhãn `memory-candidate` cho issue/PR để đưa về hub.
- Memory riêng của từng tool chỉ dùng cho tuỳ chọn cá nhân.

## Consequences

- Tool nào cũng tra được bài học bằng tìm kiếm file; repo service nhận bài học theo `service` qua `sync-service-context.ps1`.
- Chuyển việc giữa các tool không cần chung bộ nhớ: context nằm ở repo và issue/PR.
