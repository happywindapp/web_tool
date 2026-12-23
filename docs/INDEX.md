# Docs Index — Single Source of Truth

> Mục lục điều hướng toàn bộ tài liệu. AI và người dùng dùng chung.

## Bắt đầu từ đâu

- [Project Context](../ai-context/project-context.md) — mục tiêu + kiến trúc high-level (đọc đầu tiên)
- [Tools](tools/README.md) — mỗi tool 1 file doc (luật, contract, data model, module, giới hạn); mới nhất: [Điện MT (.fin)](tools/fin-message-workbench.md) (ADR #34)
  - Spec đang triển khai (Phase 01): [Máy tính chứng khoán chuyên nghiệp](tools/vn-securities-calculator.md) — luật nghiệp vụ có trích nguồn (TPCP/TPDN/TPRL, cổ phiếu, phái sinh/CW, quỹ/ETF/repo, lịch nghỉ sàn 2025–2027) & bộ ca đối chiếu độc lập
- [Study](study/README.md) — bài thi trắc nghiệm ôn tập (`study.html` + `study/*.html`): playbook dựng đề mới từ tài liệu, schema ngân hàng đề, UI đã chốt, kiểm thử
- [Glossary](glossary.md) — thuật ngữ domain, viết tắt, tên riêng
- [Dev toolchain](deployment/dev-toolchain-build-tool-from-url-or-document.md) — build tool mới từ URL/tài liệu (REA, Chrome CDP, office-extract)

## Danh mục tài liệu

| Khu vực | Mô tả | Link |
|---------|-------|------|
| Tools | Kiến thức riêng từng tool (`tools/<x>.html` ↔ `docs/tools/<x>.md`) | [tools/](tools/) |
| Study | Bài thi ôn tập (`study/<MA_DE>.html` ↔ `docs/study/<ma-de>.md`), card ở `study.html` | [study/](study/) |
| Business | Business rules, luồng xử lý, edge cases | [business/](business/) |
| Architecture | System design, C4, giao tiếp giữa services | [architecture/](architecture/) |
| Data Models | ERD, schema, migration, naming | [data-models/](data-models/) |
| API Contracts | OpenAPI/Swagger, interface giữa services | [api-contracts/](api-contracts/) |
| Security | Auth flows, permission matrix, patterns bắt buộc | [security/](security/) |
| Deployment | Deploy guide, CI/CD, env vars, runbooks | [deployment/](deployment/) |
| Diagrams | Sequence / flow / infra (mermaid + ảnh export) | [diagrams/](diagrams/) |
| Decisions | ADR — quyết định kiến trúc đã chốt + lý do (#1–#34; #31 thư viện dữ liệu sql.js / SheetJS mini / mammoth + Blob Worker phase 14, #32 formatter WASM + thư viện nhỏ phase 15 One Editor, #33 tách dữ liệu study, #34 tool Điện MT (.fin)) | [decisions/](decisions/) |
| Decisions (template) | File `0001–0005`: cấu trúc AI workspace (hub, `AGENTS.md`, skills, memory, guardrail cứng) | [decisions/README.md](decisions/README.md) |
| Agents | Quy ước cho AI agent: [tương thích AI tools](agents/tool-compatibility.md) (discovery + smoke test), [context cho repo service](agents/service-context.md), [issue tracker](agents/issue-tracker.md), [nhãn triage](agents/triage-labels.md), [domain docs](agents/domain.md) | [agents/](agents/) |

## Quy ước

- Tài liệu sống ở đây; KHÔNG nhân bản trong từng repo.
- Khi đổi contract / data model / pattern → cập nhật ngay file tương ứng.
