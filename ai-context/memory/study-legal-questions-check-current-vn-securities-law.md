---
applies-to: all
date: 2026-12-06
service: workspace
tags: [study, quiz, vietnam-law, securities-law, research]
---
# Câu hỏi pháp lý trong đề study: đối chiếu luật hiện hành, slide thường đã cũ

- **Triệu chứng:** slide/tài liệu khoá học (2019–2021) dẫn văn bản đã bị thay; câu soạn theo slide ra đáp án sai so với luật hiện hành.
- **Văn bản đã thay (chốt 2026-12-06, xem `docs/study/tvtc-blphck.md`):** NĐ 126/2017 → NĐ 57/2026/NĐ-CP (CPH, từ 13/2/2026) + TT 103/2026; NĐ 167/2017, NĐ 67/2021 → bãi bỏ bởi NĐ 03/2025; NĐ 58/2012 → NĐ 155/2020 (sửa bởi NĐ 245/2025, từ 11/9/2025); Luật CK 2019 sửa bởi Luật 56/2024/QH15; TT 101/2021 (giá dịch vụ SGDCK/VSDC, KHÔNG phải lệ phí chào bán) → TT 83/2024; lệ phí chào bán ở TT 25/2022.
- **Truy cập nguồn:** vbpl.vn, thuvienphapluat.vn trả 403 với WebFetch; không dùng curl giả trình duyệt (bị chặn quyền). Đọc được: luatvietnam.vn (trang `-d1.html`), english.luatvietnam.vn, báo chính phủ/ngành.
- **Cách làm:** agent đề xuất patch theo nhóm văn bản → agent khác kiểm chứng danh sách khẳng định (confirmed/refuted/unverifiable) → chỉ viết lại câu khi confirmed; chưa đọc được nội dung sửa đổi thì giữ mốc văn bản cũ ngay trong đề, `explain` ghi "Hiện hành: …", không để cụm "cần verify" trong đề.
