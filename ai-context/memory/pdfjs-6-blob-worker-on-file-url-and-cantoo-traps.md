---
applies-to: all
date: 2026-12-23
service: workspace
tags: [one-editor, pdf, pdfjs, pdf-lib, blob-worker, file-url, csp, vendor]
---
# pdf.js 6 trên `file://` (Blob Worker) + bẫy @cantoo/pdf-lib

- **Triệu chứng:** pdf.js 6.x chỉ có `.mjs`, `import()` / `new Worker(src, {type:"module"})` hỏng trên `file://`; đặt `standardFontDataUrl` hay `cMapUrl` ⇒ console `Loading the font 'mem:/LiberationSans-Regular.ttf' violates … font-src`; `doc.destroy is not a function`; cantoo `encrypt()` ra file cấm in / sao chép; PDF user password rỗng vẫn báo "encrypted"; ảnh vẽ bằng `drawObject(tag)` không hiện.
- **Nguyên nhân:** worker pdf.js có static block tự `initializeFromPort(self)` khi ở worker scope; mọi URL tài nguyên pdf.js (font, cmap, wasm) được fetch hoặc gắn vào `url(…)` của FontFace; 6.x bỏ `PDFDocumentProxy.destroy`; cantoo mặc định `P = -3904` khi thiếu `permissions` và không tự thử mật khẩu rỗng; `page.node.newXObject(tag)` trả tên có hậu tố.
- **Cách xử lý đúng:** esbuild bọc worker thành IIFE trong `OEWorkerLibs.pdfjsWorker` (`scripts/vendor-one-editor-pdf-libraries.ps1`), trang tạo `new Worker(blob("(" + fn + ")()"))` rồi `pdfjsLib.GlobalWorkerOptions.workerPort = worker` (không gọi `initializeFromPort` thêm, không dùng `BlobWorker.create`). `getDocument({ data: copy, useWorkerFetch: false, BinaryDataFactory: <class có fetch({kind, filename})>, wasmUrl: "mem:/", enableScripting: false })` — KHÔNG đặt `standardFontDataUrl` / `cMapUrl` (font không nhúng tự dùng font hệ thống); wasm JBIG2/JPX trả bytes từ `OEWorkerLibs.pdfjsWasm` khi worker xin (ICC qcms thì không cấp được). Đóng: `doc.loadingTask.destroy()`. Cantoo: luôn truyền `permissions`, thử `{ password: "" }` trước khi hỏi, dùng tên trả về của `newXObject`. File cắt cụt: cantoo dựng lại được khi pdf.js báo `InvalidPDFException`. Ghi file lớn trong Worker (heap ~3× cỡ file). Bằng chứng + script spike: `plans/261118-0209-one-editor/phase-18-pdf-toolkit-offline.md` mục Bàn giao 18a.
