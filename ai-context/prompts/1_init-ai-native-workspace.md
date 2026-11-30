# Prompt: Init AI-Native Workspace

> Copy → chạy ở thư mục gốc workspace. Dùng để dựng khung chuẩn "AI-Native Workspace" cho hệ Microservices.

Hãy khởi tạo và tái cấu trúc thư mục dự án hiện tại theo chuẩn **AI-Native Workspace** cho hệ thống Microservices.

## QUY TẮC AN TOÀN
1. TUYỆT ĐỐI KHÔNG thay đổi / di chuyển / xóa bất kỳ thư mục mã nguồn / git repo nào hiện có (`repo_1`, `repo_2`, `src`...).
2. Tạo thêm thư mục/file còn thiếu. Với file hiện hữu, chỉ bổ sung các rule còn thiếu vào `permissions.deny` của `.claude/settings.json` như hướng dẫn bên dưới.
3. Nếu là AI có quyền thực thi file system → tạo trực tiếp.

## CẤU TRÚC MỤC TIÊU

```text
├── AGENTS.md                         # [AUTO-LOAD] RULE DÙNG CHUNG mọi AI (nguồn duy nhất) — Codex/Antigravity/Copilot native
├── CLAUDE.md                         # [AUTO-LOAD] Claude — dòng `@AGENTS.md` + phần đặc thù Claude
├── .github/copilot-instructions.md   # [AUTO-LOAD] Copilot — đặc thù Copilot + block `gen:service-rules`
├── .vscode/settings.json             # Tuỳ chọn cho VS Code Local harness
├── .gitattributes                    # Chuẩn hoá LF cho Markdown/JSON/YAML, CRLF cho `.ps1`
├── .agents/skills/                   # SKILLS DÙNG CHUNG mọi AI (chuẩn mở SKILL.md, có commit)
├── .claude/skills/                   # Bản sinh từ `.agents/skills/` cho Claude Code (có commit)
├── .claude/settings.json             # Quyền thực thi của Claude Code (ADR 0005)
├── template.config.json              # Nguồn khai báo duy nhất (services / scalars / datastores / messaging)
├── server-config.example.md          # Mẫu biến môi trường theo tier (copy thành `server-config.md` gitignored)
├── ai-context/
│   ├── project-context.md            # Mục tiêu cốt lõi + kiến trúc high-level (đọc đầu tiên)
│   ├── working/
│   │   ├── sprint-current.md         # Bối cảnh & mục tiêu sprint hiện tại
│   │   └── issues-open.md            # Link/query tới issue tracker ngoài
│   ├── memory/                       # Bài học dùng chung mọi AI (frontmatter applies-to/date/service/tags)
│   └── prompts/                      # 4 prompt vận hành template (init/autofill/system-docs/sync-docs)
├── docs/                             # SINGLE SOURCE OF TRUTH (AI + người dùng)
│   ├── INDEX.md · glossary.md · services-registry.md
│   ├── agents/                       # Quy ước đa agent: tool-compatibility, service-context, domain, issue-tracker, triage-labels
│   └── business/ architecture/ data-models/ api-contracts/
│       security/ deployment/ diagrams/ decisions/
├── Documents/                        # Tài liệu trực quan/minh hoạ dành riêng cho người đọc
├── plans/reports/                    # Kế hoạch triển khai & báo cáo nội bộ
├── repo_1/ repo_2/ repo_3/           # Git repo service (KHÔNG đụng tới)
│   └── readme.md                     #   mỗi repo: kiến thức TOÀN BỘ repo source (đọc trước khi code)
├── scripts/                          # Script vận hành: apply-template, validate-template, sync-claude-skills (.ps1/.py), sync-service-context
└── note.md                           # Ghi chú nháp cá nhân
```

## Yêu cầu
- Lấy `.claude/settings.json` từ template. Nếu hub đã có cấu hình, giữ các tuỳ chọn của dự án và bổ sung các rule còn thiếu trong `permissions.deny`. Chạy `scripts/validate-template.ps1` để kiểm cấu hình.
- Tạo từng thư mục/file còn thiếu; file scaffold ghi chú ngắn mục đích (placeholder `{{...}}` cho phần chưa biết).
- **Rule dùng chung** chỉ viết trong `AGENTS.md` (giữ dưới 24 KB); `CLAUDE.md` có dòng `@AGENTS.md` (Antigravity, Codex, Copilot đọc `AGENTS.md` native), `.github/copilot-instructions.md` đồng bộ block `gen:service-rules`.
- **Skills dùng chung:** dùng `.agents/skills/` làm nguồn, chạy `pwsh scripts/sync-claude-skills.ps1` (hoặc `python3 scripts/sync-claude-skills.py`) và đưa bản sinh `.claude/skills/` vào Git.
- Báo cáo: đã tạo gì, giữ nguyên gì. Không tự xóa file cũ.
