# Study — bài thi trắc nghiệm ôn tập (playbook dựng đề mới)

> Đọc file này trước khi tạo/sửa bất kỳ bài thi nào trong `study/`. Đề mẫu chuẩn: [`study/CBTTCK.html`](../../study/CBTTCK.html) — chi tiết ở [cbttck.md](cbttck.md).
> **Tài liệu nguồn** (từ 2026-12-08): `D:\Document\Chung chi Chung Khoan\<môn>\` (log sắp xếp: `_sort-logs\`), ngoài repo, không có trong git và là bản duy nhất ⇒ chỉ đọc, không xoá. Bảng "Nguồn" trong `<ma-de>.md` ghi `Documents/<môn>/…` = `D:\Document\Chung chi Chung Khoan\<môn>\…`.
> Prompt dựng đề mới từ thư mục tài liệu (kèm bổ sung máy tính bài tập): [`ai-context/prompts/5_create-study-exam-and-calculator-from-documents.md`](../../ai-context/prompts/5_create-study-exam-and-calculator-from-documents.md); cập nhật đề cũ khi có tài liệu mới: [`6_update-study-exam-and-calculator-from-new-documents.md`](../../ai-context/prompts/6_update-study-exam-and-calculator-from-new-documents.md).

## 1. Ranh giới

- Bài thi KHÔNG phải tool: file ở `study/<MA_DE>.html`, card thêm vào **`study.html`** (root), **không** thêm vào `index.html`, không vào bảng Tools của `README.md`.
- Mỗi bài thi gồm trang giao diện/logic `study/<MA_DE>.html` nạp dữ liệu từ `study/data/<MA_DE>-bank.js` và thư viện tiến độ dùng chung `study/lib/study-progress-store.js` qua `<script src>` (ADR #33); tương tự `study/<MA_DE>-flowchart.html` nạp dữ liệu sơ đồ từ `study/data/<MA_DE>-diagram.js`. Vẫn mở trực tiếp bằng `file://`, không gọi mạng, không build.
- Cấu trúc thư mục `study/`:
  - `study/<MA_DE>.html` và `study/<MA_DE>-flowchart.html` — giao diện + logic (không nhúng data lớn inline).
  - `study/data/<MA_DE>-bank.js` — ngân hàng câu hỏi (`window.STUDY_DATA["<MA_DE>"].bank`, mỗi câu 1 dòng).
  - `study/data/<MA_DE>-diagram.js` — dữ liệu sơ đồ (`window.STUDY_DATA["<MA_DE>"]`: `{ diagram, models, topicLinks, recognize }`, chứa marker `RECOGNIZE:BEGIN/END`).
  - `study/lib/study-progress-store.js` — module IIFE `StudyProgress` dùng chung (`qHash`, `nextDay`, `isDue`, `bump`, `readWrongMap`, `saveWrongMap`, `recordAnswer`).
  - Kiểm tra tách data: `node scripts/split-study-data-into-script-files.js --check`.
- Nội dung đề tiếng Việt ⇒ chưa áp luật tool: song ngữ VI/EN, `🔗 Chia sẻ link`, `Samples` (user chưa yêu cầu — hỏi trước nếu muốn áp).
- Vẫn áp: hai tầng màu (header teal `#164e63` + toolbar tint), khối `.author`, Desktop + Mobile, dark mode.

## 2. Dựng bài thi mới từ đề mẫu

1. Chép `study/CBTTCK.html` → `study/<MA_DE>.html` (đổi `<script src="data/CBTTCK-bank.js">` và `STUDY_DATA["CBTTCK"].bank` sang `<MA_DE>`), tạo `study/data/<MA_DE>-bank.js` theo đúng khuôn `(window.STUDY_DATA = window.STUDY_DATA || {})["<MA_DE>"] = Object.assign(window.STUDY_DATA["<MA_DE>"] || {}, { bank: [ ... ] });` (mỗi câu 1 dòng).
2. Đổi các chỗ gắn tên đề: `<title>`, `<h1>` header, dòng phụ đề ở màn `#start`, `.print-only` ở màn kết quả, tiền tố tên file PDF `CBTTCK-ket-qua-` trong `savePdf()`, và mã môn `?subject=CBTTCK` trong handler `#calc-open` (nút "Ôn Bài Tập").
3. Đổi cấu hình đầu module `Exam`: `COUNT` (số câu/đề), `MINUTES`, `PASS` (mốc đạt /10), và **`KEY` / `HKEY` / `WKEY` riêng từng đề** (`study.<ma-de>.exam`, `study.<ma-de>.history`, `study.<ma-de>.wrong`) — dùng chung key sẽ trộn bài dở/lịch sử/câu sai giữa các đề.
4. Sửa 2 tile "30 câu mỗi đề", "60 phút làm bài" ở màn `#start` cho khớp `COUNT`/`MINUTES`.
5. Thêm card vào `study.html` (chép `<article class="card">` có sẵn: gắn `id="card-<MA_DE>"`, `data-code`, `data-slug` khớp `KEY`/`HKEY`/`MKEY`, `data-group="spec|cchn"`, `data-topics` = `CORNELL.length` của flowchart, thêm `data-two-part="1"` nếu thi 2 phần; gồm `mark`, tiêu đề, `.badge-wip`, 1 câu tóm tắt `<p>` + 3–5 ý chủ đề `<ul class="topics">`, chips số câu/thời gian, `.progress-box`, và 3 nút ở `.card-actions`: `Vào thi →`, `Flowchart`, `Bài tập`; không lặp số câu/phút/"nộp bài xem điểm" trong mô tả).
6. Chạy `node scripts/validate-study-quiz-bank.js study/<MA_DE>.html` (hoặc truyền thẳng `study/data/<MA_DE>-bank.js` — phải `OK`) và `node --test scripts/tests/study-progress-store.test.js`, rồi kiểm thử ở mục 6.
7. Máy tính bài tập: thêm môn vào filter môn học (`Calc.SUBJECTS`) và gắn `src` cho dạng bài của môn — làm theo `docs/tools/securities-exam-calculator.md` mục "Thêm môn mới", kể cả khi môn chưa có dạng bài tính toán nào.

## 3. Ngân hàng đề — schema `BANK`

```js
{ "topic": "Thị trường thứ cấp", "q": "Câu hỏi?\nDòng 2 (bảng/ý I, II… xuống dòng bằng \\n)",
  "options": ["…", "…", "…", "…"], "answer": 2, "explain": "1–2 câu vì sao đúng, theo tài liệu.", "fixed": true }
```

- `options` 2–6 phương án; `answer` = chỉ số trong `options` gốc. Khi thi phương án **bị xáo** (trừ `fixed`).
- `fixed: true` bắt buộc khi phương án nhắc tới phương án khác ("Câu A, B", "Tất cả các câu trên", "Cả 2 phát biểu trên", "Trường hợp A…") — chữ cái trong text phải khớp chữ hiển thị A–F.
- Câu soạn mới (không `fixed`): CẤM phương án tham chiếu chéo; phân bố vị trí đáp án đều; phương án nhiễu dài tương đương đáp án (validator đếm câu "đáp án dài vượt trội").
- `q` hiển thị `white-space:pre-line` ⇒ bảng số liệu viết từng dòng `\n`.
- Câu dựa trên luật cũ phải ghi mốc luật trong câu hỏi ("theo Luật Chứng khoán 2006"). Không dùng số liệu thị trường theo thời điểm.

## 4. Quy trình soạn đề từ tài liệu (`D:\Document\Chung chi Chung Khoan\<bộ tài liệu>\`)

1. **Trích text:** `pdftotext -enc UTF-8 -layout <file.pdf> <out.txt>` (pdftotext có ở `C:\_devtools\Beyond Compare 4\`) vào scratchpad, không ghi vào repo.
   Nguồn `.pptx`: `python-pptx` (shape text + bảng + notes); text SmartArt KHÔNG có trong shape ⇒ đọc thêm `ppt/diagrams/data*.xml` (`<a:t>`) trong zip.
   Nguồn `.ppt`/`.doc` cũ: chuyển sang `.pptx`/`.docx` bằng COM PowerPoint/Word (PowerShell `New-Object -ComObject PowerPoint.Application` → `SaveAs(out, 24)`; Word `SaveAs2(out, 16)`) vào scratchpad, rồi `python-pptx` (gồm cả bảng, notes).
   Slide/notes `.ppt` cũ dùng font **VNI** (chữ ra kiểu `Baïn göûi`, `ñ`=đ, `ö`=ư) ⇒ đổi sang Unicode trước khi soạn: ký tự gốc + ký tự dấu VNI → dấu kết hợp → `NFC`, chỉ đổi dòng có dấu hiệu VNI mà không có chữ Unicode tiếng Việt (cách làm ở [tvtc-blphck.md](tvtc-blphck.md)).
   Nguồn `.docx`: `python-docx` duyệt `document.element.body` theo thứ tự (đoạn + bảng xen kẽ, không dùng `doc.tables` riêng); ký hiệu ≥ ≤ dạng công thức bị mất khi trích ⇒ suy từ ngữ cảnh.
2. **PDF scan** (text rỗng): máy không có `pdftoppm` ⇒ Read tool `pages` không đọc được; dùng
   `python -I scripts/extract-pdf-text-bold-or-images-for-quiz.py <file.pdf> --images <dir>` rồi đọc từng ảnh.
3. **File đáp án in đậm** (dạng "Câu hỏi ôn tập … đáp án in đậm"): `python -I scripts/extract-pdf-text-bold-or-images-for-quiz.py <file.pdf>` → đáp án đúng nằm trong `**…**`.
   Text PDF hay vỡ dấu cách ("giao d ịch") ⇒ chép lại câu sạch, sửa lỗi chính tả rõ ràng.
4. **Soạn song song:** chia tài liệu thành ~5 nhóm (~40 câu/nhóm, số câu tỷ lệ độ dày tài liệu), mỗi nhóm 1 subagent ghi `q-<nhóm>.json` vào scratchpad theo schema mục 3 + luật soạn mục 3; subagent tự kiểm JSON bằng node và chỉ trả tóm tắt (không dán câu hỏi).
5. **Gộp + kiểm:** gộp các `q-*.json` vào `BANK` (mỗi câu 1 dòng, escape `</` thành `<\/`), chạy validator.
6. **Tự tính lại mọi câu tính toán** (khớp lệnh định kỳ/liên tục, giá tham chiếu không hưởng quyền, NAV, lãi/lỗ quyền chọn, chỉ số giá…) — subagent có thể tính sai. Sau khi gộp, xuất các câu tính kèm chỉ số BANK cho 1 subagent kiểm độc lập (giải lại từ `q`, không dựa `explain`): lần PT-DT-CK 12/2026 bắt thêm 1 đáp án làm tròn sai và 2 đề thiếu quy ước. Bản giải bài tập trong tài liệu cũng hay sai số ⇒ không dùng làm `expect`/đáp án khi chưa tính lại.
7. **Đáp án chính thức sai/mâu thuẫn lý thuyết:** sửa + ghi rõ trong `explain` ("file đáp án gốc in đậm X, mâu thuẫn … nên đã sửa") + báo user. Tài liệu in trùng phương án ⇒ thay phương án, ghi chú trong `explain`.
8. **Câu lấy từ file đề / ôn tập / bài tập giữ nguyên** (user chốt 2026-12-07, mở rộng 2026-12-08): kể cả câu về TTCK nước ngoài (Dow Jones, NYSE specialist…), câu có đáp án mơ hồ theo luật cũ chưa đối chiếu được văn bản, câu có đáp án dài vượt trội — ghi cách hiểu khác vào `explain`, không cân lại phương án, không hỏi lại. Luật "bỏ câu nước ngoài" chỉ áp cho câu tự soạn từ file lý thuyết.

## 5. Giao diện & hành vi (đã chốt, giữ khi làm đề mới)

- **Không nút nền trắng** (user phản hồi: lẫn với nền). 4 kiểu nút: `button` mặc định = nền teal nhạt `--acc-soft` + viền/chữ teal; `.main` = teal đặc chữ trắng; `.warn` = nền vàng nhạt `--warn-bg` + viền/chữ `--warn`; `.danger` = nền đỏ nhạt `--bad-bg`. Cỡ `.sm` / `.lg`.
- Hover chỉ trong `@media (hover:hover)` — tránh hover "kẹt" trên mobile trông như đang chọn.
- Phương án = thẻ nền `--soft` viền 1.5px; đang chọn: viền 2px teal + nền tint + chữ đậm + `✓`.
- Màn làm bài: desktop 2 cột (câu hỏi | bảng câu hỏi sticky), ≤900px xếp dọc. Bảng câu hỏi có chú thích màu: teal = đã trả lời, cam = ⚑ đánh dấu xem lại, xám = chưa làm, viền đen = đang xem.
- Toolbar: "Đã làm x/n" + thanh tiến độ + số câu ⚑ + `Nộp bài`. Đồng hồ: vàng ≤10 phút, đỏ nhấp nháy ≤5 phút, hết giờ tự nộp. Câu cuối nút "Câu sau" thành "Nộp bài ✓". Nộp luôn hỏi xác nhận (kèm số câu chưa làm / đang ⚑).
- Phím tắt: `1–6` / `A–F` chọn, `←/→` chuyển câu.
- Bài đang làm lưu `localStorage[KEY]` (tải lại trang → "Tiếp tục bài đang làm"; hết giờ trong lúc đóng trang → tự nộp khi mở lại).
- Kết quả lưu `localStorage[HKEY]` (mới nhất trước, tối đa 50 bài thi/ôn câu sai + 20 lượt luyện tập giữ riêng để luyện nhiều không đẩy bài thi ra) kèm **bản chụp nội dung câu hỏi** ⇒ xem lại đúng dù `BANK` đổi. Màn `#start` có bảng "Kết quả đã làm" (Xem lại / Xóa); lượt ôn câu sai gắn `mode: "drill"` (nhãn `Ôn câu sai`), lượt luyện tập gắn `mode: "practice"` + `topic` (nhãn `Luyện tập`); cả hai không ghi đè mốc điểm thi thử bình thường trên `study.html`.
- **Ôn & Luyện riêng câu từng làm sai (Wrong-Question Drill)**: kho câu sai lưu `localStorage[WKEY]` (`study.<slug>.wrong`) qua thư viện dùng chung `study/lib/study-progress-store.js` (`StudyProgress`), khóa nhận diện là hash 64-bit ổn định từ nội dung câu hỏi chuẩn hóa (không vỡ khi xáo phương án hay đổi vị trí `BANK`), tự khởi tạo từ `study.<slug>.history` nếu key chưa tồn tại. Mỗi lần nộp bài thi hoặc chọn sai khi tự kiểm tra ở `#browse` (tick "Ẩn đáp án"), câu sai/bỏ trống được đưa vào danh sách (`streak = 0`, tăng `miss`, `dueAt = 0` = đến hạn ngay). **Spaced repetition (lặp lại ngắt quãng)** áp dụng cho mọi chế độ (thi/ôn câu sai/luyện tập): trả lời đúng chỉ được tính khi câu đã đến hạn (`dueAt <= now`) — đúng lần 1 ⇒ hẹn `dueAt` = 0h ngày hôm sau, đúng lần 2 (ngày khác) ⇒ khắc phục, gỡ khỏi danh sách; đúng lại trong cùng ngày không tính. Màn `#start` hiện nút `Luyện câu hay sai (N)` kèm `· M đến hạn` (tối đa 50 câu/lượt, lấy câu đến hạn trước — chưa câu nào đến hạn thì `confirm` báo lượt này chỉ ghi nhận câu sai rồi mới lấy tất cả — rồi ưu tiên câu sai nhiều lần nhất; đề 2 phần `CCHN-QLQ`/`CCHN-PTTC` cho chọn `Tất cả` / `Phần Luật` / `Phần Chuyên môn` kèm số câu đến hạn khi cả 2 phần đều có câu sai) và nút `Xóa danh sách câu sai` (có `confirm`, lưu `{}` để không nạp lại từ lịch sử cũ). Màn `#result` hiện banner `Đã khắc phục X câu · Y câu hẹn ôn lại từ ngày mai · Còn lại Z câu cần ôn`. Màn `#browse` có lọc nhanh `Chỉ hiện câu từng làm sai (N)` kèm chip số lần sai (+ `· ôn lại từ dd/mm` nếu chưa đến hạn) trên từng câu.
- **Luyện tập (Practice mode, hiện đáp án ngay)**: hàng `.practice-row` ở `#start` (dropdown `#p-topic` chép từ `#b-topic`, mặc định Tất cả chủ đề) + nút `Luyện 20 câu` ⇒ `mode: "practice"`, 20 câu ngẫu nhiên (lọc theo chủ đề nếu chọn), không tính giờ; chọn đáp án là khoá câu, lộ đúng/sai + giải thích ở `#q-feedback` kèm link `Xem sơ đồ`; bảng câu hỏi tô xanh/đỏ (câu đã trả lời ưu tiên màu đúng/sai hơn màu ⚑). Màn kết quả có nút `Luyện tiếp 20 câu` giữ chủ đề; bảng theo chủ đề có cột nút `Luyện 20 câu` (luyện chủ đề yếu ngay từ kết quả bài thi).
- **Link câu hỏi → sơ đồ**: đầu mỗi câu ở màn kết quả và phản hồi luyện tập có link `<MA_DE>-flowchart.html#topic=<chủ đề BANK>`; trang flowchart ánh xạ qua `TOPIC_LINKS` (khớp tên, hậu tố sau ` – ` của đề 2 phần, hoặc từ khoá `q`) sang Cornell Notes đúng chủ đề, không khớp thì điền ô tìm nhanh bằng phần sau ` – ` (thử cả cụm rồi từng vế tách theo `,`/`&`/`và`, lấy vế đầu tiên có kết quả), vẫn 0 kết quả thì mở Mind Map. Luyện tập không tính câu bỏ trống vào danh sách câu sai.
- Màn kết quả: vòng điểm (`conic-gradient`), nhãn Đạt/Chưa đạt theo `PASS`, 4 thẻ Đúng/Sai/Bỏ trống/Thời gian, bảng theo chủ đề có thanh % (yếu nhất lên đầu), bảng câu xanh/đỏ/vàng, lọc có số đếm, từng câu tô đáp án đúng/chọn sai + giải thích.
- **Ôn tập ngân hàng đề** (nút ở màn `#start` → section `#browse`): liệt kê toàn bộ `BANK` theo thứ tự gốc, phương án KHÔNG xáo (câu `fixed` khớp chữ cái), mỗi câu tô đáp án đúng + giải thích. Ô tìm kiếm khớp cả câu hỏi/phương án/giải thích/chủ đề, bỏ dấu (`norm()`: NFD + `đ→d`), nhiều từ = AND; lọc chủ đề (dropdown kèm số câu); lọc nhanh `Chỉ hiện câu từng làm sai (N)`. Hỗ trợ **deep-link chủ đề** qua hash `#browse&topic=<ten-chu-de>` / `#browse&q=<tu-khoa>` hoặc query `?browse=1&topic=...` (tự mở `#browse`, chọn `#b-topic` nếu khớp tên chủ đề; tên khớp hậu tố ` – <X>` của nhiều chủ đề (đề 2 phần) ⇒ thêm option tổng hợp `~<X>` "X — gộp các phần (n)"; còn lại điền `#b-search`). Tick "Ẩn đáp án để tự kiểm tra" ⇒ phương án thành nút, bấm mới lộ đúng/sai + giải thích, đếm "đúng x/y" (câu chọn sai được ghi nhận vào `study.<slug>.wrong`); tick lại = làm lại từ đầu.
- **Ôn Bài Tập** (nút `#calc-open` cạnh "Ôn tập ngân hàng đề" ở màn `#start`): mở `../tools/securities-exam-calculator.html?subject=<MA_DE>` lọc sẵn môn học tương ứng.
- **Study Flowchart** (đủ 11 đề, nút `#flowchart-open` cạnh "Ôn Bài Tập"): mở `study/<MA_DE>-flowchart.html` (nạp dữ liệu từ `study/data/<MA_DE>-diagram.js`, chạy offline) gồm Mind Map, Concept Map, Flowchart (6 lưu đồ/môn ở 10 môn, CBTTCK 4), **Trục & Mô hình** (`Timeline` trục thời hạn cho 7 môn có mốc ngày · `Swimlane` phân làn chủ thể cho cả 11 môn · `Payoff Diagram` Lãi/Lỗ 4 vị thế cơ bản + 4 chiến lược ghép cho 5 môn có phái sinh · `Formula Dependency Map` dây chuyền công thức DuPont/CAPM/WACC/Duration tương tác lan truyền tăng xanh/giảm đỏ cho 6 môn tài chính, tự thu về `Vừa` khi rộng hơn khung ≤ 40%), **Nhận dạng bài** (`#recognize`: mọi dạng bài của môn trong Máy tính bài tập, nhóm theo tab, tìm không dấu, mỗi dạng ghi "Đề hỏi"/"Đề cho" và link `../tools/securities-exam-calculator.html?subject=<MA_DE>&calc=<id>` — dữ liệu giữa marker `RECOGNIZE:BEGIN/END` trong `study/data/<MA_DE>-diagram.js` do `node scripts/build-study-flowchart-recognize-data.js` sinh, **chạy lại khi thêm/sửa dạng bài calculator**, `--check` báo lệch), Tree Diagram, Venn Diagram, Fishbone, Cheat Sheet / Knowledge Map và Cornell Notes (Active Recall + theo dõi tiến độ `localStorage["study.<ma-de>.flowchart.mastered"]`). Khung Inspector của Mind Map và đầu thẻ Cornell Notes gắn nút **`Luyện câu chủ đề này →`** nhảy thẳng sang `<MA_DE>.html#browse&topic=...` (khớp 100% `BANK`, không có link 0 câu).
- **Trang danh mục `study.html`**: 1 file HTML tự chứa, hai tầng màu (header teal `#164e63` + `.toolbar` nền tint), không nút nền trắng, không liên kết sang `index.html`.
  - **Tiến độ trực tiếp trên 11 card**: đọc `localStorage` an toàn (`try/catch`) từ `study.<slug>.exam` (badge `Đang làm dở`), `study.<slug>.history` (`Đã thi N lần · Cao nhất X · Gần nhất Y`, xanh ≥ 5 / đỏ < 5, chỉ tính bài thi thử bình thường không tính lượt `mode: "drill"`/`"practice"`; đề 2 phần `CCHN-QLQ`, `CCHN-PTTC` tách thêm dòng Luật / Chuyên môn theo `part`), `study.<slug>.wrong` (fallback tính từ `study.<slug>.history` nếu chưa có — hiện chip cảnh báo đỏ `N câu cần ôn lại` khi `N > 0`, thêm `· M đến hạn` khi M < N), và `study.<slug>.flowchart.mastered` (thanh tiến độ `Sơ đồ: X/Y chủ đề`).
  - **Lối tắt đáy card**: mỗi card môn học dùng `<article class="card">` (không lồng `<a>`) với 3 nút `Vào thi →`, `Flowchart`, `Bài tập` (`?subject=<MA_DE>`); card Máy tính bài tập giữ nút `Mở công cụ →`.
  - **Lọc, tìm & lộ trình**: chip lọc `Tất cả` · `Chứng chỉ chuyên môn (8)` · `Sát hạch CCHN (3)` · `Đang học dở`, ô tìm nhanh không dấu (NFD + `đ→d`), `<details>` **Lộ trình gợi ý** (thu gọn mặc định) cho 3 CCHN (`Môi giới`, `Phân tích tài chính`, `Quản lý quỹ`) bấm nhảy & highlight card.
  - **Sao lưu & Khôi phục JSON** trên header: xuất toàn bộ key `study.*` ra `web-tool-study-backup-YYYYMMDD.json`; nhập file chỉ ghi key `study.*` sau khi xác nhận ghi đè và render lại tiến độ.
- **Lưu PDF** = `window.print()` + `@media print` (ẩn `.top`/`.no-print`/`.author`, ép màu sáng, hiện cả câu đang bị lọc ẩn, `print-color-adjust:exact`); tạm đổi `document.title` để tên file PDF gợi ý đúng.

## 6. Kiểm thử trước khi báo xong

- `node scripts/validate-study-quiz-bank.js study/<MA_DE>.html` → `OK`.
- Headless Chrome (puppeteer trong `~/.claude/skills/chrome-devtools/scripts`, `executablePath` Chrome hệ thống, `page.on("dialog", d => d.accept())`), desktop 1366 + mobile 390 (`isMobile`, `hasTouch`) + dark (`emulateMediaFeatures prefers-color-scheme`):
  Ôn tập ngân hàng đề (đủ n câu, lọc chủ đề, tìm không dấu, ẩn đáp án → bấm đúng/sai) →
  bắt đầu → chọn đáp án (chuột + phím, câu `fixed` 6 phương án, phím ngoài khoảng bị bỏ qua) → ⚑ → tải lại + Tiếp tục → nộp → điểm/thẻ/lọc đúng → `emulateMediaType("print")` hiện đủ n câu → Về trang đầu có 1 dòng lịch sử → Xem lại khớp điểm → Xóa → hết giờ tự nộp + lưu lịch sử; `scrollWidth == innerWidth`; không `pageerror`.
- Flowchart mới: các nút đi từ trên xuống (renderer nối đáy nguồn → đỉnh đích), con của hình thoi đặt ngoài bề ngang hình thoi, không cạnh nào đi xuyên node khác (kiểm bằng cách mô phỏng định tuyến của `renderFlowchart`); nhãn cạnh vẽ ở nhóm trên cùng, chạm ô thì tự dời sang trung điểm đoạn đầu tiên của đường nối không chạm ô; chữ trong hình thoi cần `w·(1 − cao chữ/h) ≥ rộng chữ`. Kiểm trên SVG đã render cả 64 lưu đồ: cạnh xuyên ô, chữ tràn, ô chồng, nhãn đè ô = 0.
- `click` + `waitForNavigation` phải chạy trong `Promise.all` (file:// điều hướng xong trước khi kịp chờ).
