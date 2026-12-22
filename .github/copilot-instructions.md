# Copilot Instructions — web_tool

> Rule dự án nguồn nằm trong `AGENTS.md`. Block `gen:service-rules` dưới đây tự đồng bộ từ `AGENTS.md` để mọi bề mặt Copilot (PR Code Review, Inline Chat, CLI, Cloud Agent) luôn nhận đủ guardrails ngay lập tức. Xem `docs/agents/tool-compatibility.md`.

## Đặc thù Copilot

- Mở thêm `AGENTS.md`, `ai-context/project-context.md` và `docs/INDEX.md` ở Git root khi cần tra kiến trúc, domain hoặc memory.
- Tool build từ `src/<tool>/`: không sửa tay `tools/<tool>.html` (file sinh ra); kiến thức riêng từng tool ở `docs/tools/<tool>.md`, bảng tool ở `AGENTS.md`.
- Skills project nằm ở `.agents/skills/`. Nếu thấy cả hai bản, chỉ dùng `.agents/skills/`.
- Instruction theo đường dẫn (nếu cần): `.github/instructions/<topic>.instructions.md` với `applyTo`, chỉ cho quy ước riêng của 1 loại file.

<!-- BEGIN gen:service-rules -->
## Guardrails vận hành (BẮT BUỘC)

- **DB READ-ONLY:** chỉ `SELECT`/`SHOW`/`EXPLAIN`/metadata. Mọi INSERT/UPDATE/DELETE/DDL → viết SQL hoàn chỉnh, giải thích tác động, để user TỰ chạy. Mọi DB, mọi môi trường, kể cả khi user ra lệnh trực tiếp.
- **Git:** KHÔNG tự `git commit`/`git push`/`gh pr create`. Chuẩn bị (stage/message/PR body) xong → đưa lệnh cho user tự chạy. "review/check/verify/build" KHÔNG phải là cho phép commit.
- **Không nêu tên công ty:** tool, docs, `ai-context/`, memory, plan/report KHÔNG được ghi tên viết tắt 3 chữ cái của công ty (H-S-C, viết liền) — dùng "Công ty chứng khoán"; dữ liệu mẫu (BIC, tài khoản, mã CK) là dữ liệu giả hoàn toàn.
- **Secrets:** không đọc/commit `server-config.md`, `.env*`, `*.local`; chỉ dùng `server-config.example.md` làm mẫu.
- **File ops:** đọc/ghi/sửa file thường → làm trực tiếp. Hành động phá hủy/bất thường → xác nhận trước.
- **Markdown mới:** chỉ trong `plans/` (plan, report), `docs/` (tài liệu kỹ thuật), `Documents/` (tài liệu cho người đọc), `ai-context/memory/` (bài học), `.agents/skills/` (skill), trừ khi user yêu cầu rõ.

## Clean code (BẮT BUỘC)

- **YAGNI · KISS · DRY.** Diff hẹp, chỉ đụng dòng cần. Không drive-by reformat/cleanup.
- **Comment:** mặc định KHÔNG; khi cần chỉ 1 dòng giải thích WHY.
- File < ~200 dòng, tách theo concern. Kiểm module/skill có sẵn trước khi tạo mới; sửa file hiện hữu, không tạo `*-v2`/`*-enhanced`.
- **Naming:** file kebab-case mô tả rõ mục đích. Code theo ngôn ngữ: Go/Rust snake_case; C#/Java PascalCase; JS/TS/Python/shell kebab-case.

## Code Quality Gates (BẮT BUỘC mọi task code)

- Build + test pass chưa phải xong: **self-review toàn diff** theo skill `code-quality-gates` rồi mới báo; báo cáo ghi `Self-review: N điểm — đã sửa X, còn Y (lý do)`.
- Backend/API: phân trang ở DB · log lỗi gốc, trả lỗi đã che · không trả ORM entity · tên field = tên cột · `Validate()` ở request DTO + guard nil · tách DDL/backfill · index cho query mới.
- **Ngã rẽ thiết kế** (convention cũ vs chuẩn mới, diff nhỏ vs scale, breaking contract, nghiệp vụ chưa rõ) ⇒ HỎI user, đưa phương án Recommended + trade-off.

## Patterns bắt buộc (web_tool)

- 1 tool = 1 file `tools/<viec-lam-kebab-case>.html` tự chứa; file dài là ngoại lệ có chủ đích với luật < 200 dòng (ADR #1). Không thêm build step/framework/CDN/request mạng mới khi chưa hỏi user (ADR #2).
- Tool build từ `src/`: **chỉ sửa `src/<tool>/`**, không sửa tay `tools/<tool>.html`; sửa xong chạy build + `-Check` + test node.
- Thêm/đổi tool ⇒ cập nhật đủ 3 chỗ: card `index.html`, bảng Tools `README.md`, `docs/tools/<tool>.md`. Bài thi: card ở `study.html`, KHÔNG vào `index.html`.
- Mọi tool mới/sửa làm đủ checklist `docs/architecture/README.md` mục 3: song ngữ `VI | EN` qua module `I18n` + `T()` (ADR #8) · dropdown `Samples` (`class="demo-picker"`) + `?demo=<key>`, mẫu hợp lệ + mẫu lỗi, nội dung English · nút `🔗 Chia sẻ link` `#pako:` (dữ liệu chỉ ở hash, đọc thêm `?data=`, ADR #9) · hai tầng màu header teal `#164e63` + toolbar tint (ADR #10) · dùng tốt 4 dải Desktop/Mobile (ADR #12) · khối tác giả `<div class="author">` sau footer.
- Tự sửa = đoán: mọi sửa lỗi tự động đẩy vào `fixes` (`{line, col, msg}`), không sửa âm thầm.
- Ngân sách: file chính ≤ 9,9 MB raw, mỗi file phụ nạp lười ≤ 9,9 MB, tối đa 3 file phụ/tool (vendor + trang sandbox CSP không tính, ADR #24).
- Đo boot CPU 4× chỉ khi thay đổi đụng đường khởi động (trước `typeable`, file chính tăng lớn, CSS/font lúc mở) hoặc user yêu cầu; self-review 1 lần ở đợt cuối mỗi phase.

## Ngôn ngữ & phong cách

- Trả lời **tiếng Việt** có đủ dấu; giữ nguyên thuật ngữ tiếng Anh, tên file, identifier, log, error message, domain shorthand (ADR #N, phase/đợt 14a…, `?demo=`, Samples, hot exit…).
- **Song ngữ thuật ngữ then chốt:** `English term (thuật ngữ tiếng Việt)` khi nhắc lần đầu, vd `Idempotency (tính lũy đẳng)`. Không dịch mọi từ.
- Report: ngắn gọn, câu hỏi chưa giải quyết để cuối.
<!-- END gen:service-rules -->
