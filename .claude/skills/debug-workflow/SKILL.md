---
name: debug-workflow
description: Quy trình debug bug phức tạp — tái hiện, khoanh vùng layer, truy root cause trước khi fix, regression test, ghi bài học. Dùng khi user báo lỗi, dán stack trace, "debug", "tại sao lỗi", "điều tra bug", lệnh kẹt / status sai.
---

# Debug workflow

## Input cần có (thiếu thì hỏi)
Service `<repo>` · triệu chứng + khi nào xảy ra · log/stack trace · đã thử gì.

## Các bước (root cause trước, fix sau)
1. Đọc README của repo và tra memory theo service hoặc lỗi trong `ai-context/memory/` ở hub hoặc bản đã đồng bộ dưới `ai-context/shared/`.
2. Tái hiện lỗi ổn định.
3. Khoanh vùng layer: FE / API / service / DB / queue / hệ ngoài (`docs/architecture/`, `docs/diagrams/`).
4. Truy nguyên nhân gốc — không vá triệu chứng.
5. Đề xuất fix + regression test. DB chỉ được đọc; lệnh ghi → viết SQL cho user tự chạy.

## Output
Root cause · fix · cách verify. Ghi bài học dùng chung vào memory ở hub; nếu phiên chỉ có repo service hoặc chạy ở cloud, ghi bài học trong bàn giao và gắn nhãn `memory-candidate` cho issue/PR.
