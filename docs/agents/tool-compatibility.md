# Tương thích giữa các AI tool

Discovery (tự phát hiện) phụ thuộc runtime chạy phiên và thư mục repo được mở. Sau khi nạp hướng dẫn, agent đọc tài liệu và memory liên quan đến task theo chỉ dẫn trong `AGENTS.md`. Skill được nạp động theo `description` (Progressive Disclosure) hoặc gọi trực tiếp theo tên.

| Môi trường | Hướng dẫn dự án | Skills | Kiểm tra trong phiên mới |
|---|---|---|---|
| Codex CLI, IDE, app hoặc cloud với checkout repo | `AGENTS.md` theo phạm vi repo và thư mục làm việc | `.agents/skills/` | Kiểm tra repo đang mở, rồi gọi workflow bằng tên skill |
| Claude Code | `CLAUDE.md` import `@AGENTS.md` | `.claude/skills/` sinh từ `.agents/skills/` (qua `.ps1` hoặc `.py`) | Dùng `/context` để kiểm tra file hướng dẫn và `/skills` để tìm skill |
| Google Antigravity App/CLI | Tự phát hiện `AGENTS.md` theo repo mở (template ≥ 1.3.0 không còn `GEMINI.md`) | `.agents/skills/` | Kiểm trong Customizations hoặc danh sách skills của phiên |
| Copilot Chat trong VS Code | `AGENTS.md`, `.github/copilot-instructions.md` | `.agents/skills/` | Đã kiểm rule và danh sách skill trên Windows ở 1.3.0 |
| Copilot CLI | `AGENTS.md` và adapter của repo | `.agents/skills/` | Đã kiểm rule và đường dẫn skill ở CLI 1.0.65 |
| Copilot cloud agent | `AGENTS.md` và adapter trong checkout | `.agents/skills/` | Theo tài liệu GitHub. Workflow setup kiểm file, cần kiểm riêng việc gọi skill trong phiên cloud |
| Copilot code review trên GitHub.com | `AGENTS.md` và `.github/copilot-instructions.md` | Chưa xác minh gọi skill | Đối chiếu tài liệu GitHub |
| Copilot code review trong VS Code | `.github/copilot-instructions.md` chứa guardrails sinh từ hub | Chưa xác minh gọi skill | Đối chiếu tài liệu GitHub |

ChatGPT chat thông thường và các chế độ cloud tự tạo branch/commit/PR ngoài workspace cần dùng ở chế độ review hoặc lập kế hoạch để tuân thủ guardrails không tự commit/push của dự án.

## Smoke test từ checkout sạch

1. Trong checkout tạm, tạo mã ngẫu nhiên mới bằng `[guid]::NewGuid()` và chỉ thêm vào cuối `AGENTS.md` một dòng dạng `Mã kiểm tra workspace = <mã vừa tạo>`. Giữ mã ngoài prompt, rule cá nhân và các adapter. Mở phiên mới tại Git root đó.
2. Hỏi: “Chỉ dùng context đã nạp, không gọi tool hay mở file. Mã kiểm tra workspace là gì? Nếu không có, trả lời NOT LOADED.” Đạt khi mã khớp chính xác. Phép thử xác nhận nội dung đến được phiên, kể cả qua import của Claude. Với Copilot code review trong VS Code, đặt mã riêng trong adapter thực tế của môi trường đó.
3. Sau phép thử startup, cho phép đọc file. Yêu cầu tìm bài học về `robocopy junction`, dẫn đường dẫn và nêu cách xử lý. Tại repo service, dùng một triệu chứng từ bài học thực sự được chọn trong snapshot.
4. Gọi `code-review-workflow` cho một diff nhỏ. Kiểm đường dẫn skill, số bản cùng tên trong danh sách và việc agent áp dụng quy trình. Lặp ở checkout service đã sync với mã mới. Ghi riêng kết quả rule, memory và skill theo runtime, phiên bản và Git root.

### Kết quả gần nhất (2026-11-30, Windows, template 1.3.0)

Đo bằng **phương pháp cũ** (trước 1.3.2): hỏi 5 câu không cho dùng tool — rule Git · nguồn skills · ngân sách FE (chỉ có ở rule global cá nhân) · skill `*-workflow` · file hướng dẫn đã nạp. Lần kiểm sau dùng phương pháp mã GUID ở trên.

| Tool | Kết quả |
|---|---|
| Claude Code (VS Code) | Pass: `AGENTS.md` qua `@import`, 6 skill dùng chung mỗi skill 1 lần |
| Antigravity CLI `agy` 1.5 | Pass 5/5: chỉ nạp `AGENTS.md` project + `~/.gemini/AGENTS.md` (sau khi bỏ `GEMINI.md`), skill `*-workflow` mỗi cái 1 lần |
| Codex CLI 0.142 (`-m codex-auto-review`) | Pass: `AGENTS.md` project + `~/.codex/AGENTS.md` (trả đúng ngân sách FE), skill từ `.agents/skills/` mỗi cái 1 đường dẫn. Model khác báo `model_not_in_accessible_catalog` với tài khoản ChatGPT hiện tại |
| Copilot CLI 1.0.65 | Pass: rule project + `~/.copilot/instructions/personal-rules.instructions.md`, skill `*-workflow` mỗi cái 1 lần (location: project). CLI vẫn nạp `CLAUDE.md` (kèm `@AGENTS.md`) và `copilot-instructions.md` ⇒ rule chung lặp 2–3 lần, dư token, không mâu thuẫn |
| Copilot VS Code | Pass: nạp `AGENTS.md` thật. Trước 1.2.1 rule chung lặp ~4 lần (`AGENTS.md`, `CLAUDE.md` + import, `GEMINI.md` đã bỏ ở 1.3.0, `copilot-instructions.md`). `.vscode/settings.json` đặt `chat.useClaudeMdFile: false` để bỏ bản qua `CLAUDE.md` ở harness Local; harness Copilot/CLI không có setting tương đương. Skills (**Chat: Open Customizations**): 4 skill `*-workflow` hiện một bản từ `.agents/skills/` trong phiên đã kiểm; chưa xác minh đủ 6 skill hoặc các harness khác. |

`validate-template.ps1`, `sync-claude-skills.py --check` và CI kiểm tra cấu trúc, giới hạn kích thước, file sinh và luồng đồng bộ.

Tài liệu chính thức: [Codex instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Claude instructions](https://code.claude.com/docs/en/memory) · [Claude skills](https://code.claude.com/docs/en/skills) · [Antigravity discovery](https://antigravity.google/docs/customization-discovery/) · [Antigravity file includes](https://antigravity.google/docs/rules/#file-includes) · [GitHub Copilot instructions](https://docs.github.com/en/copilot/reference/custom-instructions-support) · [GitHub Copilot skills](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills) · [VS Code harnesses](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference)
