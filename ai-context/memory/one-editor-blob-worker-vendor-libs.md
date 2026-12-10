---
applies-to: all
date: 2026-11-25
service: workspace
tags: [one-editor, worker, vendor, csp, file-protocol]
---
# Thư viện nặng chạy trong Blob Worker (`OEWorkerLibs` + `BlobWorker`)

- **Triệu chứng:** cần chạy sql.js / SheetJS / mammoth / checksum file lớn mà không long task > 200 ms; `file://` không cho `new Worker("x.js")` hay fetch `.wasm`.
- **Nguyên nhân:** worker từ URL file bị chặn ở `file://`; CSP thiếu `worker-src blob:` thì rơi về `script-src` ⇒ chặn Blob Worker.
- **Cách xử lý đúng:** file vendor chỉ định nghĩa `OEWorkerLibs.<tên> = function () { var module…; <lib>; return api; }` (sinh bởi `scripts/vendor-one-editor-data-libraries.ps1`); `BlobWorker.create({ libs, code })` (`src/one-editor/js/core/blob-worker-host.js`, trong extras) ghép `"(" + fn + ")()"` + handler thành Blob Worker. CSP có `worker-src blob:`. Cache trong worker (db, workbook) khoá theo `epoch` của worker. Handler test được trong node `vm` với thư viện thật. Tab kết quả 10k dòng CM cũng là long task ⇒ giữ ≤ 1000 dòng, nhiều hơn thì ⬇ tải / mở tab.
