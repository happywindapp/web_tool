---
applies-to: all
date: 2026-12-25
service: workspace
tags: [localstorage, backup, data-workbench, securities-exam-calculator, diagram-editor, vn-securities-calculator]
---
# Khoá `localStorage` không theo tên tool ở 3 chỗ

- **Triệu chứng:** gom, sao lưu hoặc xoá dữ liệu theo tiền tố `web_tool.<tool>.` thì sót dữ liệu của tool này và lấy nhầm của tool kia.
- **Nguyên nhân:** ADR #6 ghi khoá có tiền tố theo tool, nhưng code có 3 ngoại lệ (kiểm 2026-12-25 bằng cách mở từng tool rồi đọc lại khoá):
  - Bài tập CK dùng `Store` của Data Workbench: `web_tool.data-workbench.securities-exam-calculator.*`, nằm **trong** tiền tố của Data Workbench.
  - Diagram Editor giữ khoá từ thời Mermaid Editor: `mermaid-editor:*`, các engine khác là `diagram-editor:<engine>:*`.
  - Máy tính CK chuyên nghiệp dùng `vn-securities-calculator.*`, không có `web_tool.`.
  - Dùng chung toàn bộ: `web_tool.lang`, `web-tool.ui-size` (gạch nối). `web_tool.theme` hiện chỉ trang chủ đọc.
- **Cách xử lý đúng:** xếp khoá vào tool có tiền tố khớp **dài nhất**. Không đổi tên khoá cũ, vì người dùng sẽ mất dữ liệu đã lưu. Bỏ qua cache `web_tool.vn-stock-price-board.universe` và `.market.*`; không bao giờ xuất `web_tool.one-editor.gdriveKey`.
