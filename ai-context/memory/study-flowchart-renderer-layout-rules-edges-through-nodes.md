---
applies-to: all
date: 2026-12-11
service: workspace
tags: [study, flowchart, svg, headless]
---
# Study Flowchart: lưu đồ mới có cạnh đi xuyên node, nhãn bị che

- **Triệu chứng:** lưu đồ thêm vào `study/<MA_DE>-flowchart.html` qua validator tọa độ vẫn trông như có mũi tên sai (RSI → Đảo chiều), đường gom chạy sau hộp khác; nhãn cạnh gần đỉnh hình thoi bị cắt ("Ổn địn").
- **Nguyên nhân:** `renderFlowchart` không né vật cản: cạnh = đáy nguồn → đỉnh đích theo tâm node; con của hình thoi đi ngang từ đỉnh trái/phải ở độ cao tâm rồi xuống; còn lại gấp khúc tại `midY = (đáy nguồn + đỉnh đích)/2`. Hai hàng lá cùng đổ về một nút gom ⇒ đoạn ngang `midY` và đoạn dọc tại tâm nút gom cắt hàng lá dưới. Nhãn từng nằm trong `gEdges` (vẽ trước node) nên bị node che.
- **Cách xử lý đúng:** kiểm bằng cách mô phỏng đúng thuật toán định tuyến trên `DATA.flowcharts` (script node nhỏ: mỗi đoạn thẳng × mỗi node không phải đầu mút, pad 3px) — 0 vi phạm mới nhúng. Luật bố trí: tâm con của hình thoi nằm ngoài bề ngang hình thoi; hàng lá dưới không nằm dưới tâm nút phía trên đổ về cùng đích; đặt nút gom lệch sang cột trống. Nhãn cạnh giờ ở nhóm `gLabels` (`pointer-events: none`) vẽ sau node. Nhãn đè ô thì renderer dời sang trung điểm đoạn đầu tiên của đường nối không chạm ô (đưa nhãn lên trên làm lộ các nhãn trước đó bị ô che nửa). Chữ trong hình thoi: bề ngang khả dụng `w·(1 − h_chữ/h)`, không phải `w/2`. Kiểm toàn bộ trên SVG đã render (cạnh xuyên ô, chữ tràn, ô chồng, nhãn đè chữ) — 64 lưu đồ đạt 0 vấn đề ngày 2026-12-11.
