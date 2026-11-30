---
applies-to: all
date: 2026-11-27
service: workspace
tags: [discovery, git-root, cloud, context]
---
# Phiên ở repo service thiếu context của hub

- **Triệu chứng:** Agent tìm thấy skill khi mở hub, rồi mất skill hoặc rule chung khi mở thẳng Git root của service hoặc chuyển lên cloud.
- **Nguyên nhân:** Phiên chạy theo checkout của service. Hub ở Git root khác hoặc chỉ có trên máy local.
- **Cách xử lý:** Đồng bộ rule, adapter và skills vào checkout của service. Chọn rõ tài liệu cần mang theo và kiểm tra discovery trong phiên mới. Xem hướng dẫn đồng bộ tại `docs/agents/service-context.md` ở hub.
