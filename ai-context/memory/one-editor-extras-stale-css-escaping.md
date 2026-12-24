---
applies-to: all
date: 2026-12-24
service: workspace
tags: [one-editor, powershell, build, stale, css]
---
# One Editor · STALE ở CSS nhúng trong extras

**Triệu chứng** — `pwsh scripts/build-single-file-tool.ps1 -Tool one-editor -Check` báo riêng `tools/one-editor-extras.js` lệch dù HTML chính và sandbox khớp.

**Nguyên nhân đã gặp** — Tại `da9f9e7`, 11 dòng chèn style khác cách escape ký tự như `\u003e` và `>`. Hàm `Expand-Includes` dùng `ConvertTo-Json` cho CSS nhúng. Windows PowerShell 5.1 và pwsh có thể tạo chuỗi khác nhau dù CSS giải mã giống nhau.

**Cách kiểm** — So phần JS trước, rồi so giá trị chuỗi CSS sau giải mã. Khi có thay đổi khác, kiểm tiếp nguồn tương ứng. Dùng cùng `pwsh` cho build và `-Check`. Tại `77bf688`, cả ba file đều khớp. Không bỏ qua STALE chỉ vì từng gặp trường hợp này.
