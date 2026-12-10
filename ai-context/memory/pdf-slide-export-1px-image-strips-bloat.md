---
applies-to: all
date: 2026-12-08
service: workspace
tags: [pdf, pymupdf, study, documents]
---
# PDF slide nặng 20–150 MB do nền/WordArt thành dải ảnh 1 px

- **Triệu chứng:** PDF bài giảng (SRTC/SSC) trong bộ tài liệu study nặng bất thường, mỗi trang ~3.000+ object.
- **Nguyên nhân:** nền gradient và tiêu đề WordArt được xuất thành hàng chục nghìn ảnh cao 1 px.
- **Cách xử lý đúng:** PyMuPDF sửa content stream (`/ImgN Do`) + dict XObject, `save(garbage=3)` (151→1,6 MB; 20→5,1 MB). Bẫy: chữ thân bài là trắng `1 1 1 rg` ⇒ gỡ nền xong đổi màu chữ trong `BT…ET` sang đen; WordArt lẫn trong cùng dải ảnh ⇒ render vùng dải rồi tách theo pixel (sáng > 150 và R < 170), tô lại teal; băng ảnh cao 46 px xếp chồng có thể là chữ rasterize, không phải nền; chỉ gỡ ảnh cùng kích thước lặp trên ≥ 30% số trang (luật "phủ ≥ 60% slide" làm mất bảng số liệu); `get_image_info` gom ảnh trùng về 1 xref ⇒ lấy tên qua `get_images`. Luôn so contact sheet trước/sau mọi trang + số ký tự text. Giữ bản gốc ở `tmp/pdf-originals/`.
