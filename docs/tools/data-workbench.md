# Tool: Data Workbench (Format · Chuyển đổi · Bảng CSV · So sánh · Format CSS·JS·SQL)

> **Công tắc che dữ liệu (ADR #50):** mặc định **tắt**. Ô `Tính năng che` ở header; tắt ⇒ ẩn nút “Che nhạy cảm” và “Che cột”.

> File chạy: [`tools/data-workbench.html`](../../tools/data-workbench.html) — **FILE SINH RA** từ
> [`src/data-workbench/`](../../src/data-workbench/) bằng `pwsh scripts/build-data-workbench-single-file.ps1` (ADR #7).
> Thay tool cũ `tools/format-json-xml-html.html` (đã xoá 2026-10-28 — link cũ trả 404, dùng `data-workbench.html?tab=format`).
> Luật chung mọi tool: `docs/architecture/`, `docs/security/`, `docs/decisions/`.

## 1. Người dùng & mục đích

Dev/QA/BA cần đọc nhanh payload JSON, file cấu hình XML (`.csproj`, `.config`, `.wsdl`, `.pdm`…) hoặc HTML
bị lỗi cú pháp/1 dòng dài: kiểm tra → biết lỗi ở dòng/cột nào → tự sửa → format → copy/tải về; chuyển dữ liệu
giữa JSON/CSV/XML/YAML/SQL; xem-sửa CSV dạng bảng; so 2 phiên bản; format CSS/JS.
**Dữ liệu không rời máy** — tool có thể dùng với payload nhạy cảm (UAT log, điện tử…).

## 2. Contract (đổi là breaking)

| Giao diện | Hợp đồng |
|-----------|----------|
| URL `?tab=format\|convert\|csv\|diff\|code` | Mở thẳng tab; không có thì mở tab dùng lần trước (localStorage) |
| URL `?demo=json\|xml\|html\|nested\|log\|pii\|schema` | Tab Format: nạp mẫu rồi chạy "Format & sửa lỗi" ngay (`pii` = log chứa JSON/JSON thoát/XML/FIX nhạy cảm; `schema` = mở sẵn thanh Kiểm Schema để kiểm/sinh dữ liệu giả). Không kèm `tab` ⇒ tab Format |
| Link chia sẻ `?tab=<id>#pako:<b64url>` | Nút **🔗 Chia sẻ link** (header) chép link của tab đang mở: `base64url(zlib(JSON {tab, text, text2?, opts}))` — `text2` = bên phải tab So sánh, `opts` = giá trị mọi `select`/`input` trong toolbar tab (trừ mẫu, gửi sang, file) và các tuỳ chọn `[data-wb-opt]` (vd `fmt-fake-n`, `fmt-fake-seed`; **không** bao gồm bảng ánh xạ/thông tin nhạy cảm); Bảng CSV gửi bảng hiện tại (đã sửa) dạng CSV. Dữ liệu nằm **sau `#` ⇒ không gửi lên server** (ADR #9). Nhận thêm `#base64:` (không nén). Mở link ⇒ nạp + chạy ngay, rồi xoá hash khỏi URL (F5 không đè bài). Dán link mới vào thanh địa chỉ (`hashchange`) cũng nạp |
| URL `?data=<text>` | Dữ liệu thô tự soạn (URL-encode), vào tab `?tab=` (mặc định Format) rồi chạy; giá trị bắt đầu `pako:`/`base64:` được giải như link chia sẻ. Đi qua query ⇒ **có gửi lên server** và dễ lỗi 414 khi dài — chỉ dùng cho dữ liệu ngắn, không nhạy cảm |
| Khôi phục bản trước | Nạp link hoặc chọn mẫu khi tab đang có nội dung khác (không phải mẫu) ⇒ giữ bản cũ (nội dung + tuỳ chọn) trong bộ nhớ trang, hiện nút **↶ Khôi phục bản trước**; bấm là trả lại và ẩn nút. Mất khi đóng/F5 trang |
| Dữ liệu mẫu khởi đầu | Tab mở lần đầu mà ô nhập trống (không có nháp) ⇒ tự nạp mẫu `DEMOS` rồi chạy luôn: Format = JSON lỗi · Chuyển đổi = JSON → CSV · Bảng CSV = CSV có lỗi · So sánh = JSON 2 phiên bản · CSS·JS = CSS 1 dòng. Bảng CSV không lưu nháp ⇒ lần nào mở cũng có mẫu. So sánh: dữ liệu gửi sang / thả file vào thay hẳn cặp mẫu chưa sửa (không so với nửa mẫu) |
| Input | Dán text · `<input type=file>` · kéo-thả file vào trang (vào tab đang mở); UTF-8, bỏ BOM. Tab CSV chọn được bảng mã. Ba tab **Bảng CSV**, **Chuyển đổi**, **So sánh** mở/kéo-thả được `.xlsx`/`.xlsm` (≤ 30 MB, `XlsxOpen`, ADR #47): nhiều sheet hiện hộp chọn, 1 sheet mở thẳng; đọc giá trị thô (không làm tròn theo định dạng hiển thị), ngày → `yyyy-mm-dd[ HH:mm:ss]` (tự quy đổi hệ 1904 Mac), ô chỉ có giờ → `HH:mm:ss`, `[h]:mm` đếm quá 24 giờ, công thức lấy giá trị đã lưu, ô lỗi giữ mã lỗi; cảnh báo số ≥ 16 chữ số; tab So sánh mỗi bên chọn sheet riêng và tự chuyển `Bảng theo khóa`; báo lỗi rõ cho `.xls` cũ, file có mật khẩu, > 30 MB, thiếu `tools/vendor/` |
| Tên file tải về | Format/CSS·JS: `<base>.formatted.<ext>` · Chuyển đổi: `<base>.<ext đích>` · Bảng CSV: `<base>.edited.csv\|tsv`; dán tay ⇒ base `ket-qua` (EN: `result`) |
| CSV tải về | Có BOM (Excel đọc đúng tiếng Việt) — tab CSV cho tắt; xuống dòng CRLF/LF tuỳ chọn |
| Clipboard | `navigator.clipboard` khi secure context, ngược lại fallback `execCommand("copy")`; thất bại thì báo |
| localStorage | Khoá `web_tool.data-workbench.*`: tab cuối + nháp từng ô nhập (≤ 1 MB/ô) · `theme` (auto/light/dark) · `sessions` (≤ 30 phiên đã lưu `{id, name, t, payload}`, payload = cùng dạng link chia sẻ `{tab, text, text2?, opts}`, chỉ khi bấm 💾). Bảng CSV **không** lưu nháp. `web_tool.lang` = ngôn ngữ UI (chung mọi tool) |
| Ngôn ngữ UI | Nút `VI \| EN` góc trên-phải (ADR #8). Đổi là dịch ngay: markup tĩnh + mỗi tab đã mở chạy lại hành động cuối (`relang`) để status/danh sách sửa lỗi đổi ngôn ngữ; Bảng CSV chỉ dựng lại báo cáo, **giữ nguyên chỗ đã sửa**. Message `fixes` sinh theo ngôn ngữ lúc parse |
| Mạng | **Không có request mạng nào** — `js-beautify`, `js-yaml` nhúng sẵn; riêng mở `.xlsx`/`.xlsm` nạp lười file cục bộ `tools/vendor/sheetjs-mini-0.20.3/xlsx-mini.js` trong Blob Worker khi người dùng thực sự mở file (lúc mở trang 0 request thư viện — ADR #47) |

## 3. Nhận diện định dạng (`Detect`)

Tab Format dùng `Detect.markup` (giữ nguyên luật cũ dưới đây). Tab Chuyển đổi dùng `Detect.data`: đuôi `csv`/`tsv tab`/`yaml yml`
→ theo đuôi; nội dung `{ [` → JSON, `<` → XML, dòng đầu có Tab → TSV, bắt đầu `---`, gạch đầu dòng, `#` hoặc `khoá:` → YAML, còn lại CSV.
Tab CSS·JS dùng `Detect.code`: đuôi `css scss less` / `js mjs cjs jsx ts tsx`, hoặc có từ khoá JS (`function const => …`) → JS.

Luật `Detect.markup`:

1. Chọn tay ở dropdown → dùng luôn.
2. Theo đuôi file (khi mở/kéo-thả): `json` ← `json jsonc json5 geojson har ipynb webmanifest map babelrc eslintrc`;
   `xml` ← `xml cdm pdm ldm oom bpm svg xsd xsl xslt wsdl config csproj vbproj props targets plist kml gpx rss atom xaml resx pom nuspec dtsx`;
   `html` ← `html htm xhtml shtml`.
3. Theo ký tự đầu (bỏ BOM, khoảng trắng): `{`/`[` → JSON; `<` → HTML nếu mở bằng doctype/`html`/`head`/`body`
   hoặc chứa `div p span table script a`, ngược lại XML; `"`/số/`-`/`true|false|null` → JSON; còn lại → XML.

**Dòng log** (`LogPayload`, chỉ khi dropdown để "Tự nhận diện" và file dán tay hoặc có đuôi `log txt out`): đầu văn bản là mốc giờ, `[NHÃN] …` hoặc chữ thường ⇒ `LogPayload.list(text)` tìm cả payload JSON (gồm nhiều dòng và chuỗi JSON bị thoát `"{\"a\":1}"`) lẫn XML (tối đa 500 mục, vượt thì báo); `[INFO]`, `[42]`, `{}`, `[]`, `<init>` không bị nhận là payload; phần chữ ngoài payload đổi thành khoảng trắng nên dòng/cột vẫn đúng với nguồn. Thanh con **Payload trong log** (`FmtLogBar`) cho lọc, bấm 1 mục để format riêng và cuộn ô nguồn tới dòng (desktop), bấm **Tất cả** để gộp lại, hoặc tick **Kèm phần đầu dòng log** để thêm khoá `_log` (tự đổi tên nếu trùng, giữ nguyên số lớn). Không có payload trọn vẹn ⇒ đọc từ `{"` đầu tiên bằng parser chịu lỗi. Tab **Chuyển đổi** cũng dùng `LogPayload` khi nguồn là tự nhận diện và ghi note (tối đa 100.000 payload, vượt thì báo); CSV / YAML / `.env` / TOML / SQL / Markdown có ô chứa JSON vẫn đọc theo định dạng của nó, không bị coi là log. Riêng dòng dạng `Request: {…}` không đọc được theo YAML / TOML thì chuyển sang đọc như log và ghi note lý do. Kết quả từ log **không ghi ngược** về nguồn (`⇄` khoá ở cả Format và Chuyển đổi). Tối đa 2 triệu ký tự (cả ca nhiều ngoặc/thẻ không đóng đều dưới 1 giây nhờ `MAX_FAIL_CHARS` + cache `noClose` + tìm nhị phân dòng).

`Detect.data`: dòng đầu `[section]` chỉ là TOML khi dòng kế là `khoá = giá trị` hoặc section khác; `[1]`, `["a"]` vẫn là JSON.

## 4. Kiểm tra (nút "Kiểm tra", tự chạy khi gõ)

| Định dạng | Cách kiểm | Kết quả |
|-----------|-----------|---------|
| JSON | `JSON.parse` (strict) | ✔ hợp lệ / ✖ lỗi kèm dòng-cột (lấy từ message trình duyệt) |
| XML | `DOMParser` `application/xml` | ✔ well-formed / ✖ lỗi đầu tiên |
| HTML | chạy tree builder, đếm fixes | ✔ / ⚠ N lỗi cấu trúc (trình duyệt vẫn hiển thị được) |

## 5. Catalog tự sửa JSON (`JsonTool.parse`)

| Lỗi đầu vào | Sửa thành |
|-------------|-----------|
| Chú thích `//`, `#`, `/* */` | Bỏ |
| Chuỗi nháy đơn `'x'` | Nháy kép |
| Chuỗi thiếu nháy đóng | Đóng ở cuối dòng (hoặc cuối file) |
| Escape lạ `\q` · Tab thô trong chuỗi | Giữ `\` · thành `\t` |
| Số `0x1F`, `+1`, `.5`, `1.`, `007` | `31`, `1`, `0.5`, `1`, `7` · số không hợp lệ → `null` |
| `True/False/None/undefined/NaN/Infinity/TRUE/FALSE/NULL` | `true/false/null` |
| Giá trị chữ trần `abc` | `"abc"` |
| Khoá không nháy `key:` · dùng `=` thay `:` · thiếu `:` | Thêm nháy · `:` · tự thêm `:` |
| Thiếu dấu phẩy giữa phần tử · dấu phẩy thừa/cuối | Thêm · bỏ |
| Thiếu `}`/`]` · đóng sai loại | Tự thêm · đổi đúng loại |
| Nhiều giá trị gốc liền nhau (NDJSON) | Gộp thành mảng · nội dung rác sau gốc → bỏ |
| Khoá trùng | **Không sửa**, chỉ cảnh báo, giữ cả hai |

Số giữ nguyên chuỗi gốc (`raw`) → không mất độ chính xác với số lớn (id 19 chữ số, decimal tiền).

## 6. Catalog tự sửa XML / HTML (`MarkupTool.build`)

| Lỗi | XML | HTML |
|-----|-----|------|
| Thẻ chưa đóng | Tự đóng + báo | Tự đóng; thẻ optional-end (`p li td tr option…`) không báo |
| Thẻ đóng thừa / `</img>` | Bỏ + báo | Bỏ + báo |
| Thẻ thiếu `>` · thẻ đóng thiếu `>` | Tự thêm | Tự thêm |
| `&` chưa thoát · `<` đứng riêng | `&amp;` · `&lt;` + báo | `&` **giữ nguyên** (HTML cho phép, trình duyệt hiển thị như cũ); `<` → `&lt;` + báo |
| Comment / CDATA / `<?…` chưa đóng | Đóng ở cuối file | Như XML |
| Giá trị thuộc tính thiếu nháy đóng | Tự đóng | Tự đóng |
| Thuộc tính không nháy `id=1` · không giá trị `con-hang` | Thêm nháy · `con-hang="con-hang"` | Chấp nhận (hợp lệ HTML) |
| Thuộc tính trùng | Bỏ bản sau | Bỏ bản sau |
| `<div/>` (non-void tự đóng) | Hợp lệ | → `<div></div>` + báo |
| Mở khối khi `<p>`/`<li>`/`<td>` đang mở | — | Tự đóng thẻ trước (luật HTML) |
| Không có / nhiều phần tử gốc | Bọc trong `<root>` | — |

HTML: tên thẻ/thuộc tính hạ chữ thường; `script style textarea title` giữ nguyên nội dung thô.

## 7. Đầu ra

- Format: thụt 2 / 3 / 4 / 8 dấu cách / Tab. Minify: 1 dòng, markup bỏ comment.
- **Sắp xếp khóa A→Z** (JSON, đệ quy, sort ổn định nên khoá trùng giữ thứ tự) · **Bỏ null/rỗng** (bỏ đệ quy khóa có giá trị `null` hoặc `""`).
- **Giải chuỗi JSON lồng**: chuỗi mà bản thân đã là JSON **hợp lệ strict** (`"{\"a\":1}"`) → object/mảng, đệ quy;
  không đoán trong chuỗi lỗi. Ghi 1 dòng thông tin vào danh sách (không tính là lỗi).
- **Thành chuỗi JSON** / **Giải thoát (Unescape)**: bọc kết quả thành 1 chuỗi JSON hoặc giải thoát ngược chuỗi JSON escape từ log (`"{\"a\":1}"` hoặc `{\"a\":1}`).
- **Truy vấn JSONPath / XPath** (`JsonPath`, `XPathQuery`): lọc nhanh nhánh JSON hoặc node XML/HTML, xem kết quả và gửi sang tab khác.
- **Che nhạy cảm (Redact PII)** (`FormatExtras` + `AnonTool` / `SmartAnonPure` dùng chung từ One Editor): hỗ trợ 2 chế độ `Bí danh nhất quán` (`ACCT_01`, `user_01@example.test`, `SECRET_01`, `ID_01`, `IP_01`, `PHONE_01`, `JWT_01`, `KEY_01`…) và `*** (như cũ)`; bật/tắt từng loại (mặc định bật hết); khóa tự thêm; quét lần 2 mọi giá trị ≥ 6 ký tự theo ranh giới từ. Giá trị theo khóa được che trọn đến dấu nháy đóng (có khoảng trắng, ký tự đặc biệt, nháy thoát, thẻ XML, CDATA), kể cả khóa có tiền tố (`newPassword`, `clientAccountNo`) `Authorization: Basic`, `pass` / `passphrase` / `private_key` / `mật khẩu`, `Cookie`, mật khẩu trong URL (`postgres://user:…@host`) và mảng `"password":[…]`. Che cột CSV: ô là chữ tự do (`Bob <bob@x.co>`) bị che cả ô, chỉ ô mở đầu bằng JSON / XML / `k=v` mới giữ phần còn lại. Kiểu `***` che hết giá trị ≤ 8 ký tự, dài hơn thì giữ 2 ký tự đầu và cuối. JSON thay theo AST (luôn hợp lệ, số bị che đổi thành chuỗi + ghi chú); log che **cả đoạn log** (dùng văn bản gốc `raw()`); bảng ánh xạ, nút `Khôi phục` và `Xoá ánh xạ` **chỉ lưu trong bộ nhớ trang** (không vào `localStorage`, link chia sẻ `#pako:`, phiên đã lưu). Tab Bảng CSV có thanh `Che cột` để che theo cột (hỗ trợ `Ctrl+Z` hoàn tác). Nhắc người dùng đọc lại kết quả trước khi gửi.
- **Kiểm Schema & Sinh dữ liệu giả** (`FormatExtras.validateSchema` + `JsonSchemaGen` + `FakeDataTool` dùng lại `FakeData` từ One Editor): sinh JSON Schema mẫu từ nguồn hoặc dán schema để kiểm tra kiểu, `required`, `properties`, `additionalProperties`, `allOf/anyOf/oneOf/not`, `if/then/else`, schema `false`, `multipleOf`, `uniqueItems`, `minProperties/maxProperties`, `enum`, `const`, `minimum/maximum`, `minLength/maxLength`, `pattern`, `format`, `$ref` cục bộ. Từ khóa chưa kiểm được (`patternProperties`, `contains`, `prefixItems`…) được liệt kê và trạng thái chuyển màu cảnh báo. Nút **Sinh dữ liệu giả** (nhập **Số dòng** 1–10.000 và **Seed** — cùng seed cho cùng kết quả; đi theo link chia sẻ) nhận JSON Schema, danh sách cột (`id:uuid, name:name, price:price`), hoặc để trống để suy schema từ JSON nguồn (**không lấy lại giá trị thật**); tự kiểm lại kết quả bằng `FormatExtras.validateSchema`, báo rõ `pattern` phức tạp/không hợp lệ và từ khóa chưa kiểm được; đưa kết quả ra ô Kết quả để **Gửi sang…** tab khác.
- **Cây dữ liệu**: tìm kiếm key/value trực tiếp, nút **Mở hết / Thu gọn**, nút `#` để chép JSONPath/XPath (giữ `Shift+#` để chép cả nhánh JSON/XML con).
- **Tìm & Thay thế (`Ctrl+F` / `Ctrl+H`)**: áp dụng cho mọi ô nhập `LineEditor` (hỗ trợ Regex, phân biệt hoa/thường, đếm kết quả khớp).
- Thống kê: số nút + độ sâu (JSON) / số thẻ + độ sâu (XML/HTML), dung lượng kết quả so với gốc.
- Tải về: `<tên-gốc>.formatted.<đuôi-gốc>`; dán tay thì `ket-qua.formatted.<json|xml|html>`.
- **Tự sửa là đoán ý định** — UI nhắc người dùng luôn đọc lại danh sách thay đổi.

## 8. Data model (in-memory)

JSON AST (`JsonTool.parse`):

| `t` | Field | Ý nghĩa |
|-----|-------|---------|
| `obj` | `items: [{k, v}]` | Object; **mảng**, không phải map → giữ thứ tự và khoá trùng |
| `arr` | `items: [node]` | Array |
| `str` | `v: string` | Chuỗi đã unescape |
| `num` | `raw: string` | Số dạng chuỗi đã chuẩn hoá — không ép `Number` để khỏi mất chính xác |
| `lit` | `v: "true" \| "false" \| "null"` | Literal |

Markup node (`MarkupTool.build`):

```text
#root { name: "#root", children: [...] }
element { name, attrs: [{n, v|null}], children, self: bool, at: offset, raw?: string }
text { text } · comment { comment } · cdata { cdata } · pi { pi } · doctype { doctype }
```

- `attrs[].v = null` = thuộc tính boolean HTML (không có `=`).
- `raw` chỉ có ở `script style textarea title` (HTML) — nội dung không parse.
- `at` = offset ký tự gốc, dùng tính dòng/cột cho thông báo "chưa đóng".

Fix record dùng chung: xem [`docs/data-models/`](../data-models/README.md).

Value model của converter (`Val`): giá trị JS thường, riêng **số giữ dạng chuỗi gốc** (`Val.Num {raw}`) để id 19 chữ số /
số tiền không mất chính xác; khoá gán bằng `Object.defineProperty` nên khoá `__proto__` chỉ là dữ liệu.

## 9. Tab Chuyển đổi (`Convert.run(text, from, to, opts)`)

```text
nguồn ──read──► value model ──write──► đích
 JSON   : JsonTool.parse (chịu lỗi, có fixes)        JSON / JS object / JSONL / Query String
 YAML   : js-yaml loadAll, CORE_SCHEMA (không Date), số giữ chữ số gốc  YAML / TOML / .env
 TOML/.env/JSONL/Query: ExtraFormats (thuần JS)      XML : thuộc tính "@x", "#text", mảng → lặp thẻ
 XML    : MarkupTool.build (chịu lỗi) → XmlMap       CSV/TSV/Markdown/HTML/SQL (INSERT · CREATE TABLE · UPDATE): TableShape → Writers/SqlExtra
 CSV/TSV: CsvTool.parse → TableShape.fromTable       JSON Schema (JsonSchemaGen) · Go/TS/C#/Java/C++ (TypeGen)
```

- **Chọn cột xuất**: với các đích dạng bảng (`CSV/TSV/SQL/Markdown/HTML`), nút **Chọn cột** cho tick chọn/ẩn bớt cột trước khi xuất.
- **SQL CREATE TABLE (DDL)** & **SQL UPDATE**: `SqlExtra` tự suy kiểu cột (`BIGINT`, `NUMERIC/DECIMAL`, `BOOLEAN/BIT`, `DATE`, `TIMESTAMP`, `VARCHAR/NVARCHAR/TEXT`) + `NOT NULL` cho cả 4 hệ CSDL; `SQL UPDATE` nhận cột khóa (mặc định `id` hoặc cột đầu).
- **Sinh kiểu & Schema**: nối `TypeGen` (`Go struct`, `TypeScript`, `C# class`, `Java class`, `C++ struct`) và `JsonSchemaGen` (Draft 2020-12) với ô **Tên kiểu**.

| Luật | Chi tiết |
|------|----------|
| Đoán kiểu (CSV/XML) | `^-?(0\|[1-9]\d*)(\.\d+)?([eE]…)?$` → số; `true/false` → boolean. **Có 0 ở đầu (`007`, mã KH) giữ chuỗi**. Tắt được |
| Kiểu số (CSV/TSV) | Dropdown `cv-num`: `1234.5 (JSON)` mặc định như trên · `1.234,5 (VN)` (`27.500` → 27500, `1.234,5` → 1234.5) · `1,234.5 (EN)` (`1,234.5` → 1234.5). Kiểu VN/EN chỉ nhận đúng dạng đó (`27.5` khi chọn VN giữ chuỗi); số ô đổi cách đọc báo trong ghi chú kèm 1 ví dụ (GitHub #1) |
| Làm phẳng | Object lồng → cột `a.b`; mảng/object rỗng → JSON text. CSV → JSON thì cột `a.b` → object lồng |
| Chọn hàng | Bóc các wrapper 1 khoá (`{"data": …}`), hoặc lấy mảng object duy nhất trong object → ghi chú "Dùng mảng tại …" |
| Tách mảng con (`RowExplode`) | Dò đường dẫn mảng (giữ dạng mảng nội bộ `string[]`, không `split(".")` nên khoá có dấu chấm `"a.b"` vẫn đúng; hỗ trợ lồng 2 cấp), đưa vào dropdown **Tách hàng theo** (mặc định `Không`, chỉ hiện khi đích là bảng và có mảng); mỗi lần chỉ tách 1 mảng (không nhân chéo). Tuỳ chọn **Cột thứ tự (#)** thêm `<mảng>.#` (từ 1). Mảng rỗng/thiếu giữ 1 hàng ô trống; giữ nguyên ID 19 chữ số; `Chọn cột` chạy sau khi tách; trần **200.000 hàng** (vượt thì báo lỗi, không cắt lén); tách rồi thì khoá ghi ngược (`⇄`). Ghi chú `"N hàng → M hàng"` + nhắc cộng tổng cột cha sẽ bị nhân lên. Link `#pako:` giữ `cv-explode` & `cv-explode-idx` |
| Tiêu đề | Rỗng → `colN`; trùng → `ten_2` + ghi chú. Không có tiêu đề → mảng các mảng |
| SQL INSERT (đọc) | `SqlInsertReader` chỉ phân tích văn bản (không kết nối DB): `INSERT INTO [schema.]bảng (cột…) VALUES (…),(…)`, tự nhận cả script có `CREATE TABLE` / `DELETE` / `SET` đứng trước, tên cột có dấu không cần nháy, nhiều câu (không cần `;`: `GO` hoặc `INSERT` mới là câu mới, `INSERT [dbo].[T]` không có `INTO` cũng đọc), chú thích `--`/`/* */`, định danh `"x"`/`` `x` ``/`[x]`, thoát `''`/`N'…'`/`E'…'`/`\` kiểu MySQL (theo dropdown hệ quản trị), số giữ chữ số gốc (`Val.Num`), `NULL`, `TRUE/FALSE`. Biểu thức/hàm (`NOW()`, `CAST(…)`) giữ nguyên văn thành chuỗi + note; không danh sách cột → `col1…`; nhiều bảng → object theo tên bảng + note; câu không phải INSERT và `INSERT … SELECT` bị bỏ qua kèm `fixes` dòng. **Lưu ý:** SQL Server và SQLite mã hoá boolean thành `1/0`, không phân biệt được với số khi đọc lại nên giữ là số |
| Bảng Markdown (đọc) | `MarkdownTableReader` đọc GFM table có hàng phân cách `|---|` (kể cả căn lề và thiếu `|` đầu/cuối), giải thoát `\|`, `<br>` → xuống dòng; nhiều bảng → lấy bảng đầu + note. `Detect.data` kiểm SQL INSERT và bảng Markdown trước CSV nên CSV thường và CSV dấu `|` không bị nhận nhầm |
| XML → giá trị | Chú thích, `<?…?>`, DOCTYPE bị bỏ (JSON không có chỗ chứa) → 1 dòng note đếm số lượng |
| SQL INSERT (ghi) | Chọn hệ quản trị (mặc định **PostgreSQL**). Định danh không hợp lệ được đặt nháy: PostgreSQL/SQLite `"x"`, MySQL `` `x` ``, SQL Server `[x]`; `schema.bang` đặt nháy từng phần. Chuỗi nhân đôi `'` (MySQL thêm nhân đôi `\`, SQL Server dùng `N'…'` để giữ Unicode). Boolean: `TRUE/FALSE` (PostgreSQL, MySQL), `1/0` (SQL Server, SQLite). `NULL`, số giữ nguyên; **1000 hàng / câu INSERT** (giới hạn SQL Server) |
| Trùng tên | Khóa JSON trùng → giữ giá trị sau + note. Cột `a` cạnh `a.b` → giữ `a.b` phẳng + note. Khóa `"a.b"` cạnh `a:{b}` khi làm phẳng → `a.b_2` + note. **Không bao giờ đè dữ liệu âm thầm** |
| Markdown | Dấu gạch đứng trong ô được thoát bằng gạch chéo ngược, xuống dòng → thẻ br, cột toàn số căn phải |
| Số YAML | Giữ nguyên chữ số (`1234567890123456789`, `1.10`); `0123` giữ là chuỗi + note; `0x1F`/`0o17` đổi sang thập phân; `.inf`/`.nan` → `null` |
| Lỗi YAML | Báo dòng/cột từ `e.mark` |

## 10. Tab Bảng CSV

- `CsvTool.parse(text, delim)`: RFC 4180 chịu lỗi. Dấu phân cách tự nhận (`,` `;` Tab `|` — chọn cái có số lần xuất hiện đều nhất trên 30 dòng đầu).
  Ghi `fixes`: ô mở nháy không đóng (tự đóng cuối file), ký tự sau nháy đóng (nối vào ô), bỏ dòng trống, hàng lệch số cột (thiếu → để trống, thừa → thêm cột).
- Bảng mã: UTF-8, UTF-16 LE, Windows-1258, Windows-1252 (`FileReader.readAsText`) — đổi bảng mã/dấu phân cách là đọc lại (mất chỗ đã sửa).
- Sắp xếp: số thập phân so theo số, còn lại `Intl.Collator("vi", {numeric})`; lọc = chứa chuỗi (không phân biệt hoa thường).
- **Lọc theo cột** (`CsvPopovers` + `CsvExtras`): nút ⏷ ở tiêu đề ⇒ `chứa / bằng / khác / khoảng (Từ…Đến) / rỗng / không rỗng / Regex`; chuột phải vào ô ⇒ `Chỉ hiện` / `Loại trừ` giá trị; mỗi bộ lọc là 1 chip ✕, cộng dồn với ô lọc chữ.
- **Thống kê cột (`Σ`)**: bấm nút `Σ` trên tiêu đề cột xem tổng hàng, số ô có dữ liệu, rỗng, số giá trị duy nhất, và `Sum / Avg / Min / Max` (tính trên tập hàng đang lọc). Cả cột đọc theo 1 kiểu số, đoán bằng `NumStyle` (phase 05) từ các ô chỉ hợp 1 kiểu (`1.234,5` ⇒ VN, `1,234.5` ⇒ EN); không đủ bằng chứng (`27.500`) ⇒ EN + cảnh báo, đổi được ở dropdown "Cách đọc số". Lọc khoảng (`range`) và sắp xếp cột cũng dùng `NumStyle`.
- **Tổng hợp / Pivot (`CsvPivot`, `CsvPivotBar`)**: nút **Tổng hợp** ở toolbar tab Bảng CSV — nhóm theo nhiều cột, cột ngang tuỳ chọn (trần **200 cột ngang**), 6 phép tính (`sum`, `count`, `countd`, `avg`, `min`, `max`) trên các hàng đang lọc; đọc số qua `NumStyle`, cộng bằng **BigInt thập phân chính xác** nên tổng các nhóm khớp đúng `Σ` của cột; trung bình ở hàng/cột **Tổng** luôn tính lại từ dữ liệu gốc (không lấy trung bình của trung bình); đếm và báo ô trống / ô không phải số; kết quả hiện ở vùng riêng (chép TSV, tải CSV, **Mở thành bảng mới** có thể `Ctrl+Z` về bảng gốc).
- **Hoàn tác / Làm lại (`Ctrl+Z` / `Ctrl+Y`)** (≤ 30 bước) + cảnh báo `beforeunload` khi có sửa tay chưa tải.
- **Công cụ bảng**: **Xoá dòng trùng (Deduplicate)** theo 1 cột hoặc toàn hàng, **Cắt khoảng trắng**, **Chuyển vị (Transpose)**, **Tìm & Thay thế** (hỗ trợ Regex, theo 1 cột hoặc toàn bảng).
- **Chỉ tải hàng đang lọc**: checkbox cạnh nút **Tải CSV** (cũng áp dụng cho *Gửi kết quả sang…*) để chỉ xuất tập hàng khớp bộ lọc hiện tại.
- **Đổi chỗ cột**: kéo tay nắm ⠿ của tiêu đề thả lên cột khác ⇒ di chuyển cột **trong dữ liệu** (file tải về theo thứ tự mới), sắp xếp/bộ lọc đi theo cột.
- **Giữ số cho Excel** (checkbox khi tải): ô có 0 ở đầu, > 15 chữ số, số lẻ có 0 cuối, giờ `HH:MM(:SS(.fff))` ghi thành `="…"` (`TextUtil.excelExact`) để Excel không làm tròn/cắt.
- Sửa ô/tên cột: `contenteditable`, Enter xác nhận, Esc huỷ. Phân trang 500 hàng. Cột toàn số căn phải.
- Nhận dữ liệu không phải CSV từ tab khác ⇒ chạy `Convert.run(…, "csv")` trước.

## 11. Tab So sánh

| Kiểu | Cách làm |
|------|----------|
| Theo dòng | Myers O(ND) (`SeqDiff`), cắt phần đầu/cuối giống nhau trước; tuỳ chọn bỏ khoảng trắng / hoa-thường |
| JSON theo cấu trúc | Parse chịu lỗi 2 bên → chuẩn hoá (`DiffExtras.normalizeAst`: bỏ danh sách khóa `ignoreKeys`, sắp xếp mảng hoặc ghép mảng object theo khóa `arrayKey`) → pretty → diff dòng; kèm danh sách đường dẫn `+ − ~ $.a.b[0]` (**bấm để cuộn tới đúng dòng trên bảng diff**) |
| XML/HTML | `MarkupTool` format 2 bên rồi diff dòng |
| Bảng theo khóa (CSV / JSON mảng) | `DiffTableView` + `TableCmp`: ghép 2 bảng theo cột khóa (tự đoán `id`/`code` hoặc nhập tay), **dung sai số thập phân chính xác (BigInt)** chung hoặc theo cột (`price:0.01; qty:0`, nhận cả `price:0,01`; số sai thì báo lỗi, tên cột lạ thì cảnh báo), **kiểu số VN/EN** mỗi bên (`auto`/`vn`/`en`, cùng luật `NumStyle`), **kiểu ngày** mỗi bên (`auto`/`dmy`/`mdy`/`ymd`/`iso` — mơ hồ thì cảnh báo, không tự chọn), **ghép cột khác tên** (`ma_lenh=orderId`); áp chuẩn hoá cho cả cột khóa; cùng chữ nhưng hai bên đọc ra giá trị khác (`01/02/2026` là dmy và mdy) thì tính là **khác**; cột trùng tên so lần lượt theo thứ tự, cột chỉ có ở một bên được liệt kê là **không được so**; trạng thái mới `approx` (**≈ khớp nhờ chuẩn hoá / dung sai** — tô màu riêng, lọc được, xuất `_status=approx`, luôn hiện số hàng khớp nhờ dung sai). Không nhập tuỳ chọn thì kết quả giữ nguyên 100% ở cả Data Workbench và One Editor |
| Tự nhận diện | Cả 2 bắt đầu `{`/`[` → JSON; cả 2 bắt đầu `<` → XML/HTML; còn lại theo dòng |

- Điều hướng `↑ Trước` / `↓ Tiếp` và dropdown **Xuất Diff…**: chép **Unified diff (`.patch`)**, **JSON Patch (RFC 6902)**, hoặc **Tải CSV đối chiếu**.

Hiển thị song song; cặp dòng xoá/thêm ghép thành "sửa" có tô ký tự khác (diff ký tự khi tổng ≤ 4.000 ký tự).
Vùng giống nhau > ±3 dòng thu gọn, bấm để mở. Giới hạn: > 3.000 chỗ khác ⇒ dừng, báo so từng phần.

## 12. Tab Format CSS · JS · SQL

- `js_beautify` / `css_beautify` (js-beautify 1.15.1, MIT, nhúng trong file) cho CSS/JS; **SQL** dùng `SqlFormat` thuần offline (ngắt dòng theo mệnh đề `SELECT/FROM/JOIN/WHERE/GROUP BY/ORDER BY…`, thụt truy vấn con, tuỳ chọn **Từ khóa IN HOA**, thu gọn 1 dòng).
- Sau format JS: kiểm tra cú pháp bằng `new Function(code)` — **chỉ biên dịch, không chạy**; bỏ qua với JSX, TypeScript, ES module.
- Thu gọn CSS (`CssMin`) & SQL (`SqlFormat.minify`): bỏ chú thích, gộp khoảng trắng ngoài chuỗi; CSS giữ khoảng trắng có nghĩa (`calc(a - b)`, `a :hover`, `and (`). Thu gọn JS chưa hỗ trợ.

## 13. Module & build

```text
src/data-workbench/
  data-workbench.template.html  # khung trang + marker @include (thứ tự include = thứ tự chạy)
  styles/*.css  partials/*.html  third-party/ (js-beautify, js-yaml + LICENSE)
                  · `styles/app-bar-tabs-toolbar-surfaces.css` dùng chung với FIX Parser: header teal đậm = điều hướng + việc cấp ứng dụng, tab bật liền nền với toolbar, toolbar nền tint = việc của tab đang mở; đổi màu bằng biến CSS override ngay tại `header.top` / `.toolbar`
  js/core/        I18n + T() (song ngữ, nạp đầu tiên) · TextUtil · NumStyle (đoán số VN/EN & thập phân BigInt dùng chung cho CSV Grid, So bảng, phase 07) · ShareCodec (link pako:) · Dom/Store · LineEditor (gutter + nháp) · ReportPanel · Workbench (router tab)
                  · TextSelSync (đồng bộ vùng chọn, CSS Custom Highlight) · TwoWayOut (ô kết quả sửa được + ⇄ ghi về nguồn) — module thuần `@include` từ One Editor: `JsonSpan`, `SelectionSyncPure`
                  · dùng chung với tool khác: ThemePicker (giao diện) · SavedSessions (💾 lưu phiên) · ColFilter (lọc cột + chip) — css `styles/theme-filter-popover-chips.css`, EN `js/i18n/en-shared-theme-sessions-filters.js`
  js/i18n/        từ điển English: en-markup-labels · en-tab-status-messages · en-parser-converter-messages (khoá = chuỗi VI)
  js/parsers/     Detect · JsonTool · JsonAst · MarkupTool · CsvTool · XlsxOpen (nạp lười SheetJS mini, ADR #47) · CssMin · FormatExtras · FakeDataTool (dùng `FakeData` từ One Editor) · AnonTool (`consistent-redact.js`, dùng `SmartAnonPure` từ One Editor)
  js/render/      ViewRender
  js/converters/  Val · RowExplode · TableShape · XmlMap · Writers · SqlInsertReader · MarkdownTableReader · Convert
  js/diff/        SeqDiff · JsonDiff
  js/tabs/        DEMOS · format (+ format-tab-two-way: ghi ngược + sửa lá trên cây) · format-log-bar (`FmtLogBar`) · redact-bar-helper (`RedactUi`) · convert · csv-grid (+ csv-pivot-pure/bar) · diff-render · diff · code-format (mỗi tab tự Workbench.register)
  tests/pure-modules.test.js    # node --test, nạp module thuần qua vm (không localStorage/navigator ⇒ VI)
  tests/i18n-dictionary-coverage.test.js  # mọi chuỗi VI ở markup / literal / T() phải có English, placeholder {x} khớp
```

- `Workbench.register(id, {label, init, primary, receive, onFile, demo, relang, snapshot, open})`: tab khởi tạo lười khi mở lần đầu; Ctrl+Enter gọi `primary`; đổi ngôn ngữ gọi `relang` của tab đã mở;
  `snapshot()` → `{text, text2?}` (chia sẻ link + giữ bản cũ), `open(p)` nạp + chạy; dropdown mẫu gọi `Workbench.demo(id, key)` để giữ bản cũ trước khi nạp mẫu;
  "Gửi kết quả sang…" gọi `receive(text, {kind})` của tab đích; kéo-thả file gọi `onFile` của tab đang mở.
- Build: thay mỗi dòng `@include <file>` bằng nội dung file; JS có `</script` được đổi thành `<\/script`, có `<script` thì build dừng.

## 14. Luồng tab Format

```text
load(name, text) | input (debounce 300ms) ──► check()
   ├─ JSON : JsonTool.check  → JSON.parse native, lấy line/col từ message lỗi
   ├─ XML  : MarkupTool.checkXml → DOMParser("application/xml") → <parsererror>
   └─ HTML : MarkupTool.build(html=true) → số fixes (cảnh báo, không phải lỗi cứng)

nút "Format & sửa lỗi" → run("pretty") · "Thu gọn 1 dòng" → run("min") · "Thành chuỗi JSON" → run("escape")
   ├─ JSON : parse → AST + fixes → [decodeNested] → [sortKeys] → stringify(indent | "")
   └─ XML/HTML : build → tree + fixes → serialize(indent) | minify
   └─► highlight → #fmt-out · tree → #fmt-tree · ReportPanel.show(fixes + notes) → #fmt-msgs
```

- `ReportPanel` đánh dấu đỏ các dòng có lỗi ở gutter của `LineEditor`; bấm 1 dòng trong danh sách → `jump(line)`.
- "← Dùng kết quả" đưa output sang input để sửa tiếp (vòng lặp sửa nhiều lượt).

### Sửa 2 chiều & đồng bộ vùng chọn (Format · Chuyển đổi · Format CSS · JS)

- Ô kết quả là editor sửa được. Ô **⇄ Tự đồng bộ về nguồn** trên thanh kết quả: bật thì mỗi lần sửa ghi ngược về ô nguồn (`TwoWayOut`), lần ghi đầu của mỗi lượt chạy lưu bản cũ cho nút "↶ Khôi phục bản trước".
- ⇄ mặc định **bật** khi ghi ngược không mất thông tin, **tắt** khi mất thông tin (Minify, sắp khoá, giải chuỗi lồng, **nguồn có lỗi đã tự sửa** — tự sửa là đoán nên không tự ghi vào nguồn, XML/HTML không phải Format, mọi phép Chuyển đổi, Thu gọn CSS/JS); tắt thì sửa xong bấm "← Áp về nguồn" (tab Chuyển đổi) hoặc bật ⇄. Người dùng tự đổi ⇄ thì giữ tới khi đổi loại/chế độ.
- Ghi ngược: Format JSON giữ kiểu thụt + dòng trống cuối của nguồn (`JsonSpan.reindent`), "Thành chuỗi JSON" giải chuỗi trước khi ghi; Chuyển đổi chạy `Convert.run` ngược (`to → from`), chỉ có khi đích nằm trong danh sách nguồn.
- Sửa nguồn ⇒ kết quả tự chạy lại (Format ≤ 500 KB, CSS·JS ≤ 200 KB). Kết quả đã sửa tay mà chưa ghi về nguồn ⇒ lượt chạy lại tự động bỏ qua, bấm chạy thì hỏi trước khi ghi đè. Nạp file / mẫu / link / nhận từ tab khác ⇒ xoá kết quả cũ trước (không để kết quả của file trước ghi ngược đè file mới).
- Chuyển đổi về CSV với dấu phân cách "Tự nhận diện" ⇒ ghi ngược giữ dấu phân cách của nguồn (`CsvTool.sniff`).
- Cây dữ liệu: vẽ theo ô Kết quả (đã sửa tay mà ⇄ tắt ⇒ mở Cây thì vẽ lại theo bản sửa; ô Kết quả lỗi cú pháp ⇒ không cho sửa trên cây). Bấm 1 giá trị lá (chuỗi/số/true/false/null JSON, text XML/HTML) để sửa tại chỗ; JSON giữ kiểu cũ (ô số gõ chữ ⇒ báo lỗi, muốn chuỗi thì gõ trong `"…"`).
- Bôi đen ở một ô ⇒ đoạn tương ứng ở ô kia được tô nền (`SelectionSyncPure.findBestMatch` + `::highlight(wb-sync-sel)`), ô kia không mất focus/vùng chọn; chỉ khi ô kia đang tô màu (≤ 300 KB) và vùng chọn ≤ 5.000 ký tự.
- Sơ đồ mermaid: [`docs/diagrams/`](../diagrams/README.md).

## 15. Giới hạn hiệu năng (hằng số trong code)

| Giới hạn | Giá trị | Hành vi |
|----------|---------|---------|
| Tô màu output | > 1.500.000 ký tự | Chỉ escape, không tô màu |
| Tô màu ô nguồn (Format · Chuyển đổi · CSS/JS) | > 300 KB | Lớp `<pre>` tô màu nằm dưới textarea chữ trong suốt; lớn hơn thì hiện chữ thường để gõ không lag |
| Cây dữ liệu | 4.000 nút | Cắt, hiện "… còn nữa"; tự mở 60 nút JSON / 80 nút markup đầu |
| Gutter số dòng | 200.000 dòng | Không đánh số quá mức này; chỉ vẽ lại khi số dòng hoặc tập dòng lỗi đổi |
| Auto-check khi gõ (Format) | < 3.000.000 ký tự | Lớn hơn thì chỉ cập nhật gutter |
| Tự chuyển khi gõ (Chuyển đổi) | < 500 KB | Lớn hơn bấm "Chuyển đổi" |
| Tự so khi gõ (So sánh) | tổng < 200 KB | Lớn hơn bấm "So sánh" |
| Diff | 3.000 chỗ khác (dòng) · 200 (ký tự) | Dừng / tô cả dòng |
| Bảng CSV | 500 hàng/trang | Phân trang; lọc để thu hẹp |
| Danh sách lỗi | 500 mục hiển thị · CSV ghi tối đa 1.000 fix | "… và N mục nữa" |
| Nháp localStorage | ≤ 1 MB/ô | Lớn hơn thì xoá nháp, không lưu |

## Điện thoại

Dưới 640px mỗi tab hiện 1 pane (ADR #12): `Format`/`Chuyển đổi`/`Format CSS · JS` có 2 pane, `So sánh` có 3 pane (trái · phải · kết quả), `Bảng CSV` chỉ có bảng. Nút chạy và chọn mẫu tự sang pane kết quả. Tay nắm kéo đổi cột bị ẩn vì không chạy trên touch.
