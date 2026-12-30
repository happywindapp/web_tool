# AI Memory (dùng chung mọi AI tool)

> Bài học dùng chung nằm trong Git để các agent đọc được theo checkout. Mỗi bài học là một file có thể tìm theo service, chủ đề, triệu chứng hoặc error string.

## Tra theo task

Tìm theo triệu chứng hoặc tên service, rồi mở bài học phù hợp và đối chiếu với mã hiện tại. Ví dụ:

```shell
git grep -ilE 'opfs|headless' ai-context/memory
# hoặc dùng ripgrep nếu máy đã cài: rg -il 'opfs|headless' ai-context/memory
```

Trong repo service, tìm thêm dưới `ai-context/shared/ai-context/memory/` nếu repo có bản đồng bộ. Khi bài học chỉ xuất hiện trong phiên service, đưa nó vào bàn giao để chuyển về hub.

## Ranh giới

- **Bài học** (Triệu chứng → Nguyên nhân → Cách xử lý) → ở đây.
- **Rule** (luôn áp dụng) → `AGENTS.md`. **Checklist/quy trình dài** → skill trong `.agents/skills/`. **Fact kiến trúc/nghiệp vụ** → `docs/`.
- Không ghi noise debug tạm thời, secret, giá trị môi trường thật.

## Format 1 file

Tên file kebab-case mô tả vấn đề, vd `gotcha-grpc-timeout-default.md`.

```markdown
---
applies-to: all
date: YYYY-MM-DD
service: workspace
tags: [git, scaffold]
---
# <Tiêu đề ngắn>

- **Triệu chứng:** ...
- **Nguyên nhân:** ...
- **Cách xử lý đúng:** ...
```

`applies-to` nhận `all`, `claude`, `codex`, `copilot` hoặc `antigravity`; `service` là key trong manifest hoặc `workspace` (repo này không có `template.config.json` ⇒ luôn `workspace`; tool cụ thể ghi ở `tags`, vd `one-editor`). Không dùng link Markdown tương đối trong bài học — bài học được chép riêng lẻ sang repo service nên link sẽ hỏng; ghi đường dẫn ở hub dạng text, vd `docs/agents/service-context.md` (validator `[memory-link]`).

Ghi một file cho mỗi bài học để các task song song có thể bổ sung độc lập, rồi thêm 1 dòng vào mục lục. Mục lục liệt kê **mọi** bài học; validator cảnh báo `[memory-index]` khi thiếu.

## Mục lục

### Template / workspace

- [scaffold-robocopy-copies-skill-junctions.md](scaffold-robocopy-copies-skill-junctions.md) — `all` · sự cố khi sao chép layout dùng junction cũ
- [agent-discovery-stops-at-repo-root.md](agent-discovery-stops-at-repo-root.md) — `all` · phiên mở ở repo service cần bootstrap trong checkout
- [claude-code-plugins-auto-routing.md](claude-code-plugins-auto-routing.md) — `claude` · plugin tự chọn theo ý định; đọc source plugin cộng đồng; hookify không global
- [Dòng ADR mất trước khi commit](adr-rows-lost-before-commit-recover-from-template-backup.md) — `all` · #31/#32 chưa từng vào git, lấy lại nguyên văn từ `.template-backup/`, `git log --all -S` trước khi dựng lại
- [Grep tên công ty bị cấm](company-name-grep-word-boundary-and-rule-line.md) — `all` · ranh giới từ `\b`, loại dữ liệu bên thứ ba, dòng luật `AGENTS.md` viết tách chữ, `plans/` cũng phải sạch

### Luật tool (đã tóm 1 dòng trong `AGENTS.md`, giữ bài học chi tiết)

- [Song ngữ English + Tiếng Việt](new-tool-must-support-vi-en-i18n.md) — `workspace` · nút `VI | EN`, module `I18n`, `T()`, từ điển English, dịch card `index.html`
- [Dữ liệu mẫu để test nhanh](new-tool-must-ship-quick-test-sample-data.md) — `workspace` · dropdown `Samples` + `?demo=<key>`, mẫu hợp lệ + mẫu lỗi, nội dung English
- [Nút 🔗 Chia sẻ link](new-tool-must-have-share-link-button.md) — `workspace` · link `#pako:` (dữ liệu chỉ ở hash), mở là nạp + chạy, đọc `?data=`, không mất bài đang sửa
- [Hai tầng màu header + toolbar](new-tool-must-use-two-tier-header-toolbar-colors.md) — `workspace` · header teal `#164e63`, toolbar tint 10%; bẫy `base.css` dùng chung, `.muted` dưới AA
- [Dùng tốt cả Desktop và Mobile](new-tool-must-work-on-desktop-and-mobile.md) — `workspace` · 4 dải kích thước; bẫy đo `innerWidth`, pane co về 0 ở 641–900, màn thấp thiếu `pointer:coarse`
- [Bài thi: card ở study.html](study-quiz-cards-go-in-study-html-not-index.md) — `workspace` · không vào `index.html`; playbook `docs/study/README.md` + validator đề
- [Bài tập CK: nguồn luật + filter môn](securities-exam-calculator-sources-and-traps.md) — `workspace` · report luật đã trích, môn mới ⇒ `Calc.SUBJECTS` + `src`, bẫy test i18n/vm
- [Bài tập CK: KRX, công thức, luyện đề, `study.calc.*`](exam-calculator-krx-drill-review-traps.md) — `workspace` · làm tròn đồng VND, `Esc` 2 lần `<dialog>`, tránh đuôi `.wrong/.srs/.bookmarks/.history`, in PDF `show()`, `QuestionLink.fill`, `--auto` sai nghĩa
- [Đề PDF: đáp án gạch chân là đường kẻ vẽ](study-pdf-answers-underlined-by-drawn-lines.md) — `workspace` · trích text không thấy đáp án ⇒ `pymupdf` `get_drawings()`; `python -I` mất `fitz` user-site
- [Cập nhật đề study: font lệch PDF vse.vn, giữ chỉ số BANK](study-update-old-exam-font-offset-and-stable-bank-indices.md) — `workspace` · `Chӭng`=Chứng (U+04A4→U+1EA0), chữ đầu dòng lùi 29 mã; xóa câu cũ ⇒ đặt câu mới vào đúng vị trí vì bài đang làm lưu chỉ số
- [Cập nhật đề study: TCVN3, bộ đề chỉ có đáp án, gộp tin subagent](study-update-tcvn3-textbook-and-merge-trusts-agent-dedupe.md) — `workspace` · `Ch−¬ng`=Chương (map TCVN3 cả file), "Mã câu hỏi CB" không phương án, gộp chỉ lọc trùng giữa câu mới
- [Gộp nhiều file đề: lọc trùng đáp án số](study-bank-merge-dedupe-numeric-answers-and-cascade.md) — `workspace` · Jaccard phương án ≈ 0 khi "1.000 đ"/"1000đ", bỏ tay lộ bản trùng kế; luật câu hỏi ≥ 0,8 + đáp án chuẩn hoá số; khoá drop/keep kèm đầu câu hỏi (1 `src` = nhiều câu)
- [Study Flowchart: cạnh xuyên node, nhãn bị che](study-flowchart-renderer-layout-rules-edges-through-nodes.md) — `workspace` · renderer không né vật cản (đáy→đỉnh, gấp ở midY); mô phỏng định tuyến để kiểm, con hình thoi ngoài bề ngang, nhãn ở `gLabels` trên node
- [Thư mục CCHN: đề trùng + lệch chỉ số đáp án](study-cchn-folder-duplicate-exams-and-subagent-answer-index-slip.md) — `workspace` · SH07 ≡ Đề cương 80 câu, 2 khoá xls/doc cùng bộ; subagent ghi answer lệch explain; patch theo `src@@đoạn câu hỏi`; Word COM không mở path có dấu
- [Cập nhật đề study: ảnh tóm tắt AI, thư mục 2007, phiên song song](study-update-review-notes-ai-summary-screenshots-and-obsolete-2007-folder.md) — `workspace` · ảnh Google AI không phải căn cứ luật, `thi sat hach 2007/` chỉ lấy file đề, 2 phiên cùng sửa máy tính ⇒ Edit + build cuối
- [Bổ sung bank từ đề có sẵn: lọc nước ngoài + trùng cùng nguồn](study-bank-supplement-from-existing-exams-foreign-filter-and-same-origin-dedupe.md) — `workspace` · "kiểu Mỹ"/USD giáo trình không phải CK nước ngoài, không so trùng trong cùng đề nguồn, file 20 câu sát hạch PTTC bị cắt ô
- [Cập nhật đề study: đề môn nằm trong thư mục CCHN, .xls qua Excel COM](study-update-subject-exams-filed-under-cchn-folders-and-xls-via-excel-com.md) — `workspace` · prompt 6 chỉ quét thư mục môn ⇒ tìm thêm trong `Chung chi hanh nghe */`; không có xlrd ⇒ COM `SaveAs(csv, 62)`
- [Documents/: thư mục theo môn + dò trùng](documents-subject-folders-sort-and-dedupe.md) — `workspace` · nay ở `D:\Document\Chung chi Chung Khoan\` (bản duy nhất), sát hạch → CCHN, log `_sort-logs\`; hash → giải nén → chứa nhau ≥ 90% → scan so ảnh ≥ 64 px
- [Trò chơi ôn tập: glob study/*.html, bundle engine, thẻ game #3](study-game-traps-study-html-glob-calc-engine-bundle-swimlane-cards.md) — `workspace` · trang đề = `^[A-Z0-9-]+\.html$`, chạy cả test calculator; engine bọc function + stub I18n; lọc câu phủ định/đáp án "và"/alias chồng; ma trận/con số đối chiếu `explain`, không chỉ `answer`
- [Study: gộp `.wrong` rỗng, trần ký tự & câu khác đáp án](study-backup-merge-wrong-char-limit-and-diff-answer.md) — `all` · giữ `.wrong`=`{}`, gộp `study.calc.*`, rollback cả history bị `freeSpace()` rút gọn, đo `length` ký tự không `×2`, dùng chung `StudyProgress.answerKey`
- [Câu pháp lý trong đề study: luật hiện hành](study-legal-questions-check-current-vn-securities-law.md) — `workspace` · slide cũ ⇒ NĐ 126→57/2026, NĐ 58→155/245, TT 101≠lệ phí; NĐ 306/2025 sửa NĐ 156+158 (bỏ VKD 220%, khung phạt mới từ 09/01/2026)
- [Headless: click trúng header dính](headless-click-hidden-under-sticky-header.md) — `workspace` · `page.click` cuộn nút sát mép trên, header sticky đè ⇒ scrollIntoView center rồi mới click
- [Đo boot CPU 4× chỉ khi cần; self-review 1 lần mỗi phase](boot-trace-and-self-review-once-per-phase.md) — `workspace` · chỉ đo khi đụng đường khởi động; self-review ở đợt cuối phase
- [Ngân sách dung lượng + bundle nạp lười](one-editor-size-budget-lazy-bundles-vendor-rebuild.md) — `workspace` · file chính + mỗi file phụ ≤ 9,9 MB, tối đa 3 file phụ; script vendor build lại core ⇒ `git checkout` core/languages

### Trình duyệt, hiệu năng, bảo mật

- [Chi phí parse JS + kiểm cú pháp](browser-js-parse-cost-and-syntax-check-cost-measured.md) — `workspace` · ~90 ms/MB ở CPU 4×; chi phí chính là tải mạng + RAM; Lezer 0 KB, tree-sitter cpp 4,5 MB
- [iframe srcdoc kế thừa CSP cha](iframe-srcdoc-inherits-parent-csp-use-separate-sandbox-file.md) — `workspace` · engine cần eval chạy trong file HTML riêng + `sandbox="allow-scripts"`; `file://` sandbox không nạp script local
- [Textarea đổi CR, readAsText bỏ BOM](textarea-normalizes-cr-and-readastext-drops-bom.md) — `workspace` · giữ văn bản gốc riêng, map offset trừ CRLF, đọc file bằng `TextDecoder(ignoreBOM)`, lớp phủ chỉ đổi màu
- [iframe sandbox cùng process ⇒ vòng lặp vô hạn treo trang](sandboxed-iframe-same-process-endless-loop-freezes-page.md) — `workspace` · JS chạy Worker + `terminate()`, HTML cần loop guard
- [Ô date theo locale trình duyệt](date-input-follows-browser-locale-use-dd-mm-yyyy-text.md) — `workspace` · en-US = mm/dd ⇒ ô chữ dd/mm/yyyy + 📅 chọn + dòng xem trước
- [Grid `auto` row co về 0](css-grid-auto-row-collapses-overflow-hidden-pane.md) — `workspace` · pane `overflow:hidden` bị bóp khi container hết chỗ ⇒ `min-height`; test đo chiều cao thật
- [Chrome: folder handle không có move()](chrome-directory-handle-has-no-move.md) — `workspace` · đổi tên folder trên đĩa báo chưa hỗ trợ; test OPFS dùng chuyển folder
- [isomorphic-git cần Buffer + dùng lại stat index](isomorphic-git-in-browser-needs-buffer-and-index-stat-reuse.md) — `workspace` · polyfill truyền tham số; size + mtime khớp ⇒ dùng stat index, `refresh: false`
- [Dịch trang web: dùng Jina Reader](web-page-translate-no-iframe-use-jina-reader.md) — `workspace` · translate.goog / Yandex chặn iframe ⇒ `r.jina.ai`; không thêm `img-src https:`
- [Trang AI với câu hỏi điền sẵn](ai-chat-site-prefill-query-param-plus-clipboard.md) — `workspace` · `?q=` không chính thức, Gemini không có ⇒ chép clipboard trước rồi mới mở tab
- [Launcher PS 5.1 nhận path không tin cậy](powershell-launcher-untrusted-path-traps-ps51.md) — `workspace` · wildcard `[ ]`, `GetFullPath` trước khi kiểm, chặn UNC/ADS/`"`
- [Sophos kill trình duyệt sinh PowerShell](sophos-lockdown-kills-browser-launching-powershell.md) — `workspace` · protocol handler PowerShell bị Lockdown chặn; kiểm `HitmanPro.Alert` event 911
- [Global `Highlight` che CSS Custom Highlight](global-highlight-name-shadows-css-custom-highlight.md) — `workspace` · module include chung scope ⇒ dùng `window.Highlight`; grep tên global trước khi đặt
- [sed đổi hoa/thường hỏng chữ có dấu](sed-case-conversion-corrupts-vietnamese-utf8.md) — `workspace` · sed `\L`/`\U` cắt byte UTF-8 ⇒ dùng Edit tool hoặc node
- [Vá file bằng Python giữ LF](python-patch-files-keep-lf-newline.md) — `workspace` · `open(..., newline='')` cả đọc lẫn ghi, kiểm 0 ký tự `\r`
- [Listener nhận event vào tham số tuỳ chọn](listener-passes-event-into-optional-param.md) — `workspace` · bọc `() => fn()`; bug share link đòi mật khẩu `[object PointerEvent]`
- [git-filter-repo xoá file nặng khỏi lịch sử](git-filter-repo-purge-large-files-from-history.md) — `workspace` · xoá `refs/agents/*` + `refs/codex/*` trước, user tự force-push
- [PDF slide phình do dải ảnh 1 px](pdf-slide-export-1px-image-strips-bloat.md) — `workspace` · PyMuPDF gỡ nền lặp ≥ 30% trang, đổi chữ trắng → đen, tách WordArt theo pixel

### Headless test

- [Mỗi trang 1 browser context riêng](headless-test-isolated-browser-context-indexeddb.md) — `workspace` · hot exit IndexedDB dùng chung profile ⇒ `createBrowserContext()`
- [Script CDP bỏ qua kiểm eval của CSP](headless-cdp-injected-script-skips-eval-csp.md) — `workspace` · kiểm bằng `setTimeout("chuỗi")`, không bằng `<script>` chèn từ `page.evaluate`
- [userActivation luôn bật](headless-user-activation-always-active-mock-getter.md) — `workspace` · giả lập getter để kiểm luồng "chưa bấm"
- [UI English + viewport mobile reload](headless-test-ui-locale-en-and-mobile-viewport-reload.md) — `workspace` · `I18n.set("vi")` sau boot; đổi `isMobile` giữa chừng làm reload ⇒ test mobile ở trang riêng
- [File System Access bằng OPFS handle](headless-test-file-system-access-with-opfs-handles.md) — `workspace` · OPFS thay picker, serve http, `isolateHistory` cho bước undo riêng
- [Kéo-thả giả + CDP drag interception](headless-drag-drop-synthetic-events-and-cdp-interception.md) — `workspace` · kiểm `defaultPrevented` + đĩa; `mouse.drop` đóng phiên kéo; `tar.exe` không đọc tên có dấu
- [Tap lúc carousel trượt · đổi EN khi tooltip cất title](headless-phone-carousel-tap-and-hovertips-language-switch.md) — `workspace` · chờ `#work.scrollLeft` đứng yên; bấm nút `[data-lang=en]` thật thay `I18n.set`
- [Screenshot `clip` đóng menu popup](headless-screenshot-clip-closes-popup-menu.md) — `workspace` · `captureBeyondViewport: false`, chụp ở bước cuối
- [One Editor: `Views.add` cần activate + focus](headless-one-editor-views-add-needs-activate.md) — `workspace` · làm như `ShareLoader.load` rồi mới gõ phím
- [So với baseline chưa commit](headless-compare-against-uncommitted-baseline-build.md) — `workspace` · build bản sao scratch, `HEAD_HTML=` / `OE_BASE=` trước khi đổ lỗi diff
- [Render thật Diagram Editor + layout mobile](headless-render-diagram-editor-real-browser.md) — `workspace` · Chrome hệ thống, `screenWidth` cho C4, UA thường cho draw.io, đo `innerWidth`
- [Cache lười đọc IndexedDB lúc boot](one-editor-boot-renders-before-notesdb-lazy-cache.md) — `workspace` · Explorer vẽ trước `NotesDb.open` ⇒ chỉ cache khi `NotesDb.ok`

### One Editor

- [Extras báo STALE do CSS nhúng](one-editor-extras-stale-css-escaping.md) — `workspace` · kiểm escape của ConvertTo-Json giữa PowerShell 5.1 và pwsh

- [Pane đồng bộ tab nguồn không kéo carousel](one-editor-pane-sync-source-without-scrolling-phone-carousel.md) — `workspace` · dispatch `selection` + `scrollDOM.scrollTop`, không `focus` / `scrollIntoView`
- [Nội dung không phải text ⇒ loại tab riêng](one-editor-non-text-view-as-own-tab-kind.md) — `workspace` · `kind` tab riêng + `mount` từ `Views.refresh`; không overlay lên tab file
- [Drop tab editor do FileDrop giữ](one-editor-tab-drop-handled-by-filedrop-capture.md) — `workspace` · vùng thả mới hook vào `FileDrop` / `ExplorerDnd`, không listener riêng
- [CM6 `showPanel` dùng lại panel cũ](codemirror-showpanel-reuses-panel-needs-update.md) — `workspace` · vẽ lại trong `update()`, đọc StateField lúc bấm
- [Blob Worker + vendor `OEWorkerLibs`](one-editor-blob-worker-vendor-libs.md) — `workspace` · `file://` cấm Worker URL, CSP `worker-src blob:`, cache khoá theo `epoch`
- [CM6 bookmark theo nội dung dòng](codemirror-line-decoration-follows-line-content.md) — `workspace` · `mapPos(pos, 1)`; thay cả text giữ số dòng; chụp marks trước khi reset `state`
- [Khởi động chậm: text shaping + compile inline](one-editor-boot-time-text-shaping-and-inline-compile.md) — `workspace` · font fallback emoji ~1 s + compile 1,15 MB ở CPU 4×
- [Phím tắt riêng vùng nghe ở window capture](one-editor-area-shortcuts-need-window-capture.md) — `workspace` · `Commands.onKey` ở document capture nuốt phím; kiểm ZIP bằng `Expand-Archive`
- [Status op bị ghi đè · OPFS rỗng · bench trong vm](one-editor-op-tone-opfs-writable-swap-vm-bench.md) — `workspace` · op trả `tone`; file OPFS rỗng tới khi `close()`; đo hiệu năng ngoài `vm`
- [Trùng tên global + arg bí mật trong recipe](one-editor-global-name-clash-and-recipe-secret-args.md) — `workspace` · module ghép chung scope (grep tên trước); `RecipeRun.clean` ở mọi đường ghi `link.opts`
- [Tooltip cất title · phím từ data-cmd](one-editor-hover-tooltips-stash-title-and-data-cmd.md) — `workspace` · đọc `dataset.tipTitle`; chỉ đóng khi vùng chứa nút cuộn
- [Formatter WASM (gofmt · clang-format · ruff)](one-editor-wasm-code-formatters-traps.md) — `workspace` · clang không báo lỗi cú pháp, ruff offset byte UTF-8, lọc opts từ link
- [HAR · JSON Schema · OpenAPI diff · .eml](one-editor-har-schema-openapi-eml-traps.md) — `workspace` · khoá i18n trùng nghĩa, build chặn `<script`, che `api_key` + body base64
- [QR chia sẻ link + đổi ảnh trong Explorer](one-editor-qr-share-and-image-convert-traps.md) — `workspace` · SVG `viewBox` decode 150×150, QR = `ShareLoader.link`, 1 `ExplorerUndo.push`
- [So sánh bảng · JSONL · TOML · .env](one-editor-table-compare-jsonl-env-traps.md) — `workspace` · khoá i18n ngắn trùng nghĩa, `readTable` raw, che `.env` cả ở link chung, Worker > 50k dòng
- [Self-review phase 14h](one-editor-14h-self-review-shared-worker-patch-eol-curl-keys.md) — `workspace` · Blob Worker xếp hàng, patch dòng cuối thiếu EOL, cURL option lạ nuốt URL
- [Self-review phase 15f](one-editor-15f-self-review-regex-backtracking-and-share-masking.md) — `workspace` · regex quay lui hàm mũ, che `.env` / HAR khi chia sẻ, đổi kiểu trả về hàm export
- [Dọn lỗi phase 16](one-editor-16-cleanup-i18n-untracked-clang-style-eml-charset.md) — `workspace` · quét i18n gồm file untracked, clang-format style sai, charset .eml, AltGr = Ctrl+Alt
- [Tab ảnh + Quét text (OCR)](one-editor-image-tab-ocr-tesseract-worker-traps.md) — `workspace` · hàm stringify vào Worker mất closure, Tesseract WebIDL không có delete, OCR theo dải nền, Ctrl+Z `.fi`, toBlob trễ 1 s sau thao tác chuột
- [Sửa 2 chiều: round-trip cả file](one-editor-two-way-edit-lossy-round-trip-traps.md) — `workspace` · Turndown cả DOM phá frontmatter/comment/list, JSON.parse+stringify làm tròn số lớn; chỉ thay vùng đã sửa
- [Điện mẫu .fin lẫn Bond/Carbon](fin-sample-folders-mix-bond-and-carbon-messages.md) — `workspace` · phân profile theo block 1 `F01VSDSVN01/03`, không theo tên thư mục
- [Validator .fin: VSD ACK field dài hơn spec](fin-validator-vsd-accepts-over-spec-fields.md) — `workspace` · length/charset chỉ warn điện gửi đi, error chỉ `:20:`/SEME; khoá field theo `FinCatalog.parseLine`
- [Review Điện MT sau 7 phase](fin-workbench-review-after-phases-stale-state-and-corpus-refs.md) — `workspace` · lỗi ở nhánh "đã có dữ liệu" (nháp, text sửa, debounce, BIC đổi); 544/546 RELA = 518 TRRF theo kho thật; test phải FAIL trên build đã commit; `rule==` khớp đúng
- [Điện MT phase 08–10: bẫy trạng thái cũ xuyên tab & in A4](fin-phase-01-10-review-stale-tab-and-print-sheet.md) — `workspace` · `onFolderOpened` xuyên tab, `openPair` giữ `curTab` cũ, `lastScroll`/`fromFolders` lây tab, `restore` kẹt `folders`; in 1 bảng `ps-seq-row` vừa 1 trang A4; PDF Chrome nén ObjStm
- [Dò lỗi cú pháp .fin: đo kho thật trước](fin-syntax-checks-corpus-first-levels-and-pitfalls.md) — `workspace` · smoke check kho thật trước mỗi luật; error khi chuẩn FIN bắt buộc, warn khi VSD vẫn nhận (dialect I + MIR, CHK không hex); chặn lỗi phụ, params i18n trung tính, module mới khai báo 4 chỗ
- [Link qua lại FIX Parser ⇄ Điện MT](fin-fix-cross-tool-link-payload-and-async-href.md) — `workspace` · payload theo `openLink` của tool đích, chỉ mang phần dữ liệu đúng loại, `<a>` không `href` tới khi encode xong; headless `typeof I18n`, CRLF, `35=0` bị ẩn
- [Luật chéo field & ISIN .fin](fin-cross-field-isin-vsd-short-code-and-amount-warn.md) — `workspace` · MT546 Carbon đặt mã 6/9 ký tự sau `"ISIN "` ⇒ `fin.isin-check` chỉ kiểm 12 ký tự; `90B` Bond bỏ `ACTU/`; `fin.x-amount` warn bắt 6 file MT518 UAT lệch giá trị
- [API VPS / VNDirect: đơn vị + dòng lặp](stock-board-market-api-units-and-event-traps.md) — `all` · lô 10 vs CP, `adClose` điều chỉnh lùi, `ADPAYDATE` lặp `DIVIDEND`, VPS xoá số trước giờ mở, danh bạ thiếu phái sinh
- [2 session song song: partial + mode muộn](parallel-phase-sessions-partial-include-and-late-mode-registration.md) — `workspace` · partial include sau script chính, `registerMode` nhận muộn, ma trận đủ dải cho từng mode (phone ngang pane bị cắt)
- [`@include ../` gây STALE chéo & `registerTab` vẽ lại thừa khi boot](vn-securities-calculator-shared-include-ripple-and-boot-rerender.md) — `workspace` · sửa `vn-stock-price-board` làm `crypto-market-board` STALE ⇒ chạy `-Check` không `-Tool`; `registerTab` chỉ `render()` khi `id === state.tab`; test `node:vm` bỏ qua 4 module DOM chrome
- [Kiểm công thức tài chính bằng bản cài độc lập](verify-finance-formula-with-independent-implementation.md) — cuối tháng xét theo ngày đáo hạn, kỳ đầu dài đếm theo số kỳ, UID `.ics` theo ngày gốc
- [Form nối tiếp: giá trị thiếu và kết quả cũ](form-state-missing-values-and-stale-results.md) — `all` · nạp hồ sơ B sau hồ sơ A giữ sót trường của A, thiếu dữ liệu bị coi là 0, tiêu đề gõ sai thành cột tên, bảng kết quả cũ sau khi đổi form
- [Vẽ lại khi chạy theo mẻ, nuốt lỗi `localStorage`, test chéo sau tách file](vn-securities-calculator-rerender-mid-batch-and-storage-swallow.md) — `all` · callback chunked cập nhật `st.ui`, kiểm `isConnected` khi huỷ mẻ, chỉ đổi state RAM sau khi ghi `localStorage` OK, `git grep` cả `tests/` tool khác khi tách file JS
- [Session song song trộn commit: message lệch nội dung](parallel-sessions-mixed-commit-messages.md) — `all` · `git add <file của phase>` + `git diff --cached --stat`, review `git show --stat` từng commit
- [pdf.js 6 trên `file://` + bẫy cantoo](pdfjs-6-blob-worker-on-file-url-and-cantoo-traps.md) — `all` · worker IIFE tự `initializeFromPort`, `workerPort` + `BinaryDataFactory` không fetch, không đặt `standardFontDataUrl` (CSP font), `loadingTask.destroy`, cantoo `permissions` + mật khẩu rỗng, open/close xếp hàng (worker dùng chung), picker trước việc dài, `getFieldObjects` là Map, dựng lại AcroForm sau `copyPages`, dấu trên trang `/Rotate`
- [Git history / Blame trong browser](isomorphic-git-history-blame-large-diff-traps.md) — `workspace` · diff vượt trần trả `null` làm Blame gán sai mọi dòng, đối chiếu git CLI cần `--no-renames`, fs shim phải trả Promise
- [Nhiều cửa sổ chung IndexedDB: rev + pagehide](one-editor-multi-window-indexeddb-rev-and-pagehide.md) — `workspace` · so `rev` trong cùng transaction, đóng trang phải ghi mù, headless tab nền poll theo thời gian
- [Quét cả file lớn trong Worker](whole-large-file-scan-in-worker-traps.md) — `workspace` · trang xin từng bước, chuỗi con giữ cả khối, đổi file giữa lượt quét, test phải `close()` writable đúng lúc
- [Tách câu SQL không có `;`](sql-statement-split-without-semicolon-traps.md) — `workspace` · `SET NOCOUNT ON` nuốt DELETE, `CASE … ELSE` cắt WHERE, cột tên `limit`, bọc transaction qua `GO`, lưới an toàn "không đọc được"
- [So schema, sinh `ALTER`, đọc execution plan](schema-diff-alter-and-execution-plan-traps.md) — `all` · cast `::text` giữa biểu thức, `ALTER COLUMN` mất `NOT NULL` / `COLLATE`, `rowversion`, plan cắt cụt vẫn thành cây, `loops` × thời gian, che plan khi chia sẻ
- [Chạy code user tự viết trong sandbox](user-code-in-sandbox-traps.md) — `all` · `TypeError` của `fetch` không chứng minh request chưa đi, heartbeat che `await` treo, Blob Worker cùng origin đọc được IndexedDB, đồng ý gắn với nội dung code, gộp đè lẫn nhau
- [Trang hướng dẫn, danh sách viết tay](hand-written-guide-lists-need-coverage-tests.md) — `all` · test đối chiếu danh sách thật bằng `vm` + `Proxy` stub, `deepStrictEqual` khác realm, nhận người mở lần đầu trước khi ghi Prefs, cuộn dải nhóm 2 chiều
- [Tự ghi `.xlsx` / `.docx`: bẫy OOXML](ooxml-own-writer-xlsx-docx-traps.md) — `all` · thứ tự thẻ theo schema, General hiện `1E+15`, `_xHHHH_`, 2 bảng Word liền nhau, `@include` thiếu khi module chung gọi module mới, kiểm bằng COM
- [Chỉ mục symbol cả folder](symbol-index-and-line-rules-extractor-traps.md) — `workspace` · outline Lezer bỏ sót module IIFE, quét CSS 1 dòng thành O(n²), test long task phải chạy một mình
- [Bẫy One Editor phase 20–25](one-editor-phase-20-25-pane-secret-and-note-traps.md) — `workspace` · hook dọn pane là `destroy`, vẽ lại giữa `pointerdown` và `click` làm mất cú bấm, đổi bí mật thành biến trước khi ghi tab, khoá I18n ngắn trùng nghĩa
- [Bảng dán Excel: đọc số theo cột](pasted-table-numbers-read-per-column-not-per-ui-locale.md) — `all` · `1,500` theo locale UI thành 1 × 500 mà không báo ⇒ dùng `PasteTable`, mơ hồ thì báo lỗi dòng, test cùng bảng ở VI lẫn EN
- [Khoá `localStorage` không theo tên tool](browser-storage-keys-do-not-follow-tool-names.md) — `all` · Bài tập CK nằm trong tiền tố của Data Workbench, Diagram Editor dùng `mermaid-editor:`, gom / xoá / sao lưu phải khớp tiền tố dài nhất
- [Trả lại `localStorage` khi đầy bộ nhớ: xoá hết trước, ghi sau](localstorage-restore-rollback-free-keys-first.md) — `all` · rollback ghi giá trị cũ lớn khi khoá khác còn to ⇒ lỗi trong rollback, mất dữ liệu mà báo không đổi
- [Trang chủ: dán / thả, chuyển file, chạy module bằng Node](home-page-drop-router-and-handoff-traps.md) — `workspace` · đuôi `.txt`, handle trước `await`, link chuyển file hết hạn, bí mật trong JSON, padding của `<dialog>`, `vm` strict
- [Trang chủ: quota localStorage, opKey trùng, nhắc sao lưu giả, thông báo bị ghi đè](home-page-review-quota-opkey-and-handoff-traps.md) — `workspace` · Chrome đếm ký tự không nhân 2, `tool|go|vi` + `MAX_OP_KEY = 240`, tách `prefs` khỏi nhắc sao lưu, `holdFlash` / `StatusBar.msg` sau `openMany`
- [SmartAnonPure: SĐT ăn timestamp, FIX `1=` ăn `11=`, khóa JSON/XML](smart-anon-phone-timestamp-and-json-xml-key-rules.md) — `all` · `(?<![A-Za-z0-9_])` đầu SĐT và `1=`, `keyRules` phủ JSON thoát `\"` + thẻ XML, quét lần 2 1 regex dài→ngắn
- [LogPayload 2 MB & tràn ngang mobile từ flex `nowrap`](log-payload-unclosed-brackets-and-mobile-flex-overflow.md) — `all` · `min-width: 0; max-width: 100%` mọi tầng bọc ellipsis, `MAX_FAIL_CHARS` + `noClose` + `buildLineStarts` binary search (~5–40 ms)
- [Bảng giá Crypto: CORS `file://`, API trả phí, `ensureOi` lặp, tab ẩn](crypto-board-api-cors-and-hidden-tab-traps.md) — `all` · `etfs.llama.fi` 404, Deribit echo `Origin: null`, `ensureOi` treo khi < 15 mã, `Live.keepAwake` + `onRawTick` cho Document PiP
- [Bộ che dữ liệu & tự nhận diện: lỗi ở đầu vào lạ](redact-rules-by-value-wrapping-and-per-cell-cost.md) — `all` · luật theo cách bọc giá trị, `anonymize` gọi từng ô ⇒ tránh dựng lại cả phiên, sửa `Detect` ⇒ `index.html` STALE
- [Diagram Editor: trùng ID trong `<head>`, lọc `near:` × diff, nền D2 khi xuất](diagram-editor-template-dup-and-near-diff-union.md) — `all` · quét duplicate `id` trong template, BFS lọc trên bản hợp có bảng/FK bị xoá, giữ `v.bg` khi xuất nhiều view
- [Diagram Editor: chèn nhầm ô, click sau pointer capture, JSON Graphviz](diagram-editor-focus-capture-and-graphviz-draw-ops-traps.md) — `all` · `execCommand` ghi vào ô đang focus, `elementsFromPoint`, `_ldraw_`/`_draw_`, `GO` sau batch lỗi
