# Project Context — web_tool

> Mọi AI Agent ĐỌC FILE NÀY ĐẦU TIÊN. Nội dung rút từ mã nguồn `c:/_web_tool` (GitHub
> `happywindapp/web_tool`, nhánh `main`, quét 2026-10-27, cập nhật 2026-12-23).

## Elevator pitch

`web_tool` là **bộ sưu tập công cụ web tiện ích** chạy **100% trong trình duyệt**: mỗi tool là
**1 file HTML tự chứa** (HTML + CSS + vanilla JS inline, không build, không dependency, không gọi mạng)
nằm trong `tools/`; `index.html` ở root là trang chủ, sinh ra từ `src/home-page/` (ADR #42): tìm theo tính năng, dán/thả mở đúng tool, sao lưu tất cả. Mở file bằng trình duyệt là dùng được, kể cả offline.

Tool hiện có:

| Tool | File | Việc |
|------|------|------|
| Data Workbench | `tools/data-workbench.html` — **file sinh ra** từ `src/data-workbench/` (ADR #7); thay tool cũ `format-json-xml-html.html` (đã xoá) | 5 tab: Format JSON·XML·HTML (**tự sửa lỗi**, sort key, giải JSON lồng) · Chuyển đổi JSON/CSV/TSV/XML/YAML → … + SQL/Markdown/HTML table · Bảng CSV · So sánh (dòng / JSON cấu trúc) · Format CSS·JS |
| Soạn & xem trước sơ đồ | `tools/diagram-editor.html` — **file sinh ra** từ `src/diagram-editor/` (ADR #11) + renderer ở `tools/vendor/` | 7 tab Mermaid · PlantUML · draw.io · DBML · D2 · Structurizr · Graphviz: preview (tìm node, Focus Mode, Minimap, Structurizr drill-down & tải gói ZIP), DBML ⇄ SQL DDL/Mermaid ER + lọc TableGroup, PlantUML theme, D2 timeout, soạn mã (`Shift+Tab`, `Ctrl+/`, Find/Replace, snippet), xuất PNG/SVG trong suốt + nhúng mã nguồn kéo-thả mở lại, mở `.md` nhiều sơ đồ, lịch sử có Diff + sao lưu JSON, link `#pako:` & `#enc:`. Sáu tab offline; **draw.io là ngoại lệ "không gọi mạng"** (ADR #11), chỉ kết nối `embed.diagrams.net` sau khi người dùng bấm đồng ý |
| FIX Parser | `tools/fix-message-parser.html` — **file sinh ra** từ `src/fix-message-parser/` (ADR #7, build `scripts/build-single-file-tool.ps1 -Tool fix-message-parser`) | Đọc message/log FIX: gộp nhiều nguồn theo giờ, bảng message + chi tiết tag, kiểm BodyLength/CheckSum/tag bắt buộc, từ điển FIX 4.4 + Server Sàn (BCGD `35=s/t/u`, ĐTTTT), chuỗi lệnh, Bảng lệnh (trạng thái, sửa/huỷ, giá khớp bình quân, CSV/Markdown), kiểm vòng đời lệnh (khớp trùng, khớp sau huỷ, phản hồi sai), Khám phiên (im lặng, vòng lặp Logon, lệch số thứ tự), che bản sao khi chia sẻ, link có mật khẩu, xuất CSV/JSON; mẫu nhiều báo cáo giao dịch Server Sàn |
| Điện MT (.fin) | `tools/fin-message-workbench.html` — **file sinh ra** từ `src/fin-message-workbench/` (build `scripts/build-single-file-tool.ps1 -Tool fin-message-workbench`, ADR #34, #43) | Điện SWIFT MT `.fin` của VSD theo 3 tab profile Bond (`VSDSVN01`) · Carbon (`VSDSVN03`) · CCP (`VSDCCP68`): **Đọc** (danh sách điện, tổng tách theo MT, cây `16R/16S`, nghĩa field, telex, ACK/NAK, chuỗi điện, kiểm lỗi spec + hệ thống + cú pháp + ngày nghỉ sàn, **chép Markdown / in A4 PDF diễn giải 1 điện**, CSV/JSON, che dữ liệu), **Tạo điện** (form theo catalog 78 loại + **kịch bản UAT** tải `.zip`), **Đối soát** (đối soát giá trị chéo điện `mismatch`, **CCP kèm CSV 903/913** chỉ RAM + bảng ký quỹ theo ngày), **Tự quét thư mục** (chỉ đọc, báo NAK), **So sánh 2 điện / 2 thư mục**, **Thống kê**, **Tra cứu**; BIC thành viên chỉ ở `localStorage`; link qua lại FIX Parser, Diagram Editor và One Editor |
| Lịch vạn niên | `tools/vietnamese-lunar-calendar.html` — **file sinh ra** từ `src/vietnamese-lunar-calendar/` (build `scripts/build-single-file-tool.ps1 -Tool vietnamese-lunar-calendar`) | Lịch tháng dương–âm + đổi ngày âm ↔ dương (thuật toán Hồ Ngọc Đức, UTC+7, 1800–2199) + chi tiết ngày tốt xấu: can chi, nạp âm, tiết khí, hoàng/hắc đạo, trực, 28 tú, Khổng Minh, Lý Thuần Phong, hướng xuất hành, tuổi xung, ngày lễ; **lớp bật/tắt 📈 Lịch giao dịch T+n** (bảng nghỉ sàn HOSE/HNX 2025–2027, `TradingDays` dùng chung với Máy tính CK chuyên nghiệp, ADR #35) |
| Bảng giá chứng khoán | `tools/vn-stock-price-board.html` — **file sinh ra** từ `src/vn-stock-price-board/` (build `scripts/build-single-file-tool.ps1 -Tool vn-stock-price-board`) | Bảng giá realtime HOSE·UPCOM kiểu iBoard: chỉ số + sparkline, tab sàn/rổ/ETF/trái phiếu/CW, ★ danh mục, 3 bước giá, ĐTNN, pane chi tiết (sổ lệnh, chart trong ngày, lịch sử khớp). **Ngoại lệ gọi mạng thứ 2 (ADR #13)**: chỉ GET dữ liệu từ API công khai VPS |
| Bảng giá Crypto & On-chain | `tools/crypto-market-board.html` — **file sinh ra** từ `src/crypto-market-board/` (`scripts/build-single-file-tool.ps1 -Tool crypto-market-board`) | Giá realtime Binance (WebSocket) + vị thế lãi/lỗ, Top 250, Spot, Phái sinh, Thị trường (heatmap, ngành, Altcoin Season, F&G), DeFi & doanh thu P/F P/S, Bitcoin On-chain (chỉ báo chu kỳ), Ví BTC & cá voi. **Ngoại lệ gọi mạng ADR #16**: chỉ GET/WS dữ liệu công khai |
| Bài tập chứng khoán | `tools/securities-exam-calculator.html` — **file sinh ra** từ `src/securities-exam-calculator/` | 11 tab (Khớp lệnh · Giá & quyền · Ký quỹ & phái sinh · Trái phiếu · Định giá cổ phiếu · Lợi suất & rủi ro · Kỹ thuật & vĩ mô · Phát hành & quỹ · Phân tích BCTC · Tư vấn TC & BLPH · Luật CK), 184 dạng bài tính toán của 11 đề `study/` có lời giải từng bước; lọc theo môn (`Calc.SUBJECTS`), tìm ngược theo dữ kiện, Goal Seek, độ nhạy 1/2 biến, luyện đề bấm giờ, mẹo Casio, replay khớp lệnh & biểu đồ SVG; link chéo `#pako:` sang bản nghiệp vụ; card ở cả `index.html` và `study.html`. Offline |
| Máy tính chứng khoán chuyên nghiệp | `tools/vn-securities-calculator.html` — **file sinh ra** từ `src/vn-securities-calculator/` (`scripts/build-single-file-tool.ps1 -Tool vn-securities-calculator`, ADR #35) | 4 tab nghiệp vụ theo **ngày lịch thật, lịch nghỉ sàn 2025–2027 (`TradingDays`) và biểu phí/ký quỹ Công ty chứng khoán** (24 phép tính + lời giải từng bước + CSV + 26 mẫu `?demo=`): **🧾 Trái phiếu** (TPCP/TPDN/TPRL: `PRICE`/`YIELD`/`GG` TT 107, `ACCRINT`/ex-interest, phí Sở QĐ 1541 + thuế NĐ 253, lịch dòng tiền kỳ đầu lẻ, Duration/Convexity/DV01, thả nổi, horizon) · **📈 Cổ phiếu** (phí thuế `T+2`, WAC + dán CSV, GDKHQ, trần/sàn/bước giá KRX, ký quỹ call/force sell/`Rtt`, cổ tức) · **⚖ Phái sinh & CW** (`VN30F`/`VN100F`/`VGB 5Y·10Y` VM + Invoice Price, TSKQ 80%/90%/100%, basis/đáo hạn/FSP; CW hoà vốn, thanh toán 5 phiên, BSM + Greeks) · **🏦 Quỹ/ETF/Repo** (NAV/CCQ, phí mua lại bậc nắm giữ & miễn thuế 2 năm NĐ 253, iNAV ETF, TWR & XIRR, Repo). Tham số CTCK chỉ ở `localStorage` (bỏ tick thì không vào `#pako:`); nhận link chéo `#pako:` từ Bài tập chứng khoán và Bảng giá CK. Offline |
| One Editor | `tools/one-editor.html` + `tools/one-editor-preview-sandbox.html` — **2 file HTML sinh ra** từ `src/one-editor/` (`scripts/build-single-file-tool.ps1 -Tool one-editor`); thư viện CodeMirror 6 / Prettier / sql-formatter ở `tools/vendor/` (ADR #21) | Soạn code + text: 1–4 view, tab, ghi chú + hot exit IndexedDB (ADR #20), file + folder trên máy, nhận diện ngôn ngữ, Command Palette, ▶ Chạy → tab kết quả ở view kia (format, chuyển đổi, sinh kiểu), so sánh 2 view, bộ Notepad++ (bảng mã, EOL, dòng, macro, file > 50 MB), preview sơ đồ trong iframe sandbox + Markdown/HTML/SVG/bảng/draw.io, tìm/thay trong nhiều file, xuất/in/Copy as HTML, dịch (Translator API trên máy, không có thì hỏi rồi mới gửi MyMemory; dán link ⇒ dịch trang web qua Jina Reader) + đọc to + từ điển tiếng Anh; phase 8: công cụ dev (JWT, URL, epoch, lịch sử cục bộ IndexedDB v2), dữ liệu (cây, JSONPath / XPath, lint, Rainbow CSV), log + FIX (lọc, tail -f, hover từ điển FIX), thao tác editor (Outline, Goto Anything, bộ phím + Vim, Emmet, snippet, phiên có tên, link + ghi chú AES-GCM) — 1 bundle JS nạp lười sinh từ `src/one-editor/one-editor-extras.template.js`. Offline; draw.io + dịch MyMemory / trang web (Jina) + từ điển opt-in (ADR #22); cloud Drive/OneDrive hoãn (ADR #19); phase 9 (bundle nạp lười `tools/one-editor-extras.js`): cron, CSV/JSON → SQL, JSON Schema, thay hàng loạt, ký tự vô hình, bảng Markdown/TOC, recipe CyberChef, regex tester, chạy HTML/JS trong sandbox, code → ảnh; phase 12 (ADR #29): thanh hoạt động dạng rail (> 900 px) / dải cuộn + panel ⎇ Git chỉ đọc (≠ HEAD) · ⚠ Problems mọi tab mở · 🕘 Timeline · ☑ TODO/FIXME · 📋 lịch sử clipboard (RAM + 📌) · 🧩 Thư viện (xuất / nhập JSON), ⚙ 🗑 ở đáy rail; phase 14 (ADR #31): sao lưu profile, SQL trên tab (sql.js) + xlsx / docx trong Blob Worker, gộp log, FIX lifecycle, SWIFT MT, cURL / X.509 / OpenAPI, conflict Git + patch, checksum / cắt-gộp file, AI trên máy, ⚙ đổi phím tắt; phase 15 (ADR #32): text/list tools, formatter WASM gofmt/clang-format/ruff, so sánh bảng, HAR/JSON Schema/OpenAPI diff/.eml, QR + đổi ảnh; phase 16–17 dọn lỗi + headless; sau phase 17 (12/2026): tab ảnh + OCR Tesseract offline, đổi tên file/folder trong Explorer, thanh định dạng (bảng, Word/Docs), **sửa ở View 2 ⇄ đồng bộ 2 chiều về View 1** (`✎` mặc định bật, phép lossy tắt tự đồng bộ). Phase 18 (ADR #36) có bộ công cụ PDF offline. Phase 19 có SQL từ log, Template Fill, gom và so mẫu log, Git history chỉ đọc, symbol cả folder và Go to Definition. Phase 20–25: thay / hợp nhất file an toàn, mẫu không gian làm việc, sinh dữ liệu, Recipe nhiều file, đối soát 2 bảng, trace + P95, dashboard SVG (ADR #37), kho ghi chú liên kết, API Test Studio (gửi request thật khi bấm ▶ Gửi, ADR #38). Chi tiết + trạng thái: `docs/tools/one-editor.md`, plan `plans/261118-0209-one-editor/` |

Ngoài tool còn **bài thi trắc nghiệm ôn tập**: trang `study.html` (root, trang chủ có link ở cuối trang) liệt kê card các đề trong `study/`
(11 đề, 2026-12-08: CBTTCK · PL-CK-TTCK · MG-DT-CK · PT-DT-CK · QLQ · PS · PT-BC-TC-DN · TVTC-BLPHCK · CCHN-MGCK · CCHN-QLQ · CCHN-PTTC — mỗi đề vài trăm tới vài nghìn câu, số câu hiện tại xem validator; phòng thi có gạch bỏ phương án, tạm dừng, máy tính nháp thuần JS không `eval`, đề tùy chỉnh nhiều chủ đề, in PDF đề thi trắng kèm phiếu đáp án, biểu đồ xu hướng điểm & tốc độ làm từng câu; đồng bộ `bookmarks` chung và `wrong`/`srs` xuyên 11 đề; khôi phục sao lưu kiểu Gộp 2 máy & quản lý bộ nhớ `localStorage`, ADR #52–#54). Mỗi đề có `docs/study/<ma-de>.md` (nguồn, chủ đề, câu đã sửa).
Mỗi đề kèm trang sơ đồ `study/<MA_DE>-flowchart.html` (dùng chung `study/lib/flowchart-*.js` + `flowchart-common.css`, gắn % đúng / câu sai thật lên Mind Map & Cornell, nút luyện `#practice` và nhảy thẳng đúng Game; Flowchart · Timeline · Swimlane · Payoff · Formula Map · Ma trận so sánh · Con số cần nhớ); dữ liệu tách ở `study/data/<MA_DE>-bank.js` / `-diagram.js`, lib dùng chung `study/lib/*.js` (ADR #33, #41, #52); `study.html` có tìm câu hỏi xuyên 11 đề hiện đủ phương án A/B/C/D tự kiểm tra.
Trang phụ ôn tập: `study/review.html` (ôn câu sai kèm thanh lọc trực tiếp + quản lý/tìm kiếm/tự kiểm tra bookmark), `study/flashcard.html` (lật thẻ `Active Recall` 4 nguồn + xuất Anki `.tsv`), và `study/game.html` + `study/game/*.js` (12 game mở khóa đủ 11/11 môn, lọc chủ đề, `?exam=<MA_DE>`, XP · huy hiệu · chuỗi ngày · thử thách hằng ngày).
Dựng đề mới theo playbook [`docs/study/README.md`](../docs/study/README.md) + prompt `ai-context/prompts/5_*` (đề mới) / `6_*` (cập nhật từ tài liệu mới); tài liệu nguồn ở `D:\Document\Chung chi Chung Khoan\<môn>\` (ngoài repo, bản duy nhất — không xoá/sửa); kiểm đề bằng `node scripts/validate-study-quiz-bank.js study/<MA_DE>.html`.

## Kiến trúc high-level

```text
Người dùng ─ dán / kéo-thả / mở file ─► <textarea id="src">
                                            │ detect(): theo đuôi file → theo ký tự đầu
                                            ▼
              ┌──────────── JSON ────────────┐   ┌──────── XML / HTML ────────┐
              │ JsonTool.check (JSON.parse)  │   │ MarkupTool.checkXml (DOMParser)
              │ JsonTool.parse  → AST + fixes│   │ MarkupTool.build → tree + fixes
              │ JsonTool.stringify           │   │ serialize / minify          │
              └──────────────┬───────────────┘   └──────────────┬──────────────┘
                             ▼                                  ▼
                 ViewRender.highlight (pane "Văn bản") · ViewRender.tree (pane "Cây dữ liệu")
                 footer: danh sách lỗi/fix (bấm → nhảy dòng) · Sao chép · Tải về · ← Dùng kết quả
```

- Sơ đồ trên là tab Format của Data Workbench. Module IIFE nằm ở `src/data-workbench/js/**` (mỗi file < 200 dòng),
  `pwsh scripts/build-data-workbench-single-file.ps1` ghép thành 1 file; **không sửa tay** `tools/data-workbench.html`.
- **Tolerant parser (bộ phân tích chịu lỗi)**: không dừng ở lỗi đầu tiên mà đoán ý định, sửa, và ghi
  lại từng sửa đổi `{line, col, msg}` để người dùng duyệt. Converter/bảng CSV/so sánh dùng lại parser này.
- Không backend, không network request. `localStorage` chỉ cho nháp/lịch sử (ADR #6); thư viện lớn để ở `tools/vendor/` (ADR #5),
  thư viện nhỏ của workbench nhúng inline lúc build (ADR #7). Test: `node --test src/data-workbench/tests/pure-modules.test.js`.

Chi tiết: [`docs/tools/data-workbench.md`](../docs/tools/data-workbench.md).

## Repos

| Repo | Vị trí | Vai trò |
|------|--------|---------|
| `web_tool` | `c:/_web_tool` (chính là workspace root) | GitHub `happywindapp/web_tool`, nhánh `main` |

Khác các workspace khác: **workspace root = git repo** → scaffold AI (`ai-context/`, `docs/`, `.agents/skills/`,
`AGENTS.md`…) nằm chung repo với tool. Skills `.agents/skills/` + bản sinh `.claude/skills/` được commit.

## Hệ ngoài

Không backend, không DB, không CDN. Chỉ gọi API công khai ở các ngoại lệ đã chốt (danh sách ở mục dưới); mọi request đều khai báo trong CSP `connect-src` của tool.

## Ranh giới & nguyên tắc

- **1 tool = 1 file HTML tự chứa** trong `tools/`, tên kebab-case mô tả việc. Không thêm build step,
  framework hay script CDN nếu chưa hỏi user (xem [ADR](../docs/decisions/README.md)).
- **Không gửi dữ liệu đi đâu** — đây là cam kết hiển thị ngay trên UI; mọi thay đổi gọi mạng là breaking. Ngoại lệ đã chốt: tab draw.io (ADR #11), Bảng giá chứng khoán — VPS + VNDirect finfo (ADR #13, #15), Bảng giá Crypto (ADR #16), GoatCounter đếm lượt xem mọi trang (ADR #17), thời tiết Open-Meteo ở Lịch vạn niên (ADR #18), One Editor opt-in: dịch / từ điển / draw.io / folder Drive-OneDrive công khai / hỏi AI (ADR #22, #23, #26).
- **Tự sửa = đoán**: mỗi sửa đổi phải được ghi vào danh sách `fixes`, không sửa âm thầm.
- **Mọi tool phải có khối tác giả** `<div class="author">` (Tác giả + GitHub Source) — markup/CSS chuẩn ở
  [`docs/architecture/README.md`](../docs/architecture/README.md) mục 3.
- **Mọi tool phải song ngữ English + Tiếng Việt** (nút `VI | EN` góc trên-phải, chuỗi gốc tiếng Việt + từ điển English) —
  tool mới/sửa tool làm đủ checklist song ngữ ở [`docs/architecture/README.md`](../docs/architecture/README.md) mục 3 (ADR #8).
- **Mọi tool phải có dữ liệu mẫu để test nhanh**: dropdown `Samples` (chọn là nạp + chạy) + `?demo=<key>`; mẫu hợp lệ + mẫu lỗi,
  dữ liệu giả, nội dung bằng English — checklist "Dữ liệu mẫu" cùng mục 3.
- **Mọi tool phải có nút `🔗 Chia sẻ link`**: link `…#pako:<payload>` mang dữ liệu + tuỳ chọn (chỉ ở hash, không gửi lên server), mở là nạp + chạy;
  đọc thêm `?data=` — checklist "Link chia sẻ" cùng mục 3 (ADR #9).
- **Mọi tool phải theo hai tầng màu**: header teal `#164e63` = việc cấp ứng dụng + tab điều hướng, toolbar nền tint accent 10% = việc trên dữ liệu đang mở —
  CSS chung `src/data-workbench/styles/app-bar-tabs-toolbar-surfaces.css`, luật ở [`docs/architecture/README.md`](../docs/architecture/README.md) mục 3 (ADR #10).
- **Mọi tool phải dùng tốt cả Desktop và Mobile**: >900px pane cạnh nhau, 641–900px xếp dọc có sàn, ≤640px mỗi lúc 1 pane (carousel `scroll-snap`) + header gọn `⋯` + toolbar cuộn ngang,
  màn thấp cảm ứng thì trang cuộn; thao tác chuột/phím/chạm ngang nhau; kiểm ma trận kích thước — CSS/JS chung `src/data-workbench/styles/phone-portrait-layout.css` + `js/core/phone-pane-switcher.js`, checklist ở [`docs/architecture/README.md`](../docs/architecture/README.md) mục 3 (ADR #12).
- Git commit/push do user tự chạy.

## Đang vướng

Xem [`ai-context/working/issues-open.md`](working/issues-open.md).

## Trỏ tới chi tiết

- **Riêng từng tool** (luật detect, catalog sửa lỗi, contract, AST, module, giới hạn): `docs/tools/<tool>.md`
- Luật/contract/model **chung** mọi tool: `docs/business/` · `docs/api-contracts/` · `docs/data-models/` · `docs/architecture/`
- Bảo mật/riêng tư: `docs/security/` · Chạy/publish: `docs/deployment/`
- Thuật ngữ: `docs/glossary.md` · Quyết định đã chốt: `docs/decisions/`
