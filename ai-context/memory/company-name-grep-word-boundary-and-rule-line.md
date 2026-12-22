---
applies-to: all
date: 2026-12-22
service: workspace
tags: [workspace, guardrail, grep, company-name]
---
# Grep tên công ty bị cấm: ranh giới từ, dòng luật viết tách chữ

- **Triệu chứng:** grep chuỗi con không phân biệt hoa thường trả rất nhiều kết quả giả (`touchscreen`, `searchscroll`, chuỗi base64, dữ liệu profile Chrome trong `plans/*/headless/scratch/`), còn grep đúng thì trúng chính dòng luật "Không nêu tên công ty" trong `AGENTS.md`.
- **Nguyên nhân:** tên viết tắt 3 chữ cái là chuỗi con của nhiều từ tiếng Anh; dòng luật ghi thẳng tên để AI khác biết mà tránh.
- **Cách xử lý đúng:** grep theo ranh giới từ (`grep -rIniE "\b<tên>"`, trừ thư mục git, `.template-backup/`, vendor của `tools/`), rồi loại dữ liệu bên thứ ba (profile Chrome scratch). Dòng luật trong `AGENTS.md` viết tách chữ (`H-S-C`, viết liền là tên bị cấm); test dựng regex từ mảng ký tự (xem `src/fin-message-workbench/tests/catalog-schema.test.js`). `plans/` dù gitignore vẫn phải sạch (luật áp cả plan/report) — thay bằng "Công ty chứng khoán".
