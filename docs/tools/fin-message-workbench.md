# Tool: Điện MT (.fin) — MT .fin Message Workbench

> **Công tắc che dữ liệu (ADR #50):** mặc định **tắt**. Ô `Tính năng che` ở header; tắt ⇒ ẩn ô “Che dữ liệu” và “Chép đã che”, link / CSV / JSON giữ nguyên dữ liệu kể cả BIC thành viên có trong điện (riêng form Tạo điện luôn ghi BIC ⚙ thành chỗ trống `VSDDEMXX`, người nhận điền BIC của họ); danh sách ⚙ vẫn không đi theo link. Mọi nơi đọc `FinLink.masked()`. Các mục về che bên dưới mô tả lúc **bật**.

> File: [`tools/fin-message-workbench.html`](../../tools/fin-message-workbench.html) — **file sinh ra** từ
> [`src/fin-message-workbench/`](../../src/fin-message-workbench/) bằng `pwsh scripts/build-single-file-tool.ps1 -Tool fin-message-workbench` (ADR #7) + `-Check`.
> Test: `node --test src/fin-message-workbench/tests/*.test.js` · kiểm kho điện thật (chỉ đọc, chỉ thống kê): `node scripts/fin-corpus-smoke-check.js <thư mục>…`.
> Quyết định: ADR #34 (`docs/decisions/README.md`). Luật chung mọi tool: `docs/architecture/`, `docs/security/`, `docs/decisions/`.

## 1. Người dùng & mục đích

- Người dùng: dev / vận hành STP của Công ty chứng khoán làm việc với 3 kết nối SWIFT MT `.fin`:
  **Bond** (trái phiếu riêng lẻ, VSDC `VSDSVN01`), **Carbon** (hạn ngạch & tín chỉ các-bon, VSDC `VSDSVN03`), **CCP** (bù trừ trung tâm, `VSDCCP68`).
- Việc cần làm: dán / mở file `.fin` ⇒ nhận dạng loại điện, xem cây sequence `16R/16S`, nghĩa từng field VI/EN, kiểm lỗi theo spec + theo hệ thống đang chạy, lần theo điện liên kết (SEME/RELA/PREV/LINK, `:20:`/`:21:`), tạo điện mẫu để test.
- 100% client-side. BIC thành viên thật chỉ nhập ở ⚙, lưu `localStorage`, không vào link chia sẻ. Mọi mẫu dùng dữ liệu giả.

## 2. Tham khảo

| Nguồn | Dùng cho |
|---|---|
| Spec kết nối VSDC bản 20.3 (Bond) — bảng 3–114 | Cấu trúc điện Bond, bảng mã NAK (bảng 114), bộ ký tự |
| Spec STP Carbon v05 | Cấu trúc điện Carbon, ký tự đặc biệt `?_92?` |
| BRD CCP + golden test `BPM-CCP-BE/internal/fin/testdata/brd` | Cấu trúc điện CCP (chưa có điện thật vận hành) |
| Code STP: `constant/template.go`, `model/stp_o598.go`, `model/stps_output.go`, model o567 | Dạng điện hệ thống đang gửi, enum 22F/23G/25D, mã lý do MT598 000 |
| Code BPM-CCP-BE: `internal/fin/classify/catalog.go`, `render/templates/*.tmpl`, `render/render.go`, `vn_encoding.go` | 18 kind CCP, template gửi đi, header, mã hoá ký tự |
| `plans/reports/researcher-261222-fin-catalog-{bond,carbon,ccp}.md` | Catalog từng loại điện, luồng, dialect |
| Điện thật (chỉ đọc, ngoài repo, không chép giá trị) | Cờ "đã đối chiếu mẫu thật", biến thể thực tế |
| Skill `financial-messaging` (`swift-mt-tags.md`, `vsdc-encoding-rules.md`) | Format field, telex `?OO?` |

## 3. Contract (đổi là breaking)

### 3.1 Catalog dùng chung (`src/fin-message-workbench/js/catalog/`)

Thứ tự nạp: `swift-field-formats-data.js` → `profile-registry.js` → `profile-dialects-data.js` → `*-catalog-data.js`.

- `FinFormats` — từ điển field chung: `fmt(key)`, `mean(key)` → `[vi, en]`, `enums(key)`, `seq(name)`, `nak(code)`, `nakCodes()`, `qualified` (tag có qualifier). Khoá field: `tag` hoặc `tag::QUAL`, tra không thấy thì lùi về `tag`.
- `FinCatalog` — `defineProfile`, `add`, `profile(id)`, `profiles()`, `type(id)`, `types(profileId?)`, `fields(type)` (cây sequence phẳng + M/O + format + nghĩa), `find(profileId, probe)`, `matches`, `header(type, memberBic?)`, `parseLine`.
- Schema (JSDoc 1 dòng đầu `profile-registry.js`):
  - **Profile** `{id, name, vsdBic, vsdBics, memberBic, out/in/ack:{b1,b2}, trailer, eol:{out,in}, tails, fileName:{out,in}, dev}`.
  - **Type** `{id, mt, sub, dir, ack?, sampled, name, desc, step, key, ref, b1?, b2?, body, nak?, opt?, empty?, fmt?, mean?, enums?, links?, flow?, reply?, dev?}` — `body` là block 4 mặc định (dữ liệu giả), `opt` liệt kê field / sequence tuỳ chọn (còn lại là M), `empty` field được phép rỗng, `flow` (`{after, by, optional?, closes?, when?}`) khai báo quan hệ bước sau trong luồng điện để Đối soát dùng, `reply` (`[{to, map: {[dstKey]: srcKey}, ref, when?}]`) khai báo cặp tạo điện tiếp theo kèm bảng ánh xạ field (hỗ trợ tiền tố `SEQ/` khi field đích lặp ở nhiều sequence, vd `FIAC/97A::SAFE`) và nguồn bằng chứng `ref`.
- `id` ổn định: `<profile>.mt<MT>[.<sub>][.<biến thể>]`, ACK/NAK là `<profile>.ack` (`mt` = `021`).
- `ruleId` lệch: `<profile>.dev.<slug>` (spec ↔ hệ thống), `<profile>.bug.<slug>` (lỗi hệ thống đã xác nhận).
- Khoá nhận dạng `key[]` (mọi điều kiện phải đúng, chọn loại khớp **nhiều điều kiện nhất**):
  `"I598"` / `"O518"` / `"F21"` = chiều + MT ở block 2 (ACK lấy service id block 1);
  `":12:222|208|305"` = giá trị đầu field là một trong các giá trị; `"…//*"` = khác rỗng; `"…//542|598|"` có phương án rỗng.
  Dạng một dấu hai chấm (`:22H:ACCT//…`) được chuẩn hoá về cùng khoá `22H::ACCT`.

### 3.2 Dialect từng profile

| | Bond | Carbon | CCP |
|---|---|---|---|
| BIC VSD/CCP | `VSDSVN01` (MT540 → `VSDSVN02`) | `VSDSVN03` (MT540 → `VSDSVN02`, MT542 → `VSDSVN01` theo code) | `VSDCCP68` |
| Block 1 gửi đi | `F01{MEMBER}ASTP0001000205` (session/ISN cố định) | như Bond | `F01{MEMBER}AXXX` + session/ISN 10 số |
| Block 2 gửi đi | `I{MT}VSDSVN01XXXN` (11 ký tự; spec 12) | `I{MT}VSDSVN03XXXN` | `I{MT}VSDCCP68XXXXN` |
| Block 1/2 nhận về | `F01VSDSVN01AXXX…` / `O{MT}<giờ+ngày><MIR 12 ký tự>…N` | như Bond với `VSDSVN03` | `F01VSDCCP68AXXX…` / `O{MT}{MEMBER}AXXXN` |
| ACK/NAK | `{1:F21{MEMBER}ASTP…}{4:{177:YYYYMMDD HH:MM:SS}{451:0\|1}{405:[Tnn] …}}` + bản sao điện gốc | như Bond | như Bond, block 1 `AXXX` |
| Block 5 | `{5:{MAC:00000000}{CHK:…}{TNG:}}` (CHK tĩnh trong code) | như Bond | như Bond |
| Xuống dòng | gửi LF, không xuống dòng cuối; nhận CRLF | như Bond | LF cả hai chiều; chỉ ASCII 0x20–0x7E |
| Đuôi sau block 5 | rỗng, `\r\n` hoặc `\n` | như Bond | rỗng hoặc `\n` |
| Tên file | gửi `<unix ms 13 số>.fin`; nhận do VSD đặt | như Bond | gửi `I<MT>_<:20:>.fin`; nhận `O<MT>_<ref>.fin` |
| Số tham chiếu mẫu | gửi `DEM0000000001…`, nhận `VSD0000000001…` | như Bond | `yyyyMMdd` + 5 số (`2026010200001`) |

### 3.3 URL, tab, link chia sẻ, `localStorage`

| Giao diện | Hợp đồng |
|-----------|----------|
| URL `?tab=bond\|carbon\|ccp` | Tab mở đầu (mặc định tab dùng lần trước, rồi `bond`); đổi tab cập nhật `?tab=`. Mỗi tab có nháp, BIC ⚙ và nháp Tạo điện riêng |
| URL `?mode=compose\|stats\|reconcile\|diff\|ref` | Mở thẳng chế độ **Tạo điện** (`compose`; thêm `&view=scenario` để mở thẳng view **🎬 Kịch bản UAT**), **📊 Thống kê** (`stats`), **🔁 Đối soát** (`reconcile`), **⇄ So sánh** (`diff`; thêm `&view=folders` để mở thẳng view **📁 2 thư mục**) hoặc **📖 Tra cứu** (`ref`); `read` = mặc định, không ghi lên URL. Thanh chọn chế độ chung (`FinModeSwitcher`) nằm ở header: desktop là nút phân đoạn, điện thoại (≤ 640px) là dropdown; chỉ hiện mode đã đăng ký. Mode chưa đăng ký lúc đọc URL ⇒ chờ `registerMode` (đăng ký muộn); tới `window.load` vẫn chưa có ⇒ note đỏ + ở Đọc |
| URL `?demo=<key>` | `bond-chain` (518 → 598.222 → ACK + echo → 544 → 546) · `bond-broken` · `bond-mismatch` (mở Đối soát: 544 sai số lượng so với 518) · `bond-diff` (598.222 gửi đi ↔ bản echo I+MIR) · `carbon-chain` (598.301 → ACK → 518 → 544) · `carbon-broken` · `carbon-diff` (MT518 gốc ↔ điều chỉnh giá) · `ccp-chain` (903 → 910 → 900 → 198) · `ccp-broken` · `ccp-diff` (MT910 ↔ MT900) · `ccp-margin-csv` (mở Đối soát: 903 + CSV · 911 · 910 · 900 · 913). Mẫu tự chuyển về tab của nó; mẫu có `mode` (`*-diff`, `bond-mismatch`, `ccp-margin-csv`) mở thẳng chế độ đó; `FinDemos.files(key)` trả mảng file CSV đính kèm trong RAM cho mẫu; key sai ⇒ báo lỗi + nạp nháp tab. Nạp xong xoá `demo` khỏi URL. Chưa sửa tab bao giờ ⇒ ô dữ liệu hiện mẫu `*-chain` của tab |
| URL hash `#pako:<b64url>` | `base64url(zlib(JSON {tab, mode, text, opts: {types, onlyBad, chain, mask, q?}, sel, …extra}))` (`ShareCodec` chung). `opts.q` lưu chuỗi tìm theo field (tối đa 500 ký tự); khi bật **Che dữ liệu** (`mask: true`), `FinQuery.mask` chỉ giữ các điều kiện kỹ thuật (`MT`, `type`, `rule`, `io`, `level`/`lv` dạng mã an toàn) và bỏ mọi chữ tự do / giá trị field có thể chứa tài khoản, tên, tham chiếu. `mode = read` bắt buộc có `text`; mode khác mà ô Đọc trống / là mẫu ⇒ bỏ `text` (người mở giữ nháp của mình). `extra` của Tạo điện: `{type, values: {<index field>: giá trị}, off?: [index field tuỳ chọn bị bỏ], head?: {session, seq, date, time}, nak?, echo?}`; `extra` của So sánh (`mode: "diff"`): `{a, b, ignoreTech?}` (khi bật **Che dữ liệu**, `FinLink.maskPair(a, b)` che đồng nhất 1 lượt qua `FinMask` để tài khoản/tên/BIC giống nhau giữa A và B giữ cùng token che, bỏ dòng ngoài điện và thay BIC ⚙ bằng `VSDDEMXX`) — khoá gốc thắng khoá `extra` trùng tên. Đọc thêm `#base64:`; mở xong xoá hash; nghe `hashchange`. Dữ liệu link là untrusted: `text` phải string, `tab`/loại điện theo catalog, `opts` chỉ khoá biết, `values` chỉ index trong form, `a`/`b` phải string |
| URL `?data=<text>` | Điện thô (URL-encode); `pako:`/`base64:` giải như hash. **Đi qua query ⇒ lên server** — chỉ cho dữ liệu ngắn, không nhạy cảm |
| Che dữ liệu | Ô tick "Che dữ liệu" áp cho link + CSV/JSON (ô dữ liệu giữ nguyên): `FinMask` che tài khoản, tên, BIC thành viên; `opts.q` bị lọc bỏ chữ tự do & field giá trị (chỉ giữ `MT`/`type`/`rule`/`io`/`level`); dòng ngoài điện (FIX, ghi chú, dòng chia `// file`) bị bỏ khỏi bản che, note vàng báo số dòng; bản che đổi số điện ⇒ chặn xuất. Tạo điện: không che được giá trị đã nhập ⇒ báo lỗi, không tạo link. Link chưa che có dữ liệu thật ⇒ `confirm()` 1 lần/trang, hỏi lại khi dữ liệu chứa BIC ⚙. Link > 8.000 ký tự ⇒ note vàng |
| BIC thành viên (⚙) | Người dùng tự nhập từng tab; **chỉ** ở `localStorage`, không có trong source/mẫu. Mọi đường ghi ra ngoài (link: `text` khi che, `opts`, `extra`; CSV/JSON; nháp Tạo điện; giá trị lưu) thay BIC ⚙ bằng `VSDDEMXX` và bỏ khoá tên `*member*`; chỉ điện xem trước / tải về (`.fin`) mới mang BIC thật |
| Link sang FIX Parser | Ô dữ liệu có `8=FIX` ⇒ banner "Đây là FIX — Mở FIX Parser": `fix-message-parser.html#pako:` payload `{text}` chỉ gồm các dòng chứa `8=FIX` (hợp đồng của FIX Parser). Link > 2 MB ⇒ mở tool không kèm dữ liệu + lý do |
| Link từ FIX Parser | FIX Parser thấy `{1:F01` / `{1:F21` ⇒ banner mở `fin-message-workbench.html?tab=<tab>#pako:{tab, mode: "read", text}` (bỏ dòng `8=FIX`); tab theo BIC VSD xuất hiện nhiều nhất (bằng nhau ⇒ cái đầu tiên): `VSDSVN01/02` ⇒ bond, `VSDSVN03` ⇒ carbon, `VSDCCP68` ⇒ ccp, không có ⇒ bond. Tab đoán sai ⇒ banner "điện thuộc tab khác — Chuyển?" của tool này |
| Link sang Diagram Editor | Ở chế độ **🔁 Đối soát** (nhóm đang chọn hoặc toàn bộ nhóm đang lọc): nút `🗺 Sơ đồ luồng` (`<a>` chưa gắn `href` tới khi `ShareCodec.encode` xong) mở `diagram-editor.html#pako:` với payload chuẩn Mermaid của Diagram Editor `{code, mermaid: '{\n  "theme": "default"\n}', autoSync: true, updateDiagram: true}` (không đặt `tab` ⇒ mở tab Mermaid, tương thích mermaid.live). Kèm nút `Chép Mermaid`. Tôn trọng **Che dữ liệu** (không đưa tài khoản, tên, BIC thành viên, `g.key` hay `nakReason` vào nhãn) và luôn thay BIC ⚙ bằng `VSDDEMXX`. Quá giới hạn (> 20 nhóm / > 80 điện) hoặc link > 2 MB ⇒ vô hiệu hoá link kèm cảnh báo, chỉ cho **Chép Mermaid** (cắt tối đa 100 nhóm / 400 điện) |
| Input | Dán / `📂 Mở file…` nhiều file (`.fin`/`.txt`/`.ack`/`.nak`/`.out`/`.zip`) / kéo-thả / `📁 Mở thư mục…` (đệ quy mọi `*.fin*` trong thư mục con); đọc `TextDecoder` UTF-8 giữ BOM, CRLF, NFD để kiểm ký tự. File `.zip` (`js/parser/zip-fin-reader.js` — `FinZip`, chỉ đọc trong RAM, hỗ trợ Store + Deflate qua `DecompressionStream`, trần bảo vệ 5.000 file / 50 MB) tự giải nén các entry `.fin`/`.txt`/`.ack`/`.nak`/`.out`. Nhiều file / thư mục / zip ⇒ mỗi file 1 dòng chia `// <tên hoặc đường dẫn tương đối>`. Dán chuỗi điện bị escape `\r\n`/`\n` trong JSON hoặc dòng log có timestamp prefix (`js/model/log-message-extractor.js` — `FinLogExtract`) ⇒ hiện banner gợi ý **Rút điện từ log** (không tự sửa âm thầm, lưu `↶`). `showDirectoryPicker` (`mode: "read"`, **chỉ đọc**, đã kiểm hoạt động trên cả `file://` ở Chrome và Edge) là đường chính: có `🔄 Quét lại` (chỉ đọc lại file mới/đổi theo `lastModified` + `size`, báo `+N mới · M đổi · K mất`) và menu `▾` Thư mục gần đây; trình duyệt thiếu API hoặc gặp `SecurityError` ⇒ fallback `<input webkitdirectory>`; thiếu cả hai ⇒ ẩn nút. Thư mục lớn đọc theo lô `setTimeout` kèm tiến độ, trần mềm 5.000 file / 50 MB hỏi trước khi đọc tiếp |
| Output | `fin-messages-<tab>[-masked].csv` (BOM, các điện đang lọc, giá trị số/ngày dạng `="…"`, chặn chèn công thức) · `fin-messages-<tab>[-masked].json` `{tool, tab, masked, messages:[{n, kind, type, b1, b2, b3, b5, ack, fields, tree, issues}]}` · Tải riêng 1 điện `.fin` & `🔒 Chép đã che` & `📄 Diễn giải ▾` (Chép Markdown / In A4 PDF qua `#printSheet`, luôn thay BIC ⚙ bằng `VSDDEMXX`, bỏ `16R`/`16S`, thoát `|`/`<`/nhiều dòng, tên file `MT<loại>_<ref>`) ở pane Chi tiết (tôn trọng "Che dữ liệu") · Đối soát: `fin-reconcile-<tab>[-masked].csv` (tách 2 cột `Gửi → ACK/NAK` và `Đầu → cuối nhóm`) · Thống kê: `fin-stats-<tab>[-masked].csv` + `📋 Chép Markdown` · So sánh: `fin-diff-<tab>[-masked].csv` + `📋 Chép MD` + so 2 thư mục `fin-folder-diff-<tab>[-masked].csv` (mọi đường xuất tôn trọng "Che dữ liệu" + thay BIC ⚙ bằng `VSDDEMXX`) · Tạo điện: tải `.fin` theo quy ước tên của profile (`FinCompose.fileName`, sửa được), chép clipboard, nhãn cố định "Chỉ dùng UAT/simulator" · Kịch bản UAT: tải `fin-uat-<scenarioId>.zip` (`Send/` + `Receive/`) |
| localStorage / IndexedDB | `localStorage` tiền tố `web_tool.fin-message-workbench.`: `tab` · `theme` · `showInvisible` (bật/tắt lớp ký tự ẩn) · `watchSec` (chu kỳ tự quét `15`/`30`/`60` s; trạng thái bật/tắt không lưu) · `draft.<tab>` (ô dữ liệu Đọc; `null`/không có = chưa sửa ⇒ mẫu) · `memberBic.<tab>` (BIC ⚙) · `compose.<tab>` (loại gần nhất) · `compose.<tab>.echo` (loại không phải ACK gần nhất) · `compose.<tab>.<typeId>` `{values, off, head, nak, echo?, echoFrom?}` (chỉ field khác mặc định, BIC ⚙ đã thay bằng `VSDDEMXX`). Dùng chung: `web_tool.lang`, `web-tool.ui-size`. Đầy quota ⇒ note đỏ, không mất im lặng. `IndexedDB` `web_tool.fin-message-workbench.folders` (store `recent`): lưu tối đa 5 handle thư mục gần đây `{id, name, handle, openedAt}` — **chỉ lưu tên và handle, không lưu nội dung điện**; có nút "Quên thư mục gần đây" để xoá sạch |
| Ngôn ngữ UI | `VI \| EN` (ADR #8). Nghĩa field/mã từ catalog có cả VI/EN; nội dung mẫu English. Cột "Spec"/"Hệ thống" của lệch spec (dữ liệu catalog) còn tiếng Việt ở EN |
| Mạng | Không request nào (ngoài GoatCounter chung); CSP `default-src 'none'` như FIX Parser |

## 4. Luật xử lý

- **Mặc định khi tạo điện** (quyết định 6): điện gửi đi theo template code hệ thống đang chạy; riêng chỗ code là **bug đã xác nhận** (`*.bug.*`) thì mặc định dùng dạng đúng spec. Điện nhận về theo mẫu thật nếu có, chưa có thì theo spec.
- **Profile** = tab người dùng chọn (Bond / Carbon / CCP); không suy profile từ nội dung điện. Bond xác nhận KQGD mặc định `:12:222` (code), parser nhận cả 208 và 305.
- **Kiểm lỗi**: chấp nhận cả biến thể spec lẫn biến thể hệ thống; biến thể lệch spec chỉ là **cảnh báo** mang `ruleId` (lọc được).
- **Hiển thị lỗi (chế độ Đọc)**: footer tô "N lỗi" đỏ khi > 0, "N cảnh báo" vàng đậm khi > 0; hàng điện có lỗi nền hồng (`tr.err`). Khi chưa có điện được chọn hợp lệ (nạp mẫu/file/link, đổi tab, dán đè cả ô hoặc dán vào ô trống, bộ lọc ẩn điện đang chọn) ⇒ tự chọn **điện lỗi đầu tiên** và cuộn tới nó; gõ hoặc dán một đoạn giữa chừng thì giữ nguyên điện đang chọn.
- **Cú pháp dấu ngoặc / khung block** (parser, gắn vào điện đứng trước để hàng điện đỏ): `fin.brace-extra` (error, thừa `}` — vd `{451:0}}}`), `fin.subfield-unclosed` (error, `{177:…{451:0}`), `fin.b4-brace` (error, `{`/`}` trong field block 4), `fin.block-unclosed` (error), `fin.b4-no-newline` (warn, `{4:` không xuống dòng ngay), `fin.block-gap` (warn, khoảng trắng giữa block cùng điện). Chữ lạ khác ngoài block vẫn là `fin.stray-text` (warn).
- **Cú pháp block 1 / block 2** (parser):
  - `fin.b1-address` / `fin.b2-address` (error): địa chỉ LT 12 ký tự = bank 4 chữ + quốc gia 2 chữ + vị trí 2 chữ/số + mã LT 1 chữ + chi nhánh 3 chữ/số, chỉ ra ký tự sai đầu tiên.
  - `fin.header-space` (error): khoảng trắng hoặc xuống dòng trong block 1/2; khi đã có lỗi này thì bỏ các kiểm tra theo vị trí của block đó.
  - Block 2 input: `fin.b2-priority` (warn, ngoài N/U/S), `fin.b2-trailing` (warn, thừa sau priority; cho phép delivery monitoring 1–3 + obsolescence 3 số).
  - Block 2 output: `fin.b2-datetime` (error, giờ nhập/ngày MIR/ngày-giờ nhận sai), `fin.b2-mir` (warn, session/ISN không phải 10 số).
  - Dialect `fin.b2-input-mir` (warn): bản sao điện đã gửi do VSD trả về giữ `I` nhưng có giờ nhập + MIR như output (`I598HHMMYYMMDD<LT12><session><ISN>YYMMDDHHMMN`) ⇒ đọc theo bố cục output, không có địa chỉ nhận (không báo `fin.vsd-bic`). Kho thật: 20 điện.
- **Cú pháp block 3 / block 5** (`js/parser/fin-user-header-trailer-check.js`):
  - Block 3 theo chuẩn FIN (kho thật chưa có điện nào mang block 3) — error: `fin.b3-tag` (tag ngoài 103·113·108·119·423·106·424·111·121·115·165·433·434), `fin.b3-value` (sai định dạng, vd `108` 16x, `121` UUID v4 chữ thường), `fin.b3-dup`; warn: `fin.b3-order` (sai thứ tự chuẩn).
  - Block 5 — warn vì VSD không kiểm MAC/CHK (kho thật: 6 điện `CHK` không phải hex vẫn được nhận): `fin.b5-tag` (ngoài MAC·PAC·CHK·TNG·PDE·PDM·DLM·MRF·SYS), `fin.b5-value` (MAC/PAC 8 hex, CHK 12 hex in hoa, TNG/DLM trống, PDE/PDM/SYS trống hoặc HHMM + MIR 28, MRF YYMMDDHHMM + MIR 28), `fin.b5-no-chk`; `fin.b5-dup` là error.
  - Chung: `fin.block-empty` (warn, `{3:}`/`{5:}` — khi đó không báo thiếu TNG/CHK), `fin.subfield-gap` (warn, khoảng trắng/xuống dòng giữa các `{TAG:…}`), `fin.block-plain` của block 3/5 là error (block 4 hệ thống vẫn warn).
- **Cú pháp field block 4**:
  - Parser báo: `fin.tag-indent` (error, tag thụt đầu dòng — vẫn tách thành field), `fin.qual-format` (error, `::qual//` sai dạng; bỏ qua tag không có qualifier 16R/16S/23G/35B/77E), `fin.bad-tag-line` (error, kể cả dòng đầu block 4), `fin.trailing-space` / `fin.tab-inside` (warn, ký tự vô hình).
  - Validator báo theo từng lần xuất hiện của sequence: `fin.field-repeat` (error, lặp quá số lần mẫu loại điện cho), `fin.field-order` (warn, sai thứ tự). Thêm `fin.time` (error, giờ `98C`/`98E` sai HHMMSS) và `fin.ref-slash` (error, `:20:`/`:20C:`/`:21:` bắt đầu/kết thúc bằng `/` hoặc chứa `//`).
  - Dòng đã có lỗi gốc `qual-format`/`bad-tag-line` không báo thêm format/field lạ/thứ tự/logic chéo trên cùng dòng. Tên sequence lấy từ dòng đầu của 16R/16S.
- **Logic chéo field & check digit (`js/model/cross-field-business-rules.js`, `FinFormatCheck.isinOk`/`leiOk`)** — bảng luật `{id, level, applies(msg), check(msg)}`, chỉ chạy khi điện có đủ field liên quan:
  - `fin.x-settle-before-trade` (error): `98A::SETT` < ngày của `98A/98C::TRAD` (chỉ so khi cả hai là ngày lịch hợp lệ; T+0 hợp lệ). Kho thật: 0 lỗi (đo trên 289 điện kho Carbon + 213 điện kho Bond).
  - `fin.x-amount` (warn): `|19A::SETT − 90B::DEAL × 36B UNIT| > 1` đơn vị tiền cùng loại tiền tệ (nhận cả `ACTU/` và dạng bỏ `ACTU/` của Bond; bỏ qua khi `36B` là `FAMT` hoặc `90B` là `PRCT`). Kho thật: 6 cảnh báo ở kho Carbon (6 file MT518 Bond UAT nơi `19A::SETT` bằng đơn giá dù `36B` là `UNIT/2` hoặc `UNIT/3`), 0 ở kho Bond và CCP.
  - `fin.x-currency` (warn): tiền tệ của `19A`/`90B`/`32A` trong cùng điện khác nhau. Kho thật: 0.
  - `fin.x-party-side` (warn): MT544/541 phải có bên `DEAG`, MT546/543 phải có bên `REAG` trong `SETPRTY` (chỉ chạy khi điện có `SETDET`/`SETPRTY`). Kho thật: 0 (đo trên 153 + 115 điện).
  - `fin.isin-check` (error): `35B:ISIN xxxxxxxxxxxx` (đúng 12 ký tự `[A-Z0-9]{12}` sau tiền tố `ISIN `) sai chữ số kiểm tra ISO 6166 (Luhn sau khi đổi chữ → số). Thu hẹp ở 12 ký tự vì 14 điện Carbon MT546 thật đặt mã nội địa 6 hoặc 9 ký tự sau `ISIN ` (đã được `fin.format` báo warn); mã giả `/VN/DEMB2601` không có tiền tố `ISIN ` ⇒ không kiểm. Kho thật: 0 lỗi.
  - `fin.lei-check` (warn): mã LEI 20 ký tự (ở `95L`, `::LEI`/`::LEIC`, `95S` loại `LEI`/`LEIC` hoặc `LEI/<20 ký tự>`) sai mod-97 ISO 17442 (chữ số kiểm tra `02..98`). Kho thật: 0.
  - `fin.x-closed-day` (warn): `98A::SETT` hoặc `98A::ESET` rơi vào cuối tuần hoặc ngày nghỉ sàn chính thức theo `TradingDays.isTradingDay` (`src/vietnamese-lunar-calendar/js/calendar/trading-days-vn.js`, bảng 2025–2027); năm ngoài bảng chính thức (`estimated: true`) chỉ báo cuối tuần, không báo ngày nghỉ dự kiến. Tách 2 khoá câu chữ riêng (không đưa nhãn tiếng Việt vào tham số `T()`). Kho thật: 0 cảnh báo.
- **Sửa nhanh (Quick Fix — `js/model/fin-quick-fix-edits.js`)**: chỉ áp cho whitelist 11 `ruleId` có đúng 1 cách sửa (`fin.brace-extra`, `fin.trailing-space`, `fin.trailing-tab`, `fin.tab-inside`, `fin.tag-indent`, `fin.zero-width`, `fin.b5-no-tng`, `fin.subfield-gap`, `fin.block-gap`, `fin.nfd`, `fin.mixed-eol`); ngoài danh sách không hiện nút. Nút `✎ Sửa` ở từng lỗi trong Chi tiết và nút `✎ Sửa tất cả (N)` ở toolbar (áp từ cuối lên đầu, parse lại tối đa 5 vòng). Áp edit qua `execCommand("insertText" | "delete")` để giữ hoàn tác `Ctrl+Z` (fallback `setRangeText` + ghi cảnh báo mất undo); sau khi sửa hiện note liệt kê `fixes` (`{line, col, msg}`), không sửa âm thầm.
- **Hiện ký tự ẩn (`¶ Ký tự ẩn`)**: nút bật/tắt trên thanh tiêu đề ô dữ liệu (nhớ ở `localStorage` `showInvisible`). Hiển thị khoảng trắng `·`, tab `→`, xuống dòng `↵`, zero-width/BOM `⍽` bằng pseudo-element định vị trong lớp phủ `<pre>` nên không đổi văn bản gốc và không làm lệch caret/scroll.
- **Tìm theo field (`js/model/message-field-query.js` — `FinQuery`)**: kết hợp AND với bộ lọc loại, chỉ lỗi và chuỗi. Chữ tự do tìm trên toàn bộ giá trị field (cả dạng raw lẫn tiếng Việt đã giải telex), header/trailer, tóm tắt hàng và `ruleId`; cú pháp `KEY=giá trị` (hỗ trợ ngoặc kép cho giá trị có khoảng trắng) lọc theo `TAG=` (`35B=DEMB2601`), `QUAL=` (`SEME=VSD0000000010`), `TAG::QUAL=`, `MT=` (`MT=544`, `MT=598.222`, `MT=F21`), `type=`, `rule=` (`rule=fin.b5-value`; `rule==<id>` khớp đúng `ruleId` — Thống kê dùng dạng này khi bấm hàng luật để số điện lọc ra bằng số đếm), `date=` (`date=2026-01-05` / `date=none`), `io=`, `level=`/`lv=`, `b1=`/`b2=`/`b3=`/`b5=` và sub-field hệ thống (`405=`, `451=`). So khớp chuỗi con không phân biệt hoa thường — **không biên dịch regex từ đầu vào người dùng** (tránh ReDoS); cache chỉ mục theo từng `msg` bằng `WeakMap`.
- **Chế độ Thống kê (`?mode=stats`, `js/ui/stats-mode-entry.js`)**: tổng hợp trực tiếp từ dữ liệu đã nạp ở Đọc của tab đang mở (không có ô nhập riêng, không parse lại): thẻ KPI tổng quan + 3 bảng đếm theo MT/loại điện, theo `ruleId` (lỗi/cảnh báo) và theo ngày (`98A`/`98C`/`32A`/`177` hoặc fallback ngày block 2). Bấm 1 dòng bất kỳ (hoặc thẻ "Điện có lỗi") ⇒ quay về chế độ Đọc với bộ lọc tương ứng khớp chính xác số đếm của dòng đó.
- **Đối soát giá trị chéo điện (`js/model/cross-message-value-check.js` — `FinValueCheck`)**: chạy trong `FinRows.analyse` ngay sau `FinBatchCheck.apply`, bật bằng `flow.check: true` trên 7 loại (Bond & Carbon `mt544.link518`/`mt546.link518`, CCP `mt900.margwith`/`mt900.setltrnf`/`mt910.setltrnf`) và lấy cặp field từ `reply.map` của điện cha (bỏ khoá tham chiếu; Carbon gồm cả `mt518.corr`). Chuẩn hoá: `98A`/`98C` 8 số đầu hợp lệ · `36B` loại + số thập phân (bỏ qua khác loại `UNIT`↔`FAMT`) · `35B` mã sau `ISIN ` 12 ký tự hoặc sau `/` cuối dòng đầu (bỏ qua ISIN 12 vs mã nội địa) · `97A`/`25`/`50K`/`59`/`70D::REGI` cắt khoảng trắng (bỏ qua trống) · `32A` tiền tệ + số tiền (bỏ ngày). Issue mức `warn` (ngã rẽ N1): `fin.x-flow-value` và `fin.x-flow-rejected` (đã gửi `25D::STAT//REJT` mà vẫn có 544/546). `FinFlow` có trạng thái `mismatch` (thứ tự `error` > `mismatch` > `missing` > `ok`), cờ `rejected` cho nhóm có điện `reject` (MT198/548/598.000), thẻ KPI thứ 5 **Lệch giá trị**, cột CSV riêng và note Mermaid chỉ ghi tên field (không ghi giá trị). Card renderer tách ở `js/ui/reconcile-group-card.js`.
- **Chế độ Đối soát (`?mode=reconcile`, `js/model/message-flow-reconciliation.js` — `FinFlow`, `js/model/flow-to-mermaid.js` — `FinFlowMermaid`, `js/ui/diagram-editor-handoff-link.js` — `DiagramHandoff`, `js/ui/reconcile-group-card.js` — `FinReconcileCard`, `js/ui/reconcile-mode-entry.js`)**: dùng chung dữ liệu đã nạp ở Đọc của tab, mở rộng `FinChain.link` (`groups` gồm cả nhóm 1 điện, `refsOf`, `primaryOwnRef`, `groupKey`) để gom điện theo giao dịch/yêu cầu (khoá nhóm ưu tiên `20C::TRRF` → `20C::SEME` → `:20:` → `20C::CORP` → `20C::RELA`/`PREV`/`:21:`/`PCTI` → `#n`). Bấm vào chip điện ⇒ quay về chế độ Đọc và chọn đúng điện đó; bấm thẻ KPI ⇒ lọc nhóm theo trạng thái; bấm thẻ nhóm (hoặc nút `○`/`●`) ⇒ chọn riêng nhóm cho sơ đồ luồng; nút `🗺 Sơ đồ luồng` / `Chép Mermaid` xuất `sequenceDiagram` (thành viên ⇄ VSD/CCP, mỗi điện 1 mũi tên `MT + :12: + tên loại`, ACK/NAK và bản sao echo nét đứt, NAK & bước thiếu nằm trong khung `rect rgb(254, 226, 226)` màu đỏ nhạt, escape 1 lượt `# ; : < > "` sang entity Mermaid) sang Diagram Editor qua `#pako:`; nút `⬇ CSV` xuất `fin-reconcile-<tab>[-masked].csv` tôn trọng "Che dữ liệu" và BIC ⚙.
  - **Luật chung**:
    1. Điện gửi (`I`, không phải bản sao `echo` và không phải bản copy VSD mang MIR `fin.b2-input-mir`) chưa thấy ACK/NAK đi kèm (hoặc ACK có echo cùng `:20:`/`SEME`/body trong nhóm) ⇒ trạng thái **Chưa đủ** ("chưa thấy trong dữ liệu đã nạp", **không** gọi là lỗi vì file ACK có thể ở thư mục khác chưa nạp).
    2. `NAK` (`451:1`) ⇒ trạng thái **Lỗi**, kèm mã `405` và nghĩa từ `FinFormats.nak`; điện bị NAK không được tính là đã hoàn thành bước nghiệp vụ.
    3. `ACK` (`451:0`) không có bản sao điện gốc (`echoIndex < 0`) ⇒ trạng thái **Chưa đủ** (`ack-no-echo`).
    4. Điện có lỗi cú pháp / validator (`level: "error"`) ⇒ trạng thái **Lỗi**.
  - **Cặp nghiệp vụ đã khai báo bằng dữ liệu (`flow: {after, by, optional?, closes?, when?}` trong catalog)** — kiểm theo hướng xuôi (đã có điện mở đầu `after` thì chờ bước bắt buộc kế tiếp; khi có bước `closes: true` phù hợp điều kiện `when` hoặc điện xác nhận `25D::STAT//REJT` thì đóng luồng):
    - **Bond**: `mt598.222` sau `mt518.newm` (`PREV|RELA`); `mt544.link518` sau `mt518.newm` (`RELA`, `when: 22H::BUSE=BUYI`, `closes`); `mt546.link518` sau `mt518.newm` (`RELA`, `when: 22H::BUSE=SELL`, `closes`) — `20C::RELA` của 544/546 mang `20C::TRRF` của MT518 (kho điện thật Bond/Carbon: 100% RELA = TRRF, không phải SEME); các nhánh tuỳ chọn (`optional`): `mt518.canc` (`PREV`, `closes`), `mt598.000` (`TRRF`, `closes`), `mt598.011` sau `010` (`RELA`, `closes`), `mt598.006` sau `005` (`PREV`, `closes`), `mt568` sau `mt564` (`CORP`).
    - **Carbon**: `mt598.305` sau `mt518.newm` (`PREV|RELA`); `mt544.link518` sau `mt518.newm` (`RELA`, `when: 22H::BUSE=BUYI`, `closes`); `mt546.link518` sau `mt518.newm` (`RELA`, `when: 22H::BUSE=SELL`, `closes`); các nhánh tuỳ chọn (`optional`): `mt518.corr` (`PREV`), `mt518.canc` (`PREV`, `closes`), `mt598.000` (`TRRF`, `closes`), `mt598.309` sau `308` (`RELA`, `closes`), `mt598.006` sau `005` (`PREV`, `closes`).
    - **CCP**: `mt900.margwith` sau `mt103.margwith` (`21`, `closes`); `mt900.setltrnf` và `mt910.setltrnf` sau `mt103.setltrnf` (`21`, đủ 2 chân); các nhánh tuỳ chọn (`optional`, `closes`): `mt198.rejt` sau `mt103.margwith`/`mt103.setltrnf` (`RELA`), `mt598.912` sau `911`, `mt598.908` sau `907`, `mt598.910` sau `909` (`RELA`).
  - **Cặp chưa chắc — cần user xác nhận** (chưa ép báo thiếu):
    - **Bond**: `mt598.001 → 002`, `mt598.201 → 201.confirm`, `mt598.203 → 203.confirm`, `mt540 → mt544.link540 / mt548`, `mt542 → mt546.link542 / mt548`, `mt524 → mt508 / mt548`, `mt598.005/006 → mt567` (các điện phản hồi chưa có mẫu thật trong kho để xác nhận khoá ghép thực tế).
    - **Carbon**: `mt598.301 → 301.confirm`, `mt598.303 → 116`, `mt598.001 → 002`, `mt540 → mt544.link540 / mt548`, `mt542 → mt546.withdraw / mt548`, `mt598.115/112 → mt546.withdraw / mt548`, `mt598.100 → mt546.withdraw` (phản hồi chưa có mẫu thật hoặc còn câu hỏi mở về sub-code/LINK).
    - **CCP**: `mt598.903 → mt598.911` và `mt598.903 → mt910.margdepo` (không có tag reference nối trực tiếp giữa hai điện); `mt103.setltrnf` có cho phép `singleLegCompletes` hay luôn yêu cầu đủ cả 2 chân `mt900` + `mt910`.
- **Chế độ So sánh (`?mode=diff`, `js/model/message-field-diff.js` — `FinDiff`, `js/model/message-set-diff.js` — `FinSetDiff`, `js/ui/diff-mode-entry.js`, `js/ui/diff-result-table.js`, `js/ui/folder-diff-panel.js`)**:
  - **2 điện**: có 2 ô dữ liệu A/B độc lập (dán, mở file, kéo-thả; hoặc bấm `⇄ So sánh với…` ở chi tiết chế độ Đọc để chọn 2 điện đã nạp). `FinDiff.compare(a, b, opts)` so Block 1/2/3/5 theo từng thành phần đã tách (`appId`, `service`, `ltAddress`, `session`, `sequence`; `io`, `mt`, `receiver`, `sender`, `priority`, `inputTime`, `mir`, `outputDate`, `outputTime`; từng sub-field block 3/5 kể cả `{TNG:}` rỗng) và so Block 4 theo `(đường dẫn sequence có chỉ số lần lặp, tag, qualifier, lần xuất hiện thứ n trong cùng sequence)` — **không so theo số dòng**, nên field đổi chỗ trong cùng sequence vẫn là `same`. Trạng thái mỗi dòng: `same` (giống) · `diff` (khác giá trị) · `onlyA` (chỉ có ở A) · `onlyB` (chỉ có ở B). Tuỳ chọn **Bỏ qua field kỹ thuật** (`ignoreTech: true`) bỏ qua `B1.session`/`B1.sequence`, giờ/MIR block 2 (và cặp `receiver`/`sender` thuộc định dạng echo dialect `I + MIR` khi so điện gửi `I` với bản echo `I + MIR`), toàn bộ Block 5, `:20:`/`:20C::SEME` và tag `177` của ACK/NAK — điện gửi đi vs bản echo VSD `I + MIR` cho **0 khác** khi bật tuỳ chọn này (nhưng hai điện cùng dạng `I` khác BIC nhận hoặc hai điện `O` khác BIC gửi vẫn báo khác). Hỗ trợ thêm `ignoreKeys` (vd `98A::PREP, 20C::RELA, B5`). **Giới hạn đã biết:** field lặp nhiều lần cùng tag/qualifier trong một sequence không có khoá định danh rõ (vd nhiều `:70E:`) và sequence lặp nhiều lần cùng tên (vd nhiều `LINK`/`SETPRTY`) được ghép theo thứ tự xuất hiện (`#1`, `#2`, `[2]`, …). Trên điện thoại (≤ 640px), ô A/B xếp dọc và bảng co về 1 cột với giá trị A/B xếp chồng.
  - **2 thư mục (`?mode=diff&view=folders`)**: kiểm hồi quy 2 bộ điện trong RAM qua `FinFolderReader` (hỗ trợ `showDirectoryPicker`, fallback `<input webkitdirectory>`, và `.zip`; không đụng ô dữ liệu Đọc, không vào link chia sẻ). Ghép cặp dừng ở quy tắc đầu tiên cho kết quả duy nhất 1-1: (1) cùng đường dẫn tương đối (`path`), (2) cùng loại + số tham chiếu (`type+ref`), (3) cùng loại + `TRRF`/`RELA`/`:21:` (`type+link`), (4) ghép theo thứ tự còn lại (`type+order`, luôn gắn nhãn cảnh báo). Có 4 thẻ KPI lọc (`Giống`, `Khác`, `Chỉ có trong A`, `Chỉ có trong B`), ô `Bỏ qua thêm field`, mở từng cặp sang màn hình 2 điện rồi `← Quay lại so 2 thư mục` giữ nguyên kết quả và vị trí cuộn, và xuất `fin-folder-diff-<tab>[-masked].csv` (tôn trọng "Che dữ liệu" và BIC ⚙; bản che thay đường dẫn file bằng số thứ tự `A #n`/`B #n` vì tên file hay chứa tài khoản, tham chiếu). File hoặc zip không đọc được luôn hiện dòng đỏ ở thẻ A/B và thành dòng `Không đọc được` trong CSV, không báo khớp 100%. Kết quả nạp vào đúng tab lúc chọn thư mục, kể cả khi đã đổi tab. Chọn lại cùng một bên khi lần trước chưa đọc xong ⇒ lần chọn mới nhất được giữ; `Xoá A/B` bỏ luôn lần đang đọc, `Đổi A ↔ B` chuyển lần đang đọc theo bên; A và B đọc song song được. Ô `Bỏ qua thêm field` so lại sau khi ngừng gõ 250 ms.
- **Tạo điện tiếp theo & Sửa gửi lại NAK (`js/model/reply-field-mapping.js` — `FinReply`, mở rộng `js/ui/compose-draft-share-and-read-handoff.js`)**:
  - Ở pane **Chi tiết** của chế độ Đọc: hiện nút `↪ Tạo điện tiếp theo` khi loại điện đang chọn có khai báo `reply` trong catalog (1 đích ⇒ mở thẳng Tạo điện; nhiều đích ⇒ menu chọn, lọc theo điều kiện `when` như `22H::BUSE=BUYI|SELL`). Bấm ⇒ chuyển sang chế độ **Tạo điện**, điền sẵn các field theo bảng `map` (đọc giá trị nguồn qua `FinCatalog.parseLine`), gắn nhãn `↪ từ điện gốc` trên từng field điền sẵn để người dùng rà rồi tự tải `.fin` (không tạo thẳng file).
  - **Bảo vệ BIC thành viên & sinh tham chiếu mới**: không bao giờ sao chép BIC thành viên lạ từ điện gốc nếu khác BIC ⚙ (ô BIC thuần bỏ qua về mặc định `VSDDEMXX`, ô tài khoản CCP `BIC.LOẠI` thay tiền tố bằng `VSDDEMXX` và giữ đuôi `.CM`/`.PM`/`.CS`/`.PS`/`.FS`/`.R`; BIC ⚙ chỉ ghép lúc hiển thị/tạo điện, không lưu vào state). Số tham chiếu mới (`:20:` / `:20C::SEME`) sinh theo quy tắc Tạo điện hiện có và tự tăng qua `FinCompose.nextRef` nếu trùng tham chiếu đã có trong ô Đọc.
  - **Sửa và gửi lại NAK**: khi chọn điện `NAK` (`451:1`) có bản echo nhận diện được trong catalog (hoặc chọn chính bản echo gắn với NAK), hiện nút `✎ Sửa và gửi lại` ⇒ mở bản echo trong chế độ Tạo điện (bảo toàn field tuỳ chọn bị bỏ trong `off[]`, không chép BIC thành viên lạ). Chỉ tô đỏ field bị NAK khi mã `405` chỉ rõ field: `T98` / `REQUESTID` ⇒ `:20:` (lùi về `20C::SEME` nếu không có `:20:`), `[ADTXL<n>]` ⇒ `70E::ADTX` kèm số dòng `n`; các mã `405` chung khác chỉ mở echo kèm ghi chú "mã 405 không chỉ rõ field cụ thể". Ghi chú cảnh báo thêm khi echo có field mà form của loại điện không chứa (`dropped`, bị mất khi tạo lại) hoặc field bắt buộc không có trong echo nên đang giữ giá trị mẫu (`defaulted`).
  - **Không ghi đè nháp âm thầm**: cả `↪ Tạo điện tiếp theo` lẫn `✎ Sửa và gửi lại` đều hỏi xác nhận khi nháp Tạo điện của loại đích đang có nội dung khác; chọn Huỷ ⇒ giữ nháp, bỏ dữ liệu điện gốc.
  - **21 cặp `reply` đã khai báo bằng dữ liệu trong catalog** (mọi cặp đều có nguồn bằng chứng `ref`, test node kiểm tra điện gốc giả ⇒ draft ⇒ compose ⇒ parse 0 lỗi và `FinFlow` ghép cùng nhóm với điện gốc; các cặp `sampled: false` chưa có `flow` và `ccp.mt598.903 → 911` chưa khai báo vì thiếu mẫu thật hoặc không có tag tham chiếu nối):
    - **Bond (5 cặp)**: `mt518.newm → mt598.222` (`20C::PREV ← 20C::SEME`, `20C::RELA ← 20C::TRRF` — spec 20.3 bảng 58, `STP template.go:55`, mẫu thật); `mt518.newm → mt544.link518` (`when: 22H::BUSE=BUYI`) & `mt546.link518` (`when: 22H::BUSE=SELL`) (`20C::RELA ← 20C::TRRF`, `98A::ESET ← 98A::SETT`, `35B ← 35B`, `36B::ESTT ← 36B::CONF`, `FIAC/97A::SAFE ← 70D::REGI` — spec 20.3 bảng 59–60, `researcher-bond` §3.3 & §6, mẫu thật); `mt598.010 → mt598.011` (`20C::RELA ← 20` — spec 20.3 bảng 64, `STP template.go:163`); `mt598.005 → mt598.006` (`20C::PREV ← 20` — spec 20.3 bảng 81, `STP template.go:317`).
    - **Carbon (8 cặp)**: `mt518.newm → mt598.305` & `mt518.corr → mt598.305` (`20C::PREV ← 20C::SEME`, `20C::RELA ← 20C::TRRF` — spec v05 bảng 41/46–47, `STP template.go:71`, mẫu thật); `mt518.newm → mt544.link518` (`BUYI`) & `mt546.link518` (`SELL`) (`20C::RELA ← 20C::TRRF`, `98A::SETT`, `35B`, `36B::SETT`, `FIAC/97A::SAFE ← 70D::REGI` — spec v05 bảng 42–43, mẫu thật); `mt518.newm → mt518.corr` & `mt518.canc` (`20C::PREV ← 20C::SEME`, `20C::TRRF`, `98C::TRAD`, `98A::SETT`, `90B::DEAL`, `19A::SETT`, `22H::BUSE`, `22H::PAYM`, `36B::CONF ← 36B::SETT`, `35B`, `20C::PROC`, `70D::REGI` — spec v05 bảng 44–47, mẫu thật); `mt598.308 → mt598.309` (`20C::RELA ← 20` — spec v05 bảng 49, `STP template.go:346`); `mt598.005 → mt598.006` (`20C::PREV ← 20`, `77E`, `20C::STAT` — spec v05 bảng 51).
    - **CCP (8 cặp)**: `mt598.911 → 912`, `mt598.907 → 908`, `mt598.909 → 910` (`20C::RELA ← 20` — BRD + golden test + `i598_cancel.tmpl`); `mt103.margwith → mt900.margwith` (`21 ← 20`, `25 ← 50K`, `32A ← 32A`) & `mt198.rejt` (`20C::RELA ← 20`); `mt103.setltrnf → mt900.setltrnf` (`21 ← 20`, `25 ← 50K`, `32A ← 32A`), `mt910.setltrnf` (`21 ← 20`, `25 ← 59`, `32A ← 32A`) & `mt198.rejt` (`20C::RELA ← 20`) — `BPM-CCP-BE classify/extract.go:49,64`, BRD + golden test.
- **Kiểm lỗi mức tập điện (`js/model/batch-message-checks.js` — `FinBatchCheck`)**: chạy sau `FinValidate.check` trên danh sách đã nạp (bỏ qua ACK và bản sao echo đi kèm ACK):
  - `fin.dup-ref` (warn): hai điện gửi (`I`, không phải bản copy VSD mang MIR) khác nội dung nhưng trùng `:20:` hoặc `:20C::SEME` (nguyên nhân thường gặp gây NAK `T98`).
  - `fin.dup-msg` (warn): hai điện có nội dung giống hệt nhau.
- **Chế độ Đọc — sắp xếp, tổng hợp, thao tác nhanh**:
  - Bảng danh sách hỗ trợ bấm tiêu đề cột để sắp xếp tăng/giảm (`#`, `I/O`, `MT`, `Loại`, `Tham chiếu`, `Ngày`, `Mã CK`, `Lỗi`), lọc nhanh `I/O` và `★ Của mình`, phím tắt `F8`/`Shift+F8` nhảy tới điện lỗi tiếp theo/trước đó, nút `?` mở gợi ý cú pháp tìm kiếm, click `🔍` ở dòng field để lọc nhanh theo giá trị.
  - Thanh tổng hợp `FinTotals` (`js/model/message-totals.js`) dưới bảng danh sách tách tổng khối lượng `:36B:` (theo đơn vị) và tổng tiền `:19A:`/`:32A:` (theo tiền tệ, tách Mua/Bán hoặc Ghi có/Ghi nợ) **theo từng loại MT** (gồm mã con của 598, vd `598.903`) trên các điện đang lọc — không cộng gộp qua nhiều loại điện. Bỏ qua ACK, bản sao echo và các bản MT518 đã bị thay/huỷ (cùng `20C::TRRF` + `22H::BUSE` chỉ tính bản cuối; bản cuối `CANC` thì không tính). 1 loại điện ⇒ giữ câu chữ gọn; ≥ 2 loại ⇒ liệt kê từng nhóm `518 (1): … | 544 (1): …`.
  - Pane Chi tiết bổ sung nút `✎ Mở trong Tạo điện` (`FinReply.buildEdit`, cho mọi điện không phải ACK trong catalog, bảo vệ BIC ⚙), `⇄ So với mẫu`, `🔒 Chép đã che`, `⬇ .fin`, và `⊟ Thu gọn / ⊞ Mở rộng tất cả sequence`.
- **Chế độ Tra cứu (`?mode=ref`, `js/ui/reference-mode-entry.js`, `js/ui/reference-telex-lab.js`)**: 4 tab con khai thác trực tiếp dữ liệu catalog đang có — **Danh mục điện** (78 loại + cây M/O + format + enum + nút mở Tạo điện), **NAK 405 & Từ điển Tag**, **Tiếng Việt ⇄ Telex** (chuyển 2 chiều live, đếm độ dài sau mã hoá, kiểm SWIFT X và lỗi `?...?`), và **Lệch Spec & Bug**.
- **Nâng cấp Đối soát, Thống kê, So sánh & Tạo điện QA**:
  - **Đối soát**: thêm ô lọc nhóm, tách 2 chip thời gian riêng (`⏱ ACK …` vàng khi > 60 s và `↔ …` đầu → cuối nhóm luôn màu phụ; CSV tách 2 cột `Gửi → ACK/NAK` và `Đầu → cuối nhóm`, ô không tính được để trống), và nút `⇄ So sánh` mở trực tiếp 2 điện đầu tiên trong thẻ nhóm.
  - **Thống kê**: bổ sung bảng theo **Mã CK (`:35B:`)** và **Mã lỗi NAK (`405`)** + xuất `📋 Chép Markdown` / `⬇ CSV`.
  - **So sánh**: bổ sung `📋 Chép MD` / `⬇ CSV` (tôn trọng "Che dữ liệu" qua `FinLink.maskPair`).
  - **Tạo điện (`js/model/compose-qa-tools.js` — `FinComposeQa`)**: thêm công tắc `Chuẩn Spec` (chuyển xem trước giữa dạng hệ thống và chuẩn Spec VSD cho loại có `dev[]`) và menu `🧪 Chèn lỗi test…` cho QA UAT (để trống 1 field bắt buộc, ISIN sai check digit, `SETT < TRAD`, ký tự ngoài SWIFT X, tạo cặp NAK `[T98]` kèm echo).
- **Kịch bản UAT (`?mode=compose&view=scenario`, `js/catalog/uat-scenario-steps-data.js` — `FinScenarioData`, `js/model/uat-scenario-builder.js` — `FinScenario`, `js/ui/compose-scenario-panel.js` — `FinScenarioPanel`)**: view con trong **Tạo điện** (ngã rẽ N4) sinh đủ luồng điện liên kết từ 1 điện mở đầu (form đang soạn hoặc nút `🎬 Sinh cả luồng` ở pane Chi tiết của chế độ Đọc). Dùng lại `FinReply.buildReply` (có fallback nối `flow.by` cho `598.000` / Bond `518 CANC`), `FinComposeForm.composeOpts`, `FinCompose.compose`, và `Zip` dùng chung từ `src/one-editor/js/core/zip-archive-deflate-raw.js` (tải file `fin-uat-<scenarioId>.zip` chia thư mục `Send/` và `Receive/`, mở lại được bằng `📂 Mở file…`). Cấp tham chiếu và tên file không trùng, giờ tăng dần, gắn nhãn `⚑ chưa đối chiếu mẫu thật` cho bước `sampled: false`, giữ nhãn cố định "Chỉ dùng UAT/simulator". **21 nhánh**: Bond & Carbon `mt518.newm` (Đủ · NAK `[T98]` · Mình từ chối `598 REJT` · VSD báo không hợp lệ `598.000` · Huỷ `518 CANC` · Lệch số lượng · Thiếu `544/546`, tự chọn `544` cho `BUYI` và `546` cho `SELL`), CCP `mt103.margwith` (Đủ `900` · Từ chối `198`), `mt103.setltrnf` (Đủ 2 chân `900+910` · 1 chân · Từ chối `198`), `mt598.911` (Xác nhận · Xác nhận rồi huỷ `912`). Không đưa vào link chia sẻ ở bản đầu.
- **Mở thư mục chỉ đọc (`js/ui/folder-file-reader.js` — `FinFolderReader`, `js/ui/folder-open-and-rescan.js` — `FinFolder`)**: duyệt đệ quy và nạp mọi file `*.fin*` (riêng tab **CCP** nạp thêm `.csv` và `FinZip.extract(..., { includeCsv: true })`), không bao giờ ghi/sửa/xoá file trên đĩa. Đường chính `showDirectoryPicker` lưu cache `{lastModified, size, text}` theo tab để `🔄 Quét lại` chỉ đọc file mới hoặc thay đổi. Thư mục lớn đọc theo lô `setTimeout`, trần mềm 5.000 file / 50 MB hỏi xác nhận trước khi tiếp tục (Huỷ ⇒ vẫn nạp phần đã tìm thấy tới ngưỡng); câu trả lời nhớ theo thư mục đang mở, tự quét không hỏi lại, chỉ `Quét lại` bằng tay sau khi Huỷ mới hỏi lại. Mở/quét lại thay nội dung ô Đọc ⇒ phần người dùng đã sửa được giữ cho nút `↶`. Đổi BIC ⚙ ⇒ chế độ đang mở (Đối soát, Thống kê…) vẽ lại theo BIC mới.
- **Tự quét thư mục (`js/ui/folder-watch.js` — `FinFolderWatch`)**: chỉ hiện khi trình duyệt hỗ trợ `showDirectoryPicker` và đang mở thư mục. Vòng lặp `setTimeout` (không dùng `setInterval`) sau khi lần quét trước hoàn tất, độ trễ tối thiểu `max(chu kỳ, 10 × thời gian vừa quét)`. Chu kỳ `15 / 30 / 60` giây (mặc định 30, nhớ ở `localStorage` khoá `watchSec`; trạng thái bật/tắt không lưu). Quét lặng (`quiet`): không phân tích lại nếu không đổi, giữ điện đang chọn theo `raw` + thứ tự xuất hiện (không theo chỉ số), giữ vị trí cuộn danh sách / chi tiết / chế độ đang mở, con trỏ trong ô dữ liệu (theo đoạn chữ quanh nó) và pane điện thoại; chế độ không dùng dữ liệu Đọc (Tạo điện, Tra cứu, So sánh) không vẽ lại nên không mất con trỏ (hook `refresh` của `registerMode`). Gõ, đổi tab hoặc tắt tự quét trong lúc đang đọc ⇒ bỏ kết quả lần quét đó, không ghi đè. Người dùng đang sửa ô dữ liệu ⇒ tạm dừng kèm nút `Tiếp tục` (nạp lại thư mục, bản sửa vẫn giữ ở `↶`). Đánh dấu điện mới bằng chấm `.new-dot` và đếm `N mới` + nút `Đã xem`; dấu mới và cảnh báo nhớ theo `raw`, cộng dồn qua các lần quét tới khi bấm `Đã xem`. Báo NAK mới / điện lỗi mới (trì hoãn cảnh báo nếu file vừa đổi < 2 giây để tránh báo giả lúc đang ghi dở; điện không đổi sau 2 giây tính theo đồng hồ máy đang xem thì báo luôn, phòng máy chủ file chạy nhanh giờ) bằng thanh cảnh báo đỏ bấm nhảy tới điện + số `(N)` trên tiêu đề tab (xoá khi quay lại tab / đã xem). Tự dừng khi mất quyền đọc, 3 lỗi liên tiếp, mở thư mục khác; đổi tab thì tạm dừng và quay lại thì chạy tiếp.
- **CCP đối soát ký quỹ kèm CSV (`js/parser/ccp-margin-csv-parser.js` — `FinCcpCsv`, `js/ui/ccp-attachment-store.js` — `FinAttach`, `js/model/ccp-margin-reconciliation.js` — `FinCcpMargin`, `js/ui/ccp-margin-panel.js` — `FinCcpMarginPanel`)**:
  - Chỉ hoạt động ở tab **CCP** (qua Mở file, kéo-thả, thư mục, zip); tab Bond và Carbon không đổi hành vi khi thả nhầm `.csv`. Trần **5 MB/file**.
  - **Chỉ giữ trong RAM** theo tab (`FinAttach`), không ghi `localStorage`/`IndexedDB`, không vào link chia sẻ (`#pako:`, hiện note `"N file CSV không đi theo link."`) hay JSON export. Bật **Che dữ liệu** che tài khoản, `MA_TVBT`, `MA_NHLKTT`, `ref`, tên file CSV và `scope` của 913 ở cả bảng ngày lẫn chi tiết CSV.
  - Nhận loại **theo header** (không theo tên file): CSV `903` (`MA_TVBT,MA_NHLKTT,SO_TK,NVKQ_T1,NVKQ_T,TONG_NVKQ`, kiểm `NVKQ_T1 + NVKQ_T = TONG_NVKQ` mức `warn`) và CSV `913` (`MA_TVBT,LOAI_TK,SO_DU_DAU_NGAY,PS_TANG,PS_GIAM,SO_DU_CUOI_NGAY`, kiểm `đầu + tăng − giảm = cuối` mức `warn` kèm nhãn `⚑ chưa đối chiếu mẫu thật`). Header lạ (gồm `000201` dùng `;`, ngoài phạm vi) bị bỏ qua kèm số đếm; ô trống/không phải số/sai số cột báo lỗi đúng dòng (`error`). Dùng số thập phân chính xác `BigInt`.
  - **Luật N2 (`:32A:` ↔ CSV)**: chỉ hiện trung tính `khớp theo tổng` / `khớp theo dòng <tài khoản>` / `khớp theo tổng và dòng` / `không khớp cách nào` — **không** gắn mức lỗi hay cảnh báo.
  - **Gợi ý `903 ↔ 911`**: đối chiếu `70E::SPRO` của 911 (dòng ngày lập, tài khoản, số tiền, cờ đủ/thiếu) với `98A::PREP`, `:59:`, `:32A:` (hoặc dòng CSV) của 903 — chỉ hiển thị nhãn `~ gợi ý`, **không** tính vào trạng thái nhóm `FinFlow`.
  - **Bảng "Ký quỹ theo ngày"** ở chế độ Đối soát của tab CCP (5 cột `903 · 911 · 910 · 900 · 913`, ô số bấm được để nhảy về đúng điện; mobile cuộn ngang trong khung). Kho `C:\_BPM_CCP\BPM-CCP-BE\local`: 7 CSV (`5` nhận diện `903`, `2` bỏ qua `000201`), `3` nối được `903` (`2` khớp một dòng, `1` khớp tổng), `0` lỗi dòng.
- **Chép / in bản diễn giải 1 điện (`js/model/message-explain-document.js` — `FinExplainDoc`, `js/ui/message-explain-export-menu.js` — `FinExplainMenu`)**: nút `📄 Diễn giải ▾` ở pane Chi tiết gồm `Chép Markdown` và `In / PDF`. Tái dùng `FinExplain.header`, `FinExplain.fields`, `FinExplain.summary`, `FinFormats.seq`; bỏ dòng `16R`/`16S` thay bằng tiêu đề nhóm theo đường dẫn sequence; giải telex tiếng Việt; thoát `\`, `&`, `<`, `>`, `|`, xuống dòng (`<br>`) để không vỡ bảng Markdown. In đổ vào `#printSheet` (1 bảng gọn với dòng nhóm sequence, `@media print` A4 dọc ép nền trắng chữ đen kể cả giao diện tối), tạm đặt `document.title` = `MT<loại>_<ref>` rồi trả lại ở `afterprint`. CSS in chỉ áp khi `html` có class `print-msg` (gỡ cùng nội dung tờ in ở `afterprint`) nên `Ctrl+P` của trình duyệt vẫn in trang bình thường. Luôn thay BIC ⚙ bằng `VSDDEMXX`; khi bật **Che dữ liệu** thì dựng từ bản đã che (chặn nếu đổi số điện).
- **M/O**: field trong `body` là bắt buộc trừ khi có trong `opt`; `opt` chứa `"SEQ/"` = cả sequence tuỳ chọn. Field trong `empty` được phép rỗng (vd `:20C::PREV//` của MT518 mới).
- **Dữ liệu giả**: BIC thành viên chỉ `VSDDEMXX`; BIC VSD/CCP giữ nguyên; tài khoản `DEM` + số; mã `DEMB2601` (trái phiếu), `DEMC2601` (tín chỉ), `DEMQ26` (hạn ngạch), `DEMF2601` (CCP); tên `DEMO …`; email `demo(at)example.com`. Test `catalog-schema.test.js` chặn BIC khác và tên công ty.
- **Ký tự**: tiếng Việt viết telex `?OO?` (vd `G?UWR?I`); độ dài tính sau khi mã hoá. `?_92?` spec = `\`, cả 3 hệ thống = `"` ⇒ giải mã theo hệ thống, cảnh báo `*.dev.char-92`.
- **NAK 405** — mã lỗi (spec 20.3 bảng 114): T00, T02, T31, T32, T33, T38, T44, T75, T83, T84, T98, C01–C05 (nghĩa VI/EN trong `FinFormats.nak`).

### 4.1 Lệch đã biết (spec ↔ hệ thống, bug hệ thống)

Không sửa hệ thống ở tool này; tool ghi nhận để người dùng hiểu vì sao điện do hệ thống sinh bị cảnh báo. Mặc định tạo điện theo cột "Hệ thống", trừ dòng `*.bug.*`.

| ruleId | Loại điện | Spec | Hệ thống / điện thật | Ghi chú |
|---|---|---|---|---|
| `bond.dev.001-missing-94d-city` | mt598.001.open | `:94D::CITY//VN/DEMO CITY` | Không có trường 94D | Spec bắt buộc :94D::CITY trong REGDET; template code không gửi. |
| `bond.dev.003-no-template` | mt598.003 | MT598 003 theo bảng 109 | Template rỗng | Code chưa có template cho yêu cầu báo cáo Bond; điện dựng theo spec. |
| `bond.dev.005-77e` | mt598.005, mt598.006 | `:77E:CAINFO` | `:77E:TRADE` | Spec dùng CAINFO kèm tham số báo cáo; code ghi TRADE, không có tham số. |
| `bond.dev.006-missing-stat` | mt598.006 | `:20C::STAT//CA069DEM0001` | Không có 20C::STAT | Code huỷ xác nhận không gửi tên tệp báo cáo. |
| `bond.dev.010-spro-lines` | mt598.010 | 5 dòng: ngày GD, ngày TT, số TK, tổng tiền, ghi chú | 6 dòng: thêm tổng giá trị trước ghi chú | Code thêm dòng tổng giá trị nên ghi chú thành dòng 6. |
| `bond.dev.201-itype-location` | mt598.201 | Không có 95R::ITYP | `:95R::ITYP trong REGDET` | Spec không có 95R::ITYP; code gửi thêm tiêu chí nhà đầu tư chuyên nghiệp. |
| `bond.dev.203-genl-fields` | mt598.203 | `:94G::PTYP// :94G::JOBT// :94G::DAAS//` | `:97A::SAFE// :95Q::INVE// :70E::ADTX//` | Spec điều chỉnh qua 94G PTYP/JOBT/DAAS; code gửi tài khoản, tên và 70E ADTX. |
| `bond.dev.22h-single-colon` | mt598.001.open, mt598.001.close | `:22H::ACCT//` | `:22H:ACCT//` | Code ghi 22H thiếu một dấu hai chấm trước qualifier (cả AOPE lẫn ACLS). |
| `bond.dev.518-tpro` | mt518.newm | `:70E::SPRO//` | `:70E::TPRO//` | Spec ghi 70E::SPRO; điện thật dùng 70E::TPRO. |
| `bond.dev.540-95s-single-slash` | mt540 | `:95S::ALTE//VISD/IDNO/VN/000000000001` | `:95S::ALTE/VISD/IDNO/VN/000000000001` | MT540 ghi 95S một gạch (đúng cú pháp SWIFT có DSS); điện MT598 ghi hai gạch. |
| `bond.dev.542-prev-on-newm` | mt542 | Chỉ có 20C::PREV khi 23G=CANC | `:20C::PREV//<chính SEME> khi NEWM` | Code luôn gửi PREV bằng chính số SEME dù là điện mới. |
| `bond.dev.567-link-598` | mt567 | `:13A::LINK//564` | `:13A::LINK//598` | Code chỉ xử lý MT567 trả lời MT598 005/006; MT567 cho đợt quyền (LINK 564/565) chưa được đọc. |
| `bond.dev.70d-single-colon` | mt598.201, mt598.203 | `:70D::REGI//PINV` | `:70D:REGI//PINV` | Code ghi 70D thiếu một dấu hai chấm. |
| `bond.dev.98c-fraction` | mt518.newm | `:98C::TRAD//20260102093000` | `:98C::TRAD//20260102093000.000000` | Spec 8!n6!n; điện thật thêm phần lẻ giây. |
| `bond.dev.ack-a21` | (cả profile) | `{1:A21…}` | `{1:F21…}` | Ví dụ trong spec dùng A21; điện ACK/NAK thật và code chỉ dùng F21. |
| `bond.dev.affm-bic` | mt518.newm, mt518.canc | `:95R::AFFM//VSDSVN18` | `:95R::AFFM//VSDSVN01` | Spec ghi bên xác nhận VSDSVN18; điện thật dùng BIC của kết nối (VSDSVN01). Chỉ để tham khảo. |
| `bond.dev.b2-receiver-length` | (cả profile) | `{2:I598VSDSVN01AXXXN}` | `{2:I598VSDSVN01XXXN}` | Spec ghi địa chỉ nhận 12 ký tự; điện thật gửi đi phần lớn dùng 11 ký tự (template code 540/542, 598 001 mở/đóng tài khoản, Carbon 598 320 dùng 12). Parser nhận cả hai. |
| `bond.dev.char-92` | (cả profile) | \ → ?_92? | " → ?_92? | Spec mã hoá dấu \ thành ?_92?; cả 3 hệ thống lại mã hoá dấu " thành ?_92?. Khi giải mã ưu tiên theo code. |
| `bond.dev.fixed-isn-chk` | (cả profile) | Session/ISN tăng dần, CHK tính theo nội dung | Session/ISN và CHK là hằng số trong template | Code ghi cố định session/ISN ở block 1 và CHK ở block 5; VSD không kiểm hai giá trị này. |
| `bond.dev.stat-qualifier` | mt598.222 | `:20C::STAT//DEMB2601-000001` | `:20C::RELA//DEMB2601-000001` | Spec ghi mã giao dịch ở 20C::STAT, code dùng 20C::RELA. |
| `bond.dev.trade-confirm-subcode` | mt598.222 | `:12:208` | `:12:222` | Spec dùng mã con 208, code dùng 222; điện thật còn có 305 kèm :77E::PROC//TRADE. Parser nhận cả ba. |
| `carbon.dev.007-spro-single-colon` | mt598.007 | `:70E::SPRO//ALOW` | `:70E:SPRO//ALOW` | Điện thật ghi 70E thiếu một dấu hai chấm. |
| `carbon.dev.303-issu` | mt598.303 | `:98A::PREP//20260102` | `:98A::ISSU//20200101` | Spec chỉ có 98A::PREP (tuỳ chọn); code gửi 98A::ISSU. |
| `carbon.dev.542-prev-on-newm` | mt542 | Chỉ có 20C::PREV khi 23G=CANC | `:20C::PREV//<chính SEME> khi NEWM` | Code luôn gửi PREV bằng chính số SEME dù là điện mới. |
| `carbon.dev.546-empty-link` | mt546.withdraw | `:13A::LINK//598` | `:13A::LINK//` | Điện rút ký gửi thật để trống 13A::LINK; spec ghi 542 hoặc 598. |
| `carbon.dev.98c-fraction` | mt518.newm, mt518.corr, mt518.canc | `:98C::TRAD//20260102093000` | `:98C::TRAD//20260102093000.000000` | Spec 8!n6!n; điện thật thêm phần lẻ giây. |
| `carbon.dev.ack-a21` | (cả profile) | `{1:A21…}` | `{1:F21…}` | Ví dụ trong spec dùng A21; điện ACK/NAK thật và code chỉ dùng F21. |
| `carbon.dev.allocation-subcode` | mt598.308, mt598.309 | `:12:010 / :12:011` | `:12:308 / :12:309` | Spec Carbon dùng 010/011 như Bond; code Carbon dùng 308/309. |
| `carbon.dev.b2-receiver-length` | (cả profile) | `{2:I598VSDSVN03AXXXN}` | `{2:I598VSDSVN03XXXN}` | Spec ghi địa chỉ nhận 12 ký tự; điện thật gửi đi phần lớn dùng 11 ký tự (template code 540/542, 598 001 mở/đóng tài khoản, Carbon 598 320 dùng 12). Parser nhận cả hai. |
| `carbon.dev.char-92` | (cả profile) | \ → ?_92? | " → ?_92? | Spec mã hoá dấu \ thành ?_92?; cả 3 hệ thống lại mã hoá dấu " thành ?_92?. Khi giải mã ưu tiên theo code. |
| `carbon.dev.custody-receiver` | mt540, mt542 | `{2:I540VSDSVN03XXXXN} {2:I542VSDSVN03XXXXN}` | `{2:I540VSDSVN02XXXXN} {2:I542VSDSVN01XXXXN}` | Code dùng chung template Bond: MT540 gửi VSDSVN02, MT542 gửi VSDSVN01, không gửi VSDSVN03. |
| `carbon.dev.fixed-isn-chk` | (cả profile) | Session/ISN tăng dần, CHK tính theo nội dung | Session/ISN và CHK là hằng số trong template | Code ghi cố định session/ISN ở block 1 và CHK ở block 5; VSD không kiểm hai giá trị này. |
| `carbon.dev.report-subcode` | mt598.320 | `:12:003` | `:12:320` | Spec dùng mã con 003; code và điện thật dùng 320. |
| `carbon.dev.transfer-close-subcode` | mt598.115 | `:12:001` | `:12:115` | Spec dùng mã con 001 kèm TBAC; code và điện thật dùng 115. |
| `ccp.dev.98a-single-colon` | mt598.916 | `:98A::PREP//20260102` | `:98A:PREP//20260102` | Mẫu BRD ghi 98A một dấu hai chấm; parser chấp nhận cả hai dạng. |
| `ccp.dev.ascii-only` | (cả profile) | Bộ ký tự SWIFT X | Chỉ ASCII 0x20–0x7E, không dòng trống cuối | Renderer từ chối ký tự ngoài ASCII in được và không thêm xuống dòng cuối file. |
| `ccp.dev.char-92` | (cả profile) | \ → ?_92? | " → ?_92? | Giống VSDC: code mã hoá dấu " thành ?_92?. |
| `bond.bug.005-006-stray-16s-stat` | mt598.005, mt598.006 | 20C::STAT, 25D::STAT nằm trực tiếp trong GENL | `:16S:STAT không có :16R:STAT` | Template code đóng khối STAT chưa từng mở, làm lệch cây sequence; mặc định dùng dạng đúng spec. |
| `bond.bug.010-77e-literal` | mt598.010 | `:77E:CASH` | `:77E::CASH//abc` | Template code ghi cứng chuỗi thử nghiệm; mặc định dùng dạng đúng spec. |
| `carbon.bug.309-empty-reas` | mt598.309 | `:70D::REAS//DEMO REASON` | `:70D::REAS//` | Template code không có chỗ điền lý do nên luôn gửi 70D::REAS rỗng; mặc định có lý do. |
| `carbon.bug.close-account-bond-template` | mt598.001 | `{2:I598VSDSVN03XXXN}` | `{2:I598VSDSVN01XXXXN}` | Code dùng chung template Bond nên điện mở / đóng tài khoản gửi tới VSDSVN01 và thiếu 94D::CITY; mặc định dùng dạng đúng spec Carbon. |

## 5. Catalog tóm tắt (để duyệt)

78 loại: Bond 29, Carbon 30, CCP 19. "Mẫu thật" = đã đối chiếu điện thật (CCP: mẫu BRD + golden test). Cột cuối là `ruleId` bỏ tiền tố profile.

### 5.1 Bond — VSDSVN01 (29 loại: 13 gửi, 16 nhận)

| # | id | MT | Chiều | Tên | Khoá nhận dạng | Mẫu thật | Lệch / bug (ruleId) |
|---|---|---|---|---|---|---|---|
| 1 | `bond.mt524` | 524 | gửi | Yêu cầu phong toả / giải toả trái phiếu | `I524` | **chưa** | — |
| 2 | `bond.mt540` | 540 | gửi | Yêu cầu ký gửi trái phiếu | `I540` | có | `dev.540-95s-single-slash` |
| 3 | `bond.mt542` | 542 | gửi | Yêu cầu rút trái phiếu | `I542` | **chưa** | `dev.542-prev-on-newm` |
| 4 | `bond.mt598.001.close` | 598 001 | gửi | Yêu cầu đóng tài khoản giao dịch | `I598` `:12:001` `:22H::ACCT//ACLS` | **chưa** | `dev.22h-single-colon` |
| 5 | `bond.mt598.001.open` | 598 001 | gửi | Yêu cầu mở tài khoản giao dịch | `I598` `:12:001` `:22H::ACCT//AOPN\|AOPE` | có | `dev.22h-single-colon`, `dev.001-missing-94d-city` |
| 6 | `bond.mt598.003` | 598 003 | gửi | Yêu cầu tra xuất báo cáo nghiệp vụ | `I598` `:12:003` | **chưa** | `dev.003-no-template` |
| 7 | `bond.mt598.005` | 598 005 | gửi | Xác nhận danh sách phân bổ quyền | `I598` `:12:005` | **chưa** | `dev.005-77e`, `bug.005-006-stray-16s-stat` |
| 8 | `bond.mt598.006` | 598 006 | gửi | Huỷ xác nhận danh sách phân bổ quyền | `I598` `:12:006` | **chưa** | `dev.005-77e`, `dev.006-missing-stat`, `bug.005-006-stray-16s-stat` |
| 9 | `bond.mt598.010` | 598 010 | gửi | Thông báo kết quả phân bổ tiền, TPRL cho NĐT | `I598` `:12:010` | **chưa** | `bug.010-77e-literal`, `dev.010-spro-lines` |
| 10 | `bond.mt598.011` | 598 011 | gửi | Huỷ thông báo kết quả phân bổ | `I598` `:12:011` | **chưa** | — |
| 11 | `bond.mt598.201` | 598 201 | gửi | Đăng ký tài khoản lưu ký TPRL | `I598` `:12:201` | có | `dev.70d-single-colon`, `dev.201-itype-location` |
| 12 | `bond.mt598.203` | 598 203 | gửi | Điều chỉnh thông tin nhà đầu tư | `I598` `:12:203` | có | `dev.70d-single-colon`, `dev.203-genl-fields` |
| 13 | `bond.mt598.222` | 598 222 | gửi | Chấp thuận / từ chối KQGD TPRL | `I598` `:12:222\|208\|305` | có | `dev.trade-confirm-subcode`, `dev.stat-qualifier` |
| 14 | `bond.mt508` | 508 | nhận | Xác nhận chuyển đổi số dư (phong toả / tạm giữ) | `O508` | **chưa** | — |
| 15 | `bond.mt518.canc` | 518 | nhận | Thông báo loại bỏ thanh toán giao dịch TPRL | `O518` `:23G:CANC` | **chưa** | `dev.affm-bic` |
| 16 | `bond.mt518.newm` | 518 | nhận | Thông báo KQGD và nghĩa vụ thanh toán TPRL | `O518` `:23G:NEWM` | có | `dev.affm-bic`, `dev.98c-fraction`, `dev.518-tpro` |
| 17 | `bond.mt544.link518` | 544 | nhận | Ghi tăng TPRL cho bên mua | `O544` `:13A::LINK//518` | có | — |
| 18 | `bond.mt544.link540` | 544 | nhận | Xác nhận ký gửi trái phiếu thành công | `O544` `:13A::LINK//540` | **chưa** | — |
| 19 | `bond.mt546.link518` | 546 | nhận | Ghi giảm TPRL bên bán | `O546` `:13A::LINK//518` | có | — |
| 20 | `bond.mt546.link542` | 546 | nhận | Xác nhận rút / chuyển khoản trái phiếu thành công | `O546` `:13A::LINK//542\|598` | **chưa** | — |
| 21 | `bond.mt548` | 548 | nhận | Từ chối yêu cầu lưu ký / phong toả | `O548` | **chưa** | — |
| 22 | `bond.mt564` | 564 | nhận | Thông báo đợt thực hiện quyền | `O564` | **chưa** | — |
| 23 | `bond.mt567` | 567 | nhận | Trạng thái xử lý xác nhận quyền | `O567` | **chưa** | `dev.567-link-598` |
| 24 | `bond.mt568` | 568 | nhận | Thông tin bổ sung đợt thực hiện quyền | `O568` | **chưa** | — |
| 25 | `bond.mt598.000` | 598 000 | nhận | Thông báo KQGD TPRL không hợp lệ | `O598` `:12:000` | **chưa** | — |
| 26 | `bond.mt598.002` | 598 002 | nhận | Kết quả mở / đóng tài khoản giao dịch | `O598` `:12:002` | **chưa** | — |
| 27 | `bond.mt598.201.confirm` | 598 201 | nhận | Kết quả đăng ký tài khoản lưu ký TPRL | `O598` `:12:201` | **chưa** | — |
| 28 | `bond.mt598.203.confirm` | 598 203 | nhận | Kết quả điều chỉnh thông tin nhà đầu tư | `O598` `:12:203` | **chưa** | — |
| 29 | `bond.ack` | F21 | nhận | ACK / NAK của VSD (F21) | `F21` | có | — |

### 5.2 Carbon — VSDSVN03 (30 loại: 13 gửi, 17 nhận)

| # | id | MT | Chiều | Tên | Khoá nhận dạng | Mẫu thật | Lệch / bug (ruleId) |
|---|---|---|---|---|---|---|---|
| 1 | `carbon.mt540` | 540 | gửi | Yêu cầu ký gửi hạn ngạch / tín chỉ | `I540` | **chưa** | `dev.custody-receiver` |
| 2 | `carbon.mt542` | 542 | gửi | Yêu cầu rút hạn ngạch / tín chỉ | `I542` | **chưa** | `dev.custody-receiver`, `dev.542-prev-on-newm` |
| 3 | `carbon.mt598.001` | 598 001 | gửi | Yêu cầu mở / đóng tài khoản giao dịch | `I598` `:12:001` `:22H::ACCT//AOPN\|AOPE\|ACLS` | **chưa** | `bug.close-account-bond-template` |
| 4 | `carbon.mt598.005` | 598 005 | gửi | Xác nhận số dư hạn ngạch / tín chỉ | `I598` `:12:005` | **chưa** | — |
| 5 | `carbon.mt598.006` | 598 006 | gửi | Huỷ xác nhận số dư hạn ngạch / tín chỉ | `I598` `:12:006` | **chưa** | — |
| 6 | `carbon.mt598.112` | 598 112 | gửi | Chuyển khoản để điều chỉnh loại hình tổ chức | `I598` `:12:112` | **chưa** | — |
| 7 | `carbon.mt598.115` | 598 115 | gửi | Chuyển khoản toàn bộ và đóng tài khoản | `I598` `:12:115\|001` `:22H::ACCT//TBAC` | có | `dev.transfer-close-subcode` |
| 8 | `carbon.mt598.301` | 598 301 | gửi | Đăng ký tài khoản lưu ký các-bon | `I598` `:12:301` | có | — |
| 9 | `carbon.mt598.303` | 598 303 | gửi | Yêu cầu điều chỉnh loại tài khoản các-bon | `I598` `:12:303` | có | `dev.303-issu` |
| 10 | `carbon.mt598.305` | 598 305 | gửi | Chấp thuận / từ chối nghĩa vụ thanh toán carbon | `I598` `:12:305` | có | — |
| 11 | `carbon.mt598.308` | 598 308 | gửi | Thông báo kết quả phân bổ carbon cho nhà đầu tư | `I598` `:12:308\|010` | có | `dev.allocation-subcode` |
| 12 | `carbon.mt598.309` | 598 309 | gửi | Huỷ thông báo phân bổ carbon | `I598` `:12:309\|011` | **chưa** | `dev.allocation-subcode`, `bug.309-empty-reas` |
| 13 | `carbon.mt598.320` | 598 320 | gửi | Yêu cầu tra xuất báo cáo carbon | `I598` `:12:320\|003` | có | `dev.report-subcode` |
| 14 | `carbon.mt508` | 508 | nhận | Xác nhận phong toả / giải toả hạn ngạch / tín chỉ | `O508` | **chưa** | — |
| 15 | `carbon.mt518.canc` | 518 | nhận | Thông báo loại bỏ thanh toán giao dịch carbon | `O518` `:23G:CANC` | có | `dev.98c-fraction` |
| 16 | `carbon.mt518.corr` | 518 | nhận | Điều chỉnh thông báo KQGD carbon | `O518` `:23G:NEWM` `:20C::PREV//*` | có | `dev.98c-fraction` |
| 17 | `carbon.mt518.newm` | 518 | nhận | Thông báo KQGD và nghĩa vụ thanh toán carbon | `O518` `:23G:NEWM` | có | `dev.98c-fraction` |
| 18 | `carbon.mt544.link518` | 544 | nhận | Ghi tăng hạn ngạch / tín chỉ cho bên mua | `O544` `:13A::LINK//518` | có | — |
| 19 | `carbon.mt544.link540` | 544 | nhận | Xác nhận ký gửi hạn ngạch / tín chỉ | `O544` `:13A::LINK//540` | có | — |
| 20 | `carbon.mt546.link518` | 546 | nhận | Ghi giảm hạn ngạch / tín chỉ bên bán | `O546` `:13A::LINK//518` | có | — |
| 21 | `carbon.mt546.withdraw` | 546 | nhận | Ghi giảm do rút / chuyển khoản / huỷ mã | `O546` `:13A::LINK//542\|598\|` | có | `dev.546-empty-link` |
| 22 | `carbon.mt548` | 548 | nhận | Từ chối yêu cầu chuyển khoản / lưu ký | `O548` | **chưa** | — |
| 23 | `carbon.mt598.000` | 598 000 | nhận | Thông báo KQGD carbon không hợp lệ | `O598` `:12:000` | **chưa** | — |
| 24 | `carbon.mt598.002` | 598 002 | nhận | Kết quả mở / đóng tài khoản giao dịch | `O598` `:12:002` | **chưa** | — |
| 25 | `carbon.mt598.007` | 598 007 | nhận | Thông báo mã hạn ngạch đăng ký mới | `O598` `:12:007` | có | `dev.007-spro-single-colon` |
| 26 | `carbon.mt598.008` | 598 008 | nhận | Thông báo mã tín chỉ đăng ký mới | `O598` `:12:008` | **chưa** | — |
| 27 | `carbon.mt598.100` | 598 100 | nhận | Thông báo huỷ đăng ký mã tín chỉ | `O598` `:12:100` | có | — |
| 28 | `carbon.mt598.116` | 598 116 | nhận | Kết quả điều chỉnh loại tài khoản các-bon | `O598` `:12:116` | **chưa** | — |
| 29 | `carbon.mt598.301.confirm` | 598 301 | nhận | Kết quả đăng ký tài khoản lưu ký các-bon | `O598` `:12:301` | **chưa** | — |
| 30 | `carbon.ack` | F21 | nhận | ACK / NAK của VSD (F21) | `F21` | có | — |

### 5.3 CCP — VSDCCP68 (19 loại: 8 gửi, 11 nhận)

| # | id | MT | Chiều | Tên | Khoá nhận dạng | Mẫu thật | Lệch / bug (ruleId) |
|---|---|---|---|---|---|---|---|
| 1 | `ccp.mt103.margwith` | 103 | gửi | Lệnh rút tiền ký quỹ | `I103` `:70:MARGWITH` | có | — |
| 2 | `ccp.mt103.setltrnf` | 103 | gửi | Lệnh điều chuyển thanh toán | `I103` `:70:SETLTRNF` | có | — |
| 3 | `ccp.mt598.907` | 598 907 | gửi | Xác nhận thanh toán | `I598` `:12:907` | có | — |
| 4 | `ccp.mt598.908` | 598 908 | gửi | Huỷ xác nhận thanh toán | `I598` `:12:908` | có | — |
| 5 | `ccp.mt598.909` | 598 909 | gửi | Xác nhận kết quả phân bổ | `I598` `:12:909` | có | — |
| 6 | `ccp.mt598.910` | 598 910 | gửi | Huỷ xác nhận kết quả phân bổ | `I598` `:12:910` | có | — |
| 7 | `ccp.mt598.911` | 598 911 | gửi | Xác nhận ký quỹ | `I598` `:12:911` | có | — |
| 8 | `ccp.mt598.912` | 598 912 | gửi | Huỷ xác nhận ký quỹ | `I598` `:12:912` | có | — |
| 9 | `ccp.mt198.rejt` | 198 | nhận | Từ chối rút ký quỹ / điều chuyển | `O198` `:23G:REJT` | có | — |
| 10 | `ccp.mt598.903` | 598 903 | nhận | Thông báo nghĩa vụ ký quỹ | `O598` `:12:903` | có | — |
| 11 | `ccp.mt598.913` | 598 913 | nhận | Số dư tài sản ký quỹ cuối ngày | `O598` `:12:913` `:77E:MARGBAL` | có | — |
| 12 | `ccp.mt598.916` | 598 916 | nhận | Giá dịch vụ bù trừ | `O598` `:12:916` | có | `dev.98a-single-colon` |
| 13 | `ccp.mt900.margclos` | 900 | nhận | Thông báo tất toán ký quỹ | `O900` `:72:MARGCLOS` | có | — |
| 14 | `ccp.mt900.margwith` | 900 | nhận | Hoàn thành rút tiền ký quỹ | `O900` `:72:MARGWITH` | có | — |
| 15 | `ccp.mt900.setltrnf` | 900 | nhận | Hoàn tất điều chuyển thanh toán (ghi nợ) | `O900` `:72:SETLTRNF` | có | — |
| 16 | `ccp.mt910.margdepo` | 910 | nhận | Nộp tiền ký quỹ thành công | `O910` `:72:MARGDEPO` | có | — |
| 17 | `ccp.mt910.setldepo` | 910 | nhận | Nộp tiền thanh toán thành công | `O910` `:72:SETLDEPO` | có | — |
| 18 | `ccp.mt910.setltrnf` | 910 | nhận | Hoàn tất điều chuyển thanh toán (ghi có) | `O910` `:72:SETLTRNF` | có | — |
| 19 | `ccp.ack` | F21 | nhận | ACK / NAK của CCP (F21) | `F21` | có | — |

## Điện thoại

- Dưới 640px, chế độ **Đọc**: 3 pane `Dữ liệu | Danh sách điện | Chi tiết` (ADR #12), mở vào Danh sách; chạm 1 hàng ⇒ sang Chi tiết; bấm 1 lỗi ⇒ về Dữ liệu, chọn đúng `{line, col}` (không focus, không bật bàn phím). `↗ FIX Parser`, `🔗 Chia sẻ link`, `⚙` vào nút `⋯`. Thanh chọn chế độ ở header chuyển thành dropdown nằm cùng hàng với tab `Bond | Carbon | CCP`.
- Chế độ **Tạo điện**: carousel 2 pane `Form | Xem trước` (switch riêng `cm-switch`), ô nhập 16px (iOS không tự zoom), ô form full width.
- Phone ngang (cao ≤ 500px, màn cảm ứng): Đọc 3 cột, Tạo điện 2 cột. Desktop ≤ 900px: các pane xếp dọc, cuộn trang.
- Dòng thông báo (`#note`) luôn 1 dòng, cắt `…`: desktop dùng chung hàng với nút header, điện thoại 1 hàng riêng; rê chuột (title) hoặc chạm để xem hết. Banner "điện thuộc tab khác" trên điện thoại để nút cạnh chữ. Khung Đọc nhỏ nhất (mẫu lỗi, EN): 320×568 = 236 px, 1200×480 = 270 px.
- Chưa kiểm trên máy iOS/Android thật (chỉ headless `isMobile`).

## Ngoài phạm vi

- File QS004 `.par`, CSV kết quả giao dịch `000201` (21 cột không header; riêng CSV kèm 903/913 đã hỗ trợ ở tab CCP), file API ngân hàng (VCB/BIDV/VietinBank), ISO 20022 MX — đợt sau.
- Ký MAC/CHK thật: block 5 chỉ giữ chỗ như hệ thống đang làm (`{5:{MAC:00000000}{CHK:000000000000}{TNG:}}`), điện tạo ra **chỉ dùng UAT/simulator**.
- Gửi/đặt file vào thư mục STP: tool chỉ tải file về máy, không ghi vào thư mục hệ thống.
- Tạo hàng loạt từ CSV (1 điện/lần + Nhân bản, quyết định 4).
