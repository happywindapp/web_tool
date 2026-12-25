// One Editor lazy bundle, loaded on the first use of a data tool (8b tree / query / line filter), a FIX tab (8a hover dictionary + Message detail) or a phase 9 power tool. Needs the main page's I18n, JsonTool, MarkupTool, Views, Docs.
// Data tools (phase 8b)
// @include js/i18n/en-one-editor-data-tools-strings.js
// @include js/data/jsonpath-filter-expression.js
// @include js/data/jsonpath-subset-query.js
// @include js/data/json-xml-tree-model.js
// @include js/data/xpath-query.js
// @include js/data/data-tools-ops.js
// @include js/data/tree-pane-view.js
// @include js/data/query-pane-view.js
// @include js/log/line-filter-to-output.js
// @include js/log/filter-pane-view.js
// FIX dictionary (phase 8a): the same FIX 4.4 + venue overlay + FIX 5.0SP2 names data as FIX Parser (QuickFIX License 1.0 — see src/fix-message-parser/js/dictionary/quickfix-LICENSE.txt).
// @include ../fix-message-parser/js/dictionary/fix44-standard-dictionary-data.js
// @include ../fix-message-parser/js/dictionary/venue-fix44-dialect-overlay-data.js
// @include ../fix-message-parser/js/dictionary/fix50sp2-extra-field-names-data.js
// @include ../fix-message-parser/js/dictionary/fix-dictionary.js
// FIX message detail: FIX Parser's extractor, validator, tag explanations (FIX Orchestra, Apache-2.0 — see src/fix-message-parser/js/dictionary/fix-orchestra-LICENSE.txt) and detail pane.
// FIX Parser's English strings fill only the words One Editor does not translate yet ("Xoá", "Ghi chú"… keep One Editor's wording).
{
  const add = I18n.add;
  I18n.add = d => add(Object.fromEntries(Object.entries(d).filter(([vi]) => !I18n.has(vi))));
  // @include ../fix-message-parser/js/i18n/en-fix-parser-ui-strings.js
  I18n.add = add;
}
// @include js/i18n/en-one-editor-fix-detail-strings.js
// @include ../fix-message-parser/js/dictionary/fix44-orchestra-descriptions-data.js
// @include ../fix-message-parser/js/dictionary/venue-fix-spec-notes-data.js
// @include ../fix-message-parser/js/dictionary/tag-explanation-lookup.js
// @include ../fix-message-parser/js/parser/fix-wire-codec.js
// @include ../fix-message-parser/js/parser/fix-log-extractor.js
// @include ../fix-message-parser/js/parser/fix-message-validator.js
// @include ../fix-message-parser/js/model/venue-dialect-detection.js
// @include ../fix-message-parser/js/model/fix-timestamp-time-zone-format.js
// @include ../fix-message-parser/js/ui/tag-meaning-and-tooltip.js
// @include ../fix-message-parser/js/ui/message-detail-pane.js
// @include ../data-workbench/js/core/column-filter-popover-and-chips.js
// @include ../fix-message-parser/js/model/message-annotations-by-content.js
// @include ../fix-message-parser/js/model/order-chain-linker.js
// @include ../fix-message-parser/js/ui/order-chain-picker.js
// @include ../fix-message-parser/js/model/fix-query-filter.js
// @include ../fix-message-parser/js/ui/message-timeline-table.js
// @include ../fix-message-parser/js/ui/column-filters-and-layout.js
// @include js/log/fix-detail-model.js
// @include js/log/fix-message-list-view.js
// @include js/log/fix-detail-pane-view.js
// @include styles/fix-detail-pane.css
// Power tools (phase 9): cron, SQL from data, JSON Schema, batch replace, invisible chars, Markdown tables (9a), recipe (9b), regex tester + run code (9c), code → image (9d).
// @include js/i18n/en-one-editor-power-tools-lazy-strings.js
// @include styles/power-tools-panes-dialogs.css
// @include js/extras/power-pane-helpers.js
// @include js/extras/cron-expression-parser.js
// @include js/extras/cron-expression-explain.js
// @include js/extras/data-to-sql-statements.js
// @include js/extras/sql-options-dialog.js
// @include js/extras/json-to-json-schema.js
// @include js/extras/batch-replace-rules.js
// @include js/extras/batch-replace-dialog.js
// @include js/extras/unicode-invisible-inspector.js
// @include js/extras/invisible-pane-view.js
// @include js/extras/markdown-table-tools.js
// @include js/extras/markdown-table-actions.js
// @include js/core/csv-write-safe-pure.js
// @include js/extras/transform-recipe-ops.js
// @include js/extras/transform-recipe-runner.js
// @include js/extras/my-ops-runner.js
// @include js/extras/my-ops-use.js
// @include js/extras/recipe-op-and-store.js
// @include js/extras/recipe-pane-view.js
// @include js/extras/regex-tester-core.js
// @include js/extras/regex-tester-op.js
// @include js/extras/regex-tester-pane-view.js
// @include js/extras/run-code-pane-view.js
// @include js/extras/code-snippet-to-image.js
// @include js/extras/code-image-op-and-pane.js
// @include js/extras/syntax-check-op-and-pane.js
// Data (phase 14b): Blob Worker host · SQL on tabs + SQLite file (sql.js) · fake data · xlsx / docx viewer (SheetJS mini, mammoth); the libraries load into the worker on first use.
// @include js/i18n/en-one-editor-data-sql-office-strings.js
// @include styles/data-sql-fake-office-panes.css
// @include js/core/blob-worker-host.js
// @include js/extras/sql-on-tabs-pure.js
// @include js/i18n/en-one-editor-phase-29-strings.js
// @include js/core/xlsx-write-pure.js
// @include js/extras/xlsx-source-read-pure.js
// @include js/extras/xlsx-export.js
// @include js/core/docx-package-parts-pure.js
// @include js/core/docx-write-pure.js
// @include js/extras/docx-export-dialog.js
// @include js/extras/sql-on-tabs-op-and-worker.js
// @include js/extras/sql-on-tabs-pane-view.js
// @include js/extras/fake-data-from-json-schema-pure.js
// @include js/extras/fake-data-op-and-pane.js
// @include js/extras/office-xlsx-docx-viewer.js
// @include js/extras/data-files-demos.js
// @include js/extras/power-tools-demos.js
// @include js/extras/power-tools-ops.js
// Log + domain (phase 14c): log merge in a Blob Worker + histogram, FIX order lifecycle + sequence diagram, SWIFT MT dictionary + detail.
// @include js/i18n/en-one-editor-log-domain-strings.js
// @include styles/log-domain-panes.css
// @include js/log/log-merge-timeline-pure.js
// @include js/log/log-merge-op-and-worker.js
// @include js/log/log-merge-pane-view.js
// @include js/log/fix-order-lifecycle-pure.js
// @include js/log/fix-order-lifecycle-op-and-pane.js
// @include js/log/swift-mt-tag-dictionary-data.js
// @include js/log/swift-mt-parse-pure.js
// @include js/log/swift-mt-detail-op-and-pane.js
// @include js/log/log-domain-demos.js
// Dev tools (phase 14d): cURL ⇄ code, X.509 + protobuf decode, OpenAPI docs — pure models + ops / panes.
// @include js/i18n/en-one-editor-devtools-14d-strings.js
// @include styles/curl-x509-openapi-panes.css
// @include js/devtools/curl-parse-and-codegen-pure.js
// @include js/devtools/curl-request-codegen-pure.js
// @include js/devtools/curl-convert-op-and-pane.js
// @include js/devtools/x509-der-decode-pure.js
// @include js/devtools/protobuf-wire-decode-pure.js
// @include js/devtools/x509-protobuf-op-and-pane.js
// @include js/extras/openapi-doc-model-pure.js
// @include js/extras/openapi-doc-op-and-pane.js
// @include js/devtools/curl-x509-protobuf-openapi-demos.js
// Compare / Git (phase 14e): conflict block widget (markers scanned on the main page), unified patch view + apply + export.
// @include js/i18n/en-one-editor-git-14e-strings.js
// @include styles/git-conflict-patch-panes.css
// @include js/editor/git-conflict-resolver.js
// @include js/extras/unified-patch-pure.js
// @include js/extras/unified-patch-op-and-pane.js
// @include js/editor/git-conflict-patch-demos.js
// File + on-device AI (phase 14f): checksum (SHA-1/256/512 native or in a Blob Worker) + sum file check, split / join files, Chrome built-in AI ops.
// @include js/i18n/en-one-editor-file-ai-14f-strings.js
// @include styles/file-checksum-split-join-ai.css
// @include js/extras/file-checksum-sha-pure.js
// @include js/extras/file-split-join-pure.js
// @include js/extras/explorer-file-checksum.js
// @include js/extras/checksum-verify-op-and-pane.js
// @include js/extras/explorer-split-join-files.js
// @include js/devtools/on-device-ai-ops.js
// @include js/extras/file-checksum-demos.js
// Text & list tools + encoders (phase 15a): wrap / join lines, extract URL·e-mail·IP, slug, HTML → text, numbers → words, word frequency, Base32/58/85 · HMAC · UUID v7 / ULID · CIDR · chmod.
// @include js/i18n/en-one-editor-text-utils-15a-strings.js
// @include styles/text-utilities-dialog.css
// @include js/extras/wrap-join-lines-pure.js
// @include js/extras/extract-urls-emails-ips-pure.js
// @include js/extras/slug-and-html-to-text-pure.js
// @include js/extras/number-to-words-vi-en-pure.js
// @include js/extras/word-frequency-pure.js
// @include js/devtools/base-n-hmac-uuid7-cidr-chmod-pure.js
// @include js/extras/text-utility-tools.js
// @include js/extras/text-tool-options-dialog.js
// @include js/devtools/encoder-selection-actions.js
// @include js/extras/text-utilities-demos.js
// Code formatters (phase 15b): gofmt · clang-format · ruff, WASM in a Blob Worker per engine (tools/vendor/code-formatter-*).
// @include js/i18n/en-one-editor-code-formatters-15b-strings.js
// @include js/format/wasm-code-formatters.js
// @include js/format/code-formatter-demos.js
// Tables & data (phase 15c): compare 2 tables by key + Match & Fill (worker > 50k lines), transpose · pivot · unpivot · dedupe, JSONL, TOML ⇄ JSON (tools/vendor/smol-toml-*), .env matrix (masked).
// @include js/i18n/en-one-editor-tables-data-15c-strings.js
// @include styles/table-compare-env-panes.css
// @include js/extras/table-compare-by-key-pure.js
// @include js/extras/table-transpose-pivot-pure.js
// @include js/extras/jsonl-toml-env-tools-pure.js
// @include js/extras/table-compare-op-and-worker.js
// @include js/extras/table-compare-pane-view.js
// @include js/extras/env-compare-op-and-pane.js
// @include js/extras/table-jsonl-toml-text-tools.js
// @include js/extras/tables-data-15c-demos.js
// API & web (phase 15d): HAR viewer (worker > 20 MB), JSON Schema check (tools/vendor/cfworker-json-schema-*), OpenAPI breaking diff, .eml viewer (MIME, sandboxed HTML).
// @include js/i18n/en-one-editor-api-web-15d-strings.js
// @include styles/har-schema-openapi-eml-panes.css
// @include js/extras/har-model-pure.js
// @include js/extras/har-viewer-op-and-pane.js
// @include js/extras/json-schema-validate-pure.js
// @include js/extras/json-schema-validate-op-and-pane.js
// @include js/extras/openapi-breaking-diff-pure.js
// @include js/extras/openapi-diff-op-and-pane.js
// @include js/extras/eml-mime-parse-pure.js
// @include js/extras/eml-viewer-op-and-pane.js
// @include js/extras/api-web-15d-demos.js
// Share QR + images (phase 15e): QR of the share link / a selection (tools/vendor/qrcode-generator-*), Explorer pictures → WebP / JPEG / PNG + resize (Blob Worker, OffscreenCanvas).
// @include js/i18n/en-one-editor-qr-image-15e-strings.js
// @include styles/qr-image-dialogs.css
// @include js/extras/qr-code-svg-matrix-pure.js
// @include js/extras/share-link-qr-dialog.js
// @include js/extras/image-convert-plan-pure.js
// @include js/extras/explorer-image-convert-resize.js
// @include js/extras/qr-image-15e-demos.js
// Image tab OCR: Tesseract (tools/vendor/tesseract-ocr-*, eng + vie) in a Blob Worker → text tab; Explorer "Ảnh ▸ Lấy text".
// @include js/i18n/en-one-editor-image-ocr-strings.js
// @include js/extras/image-ocr-plan-pure.js
// @include js/extras/image-ocr-worker-and-text-tab.js
// @include js/extras/image-ocr-demos.js
// PDF tab (phase 18b–e): pdf.js view + page edits, crop / halves / N-up, split / merge, stamps / signatures / form / bookmarks, compress / pictures, pdf-lib build in a Blob Worker; PdfTab in the main page routes here.
// @include js/i18n/en-one-editor-pdf-strings.js
// @include js/i18n/en-one-editor-pdf-text-strings.js
// @include js/i18n/en-one-editor-pdf-security-strings.js
// @include js/pdf/pdf-page-range-parse-pure.js
// @include js/pdf/pdf-page-model-pure.js
// @include js/pdf/pdf-page-geometry-pure.js
// @include js/pdf/pdf-split-plan-pure.js
// @include js/pdf/pdf-stamp-layout-pure.js
// @include js/pdf/pdf-outline-tree-pure.js
// @include js/pdf/pdf-write-form-outline-marks-worker.js
// @include js/pdf/pdf-image-pure.js
// @include js/pdf/pdf-image-worker-ops.js
// @include js/pdf/pdf-text-pure.js
// @include js/pdf/pdf-text-worker-ops.js
// @include js/pdf/pdf-security-pure.js
// @include js/pdf/pdf-security-worker-parts.js
// @include js/pdf/pdfjs-loader-and-worker-port.js
// @include js/pdf/pdf-build-from-page-model.js
// @include js/pdf/pdf-doc-state-outline-form.js
// @include js/pdf/pdf-tab-thumbnail-grid.js
// @include js/pdf/pdf-tab-page-viewer.js
// @include js/pdf/pdf-tab-toolbar-and-menus.js
// @include js/pdf/pdf-page-layout-actions.js
// @include js/pdf/pdf-output-zip-or-folder.js
// @include js/pdf/pdf-split-merge-dialogs.js
// @include js/pdf/pdf-render-pages-to-images.js
// @include js/pdf/pdf-compress-dialog.js
// @include js/pdf/pdf-image-export-dialogs.js
// @include js/pdf/images-to-pdf.js
// @include js/pdf/pdf-text-extract-and-ocr.js
// @include js/pdf/pdf-searchable-ocr-layer.js
// @include js/pdf/pdf-search-find-bar.js
// @include js/pdf/pdf-compare-text-and-visual.js
// @include js/pdf/pdf-inspector-report.js
// @include js/pdf/pdf-security-password-metadata.js
// @include js/pdf/pdf-sanitize-dialog.js
// @include js/pdf/pdf-redact-raster.js
// @include js/pdf/pdf-repair-and-blank-pages.js
// @include js/pdf/pdf-signature-pad.js
// @include js/pdf/pdf-signature-place.js
// @include js/pdf/pdf-stamp-dialog.js
// @include js/pdf/pdf-side-pane-form.js
// @include js/pdf/pdf-side-pane-outline.js
// @include js/pdf/pdf-tab-view.js
// @include js/pdf/pdf-demos.js
// @include js/pdf/pdf-demos-text.js
// Explorer tar / gzip (phase 11d): Tar for ExplorerArchive.
// @include js/core/tar-gzip-archive-pure.js
// Explorer find & compare (phase 11e): advanced file search, duplicate files, folder compare + one-way sync for FileTools / the 🔎 tab.
// @include js/core/explorer-folder-compare-pure.js
// @include js/core/explorer-search-duplicates-pure.js
// @include js/extras/explorer-scan-walk.js
// @include js/extras/explorer-advanced-file-search.js
// @include js/extras/explorer-duplicate-file-finder.js
// @include js/extras/explorer-folder-compare.js
// @include js/extras/explorer-folder-sync-apply.js
// Profile backup (phase 14a): export / import settings, library, notes as one .json.gz.
// @include js/core/profile-backup-pure.js
// @include js/workbench/profile-backup-actions.js
// Keyboard shortcuts (phase 14g): ⚙ table of commands × keys, key capture, clash handling (overrides applied by Commands / KeyStore in the main file).
// @include js/i18n/en-one-editor-keybindings-14g-strings.js
// @include js/i18n/en-one-editor-phase14-review-fixes-strings.js
// @include js/i18n/en-one-editor-phase16-cleanup-strings.js
// @include styles/keybinding-editor.css
// @include js/workbench/keybinding-editor-view.js
// Groups A, B, C (2026-12-24): Multi-Rename, Archive Browser, Smart Anonymizer, Git Log/Blame, Image Annotate, SQL DDL → ERD/Struct, Markdown Slides, 3-way Merge.
// @include js/i18n/en-one-editor-groups-abc-strings.js
// @include styles/groups-abc-features.css
// @include js/core/multi-rename-pure.js
// @include js/extras/explorer-multi-rename.js
// @include js/extras/archive-browser-tab.js
// @include js/extras/smart-anonymizer-pure.js
// @include js/extras/smart-anonymizer-op-and-pane.js
// @include js/core/git-log-blame-pure.js
// @include js/core/line-diff-anchored-pure.js
// @include js/extras/git-history-reader.js
// @include js/extras/git-log-blame.js
// @include js/extras/git-compare-refs-bar.js
// @include js/extras/git-history-detail-view.js
// @include js/extras/git-history-tab-view.js
// @include js/extras/image-tab-annotate.js
// @include js/core/sql-ddl-tokenizer-pure.js
// @include js/core/sql-ddl-column-parser-pure.js
// @include js/core/sql-ddl-script-parser-pure.js
// @include js/core/sql-ddl-to-dbml-pure.js
// @include js/extras/sql-ddl-to-erd-pure.js
// @include js/extras/sql-ddl-op-and-pane.js
// @include js/preview/preview-view-slides.js
// @include js/extras/three-way-merge-pane.js
// Phase 19 (debug flow): SQL log → runnable SQL, template + table.
// @include js/i18n/en-one-editor-debug-flow-19-strings.js
// @include styles/debug-flow-19.css
// @include js/extras/sql-log-params-inline-pure.js
// @include js/extras/sql-log-params-value-readers-pure.js
// @include js/extras/sql-log-params-parse-pure.js
// @include js/extras/sql-log-params-op.js
// @include js/extras/template-fill-pure.js
// @include js/extras/template-fill-op-and-pane.js
// @include js/log/log-pattern-cluster-pure.js
// @include js/log/log-pattern-op-and-worker.js
// @include js/log/log-pattern-pane-view.js
// @include js/core/symbol-extract-by-language-pure.js
// @include js/extras/folder-symbol-index.js
// @include js/extras/go-to-definition.js
// @include js/extras/debug-flow-19-demos.js
// Phase 20 (safe editing): replace preview of Find in files, 3-way merge with the file on disk, workspace templates.
// @include js/i18n/en-one-editor-phase-20-strings.js
// @include styles/phase-20-dialogs.css
// @include js/extras/replace-preview-dialog.js
// @include js/extras/disk-conflict-merge-dialog.js
// @include js/core/workspace-template-pure.js
// @include js/extras/workspace-templates-dialog.js
// @include js/extras/phase-20-demos.js
// Phase 21 (data automation): data generator with rules, batch recipes, reconciliation.
// @include js/i18n/en-one-editor-phase-21-strings.js
// @include styles/phase-21-data.css
// @include js/extras/data-gen-engine-pure.js
// @include js/extras/data-gen-write-pure.js
// @include js/extras/data-gen-spec-pure.js
// @include js/extras/data-gen-op-and-pane.js
// @include js/i18n/en-one-editor-phase-22-strings.js
// @include js/log/log-trace-latency-pure.js
// @include js/log/log-trace-report-text.js
// @include js/log/log-trace-op-and-worker.js
// @include js/log/log-trace-pane-view.js
// @include styles/phase-22-trace.css
// @include js/extras/phase-22-demos.js
// Phase 27 (whole large logs): filter of the whole file, cut by time.
// @include js/i18n/en-one-editor-phase-27-strings.js
// @include js/log/big-log-scan-pure.js
// @include js/log/log-cut-pure.js
// @include js/log/big-log-op-and-worker.js
// @include js/log/log-cut-op-and-pane.js
// @include js/log/log-cut-demos.js
// Phase 28: SQL check before running, from a log line to the source.
// @include js/i18n/en-one-editor-phase-28-strings.js
// @include styles/phase-28-sql-check.css
// @include js/extras/sql-dml-preview-pure.js
// @include js/extras/sql-check-op-and-pane.js
// @include js/extras/source-location-jump.js
// @include js/extras/phase-28-demos.js
// @include js/extras/phase-29-demos.js
// Phase 30: execution plans, comparing two schemas.
// @include js/i18n/en-one-editor-phase-30-strings.js
// @include styles/phase-30-sql.css
// @include js/extras/sql-plan-mssql-read-pure.js
// @include js/extras/sql-plan-postgres-read-pure.js
// @include js/extras/sql-plan-model-pure.js
// @include js/extras/sql-plan-report-text.js
// @include js/extras/sql-plan-op-and-pane.js
// @include js/core/schema-type-normalize-pure.js
// @include js/extras/sql-schema-read-pure.js
// @include js/core/schema-diff-pure.js
// @include js/core/schema-alter-script-pure.js
// @include js/extras/schema-diff-report-text.js
// @include js/extras/schema-diff-op.js
// @include js/extras/schema-diff-pane.js
// @include js/extras/phase-30-plan-demos.js
// @include js/extras/phase-30-schema-demos.js
// Phase 31: my operations.
// @include js/i18n/en-one-editor-phase-31-strings.js
// @include styles/phase-31-my-ops.css
// @include js/extras/my-ops-samples.js
// @include js/extras/saved-configs-store.js
// @include js/extras/data-reconcile-normalize-pure.js
// @include js/extras/data-reconcile-engine-pure.js
// @include js/extras/data-reconcile-op-and-worker.js
// @include js/extras/data-reconcile-pane-view.js
// Phase 32: guide tab.
// @include js/i18n/en-one-editor-phase-32-strings.js
// @include styles/phase-32-guide.css
// @include js/extras/task-guide-data.js
// @include js/extras/whats-new-data.js
// @include js/extras/guide-tab-view.js
// Phase 23: dashboard.
// @include js/i18n/en-one-editor-phase-23-strings.js
// @include styles/phase-23-dashboard.css
// @include js/extras/dashboard-data-pure.js
// @include js/extras/dashboard-svg-pure.js
// @include js/extras/dashboard-export-html.js
// @include js/extras/dashboard-op.js
// @include js/extras/dashboard-pane-view.js
// @include js/extras/phase-23-demos.js
// Phase 24: knowledge base on top of the notes.
// @include js/i18n/en-one-editor-phase-24-strings.js
// @include styles/phase-24-notes.css
// @include js/extras/note-index-pure.js
// @include js/extras/note-index-and-daily.js
// @include js/extras/note-graph-op-and-pane.js
// @include js/extras/note-site-export.js
// @include js/extras/note-side-panel.js
// @include js/extras/phase-24-demos.js
// Phase 25: API Test Studio (offline).
// @include js/i18n/en-one-editor-phase-25-strings.js
// @include styles/phase-25-api-test.css
// @include js/extras/secret-text-scan-pure.js
// @include js/extras/api-test-evaluate-pure.js
// @include js/extras/api-test-model-pure.js
// @include js/extras/api-test-import-pure.js
// @include js/extras/api-test-send-pure.js
// @include js/extras/api-test-op.js
// @include js/extras/api-test-send.js
// @include js/extras/api-test-request-form.js
// @include js/extras/api-test-pane-view.js
// @include js/extras/phase-25-demos.js
// @include js/extras/recipe-batch-pure.js
// The recipe modules once more, as one function whose source text goes into a Blob Worker (a page on file:// cannot fetch its own scripts).
function recipeWorkerScope(T, I18n) {
  // @include ../data-workbench/js/core/text-utils.js
  // @include ../data-workbench/js/parsers/json-tolerant-parser.js
  // @include js/notepadpp/line-and-text-operations.js
  // @include js/devtools/uuid-epoch-base-tools.js
  // @include js/devtools/string-escape-url-tools.js
  // @include js/devtools/base-n-hmac-uuid7-cidr-chmod-pure.js
  // @include js/devtools/jwt-decode.js
  // @include js/devtools/devtools-report-ops.js
  // @include js/devtools/x509-der-decode-pure.js
  // @include js/devtools/protobuf-wire-decode-pure.js
  // @include js/devtools/x509-protobuf-op-and-pane.js
  // @include js/extras/smart-anonymizer-pure.js
  // @include js/core/csv-write-safe-pure.js
  // @include js/extras/transform-recipe-ops.js
  // @include js/extras/transform-recipe-runner.js
  return { RecipeOps, RecipeRun };
}
// @include js/extras/recipe-batch-runner.js
// @include js/extras/recipe-batch-dialog.js
// @include js/extras/phase-21-demos.js
