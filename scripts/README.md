# Scripts

Scripts dùng chung toàn project: build tool 1 file, vendor thư viện, kiểm tra cấu trúc scaffold AI và đồng bộ skills.

## Scaffold AI (template)

- `apply-template.ps1` áp manifest `template.config.json` vào các file scaffold khai báo (thêm `-SyncRulesOnly` để chỉ đồng bộ block `gen:service-rules` từ `AGENTS.md` sang `.github/copilot-instructions.md` mà không chạm các file khác). Repo này không có `template.config.json` ⇒ chỉ dùng `-SyncRulesOnly`.
- `validate-template.ps1` kiểm scaffold, giới hạn kích thước `AGENTS.md`, đồng bộ Copilot/VS Code, frontmatter memory và skills.
- `sync-claude-skills.ps1` dựng bản phân phối `.claude/skills/` từ `.agents/skills/` (`-Check` để kiểm drift).
- `sync-claude-skills.py` bản Python 3 thuần stdlib tương đương `sync-claude-skills.ps1` cho môi trường không có `pwsh`.
- `sync-service-context.ps1` đưa rule, skills và memory theo service vào Git root service, đồng thời gộp các quyền deny vào `.claude/settings.json`. Xem [cách chọn context](../docs/agents/service-context.md).
- `check-service-context.ps1` kiểm drift trên các checkout service đã đăng ký, không sửa hay tải repo.
- `update-ai-clis.ps1` cập nhật phiên bản mới nhất cho các AI CLI trên máy cá nhân.
- `link-shared-skills.ps1` chỉ còn để tương thích: gọi `sync-claude-skills.ps1 -MigrateJunction`.

## Build tool 1 file

- `build-single-file-tool.ps1` — `pwsh scripts/build-single-file-tool.ps1 [-Tool <name>] [-Check]`: ghép `src/<tool>/` (template + `@include` css/js/html, cả `*.template.js`) thành `tools/<tool>.html` tự chứa; bỏ `-Tool` = mọi tool; `-Check` báo STALE.
- `build-data-workbench-single-file.ps1` — wrapper giữ cho thói quen cũ, build `tools/data-workbench.html` (`-Check`).

## Vendor thư viện (`tools/vendor/`)

- `vendor-diagram-renderers.ps1` — renderer Diagram Editor từ npm, bọc ESM/CJS thành classic script (`file://` chặn ES module).
- `vendor-one-editor-libraries.ps1` — CodeMirror 6, Prettier + plugin, sql-formatter cho One Editor (build lại core ⇒ `git checkout` core/languages khi chỉ thêm gói).
- `vendor-one-editor-syntax-check-parsers.ps1` — tree-sitter (WASM base64) + grammar Go/Java/Python + node-sql-parser.
- `vendor-one-editor-isomorphic-git.ps1` — isomorphic-git UMD cho icon trạng thái git trong Explorer.
- `vendor-one-editor-data-libraries.ps1` — sql.js, SheetJS mini, mammoth (phase 14, chạy trong Blob Worker).
- `vendor-one-editor-code-formatters.ps1` — gofmt / clang-format / ruff WASM (phase 15b).
- `vendor-one-editor-toml-library.ps1` · `vendor-one-editor-json-schema-validator.ps1` · `vendor-one-editor-qrcode-generator.ps1` — smol-toml, @cfworker/json-schema, qrcode-generator (phase 15).

## Dữ liệu FIX

- `generate-fix-dictionary-from-quickfix-xml.js` — QuickFIX XML (FIX44 + venue fork + FIX50SP2) → module từ điển JS.
- `generate-fix-tag-notes-from-orchestra-and-cbts.js` — FIX Orchestra FIX44 + spec CBTS của sàn → module ghi chú tag JS.

## Dev toolchain

- `start-chrome-cdp-for-rea.ps1` — mở Chrome headless (profile tạm, có CDP) tại URL tham khảo để REA phân tích; `-Stop` để tắt. Xem `docs/deployment/dev-toolchain-build-tool-from-url-or-document.md`.

## Study (bài thi ôn tập)

- `validate-study-quiz-bank.js` — `node scripts/validate-study-quiz-bank.js study/<MA_DE>.html`: kiểm schema `BANK`, trùng câu, phương án tham chiếu chéo thiếu `fixed`, thống kê chủ đề / vị trí đáp án / đáp án dễ đoán.
- `build-study-question-index.js` (`--check`): sinh `study/data/question-index.js` (môn → chủ đề → mã câu) cho độ phủ và chủ đề yếu ở `study.html`; chạy lại sau khi sửa ngân hàng đề.
- `extract-pdf-text-bold-or-images-for-quiz.py` — `python -I … <file.pdf>`: text kèm `**in đậm**` (file đáp án in đậm); `--images <dir>`: xuất ảnh từng trang PDF scan. Cần `pypdf`.

## Quy ước

- Tên file kebab-case mô tả rõ mục đích: `setup-env.ps1`, `seed-data.ps1`, `gen-api-contracts.py`.
- Mỗi script tự ghi 1 dòng mô tả ở đầu file.
- File `.ps1` không có UTF-8 BOM chỉ dùng ký tự ASCII trong mã nguồn để tương thích cả Windows PowerShell 5.1.
- Script phá hủy dữ liệu phải hỏi xác nhận trước khi chạy.
