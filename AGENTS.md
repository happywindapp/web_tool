# AGENTS.md — web_tool (`c:/_web_tool`)

> **NGUỒN RULE DUY NHẤT cho mọi AI tool.** Rule dùng chung CHỈ sửa ở file này.
> Xem ma trận discovery theo từng môi trường trong `docs/agents/tool-compatibility.md`.

## Workspace là gì

`c:/_web_tool` **chính là git repo** `happywindapp/web_tool` (GitHub, nhánh `main`) — khác các hub khác, không có repo con: scaffold AI (`AGENTS.md`, `ai-context/`, `docs/`, `.agents/skills/`) commit chung repo với tool.
Bộ công cụ web tiện ích: mỗi tool là **1 file HTML tự chứa** trong `tools/`, chạy 100% client-side, không gọi mạng (ngoại lệ đã chốt: draw.io #11, giá VPS #13, Crypto #16, GoatCounter #17, thời tiết Open-Meteo #18, opt-in của One Editor #22 #23 #26 #38).

| Tool | File sinh ra | Nguồn · build |
|------|--------------|---------------|
| Trang chủ (tìm theo tính năng, dán/thả mở đúng tool, dải Hôm nay, sao lưu tất cả, ADR #42) | `index.html` | `src/home-page/` · `-Tool home-page` |
| Data Workbench (format/tự sửa JSON·XML·HTML, chuyển đổi, CSV, so sánh) | `tools/data-workbench.html` | `src/data-workbench/` · `pwsh scripts/build-data-workbench-single-file.ps1` (ADR #7) |
| FIX Parser (FIX 4.4 + Server Sàn) | `tools/fix-message-parser.html` | `src/fix-message-parser/` |
| Điện MT (.fin) (SWIFT MT của VSD: tab Bond · Carbon · CCP, đọc + tạo điện, ADR #34) | `tools/fin-message-workbench.html` | `src/fin-message-workbench/` (catalog `js/catalog/*-data.js`); kho điện thật: `node scripts/fin-corpus-smoke-check.js <thư mục>` (chỉ đọc, chỉ thống kê) |
| Diagram Editor (Mermaid · PlantUML · draw.io · DBML · D2 · Structurizr) | `tools/diagram-editor.html` | `src/diagram-editor/`; vendor `scripts/vendor-diagram-renderers.ps1` (ADR #11) |
| Bảng giá chứng khoán (API công khai VPS) | `tools/vn-stock-price-board.html` | `src/vn-stock-price-board/` |
| Bảng giá Crypto & On-chain | `tools/crypto-market-board.html` | `src/crypto-market-board/` (ADR #16) |
| Lịch vạn niên | `tools/vietnamese-lunar-calendar.html` | `src/vietnamese-lunar-calendar/` |
| Bài tập chứng khoán (khớp lệnh ATO/ATC, ký quỹ, trái phiếu, định giá — lời giải từng bước) | `tools/securities-exam-calculator.html` | `src/securities-exam-calculator/` |
| Máy tính chứng khoán chuyên nghiệp (Trái phiếu · Cổ phiếu · Phái sinh & CW · Quỹ/ETF/Repo theo ngày thật & lịch nghỉ sàn, ADR #35) | `tools/vn-securities-calculator.html` | `src/vn-securities-calculator/` (dùng chung `trading-days-vn.js` ở `vietnamese-lunar-calendar` và `core/` + `model/` ở `securities-exam-calculator`) |
| One Editor (soạn code/text, Explorer, preview, bộ công cụ PDF, ADR #19–#32, #36) | `tools/one-editor.html` + `tools/one-editor-preview-sandbox.html` (CSP riêng có `'unsafe-eval'`) + bundle nạp lười `tools/one-editor-extras.js` | `src/one-editor/` (cả `*.template.js`); vendor `scripts/vendor-one-editor-*.ps1` |

- Build chung: `pwsh scripts/build-single-file-tool.ps1 -Tool <tool>` (+ `-Check` báo STALE; bỏ `-Tool` = mọi tool). Test: `node --test src/<tool>/tests/*.test.js` (One Editor truyền danh sách file). Mở `tools/<tool>.html?demo=<key>` để thử nhanh.
- Bài thi ôn tập: `study.html` + `study/<MA_DE>.html` + `study/<MA_DE>-flowchart.html` (nạp data từ `study/data/<MA_DE>-bank.js` / `-diagram.js` và JS dùng chung `study/lib/study-exam-*.js`, `study-progress-store.js`, ADR #33 #41; sửa bank ⇒ chạy `node scripts/build-study-question-index.js`) — tài liệu nguồn ở `D:\Document\Chung chi Chung Khoan\<môn>\` (ngoài repo, không có trong git, là bản duy nhất — không xoá/sửa; docs cũ ghi `Documents/<môn>/` = thư mục này) — playbook `docs/study/README.md`, kiểm `node scripts/validate-study-quiz-bank.js study/<MA_DE>.html` và `node --test scripts/tests/study-progress-store.test.js`. Trò chơi ôn tập `study/game.html` + `study/game/*.js` (12 game, nạp data đề theo `?exam=<MA_DE>`; test `node --test scripts/tests/*.test.js`); sửa spec calculator ⇒ chạy lại `node scripts/build-study-calculator-engine.js` (`--check`) cho game #10 và `node scripts/build-home-feature-catalog.js` (`--check`, cũng chạy khi sửa `task-guide-data.js` của One Editor) cho ô tìm ở trang chủ. Trang đề nhận theo mã viết hoa `study/[A-Z0-9-]+.html` — trang phụ trong `study/` đặt tên chữ thường. Đề mới ⇒ thêm môn vào filter môn học của Bài tập CK (`Calc.SUBJECTS`, spec `src` = `<MA_DE>`, xem `docs/tools/securities-exam-calculator.md`).
- Stack: HTML5 + CSS + vanilla JS (ES2020), module IIFE (`const X = (() => {...})()`); không framework, không CDN. Thư viện lớn ở `tools/vendor/`.
- ADR: `#N` = dòng trong bảng `docs/decisions/README.md` (#1–#50); file `docs/decisions/0001–0005` là ADR cấu trúc AI workspace của template.
- Issue tracker: GitHub Issues `happywindapp/web_tool` (qua `gh`), xem `docs/agents/issue-tracker.md`.

## Context protocol (BẮT BUỘC trước khi viết/sửa code)

1. `ai-context/project-context.md` — mục tiêu + kiến trúc + downstream targets (đọc đầu tiên).
2. `docs/INDEX.md` → tài liệu liên quan trong `docs/` (**single source of truth**); thuật ngữ: `docs/glossary.md`.
3. Issue/PR đang xử lý là nguồn trạng thái task. Xem `ai-context/working/issues-open.md` để tìm tracker và `ai-context/working/sprint-current.md` khi cần bối cảnh sprint.
4. Tra `ai-context/memory/` theo service, chủ đề hoặc error string. Xem `ai-context/memory/README.md` để biết cách tra và ghi.
5. Trước khi sửa file trong 1 repo → đọc `<repo>/readme.md` (kiến thức toàn bộ repo).

- Code mâu thuẫn `docs/` → **tin `docs/`**, báo user chỗ lệch.
- Làm trên downstream target → dùng path của project đó (git root), không phải `c:/_web_tool`.
- Khi mở thẳng repo service, dùng bootstrap của repo đó. Cách phân phối xem `docs/agents/service-context.md`.

<!-- BEGIN shared:service-rules -->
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
- Thêm/đổi tool ⇒ cập nhật đủ: card + mục tìm kiếm + khoá lưu trữ ở `src/home-page/` (cách làm: `docs/tools/home-page.md`), bảng Tools `README.md`, `docs/tools/<tool>.md`. Bài thi: card ở `study.html`, KHÔNG vào `index.html`.
- Mọi tool mới/sửa làm đủ checklist `docs/architecture/README.md` mục 3: song ngữ `VI | EN` qua module `I18n` + `T()` (ADR #8) · dropdown `Samples` (`class="demo-picker"`) + `?demo=<key>`, mẫu hợp lệ + mẫu lỗi, nội dung English · nút `🔗 Chia sẻ link` `#pako:` (dữ liệu chỉ ở hash, đọc thêm `?data=`, ADR #9) · hai tầng màu header teal `#164e63` + toolbar tint (ADR #10) · dùng tốt 4 dải Desktop/Mobile (ADR #12) · khối tác giả `<div class="author">` sau footer.
- Tự sửa = đoán: mọi sửa lỗi tự động đẩy vào `fixes` (`{line, col, msg}`), không sửa âm thầm.
- Che dữ liệu nhạy cảm chỉ chạy khi `DataMasking.on()` (công tắc chung, mặc định tắt, ADR #50).
- Ngân sách: file chính ≤ 9,9 MB raw, mỗi file phụ nạp lười ≤ 9,9 MB, tối đa 3 file phụ/tool (vendor + trang sandbox CSP không tính, ADR #24).
- Đo boot CPU 4× chỉ khi thay đổi đụng đường khởi động (trước `typeable`, file chính tăng lớn, CSS/font lúc mở) hoặc user yêu cầu; self-review 1 lần ở đợt cuối mỗi phase.

## Ngôn ngữ & phong cách

- Trả lời **tiếng Việt** có đủ dấu; giữ nguyên thuật ngữ tiếng Anh, tên file, identifier, log, error message, domain shorthand (ADR #N, phase/đợt 14a…, `?demo=`, Samples, hot exit…).
- **Song ngữ thuật ngữ then chốt:** `English term (thuật ngữ tiếng Việt)` khi nhắc lần đầu, vd `Idempotency (tính lũy đẳng)`. Không dịch mọi từ.
- Report: ngắn gọn, câu hỏi chưa giải quyết để cuối.
<!-- END shared:service-rules -->

Máy Windows của hub cài tool per-user dưới `C:\_devtools\<tool>\`.

## Skills dùng chung

- Nguồn thật: `.agents/skills/<skill>/SKILL.md`. Sau khi sửa skill, chạy `pwsh scripts/sync-claude-skills.ps1` (hoặc `python3 scripts/sync-claude-skills.py` trên môi trường không có `pwsh`) rồi đưa bản sinh `.claude/skills/` vào cùng thay đổi.
- Workflow chuẩn là skill: `feature-workflow`, `debug-workflow`, `code-review-workflow`, `refactor-workflow`, `pr-description`, `code-quality-gates`.
- Skill global hữu ích (`~/.claude/skills/`, tool khác đọc qua junction `~/.agents/skills`, `~/.copilot/skills`, `~/.gemini/skills`): `financial-messaging` (FIX 4.4 cho FIX Parser; SWIFT MT `.fin` VSDC/CCP cho Điện MT), `chrome-devtools` / `web-testing` (kiểm headless), `office-extract` (dựng đề/tool từ tài liệu) — sửa ở đó, không chép vào project.
- Quy ước viết skill: `.agents/skills/README.md`.
- Không dùng `.agents/rules/` hay `.agents/workflows/` (Antigravity): rule chung ở file này, workflow là skill.

## Memory protocol (mọi tool)

- Bài học dùng chung → ghi cùng lượt vào một file `ai-context/memory/<kebab-case>.md` theo format trong `ai-context/memory/README.md` (đủ frontmatter `applies-to`, `date`, `service`, `tags`) và thêm vào mục lục. Phiên không có hub (repo service, cloud) ⇒ ghi bài học trong bàn giao và gắn nhãn `memory-candidate` (`docs/agents/triage-labels.md`). Memory riêng của tool dành cho tuỳ chọn cá nhân.
- Rule (luật luôn áp dụng) KHÔNG để trong `memory/` → sửa file này (giữ dưới 24 KB). Checklist dài → skill.
- Không ghi noise debug tạm thời, secret, giá trị môi trường thật.

## Trạng thái làm việc

- **Issue:** tracker ngoài là nguồn chân lý (cách thao tác: `docs/agents/issue-tracker.md`, nhãn triage: `docs/agents/triage-labels.md`); `ai-context/working/issues-open.md` chỉ chứa link/query — không chép issue vào đó.
- **Bàn giao:** ghi ở issue/PR hoặc trả trong phiên nếu chưa được phép cập nhật tracker. Gồm repo và branch/SHA, việc đã làm, kết quả kiểm tra, bước tiếp theo.
- **ADR:** `docs/decisions/` (KHÔNG phải `docs/adr/`); quy ước domain docs: `docs/agents/domain.md`.
- **`sprint-current.md`:** chỉ giữ mục tiêu & bối cảnh cấp sprint (cập nhật đầu sprint hoặc khi đổi kế hoạch). Không ghi log từng task vào file này trên nhánh code để tránh merge conflict giữa các agent chạy song song.

## Quyền sửa file giữa các AI

| File | Ai sửa |
|------|--------|
| `AGENTS.md`, `.agents/skills/`, `ai-context/`, `docs/` | Vùng chung — mọi AI sửa được khi task cần |
| `CLAUDE.md` / `.github/copilot-instructions.md` | Chỉ tool tương ứng (phần đặc thù tool) |

## Đường dẫn chuẩn

- Plans: `c:/_web_tool\plans\` · Reports: `c:/_web_tool\plans\reports\` · Docs: `c:/_web_tool\docs\`
- Prompt vận hành template (init/autofill/system-docs/sync-docs): `ai-context/prompts/`.
