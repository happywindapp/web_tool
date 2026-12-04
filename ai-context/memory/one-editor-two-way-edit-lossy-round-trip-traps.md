---
applies-to: all
date: 2026-12-04
service: workspace
tags: [one-editor, two-way-edit, turndown, json, headless]
---
# Sửa ở View 2 ⇄ View 1: round-trip cả file làm hỏng nguồn

- **Triệu chứng:** gõ 1 ký tự trong preview Markdown (contentEditable) ⇒ View 1 bị viết lại gần cả file: frontmatter `---` thành `* * *` + `## title: …`, mất `<!-- -->`, dòng xuống dòng mềm bị nối, `* x` → `-   x` + dòng trống, `snake_case` → `snake\_case`, căn cột bảng `:--` mất, link tham chiếu `[x][r]` bị inline. Sửa 1 ô bảng / 1 lá cây JSON ⇒ số nguyên lớn khác bị làm tròn (`12345678901234567890` → `…7000`), `1.10` → `1.1`, JSON minify thành pretty.
- **Nguyên nhân:** serialize lại TOÀN BỘ DOM bằng Turndown, hoặc `JSON.parse` → `JSON.stringify` cả file; `minimalChange` chỉ cắt từ chỗ khác đầu tiên tới chỗ khác cuối cùng nên không cứu được khi sai lệch rải khắp file.
- **Cách xử lý đúng:** chỉ thay đúng vùng nguồn của phần đã sửa (block theo `data-line`, ô/giá trị theo offset token), không round-trip cả file. Kiểm bằng headless: gõ 1 ký tự rồi so `TwoWayEdit.minimalChange(before, after)` — vùng thay phải ≈ 1 ký tự. Test fixture phải có frontmatter, comment, soft wrap, `*` bullet, `_em_`, bảng có căn lề, link tham chiếu, số > 2^53.
- **Đã áp dụng (2026-12-04):** `BlockSplice.patch` giữ nguyên byte các khối không đổi + khoảng giữa; MdRender gắn `end` (non-enumerable, không phá deepEqual test) cho span; HTML stamp `data-oe-k` cho con top-level của body, script → `<template>` giữ chỗ, `on*`/`javascript:` cất vào `data-oe-x-*`; `JsonSpan`/`CsvSpan` sửa theo offset, CSV đối chiếu `CsvTool.parse` rồi mới dùng (lệch ⇒ fallback). Phép đi `json-pretty`/`json-minify` cũng phải giữ token (`JsonSpan.reindent`), nếu không output đã mất số lớn thì chiều về vô ích.
- **Iframe sửa HTML:** đừng dựa vào parse/cất `on*` để chặn script — `<svg/onload>`, `<template shadowrootmode>`, `java&#9;script:`, `alt="a>"` đều lách được; dùng meta CSP `script-src 'nonce-X'` (srcdoc kế thừa CSP cha có `'unsafe-inline'`, meta chỉ siết thêm). Tìm `<body>` phải bỏ qua comment + raw-text (`script/style/textarea/title/xmp`).
- **Bẫy test:** MdRender coi list loose khi dòng trống + item list KHÁC (đổi bullet `*`→`-` là list mới) ⇒ serializer thêm dòng trống; preview `li` luôn có `<p>` nếu list loose. Payload test XSS chứa chữ cần dò trong chính thuộc tính ⇒ so nguyên văn nguồn, đừng `includes`. Selection sync bỏ qua tab > 1 MB **cả output** (JSON format phình ~1,35×).
