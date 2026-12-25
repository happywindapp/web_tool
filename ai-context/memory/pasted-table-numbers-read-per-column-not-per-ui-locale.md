---
applies-to: all
date: 2026-12-25
service: workspace
tags: [vn-securities-calculator, paste, excel, csv, number-parsing, i18n, fuzz, mutation-testing]
---
# Bảng dán từ Excel: đọc số theo cả cột, không theo ngôn ngữ UI

- **Triệu chứng:** UI tiếng Việt, dán bảng Excel tiếng Anh `1,500 | 35,000` ⇒ tính 1 CP × 500 đ, không có lỗi nào hiện ra. Cùng loại: `0,15%` bị đọc thành 0, `9.2, 8.8` thành `92 | 8,8`, `5,7375` bị cắt thành `5 | 7375`.
- **Nguyên nhân:** mỗi parser gọi `Num.read` trên từng ô theo locale của UI, trong khi định dạng số là của **máy đã xuất bảng**. Dấu phẩy vừa ngăn cột vừa ngăn hàng nghìn, và `split(",")` chạy trước khi biết nó là loại nào.
- **Cách xử lý đúng:**
  - Dùng `PasteTable` (`src/vn-securities-calculator/js/app/pasted-table-cells-and-numbers.js`, luật đầy đủ ở `docs/tools/vn-securities-calculator.md` mục 2.1): tách ô từng dòng theo Tab → `;` → `,`, rồi đọc cả cột. Cột tiền / KL thì `35,000` và `35.000` đều là nghìn, trừ khi ô khác cùng cột chứng minh ngược lại; cột % / số năm thì một dấu luôn là thập phân.
  - Bằng chứng từ ô bên cạnh phải khớp cả **độ lớn**: `1.215` cạnh `1190.5` là 1215, không phải 1,215. Chỉ nhìn dấu thì một ô lẻ lật sai cả cột.
  - Không phân biệt được một số hay hai cột (`1,500,35,000`) ⇒ báo lỗi đúng dòng, không đoán. Đọc khác locale của UI ⇒ kèm ghi chú "Đã đọc … là …" và cách gõ lại.
  - Dãy giá ngăn bằng dấu cách phải xét **cả dãy**: `98 785 102 460` có thể là 98.785 và 102.460, nhưng từng cặp cạnh nhau trông vẫn hợp lệ.
  - `Num.read` tính cả biểu thức: `15/06/2026` ra 0,00123, `10:1` ra 10, `35000-36000` ra −1000 ⇒ ô tiền chứa ngày, giờ, tỷ lệ, khoảng phải bị từ chối trước khi dùng kết quả.
  - Chiều, sàn, ngày không nhận ra ⇒ báo lỗi dòng, không gán mặc định (sàn lạ từng rơi về HOSE, sai phí mà không báo). Chữ `B` là Buy trong bảng `B/S` nhưng là Bán trong bảng `M/B` ⇒ cũng phải nhìn cả cột (`PasteTable.letterB`); tiêu đề `Mua/Bán` không phải bằng chứng vì bảng nào cũng có thể đặt tên như vậy.
  - Số ghi ngược vào ô văn bản phải theo dấu của UI và tránh đúng 3 chữ số lẻ (`35,125` → `35,1250`), nếu không lần đọc sau thành 35 nghìn. Văn bản đang lỗi thì khoá lưới, nếu không sửa lưới cũ sẽ ghi đè lên bảng vừa dán.
  - Phép tính phụ thuộc thứ tự (giá vốn, FIFO): sao kê thường để lệnh mới nhất ở trên, tính theo thứ tự dòng làm lãi / lỗ đổi cả dấu ⇒ xếp theo ngày trước, có ghi chú đã xếp lại.
  - Khi mọi dòng đều lỗi phải xoá kết quả cũ, nếu không nút Tải CSV vẫn xuất bảng của lần trước.
- **Cách kiểm:**
  - Chạy **cùng một bảng ở cả VI lẫn EN** và so bằng nhau; test chỉ chạy một ngôn ngữ thì lỗi này luôn xanh.
  - Fuzz phải đếm riêng hai số: đọc sai mà không báo, và từ chối bảng HEAD từng đọc đúng. Siết luật để giảm số thứ nhất rất dễ làm tăng số thứ hai.
  - Mutation testing (kiểm đột biến): đổi từng regex / ngưỡng rồi chạy lại test; đổi mà test vẫn xanh nghĩa là luật đó chưa có ví dụ.
  - Lưới nhập (DOM) vẫn test được bằng node với DOM giả `src/vn-securities-calculator/tests/fake-dom-for-form-editors.js`.
