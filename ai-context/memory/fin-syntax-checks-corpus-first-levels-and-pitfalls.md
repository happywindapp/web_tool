---
applies-to: all
date: 2026-12-22
service: workspace
tags: [fin-message-workbench, swift-mt, parser, validator, syntax, i18n, headless]
---
# Dò lỗi cú pháp .fin: đo kho thật trước, đặt mức theo việc VSD có kiểm hay không

- **Triệu chứng:** thêm luật cú pháp (dấu ngoặc, block 1–5, field block 4) dễ gây ba loại sai. (1) Báo nhầm hàng loạt trên điện VSD vẫn nhận. (2) Một lỗi gốc kéo theo chục lỗi phụ. (3) Bản EN lọt chữ Việt.
- **Nguyên nhân:**
  - Kho thật có dialect ngoài chuẩn. Bản sao điện đã gửi do VSD trả về giữ `I` nhưng block 2 lại theo bố cục output (giờ nhập + MIR), có 20 điện như vậy. Ngoài ra có 6 điện `CHK` không phải hex mà VSD vẫn nhận, vì VSD không kiểm MAC/CHK.
  - Lỗi phụ dây chuyền:
    - khoảng trắng trong header làm lệch mọi vị trí phía sau;
    - tag hỏng dưới `16R` làm sai tên sequence;
    - qualifier hỏng kéo theo các lỗi format/field lạ/thứ tự.
  - `T(msg, params)` không dịch params, nên params chứa chữ Việt sẽ hiện nguyên văn trong bản EN.
- **Cách xử lý đúng:**
  - **Quy trình cho mỗi luật mới:**
    1. Thử bằng mutation script.
    2. Chạy `node scripts/fin-corpus-smoke-check.js <thư mục> [--where]` trên `C:\_cabon\dien`, `C:\_bond\dien` và `C:\_BPM_CCP\BPM-CCP-BE\local`. Script chỉ đọc và chỉ in thống kê. Không bao giờ chép điện thật vào repo/test/mẫu.
    3. Luật mới phải không báo nhầm trên kho thật, hoặc chỉ báo đúng các file test viết tay đã biết.
  - **Đặt mức báo:**
    - Lỗi (error) khi chuẩn FIN bắt buộc và kho không có ngoại lệ: block 3, địa chỉ LT, dấu ngoặc, tag thụt lề, qualifier.
    - Cảnh báo (warn) khi VSD vẫn nhận: giá trị block 5, priority, ký tự vô hình.
    - Dialect thật thì nhận diện riêng và gắn nhãn warn (`fin.b2-input-mir`), không coi là lỗi.
  - **Chặn lỗi phụ:**
    - header có khoảng trắng ⇒ dùng checker `quiet` cho phần kiểm theo vị trí;
    - tên sequence chỉ lấy dòng đầu của `16R`;
    - validator bỏ các luật trong `FOLLOW_ON` trên dòng đã có lỗi `ROOT_CAUSE` (`qual-format`/`bad-tag-line`).
  - **Quy ước code:**
    - Issue của splitter mang `own = index điện` để gắn vào điện đứng trước. Ví dụ dấu `}` thừa sau ACK làm hàng điện đó đỏ, không chỉ hiện ở footer.
    - Mỗi biến thể câu chữ là một khoá i18n riêng (vd `LT_MSG` có 3 khoá b1/to/from). Params chỉ chứa giá trị trung tính: tag, ký tự, định dạng `16x`/`8!h`.
    - Issue trong một điện được sắp theo dòng:cột. Lỗi thứ tự (đặt ở dấu `{` của sub-field) đứng trước lỗi giá trị (đặt ở giá trị), nên test phải kỳ vọng đúng thứ tự đó.
    - Thêm module parser mới ⇒ khai báo ở 4 chỗ:
      - `fin-message-workbench.template.html` (`@include`);
      - `tests/fin-parser-pure-modules.test.js`;
      - `tests/load-fin-workbench-modules.js`;
      - `scripts/fin-corpus-smoke-check.js`.
  - **Chế độ Đọc tự chọn điện lỗi đầu tiên:** chỉ khi dữ liệu mới vào (nạp mẫu, mở file/link, đổi tab, dán đè cả ô). Nhận biết bằng `beforeinput` (`insertFromPaste`/`insertFromDrop` khi vùng chọn phủ cả ô) cộng cờ `S.auto`, để lúc gõ giữa chừng caret không bị kéo đi.
  - **Kiểm headless:** script để trong `tmp/fin-tool/` (gitignore, dùng `hl-common.js`). Lấy điện hợp lệ từ `BondSamples.chain()`, không dùng fixture parser, vì fixture không đủ field bắt buộc theo catalog. Khi kiểm "bản EN không có chữ Việt", bỏ qua dòng "Lệch spec": `ref` catalog vẫn chứa "bảng 58" từ trước (việc còn mở).
- **Code:**
  - `src/fin-message-workbench/js/parser/`: `fin-file-splitter.js`, `fin-block-parser.js`, `fin-field-tokenizer.js`, `fin-user-header-trailer-check.js`;
  - `src/fin-message-workbench/js/model/fin-message-validator.js`.
- **Luật + ruleId:** `docs/tools/fin-message-workbench.md` mục 4.
