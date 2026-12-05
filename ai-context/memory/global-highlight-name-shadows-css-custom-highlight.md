---
applies-to: all
date: 2026-12-04
service: workspace
tags: [diagram-editor, data-workbench, css-highlight, selection-sync]
---
# Global `Highlight` của tool che CSS Custom Highlight

- **Triệu chứng:** module dùng chung `TextSelSync` (đồng bộ vùng chọn) chạy đúng ở Data Workbench nhưng ở Diagram Editor `new Highlight(range)` ném lỗi hoặc không tô gì.
- **Nguyên nhân:** Diagram Editor khai báo `const Highlight = (() => {...})()` (bộ tô màu cú pháp, `src/diagram-editor/js/core/`). Các module được `@include` vào cùng một `<script>` nên dùng chung scope: tên trần `Highlight` trỏ vào module này, không còn là constructor CSS `Highlight` gốc.
- **Cách xử lý đúng:** code dùng CSS Custom Highlight API gọi `window.Highlight` (`const` toàn cục không gắn vào `window`), kiểm hỗ trợ bằng `typeof window.Highlight === "function"` + `CSS.highlights`. Trước khi đặt tên global mới cho module dùng chung, grep tên đó trong mọi `src/<tool>/` sẽ include nó.
