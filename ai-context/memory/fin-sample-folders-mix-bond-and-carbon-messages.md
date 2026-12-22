---
applies-to: all
date: 2026-12-22
service: workspace
tags: [fin-message-workbench, swift-mt, vsdc, sample-data]
---
# Điện mẫu .fin: thư mục Bond lẫn điện Carbon

- **Triệu chứng:** catalog FIN Workbench ghi "điện Bond thật" MT518 bên bán vẫn `BUYR`+`REAG`, MT544/546 dùng `SETT` và PSET `VSDSVN03`, `90B::DEAL//ACTU/` — sinh ra các `ruleId` lệch giả, validator sẽ cảnh báo sai điện Bond đúng spec.
- **Nguyên nhân:** thư mục điện mẫu đặt dưới repo Bond (`C:\_bond\dien`, `C:\_bond\Debug\dien`) chứa cả điện Carbon. Tên thư mục không cho biết profile.
- **Cách xử lý đúng:** phân profile bằng block 1 của điện nhận: `F01VSDSVN01` = Bond, `F01VSDSVN03` = Carbon (`VSDSVN02` = Bond ký gửi). Điện Bond thật: MT518 theo spec (`SELL`+`DEAG`, `36B::CONF`, `90B::DEAL//VND…`), MT546 `ESET/ESTT` + PSET `VSDSVN01`; `SETT`/`ACTU/`/PSET `VSDSVN03` là của Carbon. Code STP đọc cả `SETT` lẫn `ESET`. Chỉ in tag/qualifier khi đối chiếu, không chép giá trị thật vào repo.
