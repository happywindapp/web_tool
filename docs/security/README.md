# Security — web_tool

> Không có auth/người dùng/secret. Rủi ro chính = **XSS khi render input của người dùng** và **rò dữ liệu**
> nếu sau này tool gọi mạng. Guardrails vận hành AI: `AGENTS.md` (mục Guardrails vận hành).

## 1. Cam kết riêng tư (phải giữ)

- Không `fetch`/`XMLHttpRequest`/`WebSocket`/`<script src>`/font/ảnh ngoài. Đã kiểm 2026-10-27: **0 tài nguyên ngoài**.
- Không lưu input vào `localStorage`/cookie/IndexedDB.
- File tải về tạo bằng `Blob` + `URL.createObjectURL` ngay trên máy.

## 2. XSS — các điểm `innerHTML` (đã rà 2026-10-27)

| Điểm | Nội dung đưa vào | Escape |
|------|------------------|--------|
| `#out` | `ViewRender.highlight` | Mọi đoạn đi qua `esc()`/`span()` (`& < >`) |
| `#tree` | `ViewRender.tree` | Khoá/giá trị/tên thẻ/thuộc tính qua `span()` → `esc()` |
| `#msgs` | Thông báo fix (có thể chứa trích đoạn input) | `ViewRender.esc(x.msg)`; `line/col` là số |
| `#gut` | Số dòng | Chỉ số nguyên |
| `#fname` | Tên file | `textContent` (an toàn) |

Kết luận: chưa thấy đường XSS. **Luật khi sửa code:** mọi chuỗi bắt nguồn từ input phải qua `ViewRender.esc`
trước khi vào `innerHTML`; `esc` chỉ thoát `& < >` → **không dùng kết quả của nó bên trong giá trị thuộc tính**
(thiếu `"`), hãy dùng `textContent`/`setAttribute`.

## 3. Secrets

Không có. Repo có remote GitHub → không commit
payload thật (log UAT, điện, dữ liệu khách hàng) làm file mẫu.

## 4. Trang chủ: link, chuyển file, sao lưu (2026-12-25, cập nhật 2026-12-30, ADR #42, #51)

| Điểm | Luật |
|---|---|
| Nội dung trong link `#pako:` | Không gửi lên máy chủ, bộ đếm lượt xem không nhận phần sau `#`, nhưng **còn trong lịch sử trình duyệt**. `.env`, khoá riêng PEM, HAR, dòng `KEY=…`, URL có tham số nhạy cảm sau `?`/`&`/`#`, JSON khoá nhạy cảm chuỗi khác rỗng, YAML khoá nhạy cảm (khi nhận là YAML) và connection string `;Password=`/`;Pwd=` (kể cả lẫn trong nhóm nhiều file) không bao giờ vào link. Không chặn nhầm giá trị rỗng/`null`, `${BIẾN}`, `{{biến}}`, toàn `*`, tên cột CSV, `<input type="password">`, OpenAPI. cURL và JWT giữ nguyên luật cũ |
| Xem trước nội dung dán / thả & nhắc việc cá nhân | Chỉ `textContent`, không `innerHTML`. Khi công tắc `Che dữ liệu nhạy cảm` (ADR #50) bật, tiêu đề sự kiện cá nhân trên dải Hôm nay được ẩn thành số đếm chung |
| File sao lưu | Mặc định JSON không mã hoá (có cảnh báo); có tuỳ chọn opt-in đặt mật khẩu AES-GCM 256 / PBKDF2-SHA-256 600.000 vòng (mật khẩu chỉ ở RAM, xoá ngay sau khi mã hoá/giải mã và xoá khỏi mọi ô password khi hộp thoại đóng bằng Esc, bấm nền hoặc nút Đóng). Không chứa key Google Drive của One Editor |
| Nhập file sao lưu | Coi là dữ liệu lạ: tối đa 200 MB, khoá phải thuộc `STORAGE_GROUPS`, giá trị phải là chuỗi, trang chủ không tự parse; bản mã hoá giới hạn `iter` trong `[100.000, 2.000.000]`. Bộ nhớ đầy thì trả lại nguyên trạng |
| Tool đọc dữ liệu đã nhập | Tool không được tin `localStorage` của mình: chuỗi đọc ra vẫn phải escape trước khi vào `innerHTML`. `backup-check.mjs` mở từng tool với dữ liệu có mã độc |
| CSP của `index.html` | `default-src 'none'`, `connect-src` chỉ có GoatCounter |
