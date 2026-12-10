# Sprint hiện tại

> Chỉ giữ mục tiêu + bối cảnh cấp sprint (luật `AGENTS.md`). Trạng thái từng task: issue/PR, `docs/tools/<tool>.md`, plan trong `plans/`, `git log`.
> Bản log chi tiết cũ (2026-10-27 → 2026-11-27) xem `git log -p -- ai-context/working/sprint-current.md`.

- **Cập nhật:** 2026-12-08
- **Trọng tâm hiện tại:** ngân hàng đề study + Máy tính bài tập CK theo từng môn.

## Bối cảnh

- **Study** (`study.html` + `study/<MA_DE>.html`, 11 đề): đang mở rộng ngân hàng đề từ bộ tài liệu ở `D:\Document\Chung chi Chung Khoan\<môn>\` (ngoài repo). Quy trình: `docs/study/README.md` + `ai-context/prompts/5_*` (đề mới) / `6_*` (cập nhật). Mỗi đề mới/cập nhật ⇒ bổ sung dạng bài vào Máy tính bài tập CK (`Calc.SUBJECTS` + `src`).
- **Máy tính bài tập CK** (`src/securities-exam-calculator/`): filter môn ở header; dạng bài mới thêm theo đề.
- **One Editor** (`src/one-editor/`): phase 0–17 xong (trừ 4–5); sau đó thêm tab ảnh + OCR, đổi tên trong Explorer, thanh định dạng, sửa View 2 ⇄ View 1. Plan: `plans/261118-0209-one-editor/plan.md`.
- **Repo:** 2026-12-08 đã xoá `Documents/<môn>/` khỏi lịch sử Git (git-filter-repo, `ai-context/memory/git-filter-repo-purge-large-files-from-history.md`) — sau khi force-push, clone/worktree cũ của mọi AI tool phải clone lại, không merge lịch sử cũ vào.

## Hoãn / chưa chốt

- One Editor phase 4–5: mở/lưu Google Drive + OneDrive (ADR #19) — chờ user đăng ký Google Cloud + Entra.
- Data Workbench đợt 2: Encode/Base64/JWT/hash · Format SQL · sinh struct từ JSON · JSONPath/XPath — `plans/reports/research-261028-0849-*`.
- Issue mở: GitHub Issues `happywindapp/web_tool` (#1 CSV số kiểu VN, #2 hiệu năng `lineCol` + thuộc tính HTML trùng hoa/thường).
