# web_tool

Bộ công cụ web tiện ích chạy **100% trong trình duyệt**. Mỗi tool là **1 file HTML tự chứa** trong `tools/` —
không cài đặt, không build, không gửi dữ liệu đi đâu (ngoại lệ: tab draw.io chỉ khi bấm kết nối; Bảng giá chứng khoán tải giá từ API công khai VPS). Mở file là dùng được, kể cả offline.

## Tools

| Tool | File | Làm gì |
|------|------|--------|
| Data Workbench | [`tools/data-workbench.html`](tools/data-workbench.html) (sinh từ `src/data-workbench/`) | 5 tab: **Format JSON·XML·HTML** (kiểm tra, tự sửa lỗi, format 2/3/4/8/Tab, thu gọn, sắp khóa, bỏ null/rỗng, giải JSON lồng, escape/unescape chuỗi JSON, **truy vấn JSONPath/XPath**, **che dữ liệu nhạy cảm**, **kiểm JSON Schema**, cây dữ liệu tìm/mở-thu gọn/chép đường dẫn) · **Chuyển đổi** JSON/CSV/TSV/XML/YAML/**TOML/.env/JSONL/Query String** ↔ nhau + JS object / **SQL INSERT·CREATE TABLE·UPDATE** / Markdown·HTML table (chọn cột) / **JSON Schema** / **Go·TypeScript·C#·Java·C++** · **Bảng CSV** (bảng mã, sort, lọc cột mở rộng `chứa/bằng/khác/khoảng/rỗng/regex`, **thống kê cột Σ**, **hoàn tác Ctrl+Z**, **xoá trùng/trim/transpose/tìm-thay**, kéo đổi chỗ cột, **chỉ tải hàng đang lọc**, BOM + giữ số Excel) · **So sánh** (theo dòng, JSON cấu trúc kèm **bỏ khóa/bỏ thứ tự mảng/ghép theo id/click đường dẫn nhảy dòng**, **so bảng theo khóa CSV/JSON**, xuất **Unified `.patch` / JSON Patch / CSV**) · **Format CSS·JS·SQL**. Ô kết quả sửa 2 chiều (`⇄`), bôi đen đồng bộ, tìm/thay thế `Ctrl+F`/`Ctrl+H`, **💾 lưu phiên**, **giao diện Tự động/Sáng/Tối** |
| Soạn & xem trước sơ đồ | [`tools/diagram-editor.html`](tools/diagram-editor.html) (file sinh ra từ `src/diagram-editor/`) | 7 tab **Mermaid · PlantUML · draw.io · DBML · D2 · Structurizr · Graphviz**: tô màu cú pháp, soạn mã tiện lợi (`Shift+Tab`, tự thụt lề, `Ctrl+/`, tự đóng ngoặc, `Ctrl+F`/`H`, xuống dòng, chèn nhanh snippet), **✎ bấm chữ trên hình để sửa nhãn ghi về mã** (trừ draw.io), bấm chữ/bôi đen mã tô sáng bên kia, **tìm node/bảng + cô lập liên kết (Focus Mode) + Minimap**, **SQL DDL ⇄ DBML & Mermaid ER**, lọc **TableGroup** DBML, **drill-down & tải tất cả view `.zip`** Structurizr, chọn theme PlantUML, chọn khối khi mở `.md` nhiều sơ đồ, xuất PNG (1–4x)/SVG **nền trong suốt & nhúng sẵn mã nguồn để kéo thả mở lại**, chép ảnh/SVG/Markdown, link chia sẻ `#pako:` (Mermaid tương thích mermaid.live) & **link mật khẩu `#enc:` (AES-GCM 256)**, lịch sử có **so sánh Diff** + **sao lưu/nhập JSON bản lưu**, giao diện Tự động/Sáng/Tối. Sáu tab chạy offline, cần kèm `tools/vendor/`; **riêng draw.io cần mạng** và chỉ kết nối `embed.diagrams.net` sau khi bấm đồng ý |
| FIX Parser | [`tools/fix-message-parser.html`](tools/fix-message-parser.html) (sinh từ `src/fix-message-parser/`) | Dán message/log FIX (SOH, `\|`, `^A`…, kèm tiền tố log) → bảng message (giờ UTC/VN, gửi→nhận, loại, Symbol, ClOrdID, trạng thái…) + chi tiết từng tag (tên, ý nghĩa giá trị, repeating group; rê chuột = tooltip giải thích theo FIX Orchestra + spec CBTS v1.15 của sàn, mã lỗi Server Sàn). Kiểm BodyLength/CheckSum, thứ tự header, tag bắt buộc, kiểu giá trị; từ điển FIX 4.4 + **Server Sàn** (BCGD `35=s/t/u`, ĐTTTT `S/AI/AJ/Z`); lọc/tìm `tag=value`, **gộp log nhiều nguồn theo giờ, lọc theo cột + khoảng giờ, kéo-thả thứ tự cột, ghi chú từng message, lưu phân tích, từ điển riêng CSV, ẩn danh theo nhóm (bí danh giữ chuỗi lệnh), chọn chuỗi lệnh / cha–con, Bảng lệnh (trạng thái, sửa/huỷ, giá khớp bình quân, CSV/Markdown), kiểm vòng đời lệnh (khớp trùng, khớp sau huỷ, phản hồi sai), Khám phiên (im lặng, vòng lặp Logon, lệch số thứ tự), che bản sao khi chia sẻ hoặc đặt mật khẩu cho link, Alt+rê chuột tra tag trên ô nhập, theme sáng/tối**, xuất CSV (Excel giữ nguyên giá trị)/JSON, chép bản sửa 9/10. Có sẵn mẫu nhiều báo cáo giao dịch Server Sàn |
| Điện MT (.fin) | [`tools/fin-message-workbench.html`](tools/fin-message-workbench.html) (sinh từ `src/fin-message-workbench/`) | Điện SWIFT MT `.fin` của VSD theo 3 tab **Bond · Carbon · CCP** (78 loại điện, mỗi tab 1 dialect). **Đọc**: dán / mở nhiều file / thư mục / `.zip` / kéo-thả → danh sách điện (loại, tham chiếu, ngày, mã CK, SL/tiền, tổng tách theo từng MT), chi tiết cây `16R/16S` + nghĩa từng field VI/EN + giải mã telex tiếng Việt `?OO?`, ACK/NAK + nghĩa mã NAK, lần theo chuỗi điện (`:20:`/`SEME` ↔ `PREV`/`RELA`/`LINK`), kiểm lỗi theo spec VSDC, theo hệ thống đang chạy (lệch spec = cảnh báo riêng) và ngày thanh toán rơi ngày nghỉ, lọc/tìm theo field, xuất CSV/JSON, **chép Markdown / in A4 PDF diễn giải 1 điện**, che dữ liệu. **Tạo điện**: form theo catalog cho mọi loại, kiểm lỗi ngay tại ô, xem trước, nhân bản, tải `.fin`, **kịch bản UAT** sinh cả luồng và tải `.zip` — chỉ dùng UAT/simulator (MAC/CHK giữ chỗ). **Đối soát**: đối soát giá trị chéo điện, **CCP kèm CSV 903/913** (chỉ ở RAM) & bảng ký quỹ theo ngày. **Tự quét thư mục** (chỉ đọc, báo NAK/lỗi mới), **So sánh 2 điện / 2 thư mục** (kiểm hồi quy), **Thống kê**, **Tra cứu**. BIC thành viên nhập ở ⚙, chỉ lưu trên máy. Link qua lại với FIX Parser, Diagram Editor và One Editor. ADR #34, #43 |
| Lịch vạn niên | [`tools/vietnamese-lunar-calendar.html`](tools/vietnamese-lunar-calendar.html) (sinh từ `src/vietnamese-lunar-calendar/`) | Lịch tháng dương–âm (bắt đầu Thứ Hai): ngày âm, mùng 1 dạng `1/10`, ngày hoàng đạo, ngày lễ dương/âm (24/11 Văn hóa Việt Nam từ 2026, 27/7 nghỉ từ 2027), tiết khí, **thời tiết** (Open-Meteo, 34 tỉnh/thành hoặc 📍 vị trí; ô ngày + dự báo hôm nay & 5 ngày tới + bảng chi tiết), danh ngôn + sách hay mỗi ngày, lịch sử thế giới/Việt Nam theo tháng, ghi chú chung + ghi chú theo ngày (localStorage). **Đổi ngày** dương ↔ âm bằng 1 ô nhập (`12/11/2026`, `âm 15/8/2026`, tháng nhuận `âm 1/6n/2025`), báo lỗi ngày không tồn tại. Chi tiết ngày: can chi năm/tháng/ngày/giờ + nạp âm, ngũ hành ngày, tiết khí (giờ giao tiết), thần hoàng/hắc đạo, trực (nên/kỵ), nhị thập bát tú, Khổng Minh, ngày kỵ, Hỷ/Tài/Hắc thần, tuổi xung ngày/tháng, bảng 12 giờ (can chi, thần, Lý Thuần Phong), đếm ngày tới Tết. Năm 1800–2199, giờ Việt Nam (UTC+7). **Tab Tử vi** (tham khảo, giải trí) theo tên + ngày/giờ sinh: tứ trụ, mệnh nạp âm, màu/số hợp, cung mệnh bát trạch + 8 hướng, tuổi hợp/xung, thần số học, sao chiếu mệnh + Tam Tai/Kim Lâu/Hoang Ốc/Thái Tuế năm nay & năm sau, 12 tháng tới, 10 năm tới, 4 đỉnh cao cuộc đời. **Tab SIM phong thủy**: chấm điểm số di động /10 theo 8 tiêu chí (âm dương, hành SIM – mệnh nạp âm, bổ khuyết dụng thần tứ trụ, quẻ chủ + quẻ hỗ Kinh Dịch Mai Hoa, Thể – Dụng, cửu tinh, dân gian: nút/bát tinh cặp số/đuôi số), vẽ quẻ chủ – hỗ – biến, gợi ý chọn SIM hợp mệnh; không có ngày sinh thì chấm riêng dãy số |
| Bảng giá chứng khoán | [`tools/vn-stock-price-board.html`](tools/vn-stock-price-board.html) (sinh từ `src/vn-stock-price-board/`) | Bảng giá realtime kiểu iBoard/CafeF/VNDirect, thêm tab **Thị trường** (độ rộng, heatmap theo ngành, ngành mạnh/yếu, top mã, khối ngoại), **Bộ lọc** cổ phiếu toàn thị trường, bảng giá theo **ngành ICB**, 🔔 cảnh báo giá, khối lượng, trần/sàn, giảm từ đỉnh, lãi/lỗ vị thế, ngày GDKHQ + tín hiệu kỹ thuật, 📅 lịch sự kiện (danh mục / mã đang nắm / toàn thị trường), 📋 tóm tắt phiên (chép văn bản / in PDF), 💼 sổ giao dịch (T+2, sự kiện quyền, hiệu suất; xem thử: `?demo=ledger`), định giá VNINDEX, tab **Dòng tiền** (khối ngoại / tự doanh 1–20 phiên, giao dịch thoả thuận), tab **Mùa BCTC** (LNST quý so cùng kỳ, theo mã và ngành), tab **Sức mạnh** (xếp hạng RS so với VNINDEX, nhóm ngành dẫn dắt / tụt lại, độ rộng VN100), tab **Phái sinh** VN30F (OI, basis), 🔗 tương quan danh mục, ghi chú + giá mục tiêu riêng: thanh chỉ số VNINDEX · VN30 · UPCOM (sparkline, tăng/đứng/giảm), tab ★ Danh mục · VN30 · VN100 · HOSE · UPCOM · ETF · Trái phiếu (niêm yết: lãi suất, đáo hạn, lợi suất) · Chứng quyền + rổ VNMID/VNSML/VNDIAMOND/VNFINLEAD/VNX50; bảng 3 bước giá mua/bán + khớp lệnh + Cao/Thấp/TB + ĐTNN, màu trần/sàn/TC/tăng/giảm, flash ô đổi giá, sort, lọc, chế độ gọn, đơn vị KL ×10/cổ phiếu, xuất CSV. Pane chi tiết mã: sổ lệnh 3 bước, **biểu đồ kỹ thuật** (Lightweight Charts, nến VNDirect 1 tuần → tất cả lịch sử, nến 5m → 1 tháng, 6 kiểu chart, 18 chỉ báo, vẽ đường ngang/xu hướng/Fibonacci/đo, so với VNINDEX, PNG, bố cục 1/2/4 biểu đồ — gọn trong pane + cửa sổ toàn màn hình), biểu đồ giá + KL trong ngày, **9 tab chi tiết** (Tổng quan + chỉ số định giá + hiệu suất giá + khối ngoại · Định giá: Snowflake 5 trục, giá hợp lý Graham/P/E/P/B/DCF, P/E–P/B 5 năm, Piotroski, Altman Z · Kỹ thuật · Khớp lệnh · Tin tức · Báo cáo tài chính quý/năm · Sự kiện quyền · Hồ sơ + cổ đông lớn · Khuyến nghị: kế hoạch mua/bán + kiểm chứng tín hiệu 5 năm + giá mục tiêu CTCK), mua/bán chủ động, lịch sử khớp, thông tin chứng quyền. Dữ liệu từ **API công khai VPS** + nến lịch sử, tin tức, BCTC **VNDirect** (không chính thức, ADR #13 #14 #15), poll 3–30s, ngoài giờ tự giãn 60s |
| Bảng giá Crypto & On-chain | [`tools/crypto-market-board.html`](tools/crypto-market-board.html) (sinh từ `src/crypto-market-board/`) | Tổng hợp tính năng Token Terminal / DeFiLlama / Messari / Glassnode / CryptoQuant / LookIntoBitcoin / Coinglass: **★ Danh mục** realtime (WebSocket Binance) + **vị thế lãi/lỗ + Nhật ký giao dịch WAC (5.000 lệnh, nhập CSV sàn có xem trước & hoàn tác), Hiệu quả thật (XIRR/TWR/tỷ lệ thắng/Profit factor/so BTC theo tỷ lệ), đường cong tài sản vs BTC & Rebalance Planner**, **Top 100 / Top 250** CoinGecko, **Trending**, **Exchanges** (trust score, dự trữ + dòng tiền vào/ra sàn), **Mạng lưới**, **Spot Binance**, **Phái sinh** (funding, OI-weighted funding, **quét Funding Rate Arbitrage Cash & Carry**, **thanh lý realtime & phân kỳ Giá–OI**, **🎯 Quyền chọn BTC/ETH Deribit**: DVOL, P/C, max pain, biểu đồ OI), **Bộ lọc** kỹ thuật (kèm nút **Mở 4 mã đầu ở Đa biểu đồ**), **Đa biểu đồ** 2×2 realtime, **Tương quan** (ma trận, beta vs BTC, **biểu đồ Xoay tua dòng tiền RRG**), **Thị trường** (thị phần, Altcoin Season, Fear & Greed, gợi ý mua/bán, heatmap, ngành), **DeFi & Doanh thu** (TVL, chains, giao thức gắn cảnh báo `⚠` hack, P/F P/S, DEX, **dòng tiền Stablecoin theo chain**, **Yields / Lãi suất**, **Sự cố Hack**), **On-chain & Dòng tiền** (chu kỳ BTC + **MVRV · NUPL · giá vốn mạng · dòng tiền sàn BTC/ETH** từ Coin Metrics CC BY-NC 4.0), **Ví & cá voi** (tra địa chỉ **đa chuỗi BTC · EVM · Solana**, sổ nhãn, whale realtime). Pane chi tiết: tokenomics + **bảng mùa vụ tháng/quý**, chart kỹ thuật (hỗ trợ **tỷ giá chéo `/BTC · /ETH · /SOL`**, **lớp cá nhân "Của tôi" & bấm đặt cảnh báo nhanh**), khuyến nghị + backtest + **kiểm chứng 11 tín hiệu 5 năm**, **sổ lệnh Depth Chart + tường lệnh + CVD**, phái sinh, **Tin tức** (Tree News + Binance), hồ sơ. **⌘ Tìm nhanh (`Ctrl+K`)**, **⧉ Cửa sổ giá nổi (Document PiP)**, **Giá tiêu đề tab** (mặc định tắt), 🔔 cảnh báo giá + **Funding Rate** + tín hiệu + âm thanh, 🧮 **Smart DCA (F&G)** / **Vốn hoá mục tiêu** / **Trung bình giá** / **Impermanent Loss** / quy đổi VND / thanh lý Futures / khối lượng rủi ro; sao lưu/khôi phục JSON v2 trọn gói. ADR #16 |
| One Editor | [`tools/one-editor.html`](tools/one-editor.html) + `tools/one-editor-preview-sandbox.html` (sinh từ `src/one-editor/`) | Soạn code + text kiểu VS Code / Sublime / Notepad++: Explorer + **1–4 view** (2 cột, 3 cột, 2 hàng, 2×2, clone), tab, **📌 ghim tab / folder / file / ghi chú**, **ghi chú tự lưu** (IndexedDB, khôi phục khi F5), mở/lưu **file + folder** trên máy, kéo-thả, **tự nhận diện ngôn ngữ** (143 ngôn ngữ CodeMirror 6), Command Palette / Quick Open / symbol / bookmark / macro. **▶ Chạy → tab kết quả ở view kia, tự cập nhật**: format (JSON/XML tự sửa, SQL, FIX, Prettier), minify, JSON ⇄ YAML ⇄ XML ⇄ CSV, HTML → Markdown, JSON → Go/TS/C#/Java/C++. **So sánh 2 view**, bảng mã + EOL + thao tác dòng/cột/MIME/hash kiểu Notepad++, file > 50 MB theo đoạn. **Preview** sơ đồ (Mermaid + chart, PlantUML, D2, DBML, Structurizr, Graphviz — trong iframe sandbox), Markdown, HTML, SVG, bảng CSV/JSON, draw.io (opt-in). **Tìm / thay trong nhiều file** (tab + ghi chú + folder), xuất .txt / in / Copy as HTML có màu. **Dịch kiểu Google Translate** (bộ dịch trên máy của Chrome / Edge, không có thì hỏi rồi mới gửi MyMemory; dán link ⇒ dịch cả trang web qua Jina Reader), đọc to, từ điển + IPA tiếng Anh. **Phase 8**: JWT / URL / epoch / hex + tooltip, lịch sử cục bộ, cây + JSONPath / XPath, lint khi gõ (dữ liệu + **kiểm cú pháp code** Go / Java / Python / JS / TS / SQL / C++ / C / Rust / PHP, không chạy code), Rainbow CSV, lọc log + tail -f, hover FIX, Outline + breadcrumbs, Goto Anything, bộ phím Notepad++ (mặc định) / Sublime / VS Code + Vim, tô màu token 6 màu kiểu Notepad++ (chuột phải / 🖍), Emmet, snippet, phiên có tên, link + ghi chú có mật khẩu. Offline; ADR #19–#22 | **Phase 9:** cron (giải thích + lần chạy kế), CSV / JSON → SQL INSERT / UPDATE, JSON → JSON Schema, thay hàng loạt, ký tự vô hình / `U+XXXX`, bảng Markdown + TOC, recipe kiểu CyberChef, regex tester, chạy HTML / JS trong sandbox (console, dừng vòng lặp vô hạn), code → ảnh PNG / SVG. **Phase 10:** tab folder thành trình quản lý file — chọn nhiều, gõ để nhảy + lọc `*.md;*.csv`, breadcrumb, khung xem trước (Alt+P), thùng rác + hoàn tác Ctrl+Z (ADR #27). **Phase 11a:** tab ⚙ Cài đặt (Ctrl+,) gom mọi cài đặt — đổi ở đó hay ở chỗ cũ là cùng 1 giá trị; tab 🔎 Kết quả làm nền cho tìm / so sánh file (ADR #28). **Phase 11b:** ẩn / hiện file ẩn + đuôi file, ảnh thu nhỏ, tô màu theo tuổi / loại, khung chi tiết (Alt+Shift+P), tính dung lượng folder khi bấm (Space), nhãn màu 6 màu + lọc `tag:đỏ`. **Phase 11c:** lịch sử ← → (chuột phải), Ctrl+D folder hay dùng, xem phẳng (⇣ / Ctrl+Alt+B), nhóm theo kiểu / ngày / cỡ + lọc theo cột ▾, kiểu xem Cột (Ctrl+Shift+9), 2 panel kiểu Commander (⇆: F5 chép / F6 chuyển sang panel kia, F7, F8, Tab, Ctrl+U). **Phase 11d:** kéo-thả trong Explorer (chuyển, Ctrl = chép, thả lên editor = mở; thả file từ Windows lên tab folder = chép vào), Mới ▸ 17 mẫu file (README, JSON, HTML5, `.gitignore`…), nén / giải nén `.tar` · `.tar.gz` · `.tgz` · `.gz` (Nén thành ▸ ZIP / tar.gz). **Phase 11e:** Tìm & so sánh ▸ (🔎▾, Alt+F7) — tìm file nâng cao (tên, cỡ, ngày sửa, có chứa chữ / regex), tìm file trùng (cỡ → khoá nhanh → so byte, chọn giữ bản mới nhất / cũ nhất / đường dẫn ngắn nhất rồi Delete vào thùng rác), so sánh 2 folder (⬅ ➡ ≠ =, nhấp đúp ≠ ⇒ So sánh 2 file) + đồng bộ 1 chiều có xem trước, ghi đè / xoá qua thùng rác, 1 bước Ctrl+Z. **Phase 14 (ADR #31):** sao lưu / khôi phục profile (.json.gz, có mật khẩu), sticky scroll, chính tả English, thống kê viết, dán thông minh; ▶ SQL trên các tab CSV / JSON + mở `.sqlite` (sql.js), dữ liệu giả theo JSON Schema, xem xlsx / docx; gộp log theo thời gian + histogram, vòng đời lệnh FIX, SWIFT MT; cURL ⇄ code, X.509, Protobuf, tài liệu OpenAPI; giải conflict Git + xem / áp patch; checksum SHA, cắt / gộp file, AI trên máy (Chrome); ⚙ đổi phím tắt mọi lệnh (chord Ctrl+K, báo trùng). **Phase 15 (ADR #32):** đổi kiểu chữ (camel · snake · CONSTANT · dot…), bọc / nối dòng (SQL IN chia lô 1.000, VALUES, JSON / Go / C# array), trích URL / email / IP, slug, HTML → text, số → chữ tiếng Việt, tần suất từ, token ước lượng, encoder Base32 / 58 / 85 · HMAC · UUID v7 / ULID · CIDR · chmod; format chuẩn **gofmt · clang-format · ruff** (WASM, trùng byte CLI); so sánh 2 bảng theo khoá (JOIN + Match & Fill), pivot / unpivot / chuyển vị, cắt CSV giữ tiêu đề, JSONL, TOML ⇄ JSON, so sánh `.env` (che giá trị); HAR viewer + Copy as cURL (che token), kiểm JSON Schema, OpenAPI diff breaking, xem `.eml`; QR của link chia sẻ, nén / đổi định dạng / đổi cỡ ảnh trong Explorer. **Phase 18 — PDF offline (ADR #36):** tab PDF (sắp xếp / xoay / xoá / chèn trang, undo), gộp · tách (ZIP / folder) · N-up · chia đôi trang scan, đánh số trang · Bates · watermark · chữ ký tay · điền form · bookmark, nén 2 mức · trích ảnh · trang ⇄ ảnh, tìm / lấy text / OCR · PDF tìm kiếm được · so sánh 2 PDF · Inspector, mật khẩu AES-256 · metadata · làm sạch JS / link · che thật · sửa file hỏng · xoá trang trắng — pdf.js + pdf-lib (cantoo) nạp lười, không chạy JS của PDF. **Phase 19 — luồng debug:** log SQL kèm tham số → SQL chạy được, mẫu `{{cột}}` + bảng → text / ZIP, gom mẫu log + so 2 log, Git history + so 2 branch (chỉ đọc), symbol cả folder (`%tên`) + Go to definition (`Alt+F12`). **Phase 20–25:** xem trước khi thay trong nhiều file, hợp nhất 3 bên khi file đổi trên đĩa, mẫu không gian làm việc; sinh dữ liệu theo quy tắc, Recipe cho nhiều file, đối soát 2 bảng (1:1, 1:N, N:N); trace + P50 / P95 / P99 từ log; dashboard biểu đồ SVG từ bảng / SQL (ADR #37); ghi chú liên kết `[[tên]]`, backlink, đồ thị, xuất website; API Test Studio offline (nhập cURL / HAR / OpenAPI / Postman, so 2 môi trường, không gửi request). **Phase 26–27:** cùng ghi chú mở ở nhiều cửa sổ không đè nhau; log > 50 MB và `.log.gz` lọc cả file, cắt theo khoảng giờ. **Phase 28:** kiểm SQL trước khi chạy (thiếu WHERE, DROP, transaction… + câu SELECT xem trước, không chạy SQL); từ `file:dòng` trong log nhảy tới code. **Phase 29:** xuất `.xlsx` (giữ mã `007`, số dài) và `.docx` thật (heading, bảng, sơ đồ, mục lục). **Phase 30:** xem execution plan SQL Server / PostgreSQL (cờ, node tốn nhất, cây); so 2 schema và sinh script `ALTER` nháp, không chạy SQL. **Phase 31:** "Phép của tôi": tự viết hàm JavaScript, lưu lại và dùng ở ▶, Command Palette, phím tắt, Recipe; code chạy trong sandbox không có mạng. **Phase 32:** trang 📖 "Tôi muốn…" tìm theo việc cần làm (VI / EN, bỏ dấu), có mẫu thử; "Có gì mới"; Samples chia 9 nhóm.
| Bài tập chứng khoán | [`tools/securities-exam-calculator.html`](tools/securities-exam-calculator.html) (sinh từ `src/securities-exam-calculator/`) | Giải **184 dạng bài** tính toán thi chứng chỉ hành nghề chứng khoán có **lời giải từng bước** (công thức → thế số → kết quả): **khớp lệnh** định kỳ ATO/ATC và liên tục (LO, MP, MTL, MOK, MAK) với **2 quy chế giáo trình (mặc định) và KRX (HOSE/HNX từ 05/2025)**, trần/sàn/bước giá, GDKHQ, ký quỹ, bán khống, phái sinh, chứng quyền, repo; trái phiếu, định giá cổ phiếu, giá trị thời gian của tiền, lợi suất & rủi ro, quản lý quỹ, phân tích BCTC, tư vấn tài chính & BLPH, phân tích kỹ thuật, vĩ mô, luật CK, chỉ số giá. Có **bảng công thức ký hiệu riêng** (đủ 184 dạng, in PDF A4), **luyện đề trắc nghiệm A–D** (đáp án nhiễu từ lỗi thật, đổi biến thể, gồm bài sổ lệnh, lưu làm tiếp, lịch sử 30 phiên), **lịch ôn lặp lại ngắt quãng** (`🔁 Ôn hôm nay`, `?review=1`, sao lưu chung `study.calc.*` ở `study.html` và trang chủ), và nút `🧮 Giải từng bước` trong `study/` (đang ghép 8 câu `QLQ`). Offline; ADR #45 |
| Máy tính chứng khoán chuyên nghiệp | [`tools/vn-securities-calculator.html`](tools/vn-securities-calculator.html) (sinh từ `src/vn-securities-calculator/`) | Máy tính **nghiệp vụ chứng khoán Việt Nam** theo **ngày lịch thực tế** (ngày thanh toán `T+n`, **tra ngược T+1/T+2/T+3**, lịch nghỉ sàn HOSE/HNX 2025–2027 dùng chung với lớp *Lịch giao dịch* của Lịch vạn niên, quy ước đếm ngày `Act/Act ICMA` · `Act/365F` · `Act/360` · `30/360`) và **tham số thực tế của Công ty chứng khoán** (biểu phí môi giới, tỷ lệ ký quỹ, `IM` lưu `localStorage`, cô lập khỏi link chia sẻ khi bỏ tick). 4 tab (**33 phép tính** + lời giải từng bước + trích nguồn luật + **36 mẫu `?demo=`** + **38 ca đối chiếu**): **thanh chế độ pane Kết quả** (`🎯 Giải ngược`, `📈 Độ nhạy` 1–2 biến, `▦ Hàng loạt` 2.000 dòng), **đối chiếu số thực tế & gợi ý nguyên nhân kiểm lại** trong `📑 Đối chiếu CSV`, **menu `⬇ Xuất ▾`** (TSV, công thức Excel chuẩn B-01–B-05 & F-05, ca kiểm thử JSON, lịch `.ics`, in/PDF). **🧾 Trái phiếu** (TPCP/TPDN/TPRL/tín phiếu, **hồ sơ mã `BondBook`**, **giá theo kỳ hạn nắm giữ** D-Bond 2022, giá ↔ lợi suất khớp Excel `PRICE`/`YIELD` & `GG` TT 107/2020, lãi dồn tích & ex-interest, phí QĐ 1541 + thuế NĐ 253/2026, lịch dòng tiền kỳ đầu lẻ, Duration/Convexity/DV01, thả nổi, lợi suất nắm giữ) · **📈 Cổ phiếu** (phí & thuế `T+2`, giá vốn `WAC`/`FIFO`, **lãi/lỗ danh mục nhiều mã** dán một lần không lưu, điều chỉnh GDKHQ kèm **bảng điều chỉnh CW** theo QĐ 34/QĐ-SGDHCM, trần/sàn/bước giá KRX, ký quỹ call/force sell/`Rtt`, cổ tức) · **⚖ Phái sinh & CW** (`VN30F`/`VN100F`/`VGB 5Y·10Y` lãi lỗ `VM`, `Invoice Price`, `CF`/`CTD`, phòng vệ Beta, tỷ lệ sử dụng TSKQ VSDC, basis/đáo hạn qua Tết/`FSP`; CW hoà vốn/trần-sàn, thanh toán 5 phiên kèm tuỳ chọn GDKHQ, BSM + IV/Theta) · **🏦 Quỹ/ETF/Repo** (`NAV/CCQ`, bậc nắm giữ & FIFO miễn thuế ≥ 2 năm NĐ 253/2026, `iNAV` ETF, SIP, `TWR` & `MWR/XIRR`, Repo 2 chiều). Link chéo `#pako:` từ Bài tập chứng khoán, Bảng giá CK, Điện MT và FIX Parser. Offline; ADR #35, #46 |

## Dùng

1. Mở `index.html` (trang chủ): gõ việc cần làm vào ô tìm, hoặc dán / thả nội dung để mở đúng tool. Cũng mở được thẳng `tools/data-workbench.html` bằng Chrome/Edge/Firefox.
2. Chọn tab, dán nội dung, bấm **Mở file…** hoặc kéo-thả file vào trang. **Ctrl+Enter** = chạy. Nút **VI | EN** góc trên-phải đổi ngôn ngữ giao diện; **🔗 Chia sẻ link** chép link chứa dữ liệu + tuỳ chọn (sau dấu `#`, không gửi lên server).
3. Xem kết quả + danh sách thay đổi (bấm dòng để nhảy tới vị trí); **Gửi kết quả sang…** để chuyển sang tab khác.

Thử nhanh với mẫu lỗi: thêm `?demo=json`, `?demo=xml` hoặc `?demo=html` vào URL (tab Format); `?tab=convert|csv|diff|code` mở thẳng tab.

> Tự sửa lỗi là "đoán" ý định ban đầu — luôn đọc lại danh sách thay đổi trước khi dùng kết quả.

## Cấu trúc repo

```text
index.html       # trang chủ (file SINH RA từ src/home-page/ — đừng sửa tay)
study.html       # trang Ôn tập: card các bài thi trắc nghiệm (link ở cuối trang chủ)
study/           # mỗi bài thi 1 file .html tự chứa, ngân hàng đề inline — playbook: docs/study/README.md
tools/           # mỗi tool 1 file .html tự chứa (data-workbench.html là file SINH RA — đừng sửa tay)
src/home-page/        # nguồn module của trang chủ → pwsh scripts/build-single-file-tool.ps1 -Tool home-page
src/data-workbench/   # nguồn module của Data Workbench → pwsh scripts/build-data-workbench-single-file.ps1
src/fix-message-parser/  # nguồn module của FIX Parser → pwsh scripts/build-single-file-tool.ps1 -Tool fix-message-parser
src/fin-message-workbench/  # nguồn module của Điện MT (.fin) → pwsh scripts/build-single-file-tool.ps1 -Tool fin-message-workbench
src/vietnamese-lunar-calendar/  # nguồn module của Lịch vạn niên → pwsh scripts/build-single-file-tool.ps1 -Tool vietnamese-lunar-calendar
src/vn-stock-price-board/  # nguồn module của Bảng giá chứng khoán → pwsh scripts/build-single-file-tool.ps1 -Tool vn-stock-price-board
src/securities-exam-calculator/  # nguồn module của Bài tập chứng khoán → pwsh scripts/build-single-file-tool.ps1 -Tool securities-exam-calculator
src/vn-securities-calculator/    # nguồn module của Máy tính chứng khoán chuyên nghiệp → pwsh scripts/build-single-file-tool.ps1 -Tool vn-securities-calculator
src/one-editor/  # nguồn module của One Editor → pwsh scripts/build-single-file-tool.ps1 -Tool one-editor (ra 2 file HTML + 1 file JS nạp lười: one-editor-extras.js)
docs/            # tài liệu (single source of truth); docs/tools/<tool>.md = kiến thức riêng từng tool
ai-context/      # ngữ cảnh cho AI agent (đọc project-context.md đầu tiên)
AGENTS.md · CLAUDE.md · .github/copilot-instructions.md · .agents/skills/   # rule chung (AGENTS.md) + adapter từng AI tool + skills dùng chung
scripts/         # sync-claude-skills.ps1 · validate-template.ps1 · build-single-file-tool.ps1 (+ wrapper build-data-workbench-single-file.ps1) · generate-fix-dictionary-from-quickfix-xml.js
```

### Sửa trang chủ

```powershell
# sửa file trong src/home-page/, rồi:
pwsh scripts/build-single-file-tool.ps1 -Tool home-page   # ghép → index.html
node scripts/build-home-feature-catalog.js --check        # danh mục tìm kiếm còn khớp spec hai máy tính và One Editor
node --test src/home-page/tests/*.test.js
```

### Sửa Data Workbench

```powershell
# sửa file trong src/data-workbench/, rồi:
pwsh scripts/build-data-workbench-single-file.ps1          # ghép → tools/data-workbench.html
pwsh scripts/build-data-workbench-single-file.ps1 -Check   # báo STALE nếu quên build
node --test src/data-workbench/tests/pure-modules.test.js  # test parser/converter/diff
```

### Sửa FIX Parser

```powershell
# sửa file trong src/fix-message-parser/, rồi:
pwsh scripts/build-single-file-tool.ps1 -Tool fix-message-parser          # ghép → tools/fix-message-parser.html
pwsh scripts/build-single-file-tool.ps1 -Tool fix-message-parser -Check   # báo STALE nếu quên build
pwsh scripts/build-single-file-tool.ps1 [-Check]                          # bỏ -Tool = mọi tool (sửa module chung ở src/data-workbench/ thì chạy lệnh này)
node --test src/fix-message-parser/tests/*.test.js                        # codec, validator, mẫu Server Sàn, chuỗi lệnh, i18n
```

### Sửa Điện MT (.fin)

```powershell
# sửa file trong src/fin-message-workbench/ (catalog loại điện: js/catalog/*-data.js), rồi:
pwsh scripts/build-single-file-tool.ps1 -Tool fin-message-workbench          # ghép → tools/fin-message-workbench.html
pwsh scripts/build-single-file-tool.ps1 -Tool fin-message-workbench -Check   # báo STALE nếu quên build
node --test src/fin-message-workbench/tests/*.test.js                        # parser, catalog, nhận dạng/kiểm lỗi, tạo điện, link, i18n
node scripts/fin-corpus-smoke-check.js <thư mục .fin>…                       # kiểm kho điện thật: chỉ đọc, chỉ in thống kê
```

### Sửa Lịch vạn niên

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool vietnamese-lunar-calendar   # ghép src/vietnamese-lunar-calendar/ → tools/vietnamese-lunar-calendar.html
node --test src/vietnamese-lunar-calendar/tests/*.test.js                 # đổi lịch 1800–2199, đối chiếu lichngaytot, parser ngày, ngày lễ, thời tiết, i18n
```

### Sửa Bảng giá Crypto

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool crypto-market-board   # ghép src/crypto-market-board/ → tools/crypto-market-board.html
node --test src/crypto-market-board/tests/*.test.js
```

### Sửa Bảng giá chứng khoán

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool vn-stock-price-board   # ghép src/vn-stock-price-board/ → tools/vn-stock-price-board.html
node --test src/vn-stock-price-board/tests/*.test.js            # chuẩn hoá quote VPS, màu giá, phiên, danh mục, sort, chart, i18n
```

### Sửa Bài tập chứng khoán

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool securities-exam-calculator   # ghép src/securities-exam-calculator/ → tools/securities-exam-calculator.html
node --test src/securities-exam-calculator/tests/calculator-specs-match-textbook-answers.test.js src/securities-exam-calculator/tests/order-matching-and-price-rules.test.js src/securities-exam-calculator/tests/i18n-dictionary-coverage.test.js
```

### Sửa Máy tính chứng khoán chuyên nghiệp

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool vn-securities-calculator      # ghép src/vn-securities-calculator/ → tools/vn-securities-calculator.html
pwsh scripts/build-single-file-tool.ps1 -Check                              # kiểm mọi tool (bắt buộc khi sửa module dùng chung ở lunar / exam calc)
node --test src/vn-securities-calculator/tests/*.test.js                    # day count, lịch coupon, 38 ca đối chiếu Excel/VN, 4 tab UI, share, i18n
```

### Sửa One Editor

```powershell
pwsh scripts/build-single-file-tool.ps1 -Tool one-editor          # ghép src/one-editor/ → tools/one-editor.html + one-editor-preview-sandbox.html + 4 bundle JS nạp lười (*.template.js)
pwsh scripts/build-single-file-tool.ps1 -Tool one-editor -Check   # báo STALE mọi file sinh ra
node --test src/one-editor/tests/pure-modules.test.js src/one-editor/tests/notepadpp-text-tools.test.js src/one-editor/tests/format-convert-compare.test.js src/one-editor/tests/live-preview-pure-modules.test.js src/one-editor/tests/markdown-table-preview.test.js src/one-editor/tests/i18n-dictionary-coverage.test.js src/one-editor/tests/find-in-files-export.test.js src/one-editor/tests/translate-pure-modules.test.js src/one-editor/tests/devtools-pure-modules.test.js src/one-editor/tests/data-tools-pure-modules.test.js src/one-editor/tests/log-fix-pure-modules.test.js src/one-editor/tests/editor-extras-pure-modules.test.js src/one-editor/tests/power-tools-pure-modules.test.js src/one-editor/tests/transform-recipe-pure-modules.test.js src/one-editor/tests/regex-run-code-pure-modules.test.js src/one-editor/tests/code-image-pure-modules.test.js src/one-editor/tests/code-syntax-check.test.js
```

Skills dùng chung ở `.agents/skills/` và bản sinh `.claude/skills/` đều được commit; sửa skill xong chạy `pwsh scripts/sync-claude-skills.ps1`.

## Thêm tool mới

1. Tạo `tools/<ten-viec-kebab-case>.html`, tự chứa (CSS/JS inline, không CDN, không gọi mạng); chép dòng tác giả `<div class="author">` (+ CSS `.author`) từ tool có sẵn, đặt ngay sau `</footer>`.
2. **Song ngữ English + Tiếng Việt (bắt buộc):** nút `VI | EN` góc trên-phải, module `I18n` + từ điển English — làm theo
   checklist song ngữ ở [`docs/architecture/README.md`](docs/architecture/README.md) mục 3.
3. **Dữ liệu mẫu để test nhanh (bắt buộc):** dropdown `Samples` (chọn là nạp + chạy, chỉ hiện khi chạy local) + URL `?demo=<key>`; có mẫu hợp lệ
   và mẫu lỗi/ca khó, dữ liệu giả, nội dung bằng English — checklist "Dữ liệu mẫu" cùng mục 3 ở trên.
4. **Link chia sẻ (bắt buộc):** nút `🔗 Chia sẻ link` tạo link `#pako:` mang dữ liệu + tuỳ chọn, mở link là nạp + chạy; đọc thêm `?data=` —
   checklist "Link chia sẻ" cùng mục 3 ở trên (ADR #9).
5. **Hai tầng màu (bắt buộc):** header teal `#164e63` cho việc cấp ứng dụng + tab, toolbar nền tint cho việc trên dữ liệu + nút chính —
   mục "Hai tầng màu" cùng mục 3 ở trên (ADR #10).
6. Thêm 1 card vào `index.html` (kèm bản English của tên + mô tả trong `I18n.add` của `index.html`) và 1 dòng vào bảng **Tools** ở trên.
7. Viết `docs/tools/<ten-viec-kebab-case>.md` (ghi các key `?demo=` và contract link chia sẻ) theo khung trong [`docs/tools/README.md`](docs/tools/README.md).

Quy ước chi tiết: [`docs/decisions/README.md`](docs/decisions/README.md).
