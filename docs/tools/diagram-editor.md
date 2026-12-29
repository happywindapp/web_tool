# Tool: Soạn & xem trước sơ đồ (Diagram Editor)

> File: [`tools/diagram-editor.html`](../../tools/diagram-editor.html) — **file sinh ra** từ `src/diagram-editor/`, build
> `pwsh scripts/build-single-file-tool.ps1 -Tool diagram-editor`. Renderer ở [`tools/vendor/`](../../tools/vendor/).
> Quyết định: ADR #11.
> Luật chung mọi tool: `docs/architecture/`, `docs/security/`, `docs/decisions/`.

## 1. Người dùng & mục đích

Dev/BA/kỹ sư kiến trúc cần vẽ flowchart, UML, ERD, kiến trúc C4, đồ thị DOT… bằng mã để dán vào README/Confluence/slide,
**không muốn dán nội dung nội bộ lên web công cộng**. Một tool, 7 tab, mỗi tab một ngôn ngữ sơ đồ.

| Tab | Renderer | Mạng | Dùng khi |
|-----|----------|------|----------|
| Mermaid | Mermaid 12.2.0 (MIT) | Offline | Sơ đồ trong README, GitHub render sẵn |
| PlantUML | `@plantuml/core` 1.2026.9 (MIT, TeaVM) + Viz.js 3.24 | Offline | UML đầy đủ, C4 qua `!include <C4/...>`, JSON/WBS/Salt |
| draw.io | iframe `embed.diagrams.net` | **Cần mạng** | Kéo thả tự do, trình bày cho người không chuyên |
| DBML | `@dbml/parse` 11.0.0 (Apache-2.0) + Graphviz | Offline | ERD, schema database, xuất/nhập SQL DDL & Mermaid ER |
| D2 | `@terrastruct/d2` 0.1.33 (MPL-2.0, WASM) | Offline | Sơ đồ kiến trúc lớn, bố cục đẹp |
| Structurizr | Parser tập con tự viết + Graphviz | Offline | C4: 1 model sinh nhiều view, drill-down, xuất gói ZIP |
| Graphviz | Viz.js 3.24 (dùng chung với PlantUML/DBML) | Offline | Đồ thị DOT (`dot / neato / fdp / circo / twopi`) |

## 2. Contract (đổi là breaking)

| Giao diện | Hợp đồng |
|-----------|----------|
| URL `?tab=<id>` | `mermaid plantuml drawio dbml d2 structurizr graphviz`. Không có thì mở tab lần trước; có `demo`/`data` mà thiếu `tab` thì là Mermaid (giữ link cũ) |
| URL `?demo=<key>` | Mermaid: `flowchart sequence class state er gantt pie journey git mindmap timeline quadrant xychart sankey block architecture kanban requirement c4 packet radar treemap ai-broken` · PlantUML: `sequence class usecase activity state component c4 mindmap gantt theme json wbs salt broken` · draw.io: `flow architecture broken` · DBML: `shop groups schema-diff schema-issues broken` · D2: `architecture sequence table class grid broken` · Structurizr: `banking auto broken` · Graphviz: `flow state cluster network broken`. Mẫu C4 ở mục 3: Mermaid, PlantUML, draw.io, D2 thêm `c4-<hệ thống>-<cấp>` (`bank securities shop crypto game logistics` × `context container component code`) · DBML thêm `c4-<hệ thống>-code` · Structurizr thêm `c4-<hệ thống>`. Mẫu DDD ở mục 3: Mermaid, PlantUML, draw.io, D2 thêm `ddd-<hệ thống>-<sơ đồ>` (`subdomains context-map aggregates event-flow hexagonal`) · DBML thêm `ddd-<hệ thống>-aggregates` · Structurizr thêm `ddd-<hệ thống>` |
| URL hash `#pako:` / `#enc:` | `#pako:<b64url>`: `base64url(zlib(JSON))`. Mermaid: `{code, mermaid, autoSync, updateDiagram}`, **cùng định dạng mermaid.live** (tool Điện MT `.fin` dùng đúng hợp đồng này từ chế độ Đối soát qua nút `🗺 Sơ đồ luồng` để mở `sequenceDiagram` ở tab mới). Tab khác: `{tab, code, config}`. Payload không có `tab` hợp lệ ⇒ Mermaid. `#enc:<b64url>`: link mã hoá AES-GCM 256 + PBKDF2-SHA-256 600.000 vòng (ADR #9), hỏi mật khẩu khi mở. Nhận thêm `#base64:`. Mở xong xoá hash khỏi URL |
| URL `?data=<mã>` | Mã thô (URL-encode) → nạp + vẽ ở tab của `?tab=`; giá trị `pako:`/`base64:`/`enc:` giải như hash. Đi qua query ⇒ có gửi lên server, chỉ cho sơ đồ ngắn, không nhạy cảm. Ưu tiên hash khi có cả hai |
| Input | Gõ/dán (dán link `#pako:`/`#enc:` vào ô trống tự giải mã; dán câu trả lời AI có khối mã ` ``` ` hoặc mã trần hợp lệ tự tách/chuyển tab, nhiều khối thì mở hộp chọn bỏ qua ngôn ngữ thường; ô đang có nội dung thì dán thường + hiện gợi ý `Mở ở tab X` nếu khác tab) · `<input type=file>` · kéo-thả (UTF-8); file `.md` có nhiều khối mã sơ đồ ⇒ mở hộp thoại chọn khối; file `.svg`/`.png` do tool xuất (nhúng `DiagramMeta`) ⇒ tự khôi phục đúng tab + mã + cấu hình |
| Output | `<ten>.mmd/.puml/.drawio/.dbml/.d2/.dsl/.dot` · `<ten>.svg` · `<ten>@<N>x.png` (tuỳ chọn nền trong suốt) · `<ten>.drawio` (DBML, Structurizr nhiều trang, Graphviz — kéo ô/bảng được offline, qua menu `⬇ Xuất ▾`; kèm nút `Mở ở tab draw.io` vẫn qua cổng đồng ý) · **PDF vector** (qua hộp In trình duyệt, 0 KB thư viện) · **`<ten>.html` tương tác** (offline, CSP `sha256-…`, mặc định không kèm mã nguồn); ô **Kèm mã** (mặc định bật, nhớ theo trình duyệt) quyết định SVG/PNG có nhúng mã nguồn hay không · `<ten>-views.zip` (Structurizr) · `<ten>-<dialect>.sql` (DBML); chép PNG / SVG / khối Markdown |
| localStorage | Mermaid + cài đặt chung giữ tiền tố cũ `mermaid-editor:` (`draft`, `history`, `saved`, `auto`, `theme`, `tab`, `wrap`) để không mất bài. Tab khác: `diagram-editor:<id>:draft/history/saved`. `web_tool.lang` dùng chung mọi tool. Sao lưu/khôi phục toàn bộ `saved` qua JSON trong hộp thoại Lịch sử |
| Mạng | CSP `default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; frame-src https://embed.diagrams.net`. Chỉ iframe draw.io ra được ngoài |
| Phím tắt | `Ctrl+Enter` vẽ · `Ctrl+S` tải mã nguồn · `Tab`/`Shift+Tab` thụt/bỏ thụt lề nhiều dòng · `Enter` tự thụt lề · `Ctrl+/` bật/tắt comment · `Ctrl+F`/`Ctrl+H` tìm & thay thế · `Ctrl+Shift+F` tìm node trên Preview · Preview focus: `+`/`-`/`0` (fit)/`1` (100%) |

## 3. Luật xử lý

- **Engine** (`js/engines/engine-registry.js`): mỗi tab là 1 object `{id, ext, fence, controls, samples, ready(), render(code, cfg, seq)}`. `render` trả `{svg, type, bg, warnings?, pick?}`, lỗi ném `DiagramError {line, syntax, what}`. Thêm tab = thêm 1 engine + mẫu + nút `data-engine`.
- **Nạp thư viện**: `VendorScripts.load` chèn script khi mở tab đầu tiên, nạp hỏng thì khoá editor của tab đó và báo tên file. Mọi bundle là classic script vì `file://` chặn ES module và module worker.
- **Trạng thái**: `#src` + `#cfg` luôn giữ nội dung tab đang mở. Chuyển tab lưu nháp tab cũ rồi nạp nháp tab mới. Nháp đi qua `DraftStore`: trước khi ghi, so với bản mình đọc/ghi lần cuối; tab trình duyệt khác đã ghi bản khác ⇒ bản đó vào Lịch sử rồi mới ghi (mỗi tab chỉ giữ 1 bản cất gần nhất), không đổi gì thì không ghi. Trình duyệt hết chỗ ⇒ không ghi đè bản nào, bài đang làm giữ trong bộ nhớ trang và báo người dùng tải file về. `config` luôn là chuỗi JSON; dropdown ở toolbar ghi vào đó, riêng Mermaid mới hiện tab "Cấu hình".
- **Bảo mật**: mọi SVG đi qua `SvgSanitizer` (parse trơ, bỏ `script`/`iframe`/`object`…, bỏ `on*`, bỏ URL không phải `#` hoặc `data:image/…`) trước khi vào DOM. Mermaid vẫn ép `securityLevel: "strict"`. DOT sinh từ DBML/Structurizr dùng id tự sinh, escape mọi nhãn, màu qua whitelist.
- **Vẽ**: tự vẽ sau 500 ms ngừng gõ. Kết quả cũ hơn lượt vẽ mới nhất bị bỏ (`renderSeq`). D2 xếp hàng vì worker chỉ giữ 1 promise.
- **Lỗi**: giữ bản vẽ hợp lệ gần nhất (mờ), báo dòng, bấm khung lỗi nhảy tới dòng.
  - Mermaid: map dòng parser về dòng editor (`editorLine`). Khi vẽ lỗi, `MermaidFix.run` chạy ngầm 17 luật sửa phổ biến; **chỉ khi `mermaid.parse` chấp nhận bản đã sửa** mới hiện nút `🔧 Sửa n chỗ` + danh sách dòng/lý do (áp dụng qua `execCommand("insertText")` để `Ctrl+Z` hoàn tác). Không sửa được thì hiện nút `Chép câu hỏi cho AI` (kèm lưu ý có chứa mã nguồn sơ đồ). Thanh nút đặt trên khung lỗi để thấy ngay trên mobile.
  - PlantUML: không gọi `onError` mà trả SVG chữ xanh `#33FF02`, nên đọc lại từ text (`errorOf`).
  - D2: lỗi là mảng JSON `index:<dòng>:<cột>: msg`.
  - DBML: vị trí từ `nodeOrToken.startPos` tính từ 0.
- **Nền**: mỗi engine trả `bg`, chốt theo lần vẽ thành công gần nhất cho preview, SVG, PNG. Khung xem trước luôn sáng, kể cả khi UI tối.
- **PNG**: SVG → `data:` URL (không dùng `blob:`) → canvas, để nhãn `foreignObject` không làm taint canvas.
- **SVG xuất ra không còn `foreignObject`** (`core/svg-html-labels-to-text.js`): nhãn HTML của Mermaid được đổi thành `<text>` theo đúng toạ độ trình duyệt đã dàn, giữ đậm/nghiêng/màu/nền, nên Inkscape và librsvg hiện đủ chữ. Nhãn chứa ảnh, SVG hoặc công thức thì giữ nguyên `foreignObject`.
- **Sửa nhãn trên hình** (`ui/drawing-label-edit-and-selection-sync.js`): nút **✎ Đang sửa** (mặc định bật) ⇒ bấm 1 lần vào chữ trên hình mở ô sửa; tắt thì nhấp đúp vẫn sửa được. Lưu ⇒ `TwoWayEdit.replaceDiagramLabel` (Mermaid · PlantUML · DBML · D2 · Structurizr; nhãn trùng chữ sửa đúng lần xuất hiện thứ k), ghi bằng `execCommand("insertText")` nên Ctrl+Z ở ô Mã hoàn tác được. draw.io (iframe ngoài) không áp dụng. Không tìm thấy nhãn trong mã ⇒ báo, không đoán.
- **Đồng bộ vùng chọn**: bấm chữ trên hình ⇒ tô nền đoạn đó trong ô Mã (`TextSelSync`, CSS Custom Highlight); bôi đen trong ô Mã ⇒ viền nhãn tương ứng trên hình. Kéo (pan) không tính là bấm.
- **Điều hướng Preview** (`ui/preview-navigator.js` + `ui/node-isolation.js`): tìm node/bảng (`🔍` / `Ctrl+Shift+F`, tự pan+zoom tới kết quả), **Focus Mode** (`◎ Cô lập` hoặc `Alt+Click` cô lập 1 node và láng giềng 1-hop; Graphviz đọc cạnh từ DOT, Mermaid dò theo hình học: hai đầu đường nối chạm node nào, vì id cạnh khác nhau theo loại sơ đồ; trên tab DBML hiện thêm thanh `Vẽ lại quanh bảng này · 1 | 2 | 3 bước`), **Minimap** góc dưới-phải kéo được, **Ẩn ô Mã** (`◧`), và **Structurizr Drill-down** (nhấp đúp / `Ctrl+Click` vào System/Container để mở view con + nút `← View trước`).
- **Lịch sử & Sao lưu**: tự lưu khi vẽ thành công, tối đa 1 bản/phút, bỏ bản trùng, riêng từng tab; xem **Diff theo dòng** (`SeqDiff`) so với bản đang mở; xuất/nhập JSON toàn bộ sơ đồ đã lưu giữa các máy.
- **SQL ⇄ DBML & Mermaid ER** (`core/dbml-sql-converter.js`): chuyển AST của `@dbml/parse` sang SQL DDL (`PostgreSQL`, `MySQL`, `SQL Server`) hoặc Mermaid `erDiagram`. Quan hệ `<>` sinh bảng trung gian (junction table) có PK ghép; `Note` thành `COMMENT ON` / `COMMENT` / `sp_addextendedproperty`. Chiều ngược lại dùng bộ đọc chung với One Editor (`SqlDdlScript.parse` → `SqlDdlToDbml.write`), đọc được file `pg_dump`, script SSMS, `mysqldump`; áp dụng cả `ALTER … ADD / TYPE / RENAME / DROP COLUMN`, `DROP TABLE`, bỏ phần `Down` của file goose / sql-migrate; phần không chuyển được (CHECK, VIEW, TRIGGER, partial index…) liệt kê ở dòng “⚠ Không chuyển được”.
- **Từ database (metadata, không kết nối DB)** (`core/db-metadata-queries.js`, `core/db-metadata-to-schema-pure.js`, `core/fk-name-guess-pure.js`, `ui/db-import-dialog.js`): tab **Từ database** trong hộp `⇄ SQL / Mermaid` sinh câu `SELECT` chỉ đọc cùng 13 cột cố định (`total, kind, schema_name, table_name, ordinal, item_name, type_text, nullable, default_text, ref_schema, ref_table, ref_item, extra`) cho 3 dialect (phiên bản tối thiểu đã đối chiếu tài liệu chính thức): **PostgreSQL ≥ 10** (`pg_class.relkind IN ('r','p')`, `pg_attribute.attidentity`, `pg_constraint`, `pg_attrdef`, `pg_index`, `pg_enum`, `pg_description`, `COUNT(*) OVER ()`), **SQL Server ≥ 2012** (`sys.tables`, `sys.columns`, `sys.types`, `sys.default_constraints`, `sys.indexes`, `sys.index_columns`, `sys.foreign_keys`, `sys.foreign_key_columns`, `sys.extended_properties`), **MySQL ≥ 8.0** (`information_schema.TABLES`, `COLUMNS`, `TABLE_CONSTRAINTS`, `KEY_COLUMN_USAGE`, `REFERENTIAL_CONSTRAINTS`, `STATISTICS`, cần 8.0+ cho `COUNT(*) OVER ()`). Bộ đọc nhận TSV, CSV, bảng Markdown, mảng JSON (có hoặc không có tiêu đề), báo thiếu dòng khi `rows < total`, trả đúng cấu trúc `SqlDdlScript.parse` để dùng tiếp `SqlDdlToDbml.write`. Gợi ý FK theo tên cột (`<bảng>_id` / `<Bảng>Id`, cùng kiểu PK 1 cột, duy nhất 1 ứng viên) mặc định tắt và gắn ghi chú `// đoán theo tên cột` (EN: `// guessed from column name`). **Lưu ý:** các câu `SELECT` chưa được chạy trực tiếp trên DB thật trong phiên AI.
- **So 2 phiên bản schema trên ERD** (`core/dbml-ast-to-schema-pure.js`, `core/alter-script-wrap-pure.js`, `ui/schema-compare-view.js`, dùng chung `SchemaNorm`, `SchemaRead`, `SchemaDiff`, `SchemaAlter` từ `src/one-editor/js/core/`): nút `⚖ So schema` ở tab DBML chọn bản cũ (dán / file / lịch sử / bản lưu, DBML hoặc SQL DDL) so với `#src`. Kết quả vẽ hợp 2 bản với ký hiệu + màu (`+` xanh lá, `−` đỏ, `~` vàng kèm `cũ → mới`) và chú thích nhúng thẳng trong SVG; dải trên cùng có đếm bảng, ô `Chỉ hiện chỗ khác`, danh sách bấm được, tab `Script ALTER` (chọn `PostgreSQL` / `SQL Server` / `MySQL`, `⇄ Đảo chiều`, chép / tải `.sql`, không có nút chạy và không ghi chữ "an toàn") và nút `Thoát`. `SchemaAlter.write(diff, dialect)` giữ nguyên chữ ký `{ body, held, ran, risky, renames }` và được bổ sung nhánh `mysql`; lệnh xoá nằm trong comment (`held`), PostgreSQL/SQL Server bọc transaction kết thúc bằng `ROLLBACK` (`-- COMMIT`), MySQL **không** bọc transaction vì DDL tự commit. Không ghi đè `#src`, nháp hay link chia sẻ. Bản cũ lỗi cú pháp ⇒ báo dòng, không vẽ kết quả thiếu. Khác biệt còn lại trên vòng `DBML → SQL → DBML` với mẫu `shop`: khoá chính ghép (`order_lines`: `NOT NULL` ở `order_id, product_id`), MySQL đổi enum inline thành `orders_status`, SQL Server đổi enum thành `nvarchar(64) CHECK` và `timestamp` thành `datetime2`.
- **Kiểm tra schema & từ điển dữ liệu** (`core/schema-lint-pure.js`, `core/data-dictionary-pure.js`, `ui/schema-check-panel.js`, dùng chung `xlsx-write-pure.js` từ `src/one-editor/js/core/`): sau khi vẽ tab DBML, nút `Kiểm tra (n)` hiện số Lỗi + Cảnh báo (không chen vào `#err`). 10 luật chỉ báo, không tự sửa: 3 lỗi (`fk-type-mismatch`, `fk-target-not-key`, `duplicate-name`), 3 cảnh báo (`no-pk`, `fk-missing-index`, `money-float`), 4 gợi ý (`orphan-table`, `unused-enum`, `fk-guess` dùng `FkGuess`, `mixed-naming`). Mặc định mở Lỗi + Cảnh báo, thu gọn Gợi ý và danh sách bật/tắt luật (lưu ở `mermaid-editor:lintDisabled`). Bấm mục báo lỗi nhảy tới dòng bảng/cột trong `#src`. Từ điển dữ liệu xuất **Markdown** (escape `\`, `|`, xuống dòng → `<br>`) hoặc **Excel `.xlsx`** 5 sheet (`Từ điển cột`, `Danh sách bảng`, `Enum`, `Quan hệ`, `Thông tin`) với `typed: true` để chuỗi bắt đầu bằng `=`, `+`, `-`, `@` luôn là chữ, không thành công thức; chọn được **Toàn bộ schema** hoặc **Phần đang lọc** khi đang lọc `TableGroup`/`near:` (ghi rõ phạm vi). Mẫu thử: `?tab=dbml&demo=schema-issues`. **Chưa kiểm:** mở file `.xlsx` bằng Microsoft Excel thật.
- **Ảnh nhúng mã nguồn** (`core/diagram-image-meta.js`): xuất SVG chèn `<metadata data-diagram-src="…">`, xuất PNG chèn chunk `tEXt` chuẩn; kéo-thả/mở lại file ảnh sẽ tự mở đúng tab và mã nguồn.
- **Menu Xuất & `.drawio` offline** (`ui/export-menu.js`, `core/graphviz-json-to-drawio-pure.js`): thanh Xem trước giữ `Tải PNG` cạnh nút `⬇ Xuất ▾`; toàn bộ tuỳ chọn (`Cỡ PNG`, `Trong suốt`, `Kèm mã`) và các nút (`Tải PNG`, `Tải SVG`, `Chép SVG`, `Chép ảnh`, `📦 Tải tất cả view`, `Tải .drawio`, `Mở ở tab draw.io`) gom vào popover desktop / bottom sheet điện thoại (bàn phím mũi tên, `Esc`, giữ nguyên id nút cũ). Xuất `.drawio` dùng `Graphviz.json(dot, engine)` (`renderJSON`) và **chỉ hiện ở DBML, Structurizr, Graphviz** (tab khác ẩn): DBML mỗi bảng là `swimlane` theo dòng cột + đầu cạnh crow's foot (`ERone`/`ERmany`/`ERzeroToOne`), `TableGroup` là khung chứa, `enum` là ô riêng, giãn tỉ lệ chiều dọc nếu cần cho bảng 30+ cột; Structurizr mỗi view là 1 trang `<diagram>` dùng style/tag từ model; Graphviz ánh xạ hình cơ bản (hình lạ đổi chữ nhật + cảnh báo). Mọi chuỗi người dùng escape 2 lớp (HTML rồi XML). `Mở ở tab draw.io` nạp XML vào `#src` nhưng không tự kết nối `embed.diagrams.net` (vẫn qua cổng đồng ý). **Chưa kiểm:** mở 3 file `.drawio` mẫu bằng draw.io Desktop thật.
- **Xuất PDF & HTML tương tác** (`core/diagram-print-page.js`, `core/interactive-html-viewer.js`, `core/interactive-html-export.js`, `ui/pdf-html-export-dialog.js`): nằm trong menu `⬇ Xuất ▾` (thanh Xem trước giữ 1 hàng ở 1440 px). **PDF** dùng iframe ẩn không script (`srcdoc`), làm sạch qua `SvgSanitizer` + `SvgPlainText`, gỡ `<metadata>`/comment/`filter: drop-shadow` (ER của Mermaid và ERD 39 bảng giữ 0 ảnh raster), `@page` tuỳ biến theo cỡ sơ đồ (làm tròn lên + `overflow: hidden` tránh trang trắng thừa, giới hạn 200 inch tự thu nhỏ kèm báo tỉ lệ) hoặc A4/A3 dọc/ngang; Structurizr mỗi view 1 trang có tiêu đề; chặn `print()` thì báo mở bằng Chrome/Edge. **HTML tương tác** tự chứa 1 file, không gọi mạng, CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-…'` (SHA-256 thuần JS chạy cả trên `file://` không có `crypto.subtle`); hỗ trợ kéo/phóng to/pinch/vừa khung, tìm kiếm, cô lập, tooltip, chuyển view + Structurizr khoan sâu (`drillMap` từ `renderAllViews`), song ngữ theo ngôn ngữ lúc xuất, mobile 390 px. Mặc định **không** kèm mã nguồn (ô riêng, bỏ chọn sẵn). Chuỗi thẻ script ghép lúc chạy để qua bộ kiểm build. **Chưa kiểm:** Firefox / Safari có nhận `@page { size: W H }` tuỳ ý hay không.
- **D2 timeout**: giới hạn 15 giây mỗi lượt compile/render; quá hạn thì tự `terminate()` và khởi tạo lại worker để tránh kẹt hàng đợi.
- **D2 nhiều board**: chỉ vẽ board gốc, cảnh báo tên các board trong `layers` / `scenarios` / `steps`; icon từ URL cũng có cảnh báo vì CSP chặn.

### Mẫu C4 (3 hệ thống microservice)

- 6 hệ thống: Ngân hàng, Chứng khoán, Mua sắm online, Sàn tiền ảo, Game online, Logistics, mỗi hệ thống 4 cấp: L1 Context · L2 Container · L3 Component · L4 Code. Dropdown `Samples` gom theo `optgroup`: mẫu là `[nhãn, mã, nhóm]`, phần tử thứ 3 không bắt buộc.
- **Một nguồn dữ liệu:** `samples/c4/c4-model-*.js` là model trung lập, `C4Views` dựng view từng cấp, `c4-to-*.js` sinh mã từng ngôn ngữ, `c4-sample-registry.js` gộp vào mẫu của tab. Sửa nội dung thì sửa model. Thêm hệ thống = thêm 1 model + khai báo ở registry.
- L4 dùng class diagram (Mermaid, PlantUML, D2, draw.io).
- **Structurizr:** 1 workspace, 4 view, chọn ở dropdown view. Structurizr không có cấp Code nên class là `component` trong một container phụ, chỉ hiện ở view `L4-code`.
- **DBML:** chỉ vẽ được ERD nên chỉ có L4, viết tay trong `dbml-c4-erd-samples.js`, không sinh từ model.
- **draw.io:** XML không tự bố trí khi nạp nên `C4ToDrawio` tự xếp tầng: tầng theo độ sâu BFS, mỗi ô đặt gần các ô liên quan, cạnh giữa hai ô không kề nhau cùng hàng võng xuống dưới hàng. Đã đo: longest-path làm số lượt cạnh xuyên ô tăng từ 40 lên 56 trên 54 mẫu nên không dùng. Cạnh dài qua nhiều tầng vẫn có thể đi qua ô khác, kéo tay trong editor nếu cần.
- **Mermaid:** C4 ngắt hàng theo `screen.availWidth`, cạnh không tránh vật cản; sơ đồ L2 sẽ có đường cắt ngang ô. Test headless phải giả lập màn hình đủ rộng, nếu không chỉ ra 2 cột.

### Mẫu DDD (3 hệ thống microservice)

- Cùng 6 hệ thống với mẫu C4, mỗi hệ thống 5 sơ đồ: Subdomain map · Context map · Aggregates · Event storming · Hexagonal. Strategic design là 2 sơ đồ đầu, tactical design là 3 sơ đồ sau. DDD không có bộ sơ đồ chuẩn cố định, 5 loại này do repo chốt.
- `samples/ddd/ddd-model-*.js` là model trung lập, `DddViews` dựng 2 dạng view: box graph (nhóm + ô + cạnh) và nhóm class của aggregate. `ddd-to-*.js` sinh mã từng ngôn ngữ, `ddd-sample-registry.js` gộp vào mẫu của tab. Bố cục draw.io dùng lại `C4ToDrawio.parts`.
- Context map vẽ mũi tên từ upstream sang downstream, pattern (OHS, ACL, Conformist, Customer/Supplier, Published Language) nằm trong nhãn cạnh. Partnership và Shared Kernel đối xứng nên vẽ không mũi tên (`DddViews.isSymmetric`); Structurizr bắt buộc có hướng, chỉ phân biệt qua nhãn.
- Aggregate tham chiếu aggregate khác chỉ qua id; test `an aggregate references another aggregate root only` giữ luật này. Event trong event flow do aggregate root sinh ra phải có trên sơ đồ Aggregates.
- Hexagonal: mọi phụ thuộc hướng vào domain. Mermaid không có mũi tên một chiều ngược nên cạnh `implements` là nét đứt không đầu mũi tên, để adapter nằm dưới port.
- **Structurizr:** chỉ có khái niệm C4, nên mỗi sơ đồ là 1 `softwareSystem` phụ, các ô là `container`, nhãn hiện `[Container: …]`. Nội dung vẫn đúng DDD nhưng từ khoá là C4. Tên container trùng trong event flow được đánh số vì Structurizr không cho trùng.
- **DBML:** chỉ có Aggregates, viết tay trong `dbml-ddd-erd-samples.js`: mỗi aggregate 1 `TableGroup`, không có FK giữa hai aggregate.
- Tên trùng từ khoá ngôn ngữ làm hỏng sinh mã: D2 không nhận `fill` làm tên class kể cả viết hoa; PlantUML không nhận mã hex sau `text:` nên dùng tên màu.

### draw.io

- Tab mở ra là cổng đồng ý, **chưa có request nào**. Bấm "Kết nối draw.io" mới tạo iframe, mỗi lần mở trang phải bấm lại. Mở link chia sẻ hay chọn mẫu không tự kết nối.
- Giao thức `postMessage` JSON (`proto=json`): `init` → gửi `load` kèm `autosave: 1`; nhận `autosave`/`save` ghi XML vào `#src` + nháp; `export` để tải SVG/PNG. Chỉ nhận message từ đúng `contentWindow` + origin `https://embed.diagrams.net`.
- `#src` giữ XML nên lịch sử, bản lưu, link chia sẻ dùng chung logic. Không nạp lại XML trùng để giữ undo của editor. XML hỏng bị chặn tại máy, không gửi vào iframe.
- Sau 30 giây không có `init` thì huỷ iframe, báo lỗi, sơ đồ vẫn còn.
- iframe có `sandbox` (`allow-scripts allow-same-origin allow-forms allow-popups allow-downloads allow-modals`), không cho điều hướng trang cha.

### DBML → ERD

`Compiler.interpretFile` ra schema JSON, `DbmlToDot` dựng bảng HTML-like label với port từng cột, cạnh đi từ phía `*` (FK) sang cột được tham chiếu, xuất `Note` của bảng/cột vào `tooltip`. `TableGroup` thành cluster, enum thành node riêng + cạnh nét đứt (ẩn/hiện được). Dropdown: hướng bố trí, chỉ hiện cột khoá, ẩn/hiện Enum, và **lọc theo `TableGroup` hoặc quanh 1 bảng** (`Chỉ nhóm`, `Nhóm + bảng FK liên kết`, hoặc `near:<n>:<schema.bảng>` duyệt BFS không phân biệt chiều; bảng ở biên hiện `+n` số liên kết bị ẩn; schema không có `TableGroup` vẫn hiện dropdown khi đang lọc; mất bảng thì cảnh báo và về toàn bộ sơ đồ). Bộ lọc lưu ở `cfg.group` (đi theo link chia sẻ/lịch sử/PNG/SVG); nút `⇄ SQL / Mermaid` luôn chuyển **toàn bộ** schema.

### Mẫu Database đầy đủ (DBML, 6 hệ thống)

- Nhóm `Database đầy đủ`: `?tab=dbml&demo=db-<system>` với `banking`, `securities`, `shopping`, `crypto`, `game`, `logistics`. Mỗi hệ thống 1 database hơn 30 bảng, viết tay trong `samples/dbml/dbml-schema-*.js`, mỗi miền nghiệp vụ 1 `TableGroup` cùng màu `headercolor`.
- Dropdown xếp theo thứ tự đăng ký vào `DBML_SAMPLES`: nhóm này phải nằm trên C4/DDD, nên ERD C4/DDD để ở `dbml-c4-erd-samples.js`, `dbml-ddd-erd-samples.js` và được `@include` sau `samples/dbml/`, test giữ luật này.
- Khác mẫu C4/DDD: chỉ có ở tab DBML, không sinh từ model. Các file này dài hơn 200 dòng vì là dữ liệu mẫu, không có logic.
- `dbml-full-schema-samples.test.js` compile bằng `@dbml/parse` thật, kiểm mọi bảng thuộc đúng 1 nhóm và dùng chung `SchemaLint` để kiểm không có lỗi/cảnh báo kiểu, FK, PK, tiền dùng float, không có enum thừa, không có bảng mồ côi (trừ `audit_logs`, `outbox_events`; tạm tắt `fk-missing-index`, `fk-guess`, `mixed-naming`).
- Sơ đồ rất lớn nên `Fit` chỉ còn khoảng 10%, phải zoom/pan hoặc xuất SVG. Cỡ sơ đồ `db-crypto`: `LR` khoảng 1600×6000 · `TB` 7000×1600 · `TB` + chỉ cột khoá 6800×1050. "Chỉ cột khoá" gần như không giảm kích thước ở `LR`.

### Structurizr DSL (tập con)

- **Có**: `workspace` · `model` · `person` · `softwareSystem` · `container` · `component` · `group` · quan hệ `->` kể cả ngầm định và `this` · `tags`, `description`, `technology` · định danh phẳng lẫn `!identifiers hierarchical` · view `systemLandscape`, `systemContext`, `container`, `component` · `include`, `exclude` (`*`, id, `element.tag==X`) · `autoLayout` · `title` · `styles` theo tag (`background`, `color`, `shape`, `dashed`).
- **Không**: `!include`, `!docs`, script, plugin, `workspace extends`, deployment, dynamic/filtered view, theme ngoài. Gặp thì cảnh báo + bỏ qua, không dừng vẽ.
- Không khai báo `views` ⇒ tự sinh landscape, context, container. Quan hệ được nâng lên tổ tiên đang hiển thị. Nhiều view ⇒ dropdown chọn view, lựa chọn nằm trong `config.view`.

## 4. Module (`src/diagram-editor/js/`)

`core/`: `VendorScripts` + `DiagramError` · `EngineStore` · `DraftStore` · `SvgPlainText` · `SvgSanitizer` · `DiagramMeta` · `MdBlocks` · `PasteDetect` · `MermaidFix` · `DbMetaQueries` · `DbMetaToSchema` · `FkGuess` · `DbmlAstToSchema` · `SchemaLint` · `DataDict` · `AlterScriptWrap` · `DbmlSql` · `DotToDrawio` · `DiagramPrint` · `InteractiveHtmlViewer` · `InteractiveHtmlExport` · `Exporter` · `Highlight` · `PanZoom` · `VersionHistory`.
`engines/`: 1 file mỗi engine (gồm `graphviz-dot-engine`) + `graphviz-renderer` · `dbml-schema-to-dot` · `structurizr-dsl-parser` · `structurizr-view-to-dot`.
`samples/`: mẫu từng tab (nội dung English) + `graphviz-samples` + `diagram-snippets`, `samples/c4/`, `samples/ddd/`: model + builder mẫu C4, DDD, `samples/dbml/`: database đầy đủ. `i18n/`: từ điển EN.
`ui/`: `editor-surface` · `engine-session` · `render-pipeline` · `drawio-tab` · `share-links` · `history-dialog` · `db-import-dialog` · `schema-compare-view` · `schema-check-panel` · `diagram-tools-dialogs` · `preview-minimap` · `node-isolation` · `preview-navigator` · `code-editor-enhancements` · `export-menu` · `pdf-html-export-dialog` · `action-wiring` · `drawing-label-edit-and-selection-sync` · `boot`.
Module chung `@include` từ `src/data-workbench/`: `I18n`, `ShareCodec`, `SeqDiff`, `FindReplace`, `ThemePicker`, `SavedSessions`, `TextSelSync`, CSS nền + hai tầng màu; từ `src/one-editor/js/core/`: `SqlDdlTokens` · `SqlDdlColumn` · `SqlDdlScript` · `SqlDdlToDbml`, `SchemaNorm` · `SchemaRead` · `SchemaDiff` · `SchemaAlter`, `XlsxWrite`, `Crypt`, `Zip`, `TwoWayEdit`, `SelectionSyncPure`.
- `core/Highlight` là bộ tô màu cú pháp và che `Highlight` gốc của CSS ⇒ code dùng CSS Custom Highlight phải gọi `window.Highlight`.

## 5. Giới hạn đã biết

- draw.io là ngoại lệ của cam kết "không gọi mạng"; không dùng cho sơ đồ nội bộ. Chrome headless với User-Agent mặc định bị server trả 403, đặt User-Agent Chrome thường thì kết nối được.
- PlantUML: `!include` file/URL bị từ chối, stdlib chỉ có `<C4/…>`; muốn thêm thì chép `<lib>.min.js` vào `tools/vendor/plantuml-<ver>/`.
- D2: không có layout TALA (bản quyền riêng).
- DBML ↔ SQL DDL: bộ chuyển đổi tự viết phủ `CREATE TABLE`, `PRIMARY KEY`, `FOREIGN KEY`/`ALTER TABLE`, `UNIQUE`, `NOT NULL`, `DEFAULT`, `ENUM`, `INDEX`, comment; `CHECK`, trigger, view, procedure không chuyển và được liệt kê.
- `💾 Lưu sơ đồ`: tối đa 30 bản mỗi tab; bản thứ 31 hỏi trước khi xoá bản cũ nhất (`SavedSessions`, dùng chung mọi tool).
- Mermaid: parser **sankey** 12.2 không nhận chữ có dấu. Icon `fa:fa-*`, ảnh `http(s)` trong mọi tab bị CSP/sanitizer chặn có chủ đích.
- Tô màu là xấp xỉ, không phải grammar; > 200 KB thì tắt tô màu.
- Link mở bằng `file://` chỉ dùng trên cùng máy; dùng bản GitHub Pages để gửi người khác. Link mật khẩu `#enc:` cần `crypto.subtle` (HTTPS hoặc localhost).
- Clipboard cần secure context; lỗi được báo ra UI.

## 6. Nâng cấp renderer

Sửa version ở đầu `scripts/vendor-diagram-renderers.ps1`, chạy script, cập nhật đường dẫn trong `src/diagram-editor/js/core/vendor-script-loader.js`, xoá bản cũ, build, chạy lại mọi `?demo=`.
Script dừng ngay nếu bản mới đổi đoạn code cần vá. Mermaid vẫn tải tay: `npm pack mermaid@<ver>` → `package/dist/mermaid.min.js` → `tools/vendor/mermaid-<ver>.min.js`.

## Điện thoại

Dưới 640px: 2 pane `Mã | Xem trước` (ADR #12); chọn mẫu, mở link, mở file hoặc bấm Vẽ thì sang Xem trước, bấm dòng lỗi thì về Mã. Xem trước: một ngón kéo, hai ngón pinch-zoom (`PanZoom`). Nút toàn màn hình tự ẩn nếu trình duyệt không hỗ trợ (iPhone).
