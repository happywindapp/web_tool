// Data of the 📖 "Tôi muốn…" tab: jobs in the user's words, not feature names. [group, sentence, search words without accents, { op: ids | cmd: ids, any: runs without an open tab, two: needs the other view too, on: fitting languages / "@kind" (none = every text tab), hint: where it is when no button can do it, demo }]. English: en-one-editor-phase-32-strings.js.
const TaskGuide = (() => {
  const LOGS = "Log|Plain Text", TABLE = "CSV|TSV|JSON", JSN = "JSON", SQL = "SQL|Plain Text";
  const PDF = { cmd: "openFiles", any: true, hint: "Mở file PDF, rồi dùng thanh công cụ của tab PDF" };
  const LIST = [
    ["log", "Tìm request chậm nhất trong log", "trace latency p95 p99 waterfall traceid performance do tre slow", { op: "trace-latency", on: LOGS, demo: "trace-latency" }],
    ["log", "Tìm lỗi mới xuất hiện so với log hôm trước", "log pattern gom mau so 2 log new error exception", { op: "log-patterns", on: LOGS, demo: "log-patterns" }],
    ["log", "Chỉ giữ lại các dòng ERROR, WARN trong log", "loc filter grep regex", { op: "filter", on: LOGS, demo: "log-filter" }],
    ["log", "Cắt đoạn log quanh thời điểm xảy ra lỗi", "khoang gio time range cut slice", { op: "log-cut", on: LOGS, demo: "log-cut" }],
    ["log", "Gộp log của nhiều server theo đúng thứ tự thời gian", "merge histogram timeline", { op: "log-merge", on: LOGS, demo: "log-merge" }],
    ["log", "Từ dòng lỗi trong log mở đúng dòng code", "stack trace exception source nhay toi code", { cmd: "openSource", on: LOGS, demo: "log-to-code" }],
    ["log", "Xem file log đang được ghi thêm liên tục", "tail -f theo doi live follow", { cmd: "tail" }],
    ["log", "Mở và tìm trong file log vài trăm MB tới vài GB", "file lon big large giga log.gz", { cmd: "openFiles", any: true }],
    ["log", "Đọc message FIX: mỗi tag nghĩa là gì", "fix 4.4 tag 35 parser", { op: "fix-detail", on: "FIX|Log|Plain Text", demo: "fix-hover" }],
    ["log", "Theo một lệnh từ lúc đặt tới lúc khớp qua log FIX", "fix lifecycle vong doi lenh order new filled", { op: "fix-lifecycle", on: "FIX|Log|Plain Text", demo: "fix-lifecycle" }],
    ["log", "Đọc điện SWIFT MT và kiểm cấu trúc điện", "fin mt540 mt598 iso 15022", { op: "swift-detail", on: "SWIFT MT|Plain Text", demo: "swift-mt540" }],

    ["sql", "Lấy câu SQL chạy được từ log của ứng dụng", "inline param tham so hibernate gorm", { op: "sql-inline-params", on: "Log|Plain Text|SQL", demo: "sql-from-log" }],
    ["sql", "Kiểm script SQL trước khi chạy trên production", "thieu where delete update drop canh bao an toan", { op: "sql-check", on: SQL, demo: "sql-check" }],
    ["sql", "Tìm vì sao câu SQL chạy chậm", "execution plan explain sqlplan index scan slow query", { op: "sql-plan", on: "XML|JSON|SQL|Plain Text", demo: "sql-plan-mssql" }],
    ["sql", "So cấu trúc bảng giữa hai môi trường và sinh lệnh ALTER", "schema diff ddl migration", { op: "schema-diff", on: SQL + "|CSV|TSV", demo: "schema-diff-mssql" }],
    ["sql", "Vẽ sơ đồ quan hệ từ câu CREATE TABLE", "erd ddl struct so do bang", { op: "sql-erd", on: SQL }],
    ["sql", "Tạo câu INSERT hoặc UPDATE từ bảng CSV, JSON", "sinh sql import", { op: "sql-insert sql-update", on: TABLE, demo: "sql-from-data" }],
    ["sql", "Dùng SQL để JOIN và tính tổng trên file CSV", "query select group by sqlite db", { op: "sql-query", on: TABLE, demo: "sql-join" }],
    ["sql", "Tạo dữ liệu test cho nhiều bảng có khoá ngoại", "seed data generator foreign key ddl", { op: "data-gen", on: "SQL|JSON|Plain Text", demo: "data-gen-ddl" }],
    ["sql", "Biến một cột mã thành điều kiện IN (…)", "boc noi dong wrap join list id", { op: "wrap-lines", on: "Plain Text|CSV|TSV", demo: "wrap-sql-in" }],

    ["table", "Đối soát hai danh sách: dòng nào khớp, lệch, thiếu", "doi chieu reconciliation sao ke so cai match", { op: "reconcile", on: TABLE, demo: "reconcile-group" }],
    ["table", "So hai file CSV theo cột khoá", "table compare diff excel vlookup", { op: "table-compare", on: TABLE, demo: "table-compare-key" }],
    ["table", "Vẽ biểu đồ từ bảng số liệu", "dashboard chart bar line pie report", { op: "dashboard", on: TABLE, demo: "dashboard-sales" }],
    ["table", "Tổng hợp bảng theo nhóm như PivotTable", "pivot unpivot transpose chuyen vi bo trung", { op: "table-ops", on: TABLE, demo: "table-pivot" }],
    ["table", "Xem file Excel, Word mà không cần mở Office", "xlsx docx viewer", { cmd: "openFiles", any: true, also: "office", demo: "xlsx-sheets" }],
    ["table", "Xuất bảng ra Excel, giữ số 0 ở đầu và số dài", "xlsx export", { cmd: "exportXlsx", on: TABLE + "|Markdown", demo: "xlsx-export" }],
    ["table", "Xem CSV thành bảng, sắp xếp và lọc được", "preview grid tsv", { op: "preview", on: TABLE, demo: "table" }],
    ["table", "Đổi qua lại giữa JSON, YAML, XML và CSV", "convert chuyen doi", { op: "to-json to-yaml to-xml to-csv", on: "JSON|YAML|XML|CSV|TSV", demo: "table" }],
    ["table", "Đọc file mà mỗi dòng là một JSON", "jsonl ndjson", { op: "jsonl", on: "JSON|Plain Text|Log", demo: "jsonl-lines" }],
    ["table", "Tạo dữ liệu giả để chạy thử", "fake mock data ho ten", { op: "fake-data", on: JSN, demo: "fake-data-schema" }],
    ["table", "Lấy vài giá trị cần thiết trong JSON, XML lớn", "jsonpath xpath query tree cay", { op: "query tree", on: "JSON|XML", demo: "jsonpath" }],

    ["api", "Làm JSON dễ đọc, hoặc gom về một dòng", "format pretty minify beautify", { op: "json-pretty json-minify", on: JSN, demo: "output-link" }],
    ["api", "Tìm chỗ sai khiến JSON không đọc được", "json error loi cu phap fix broken", { op: "json-pretty", on: "JSON|Plain Text", demo: "json-broken" }],
    ["api", "Tạo struct, class, interface từ JSON mẫu", "go typescript c# java c++ type sinh kieu", { op: "to-go to-ts to-cs to-java to-cpp", on: JSN, demo: "json-to-types" }],
    ["api", "Tạo JSON Schema từ JSON mẫu", "2020-12 generate", { op: "json-schema", on: JSN, demo: "json-schema" }],
    ["api", "Kiểm JSON có đúng schema không", "validate json schema", { op: "schema-validate", on: JSN, demo: "json-schema-validate" }],
    ["api", "Đổi lệnh cURL thành code, hoặc ngược lại", "fetch axios python requests go powershell http", { op: "curl-convert", on: "Shell|Plain Text|JavaScript|PowerShell", demo: "curl-convert" }],
    ["api", "Gửi thử request và kiểm response trả về", "postman test api http call", { op: "api-studio", on: "Shell|Plain Text|JSON|YAML", demo: "api-postman" }],
    ["api", "So response API giữa UAT và production", "compare environment moi truong har", { op: "api-studio", on: "Shell|Plain Text|JSON|YAML", demo: "api-studio" }],
    ["api", "Xem trang web gọi request nào chậm hoặc lỗi", "har devtools network waterfall", { op: "har", on: JSN, demo: "har-viewer" }],
    ["api", "Đọc tài liệu API từ file OpenAPI, Swagger", "endpoint docs", { op: "openapi-doc", on: "JSON|YAML", demo: "openapi-petstore" }],
    ["api", "Biết bản API mới có làm hỏng client cũ không", "openapi diff breaking change", { op: "openapi-diff", on: "JSON|YAML", demo: "openapi-diff" }],
    ["api", "Xem bên trong token JWT", "decode giai ma bearer claim", { op: "jwt", on: "Plain Text", demo: "jwt" }],
    ["api", "Tách URL dài thành từng tham số", "query string param link", { op: "url-parts", on: "Plain Text", demo: "url-query" }],
    ["api", "Xem chứng chỉ TLS còn hạn tới ngày nào", "x509 pem ssl certificate expire", { op: "x509", on: "Plain Text", demo: "x509-pem" }],
    ["api", "Đọc dữ liệu Protobuf khi không có file .proto", "grpc hex base64 wire", { op: "protobuf", on: "Plain Text", demo: "protobuf-raw" }],
    ["api", "Giải mã Base64, gzip, URL encode nhiều lớp", "decode recipe cyberchef hash hmac", { op: "recipe", demo: "recipe-base64-gzip-json" }],
    ["api", "Đổi file cấu hình TOML sang JSON và ngược lại", "config convert", { op: "toml-json", on: "TOML|JSON", demo: "toml-json" }],
    ["api", "Đổi số epoch thành ngày giờ", "timestamp unix time", { cmd: "epochLocal", demo: "dev-numbers" }],
    ["api", "Chạy thử một đoạn HTML hoặc JavaScript", "run sandbox console playground", { op: "run-code", on: "HTML|JavaScript", demo: "run-html" }],

    ["text", "Format code cho đúng chuẩn, hoặc nén gọn lại", "prettier gofmt clang ruff beautify minify", { op: "format minify", demo: "format-mixed" }],
    ["text", "Kiểm code có lỗi cú pháp không, không cần chạy", "lint syntax check compile", { op: "syntax-check", on: "Go|Java|Python|SQL|JavaScript|TypeScript|JSX|TSX", demo: "syntax-go" }],
    ["text", "Thử regex xem bắt được những gì", "regular expression tester bieu thuc", { op: "regex", demo: "regex" }],
    ["text", "Viết Markdown và xem trước kết quả", "preview md readme", { op: "md-preview", on: "Markdown", demo: "markdown-mermaid" }],
    ["text", "Xuất tài liệu Markdown ra file Word", "docx export report bao cao", { cmd: "fmtExportWord", on: "Markdown", demo: "docx-export" }],
    ["text", "Vẽ sơ đồ bằng chữ: Mermaid, PlantUML, D2", "diagram flowchart sequence preview", { op: "preview", on: "Mermaid|PlantUML|D2|DBML|Structurizr|Graphviz|Markdown", demo: "mermaid-flow" }],
    ["text", "Biến ghi chú thành sơ đồ tư duy", "mindmap markmap", { op: "markmap", on: "Markdown", demo: "text-format" }],
    ["text", "Trình chiếu slide từ file Markdown", "presentation powerpoint deck", { op: "slides", on: "Markdown" }],
    ["text", "Dịch một đoạn văn Anh sang Việt, Việt sang Anh", "translate english vietnamese tu dien dictionary", { op: "translate", demo: "translate-en-vi" }],
    ["text", "Nhờ AI trên máy tóm tắt, giải thích, sửa câu", "summarize explain proofread chatgpt", { op: "ai-summarize ai-explain ai-proofread" }],
    ["text", "Che thông tin nhạy cảm trước khi gửi cho AI hoặc người khác", "anonymize mask an danh pii redact", { op: "anonymize" }],
    ["text", "Nối các ghi chú với nhau và xem sơ đồ liên kết", "backlinks graph knowledge base obsidian wiki", { cmd: "noteGraph", any: true, also: "note-graph", demo: "knowledge-base" }],
    ["text", "Mở ghi chú của ngày hôm nay", "daily note journal nhat ky", { cmd: "noteDaily", any: true }],
    ["text", "Đặt mật khẩu cho ghi chú", "lock encrypt khoa ma hoa password", { cmd: "noteLock" }],
    ["text", "Vừa gõ vừa tính toán trong ghi chú", "calculator may tinh soulver scratchpad", { cmd: "scratchpadNew", any: true }],
    ["text", "Bỏ các dòng trùng nhau, sắp xếp danh sách", "sort unique dedupe duplicate", { cmd: "line-unique line-sortAsc", demo: "sort-dedupe" }],
    ["text", "Lấy hết email, URL, địa chỉ IP trong một đoạn chữ", "extract trich link ipv4 ipv6", { op: "extract", demo: "extract-ips-urls" }],
    ["text", "Bỏ dấu tiếng Việt để đặt tên file, đường dẫn", "slug ascii", { op: "slug-lines", demo: "slug-html-text" }],
    ["text", "Lấy phần chữ từ mã HTML", "strip tag html to text markdown", { op: "html-to-text html-to-md", on: "HTML", demo: "html-to-md" }],
    ["text", "Đọc số tiền thành chữ", "number to words hoa don dong", { op: "number-words", on: "Plain Text", demo: "number-words-vi" }],
    ["text", "Đếm từ nào xuất hiện nhiều nhất", "word frequency thong ke count", { op: "word-freq", on: "Plain Text|Markdown" }],
    ["text", "Tìm ký tự lạ không nhìn thấy bằng mắt", "invisible zero width nbsp unicode homoglyph", { op: "invisible", demo: "unicode-invisible" }],

    ["diff", "So hai file văn bản hoặc hai đoạn code", "diff compare khac nhau", { cmd: "compare", two: true, demo: "compare" }],
    ["diff", "So hai JSON, bỏ qua thứ tự key", "json diff compare structure", { cmd: "cmpJson", two: true, on: JSN, demo: "compare-json" }],
    ["diff", "Gộp ba phiên bản của một file", "merge 3 way base ours theirs", { cmd: "compare3Way", any: true }],
    ["diff", "Gỡ conflict khi merge Git", "xung dot accept current incoming", { cmd: "conflictNext", demo: "git-conflict" }],
    ["diff", "Xem file patch và áp vào code", "git diff apply unified", { op: "patch-view", on: "diff|Plain Text", demo: "patch-apply" }],
    ["diff", "Xem ai đã sửa từng dòng của file", "git blame history lich su author", { cmd: "gitBlame" }],
    ["diff", "Xem lịch sử commit và so hai nhánh Git", "log branch tag", { cmd: "gitLog", any: true }],
    ["diff", "Tìm biến thiếu giữa các file .env", "environment config dev staging production", { op: "env-compare", on: "Properties files|Plain Text", demo: "env-compare" }],
    ["diff", "Lấy lại bản cũ của file đang sửa", "history timeline restore khoi phuc undo", { cmd: "history", demo: "timeline-snapshots" }],

    ["media", "Gộp nhiều file PDF thành một", "merge combine noi", { ...PDF, demo: "pdf-merge" }],
    ["media", "Xoá, xoay, đổi thứ tự trang PDF", "rotate delete reorder split tach", { ...PDF, demo: "pdf" }],
    ["media", "Ký tên, đóng dấu, điền form trên PDF", "sign signature stamp", { ...PDF, demo: "pdf-sign" }],
    ["media", "Lấy chữ từ PDF scan", "ocr searchable text", { ...PDF, demo: "pdf-scan" }],
    ["media", "Làm file PDF nhẹ hơn", "compress nen giam dung luong", { ...PDF, demo: "pdf-photos" }],
    ["media", "Che thông tin hoặc đặt mật khẩu cho PDF", "redact password sanitize metadata", { ...PDF, demo: "pdf-secure" }],
    ["media", "Tìm chỗ khác nhau giữa hai bản PDF", "compare diff", { ...PDF, demo: "pdf-compare" }],
    ["media", "Gộp nhiều ảnh thành một file PDF", "image to pdf scan", { ...PDF, demo: "pdf-from-images" }],
    ["media", "Lấy chữ từ ảnh chụp màn hình", "ocr screenshot image text", { cmd: "imageOcr", on: "@image", demo: "image-ocr" }],
    ["media", "Vẽ mũi tên, làm mờ một vùng trên ảnh chụp", "annotate blur screenshot chu thich", { cmd: "imageAnnotate", on: "@image" }],
    ["media", "Nén ảnh hoặc đổi định dạng ảnh", "webp jpeg png resize convert", { cmd: "openFiles", any: true, hint: "Mở file ảnh, rồi dùng thanh công cụ của tab ảnh", demo: "image-convert" }],
    ["media", "Chụp đoạn code thành ảnh đẹp để đưa vào slide", "carbon code image png svg", { op: "code-image", demo: "code-image" }],

    ["file", "Tìm và thay chữ trong nhiều file cùng lúc", "find replace search folder", { cmd: "sideReplace", any: true, demo: "replace-preview" }],
    ["file", "Tìm file theo tên, cỡ, ngày; tìm file trùng", "search duplicate explorer", { cmd: "fileSearch", any: true, demo: "explorer-search" }],
    ["file", "Đổi tên nhiều file một lần", "rename batch bulk hang loat", { cmd: "multiRename", on: "@folder" }],
    ["file", "So hai folder và chép phần còn thiếu", "folder compare sync dong bo", { cmd: "folderCompare", two: true, on: "@folder", demo: "explorer-search" }],
    ["file", "Xem bên trong file nén mà không giải nén", "zip tar gz archive", { cmd: "openFolder", any: true, hint: "Mở folder, chuột phải file .zip / .tar.gz trong Explorer ▸ Mở xem file nén" }],
    ["file", "Kiểm file tải về có nguyên vẹn không", "checksum sha256 hash", { op: "checksum-verify", on: "Plain Text", demo: "checksum-verify" }],
    ["file", "Đọc email .eml và lấy file đính kèm", "mail outlook attachment", { op: "eml", on: "Plain Text", demo: "eml-viewer" }],
    ["file", "Sửa chữ tiếng Việt bị lỗi font khi mở file", "encoding windows-1258 utf-8 bang ma", { cmd: "reopen-windows-1258", demo: "windows-1258" }],
    ["file", "Tìm nơi định nghĩa một hàm, một biến", "go to definition symbol", { cmd: "goToDef", demo: "go-to-definition" }],
    ["file", "Gửi mọi tab đang mở cho người khác bằng một link", "share qr chia se noi dung", { cmd: "share", any: true, demo: "share-qr" }],
    ["file", "Sao lưu ghi chú, cài đặt hoặc chuyển sang máy khác", "backup profile export import", { cmd: "profileExport", any: true, demo: "profile-backup" }],

    ["auto", "Điền từng dòng của bảng vào một mẫu chữ", "template mail merge tron thu", { op: "template-fill", demo: "template-fill" }],
    ["auto", "Áp cùng một chuỗi biến đổi cho nhiều file", "recipe batch hang loat", { op: "recipe", demo: "recipe-batch" }],
    ["auto", "Tự viết phép xử lý riêng bằng JavaScript", "my operation script custom function", { cmd: "myOpNew", any: true, demo: "my-op-utc" }],
    ["auto", "Ghi lại thao tác gõ rồi phát lại nhiều lần", "macro record play", { cmd: "macroRecord", demo: "macro" }],
    ["auto", "Thay nhiều cặp chữ trong một lần", "batch replace find", { cmd: "batchReplace", demo: "batch-replace" }],
    ["auto", "Biết lịch cron sẽ chạy vào lúc nào", "schedule crontab job lap lich", { op: "cron", on: "Plain Text|Shell", demo: "cron" }],
    ["auto", "Mở sẵn bộ tab cho một loại công việc", "workspace template khong gian lam viec", { cmd: "workspaceOpen", any: true, demo: "workspace-templates" }],
    ["auto", "Đổi phím tắt theo thói quen của mình", "keyboard shortcut keybinding vim sublime", { cmd: "keybindings", any: true, demo: "keybindings" }],
  ].map(([group, vi, words, x], id) => ({ id, group, vi, words, ops: (x.op || "").split(" ").filter(Boolean), also: x.also, cmds: (x.cmd || "").split(" ").filter(Boolean), any: !!x.any, two: !!x.two, hint: x.hint, on: x.on ? x.on.split("|") : null, demo: x.demo }));

  const names = new Map(DemoGroups.LIST);
  // Operations narrower than their job.
  const ONLY = { minify: ["JSON", "XML", "HTML", "CSS"] };
  const opFits = (id, kind) => !ONLY[id] || ONLY[id].includes(kind);
  const fits = (task, kind) => !!kind && !!(task.ops.length || task.cmds.length && !task.any) && (task.on ? task.on.includes(kind) : kind[0] !== "@");

  const FILLER = new Set("toi muon trong cua cho mot cac nhung va voi i want to the a an in of my".split(" "));
  // Every word must be there; none fits → the tasks with most of the words. A whole word counts more than the start of one, the sentence more than the search words; typed accents break ties ("sổ" is not "so").
  function search(q, tr = s => s) {
    const all = q.toLowerCase().split(/\s+/).filter(Boolean), told = all.filter(w => !FILLER.has(NameMatch.fold(w))), raw = told.length ? told : all, words = raw.map(NameMatch.fold);
    if (!words.length) return [];
    const flat = s => " " + NameMatch.fold(s).replace(/[^\p{L}\p{N}#+]+/gu, " ").trim() + " ", phrase = flat(raw.join(" "));
    const rate = t => {
      const both = t.vi + " " + tr(t.vi), title = flat(both), more = flat([t.words, names.get(t.group), tr(names.get(t.group)), ...t.ops].join(" ")), exact = " " + both.toLowerCase().replace(/[^\p{L}\p{N}#+]+/gu, " ") + " ";
      let hit = 0, score = words.length > 1 && title.includes(phrase) ? 4 : 0;
      words.forEach((w, i) => {
        const whole = title.includes(" " + w + " ");
        const s = whole && exact.includes(" " + raw[i] + " ") ? 6 : more.includes(" " + w + " ") ? 5 : whole ? 4 : title.includes(" " + w) ? 3 : more.includes(" " + w) ? 2 : w.length > 2 && (title + more).includes(w) ? 1 : 0;
        if (s) hit++;
        score += s;
      });
      return { t, hit, score };
    };
    const rated = LIST.map(rate), full = rated.filter(r => r.hit === words.length), most = Math.max(...rated.map(r => r.hit));
    const pool = full.length ? full : rated.filter(r => r.hit === most && r.hit * 2 >= words.length);
    return pool.sort((a, b) => b.score - a.score || a.t.id - b.t.id).map(r => r.t);
  }

  return { LIST, search, fits, opFits };
})();