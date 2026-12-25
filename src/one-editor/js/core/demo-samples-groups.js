// The 9 job groups shared by the Samples list and the 📖 "Tôi muốn…" tab, and the one group of each demo key (node test: every demo in exactly one group).
const DemoGroups = (() => {
  const LIST = [["log", "Log & sự cố"], ["sql", "SQL & database"], ["table", "Bảng & đối soát"], ["api", "API & web"], ["text", "Văn bản & ghi chú"], ["diff", "So sánh & Git"], ["media", "PDF & ảnh"], ["file", "File & folder"], ["auto", "Tự động hoá"]];
  const KEYS = {
    log: "log-filter log-patterns log-patterns-no-time log-cut log-cut-no-time log-merge trace-latency trace-latency-errors log-to-code log-to-code-missing fix-hover fix-lifecycle swift-mt540",
    sql: "sql-check sql-check-clean sql-from-log sql-from-log-broken sql-plan-mssql sql-plan-pg sql-plan-broken schema-diff-mssql schema-diff-pg schema-diff-broken sql-from-data sql-join sqlite-db wrap-sql-in data-gen-ddl data-gen-errors data-gen-sample syntax-tsql dbml",
    table: "reconcile-group reconcile-errors table-compare-key table-pivot dashboard-sales dashboard-errors table rainbow-csv column-csv xlsx-sheets xlsx-export fake-data-schema jsonl-lines jsonpath xpath json-tree",
    api: "api-studio api-postman api-studio-broken curl-convert har-viewer openapi-petstore openapi-diff output-link json-broken json-to-types json-schema json-schema-validate toml-json lint-yaml jwt url-query x509-pem protobuf-raw encoders-hmac-cidr recipe-base64-gzip-json dev-numbers html run-html run-js emmet-html",
    text: "js multi-tab split-2x2 markdown markdown-mermaid markdown-table outline-md text-format docx-export mermaid-flow mermaid-chart mermaid-error plantuml-seq d2 svg drawio translate-en-vi translate-vi-en dictionary-selection dictionary-word translate-web-page knowledge-base knowledge-base-broken format-mixed format-go format-cpp-clang format-python-ruff syntax-go sort-dedupe case-styles extract-ips-urls slug-html-text number-words-vi html-to-md unicode-invisible regex token-styles sticky-scroll bookmarks clipboard-history",
    diff: "compare compare-json env-compare git-conflict patch-apply timeline-snapshots disk-merge disk-merge-conflict",
    media: "pdf pdf-broken pdf-locked pdf-merge pdf-sign pdf-photos pdf-from-images pdf-scan pdf-compare pdf-secure image-ocr image-convert image-broken code-image",
    file: "explorer-folder explorer-display explorer-commander explorer-search explorer-file-ops large windows-1258 crlf-mixed checksum-verify eml-viewer go-to-definition go-to-definition-missing replace-preview replace-preview-empty-match problems-lint todo-tags share-qr profile-backup",
    auto: "macro batch-replace recipe-batch template-fill template-fill-broken my-op-utc my-op-json my-op-order my-op-syntax my-op-throws cron smart-paste keybindings workspace-templates",
  };
  const at = new Map(Object.entries(KEYS).flatMap(([g, keys]) => keys.split(" ").map(k => [k, g])));
  return { LIST, KEYS, of: key => at.get(key) };
})();