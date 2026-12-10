---
applies-to: all
date: 2026-11-25
service: workspace
tags: [headless, boot-trace, baseline, one-editor]
---
# So sánh với baseline khi phase trước chưa commit

- **Triệu chứng:** `cpu4-boot-trace.mjs` hoặc check headless cũ FAIL/lệch số sau đợt mới, nghi diff hiện tại gây ra.
- **Nguyên nhân:** script so với `git show HEAD:tools/one-editor.html`; khi các phase trước còn chưa commit (hoặc cây làm việc có thay đổi ngoài phiên, vd `--ui-k` ở 19 file CSS) thì HEAD không phải "trước đợt này".
- **Cách xử lý đúng:** chép `scripts/build-single-file-tool.ps1` + `src/` vào `plans/261118-0209-one-editor/headless/scratch/<x>-root/` (script lấy root theo vị trí của nó), gỡ đúng phần của đợt đang đo, build ở đó. Rồi `HEAD_HTML=<file> node cpu4-boot-trace.mjs <mới> 7` và `OE_BASE=<path dưới C:/_web_tool> node phase12x-headless.mjs` để xem FAIL có sẵn từ trước không (cần junction `tools/vendor` → folder thật). Đợt 14c: baseline đúng ra −9 ms, chứng minh +73…+181 ms là do `--ui-k`.
