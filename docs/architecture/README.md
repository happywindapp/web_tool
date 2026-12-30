# Architecture — web_tool

## 1. Mô hình

- **Static single-file tool (công cụ 1 file tĩnh)**: mỗi tool = 1 file `.html` trong `tools/`, CSS + JS inline.
- `index.html` ở root = trang chủ, file sinh ra từ `src/home-page/` (ADR #42, `docs/tools/home-page.md`).
- Không backend, không build, không dependency, không network request (ngoại lệ: tab draw.io của Diagram Editor — ADR #11; Bảng giá chứng khoán chỉ tải giá từ API công khai VPS — ADR #13). Mở bằng `file://` hay host tĩnh đều chạy.
- Không cookie. Lựa chọn và dữ liệu người dùng lưu ở `localStorage` (One Editor thêm IndexedDB). Khoá mới phải khai trong `src/home-page/js/data/storage-registry.js` để nút "Sao lưu tất cả" gồm cả nó; test của trang chủ báo khi thiếu.
- Theme: tool chưa có lựa chọn riêng thì theo `web_tool.theme` của trang chủ, rồi mới tới hệ điều hành (hai bảng giá: tối).

```text
index.html                 # trang chủ, sinh ra từ src/home-page/
tools/<ten-tool>.html      # 1 tool = 1 file tự chứa
docs/tools/<ten-tool>.md   # kiến thức riêng của tool (luật, contract, data model, module, giới hạn)
```

## 2. Module & luồng từng tool

Xem `docs/tools/<tool>.md` — danh sách ở [`docs/tools/`](../tools/README.md).

## 3. Nguyên tắc kiến trúc

- Thêm tool mới = thêm 1 file `tools/<ten-kebab>.html`, cùng khuôn: header teal (nút `🔗 Chia sẻ link`, tab nếu có) · toolbar nền tint (dropdown dữ liệu mẫu, nút chính) · nút `VI | EN` · 2 pane · footer trạng thái · khối tác giả.
  Tool chưa song ngữ, chưa có dữ liệu mẫu, chưa có link chia sẻ hoặc chưa theo hai tầng màu = **chưa xong** (xem các checklist bên dưới).
- **Dữ liệu mẫu để test nhanh (bắt buộc mọi tool):** người dùng phải thử được tool trong 1 cú bấm, không cần chuẩn bị input.
  1. Toolbar có `<select>` mẫu, option đầu rỗng `Samples` (tên mẫu ngắn, mô tả tình huống: "JSON lỗi", "CSV có lỗi"…).
     Chọn xong là **nạp + chạy luôn** rồi trả dropdown về option rỗng. Tool nhiều tab ⇒ mỗi tab 1 dropdown mẫu riêng.
     Hiện cả local lẫn GitHub Pages; dropdown gắn `class="demo-picker"` ⇒ rule `select.demo-picker` trong `app-bar-tabs-toolbar-surfaces.css`
     giới hạn `max-width:9.5em` (select rộng theo option dài nhất — không để đẩy toolbar giãn ngang).
  2. URL `?demo=<key>` nạp mẫu `<key>` rồi chạy ngay (dùng để chia sẻ link thử + test tự động); xoá `demo` khỏi URL sau khi nạp
     để F5 không đè bài đang sửa.
  3. Bộ mẫu phủ được tính năng chính: ≥ 1 mẫu **hợp lệ/điển hình** + ≥ 1 mẫu **có lỗi/ca khó** nếu tool có kiểm tra, tự sửa
     hay báo lỗi (để người dùng thấy ngay danh sách lỗi/sửa). Tool có nhiều chế độ/loại input ⇒ mỗi chế độ chính 1 mẫu.
  4. Mẫu nhỏ (vài chục dòng), thực tế, **dữ liệu giả** — không dữ liệu khách hàng thật, token, mật khẩu, URL nội bộ.
     Gom vào 1 hằng (`DEMOS` / `SAMPLES`), không rải trong code UI.
  5. Tên mẫu trong dropdown dịch theo VI/EN; **nội dung mẫu viết bằng English** (tên, ghi chú, nhãn sơ đồ…), cố định, không đổi theo ngôn ngữ UI.
  6. Tool có nháp/lịch sử: nạp mẫu không được âm thầm làm mất bài đang sửa (lưu vào lịch sử trước, như Mermaid `setState`).
  7. Ghi danh sách key `?demo=` vào mục Contract của `docs/tools/<tool>.md`.
- **Link chia sẻ dữ liệu (bắt buộc mọi tool) — ADR #9:** người dùng gửi được đúng dữ liệu + kết quả cho người khác bằng 1 link.
  1. Header có nút `🔗 Chia sẻ link` (tooltip: "dữ liệu nằm sau dấu #, không gửi lên máy chủ"). Bấm ⇒ chép link, báo số ký tự;
     mở bằng `file://` ⇒ báo thêm "link chỉ dùng được trên máy này"; trình duyệt chặn clipboard ⇒ `prompt()` hiện link để tự chép.
  2. Định dạng: `<tool>.html[?tab=<id>]#pako:<base64url(zlib(JSON payload))>`, cùng định dạng mermaid.live; đọc thêm `#base64:` (không nén).
     Dùng codec `src/data-workbench/js/core/share-link-codec.js` (`ShareCodec.encode/decode`) — tool 1 file thì **chép nguyên văn**.
     Dữ liệu **luôn ở hash**, không bao giờ tạo link đưa dữ liệu vào query (query đi lên server/log, lỗi 414 khi dài).
  3. Payload = dữ liệu người dùng + mọi tuỳ chọn ảnh hưởng kết quả (+ tab nếu nhiều tab) ⇒ người nhận thấy **đúng kết quả** như người gửi.
  4. Mở link ⇒ nạp + chạy ngay, rồi xoá hash/`data` khỏi URL (`history.replaceState`) để F5 không đè bài; nghe `hashchange` để dán link mới vào thanh địa chỉ cũng nạp.
  5. Đọc thêm `?data=<text>` (dữ liệu thô tự soạn; giá trị `pako:`/`base64:` giải như hash). Doc tool ghi rõ dạng này đi lên server, chỉ cho dữ liệu ngắn.
  6. Nạp link không âm thầm làm mất bài đang sửa: giữ bản cũ + nút `↶ Khôi phục bản trước` (Data Workbench) hoặc lưu vào lịch sử (Mermaid).
  7. Payload là dữ liệu không tin cậy: chỉ gán vào field đã biết của tool, kiểm kiểu (`text` là string…), kết quả vẫn escape như input thường;
     link hỏng ⇒ báo lỗi rõ, không đụng nháp.
  8. Ghi contract link (định dạng, payload, `?data=`) vào `docs/tools/<tool>.md`.
  9. Kiểm: tạo link → mở ở trang mới → ra cùng dữ liệu, tuỳ chọn, kết quả; thử link hỏng và `?data=` thô.
- **Dùng tốt trên cả Desktop và Mobile (bắt buộc mọi tool, mới hoặc sửa) — ADR #12:** 1 file HTML, layout đổi theo kích thước (không làm bản mobile riêng). Phải đạt cả 4 dải:

  | Dải | Media query | Layout bắt buộc |
  | --- | --- | --- |
  | Desktop rộng | `> 900px` | Pane cạnh nhau, kéo `#split` đổi tỉ lệ, toolbar đủ nút |
  | Desktop hẹp / tablet | `641–900px` | Pane xếp dọc, mỗi pane có sàn `minmax(280px, 1fr)` + vùng chứa `overflow-y:auto`. Không dùng `minmax(0, …)`: toolbar wrap nhiều dòng là pane co về 0 |
  | Điện thoại dọc | `max-width:640px` | 1 pane mỗi lúc trong carousel, header gọn + nút `⋯`, toolbar cuộn ngang, nút chính ghim trái |
  | Màn thấp cảm ứng (điện thoại ngang) | `max-height:500px` **và** `pointer:coarse` | Trang cuộn, pane cao ~85dvh. Luôn kèm `pointer:coarse` để không đụng cửa sổ desktop thấp |

  Chỉ thêm markup, CSS/JS dùng chung ở `src/data-workbench/styles/phone-portrait-layout.css` + `js/core/phone-pane-switcher.js` (tool 1 file viết tay thì chép 2 file này vào):
  1. Template `@include` file CSS trên **sau cùng**, include JS trước module đầu tiên gọi `PhoneLayout`; `<header class="top">` có `<button class="more-toggle" title="Thêm thao tác" aria-expanded="false">⋯</button>` ngay sau `h1` — việc phụ tự ẩn sau nút này.
  2. Vùng nhiều pane: `<div class="seg pane-switch">` + nút nhãn ngắn, **ngay trước** vùng có class `pane-scroller`; số nút = số pane. Pane để dạng `.pane` trong scroller (lớp bọc thêm thì khai `display:contents`). Pane nằm trong carousel, không `display:none`, nên `focus()`/đo kích thước vẫn đúng.
  3. Nút chạy ra kết quả: `data-pane-go="<chỉ số pane kết quả>"`, nút Xoá: `data-pane-go="0"`. Nạp mẫu/link: gọi `PhoneLayout.show(i)` hoặc `showLast()`. Trên desktop các hàm này không làm gì.
  4. **Thao tác ngang nhau:** mọi việc làm được bằng chuột, bàn phím và chạm. Hover chỉ là phần thêm, đặt trong `@media (hover:hover)`; không để nội dung thiết yếu chỉ qua hover, chuột phải (`contextmenu` không có trên iOS) hay kéo-thả — luôn có nút/tap thay thế. API không có ở mọi nơi (Fullscreen trên iPhone…) thì kiểm hỗ trợ rồi ẩn nút. Canvas zoom được: wheel + pinch hai ngón (`PanZoom`). Vùng kéo-thả có `touch-action:none` và không phủ kín màn hình nếu trang cần cuộn. Ô nhập trên phone ≥ 16px để iOS không tự zoom.
  5. **Không làm hỏng desktop:** rule của dải nào nằm trong media query của dải đó. Sửa CSS chung (`base.css`, `phone-portrait-layout.css`, `app-bar-tabs-toolbar-surfaces.css`) ⇒ kiểm lại **mọi tool**, không chỉ tool đang làm.
  6. **Kiểm theo ma trận** (headless, đo + chụp màn hình): desktop `1440×900`, `1024×768`, `800×700`, `1200×480` (không `isMobile`); mobile `320×568`, `390×844`, `430×932` + ngang `844×390`, `568×320` (`isMobile + hasTouch`). Đạt khi: `innerWidth` đúng bằng chiều rộng đặt (layout tràn thì trình duyệt mobile tự nới `innerWidth`, không báo lỗi gì); pane chính cao ≥ ~250px hoặc cuộn tới được; không page error; chạy đủ luồng nhập → chạy → xem kết quả → bấm lỗi về nguồn. Chưa kiểm trên máy iOS/Android thật ⇒ ghi rõ trong báo cáo.
  7. Ghi mục `## Điện thoại` trong `docs/tools/<tool>.md`: pane nào trên phone, khi nào tự chuyển pane, thao tác nào không có trên touch.
- **Hai tầng màu header/toolbar (bắt buộc mọi tool) — ADR #10:** nhìn màu là biết "đi đâu" hay "làm gì".
  - **Header** teal đậm `#164e63`: việc cấp ứng dụng (Trang chủ, tên tool, chia sẻ, lưu, giao diện, `VI | EN`).
  - **Tab điều hướng** (nếu tool có nhiều màn hình): hàng riêng cuối header, không viền, tab bật liền nền với toolbar + chữ đậm. Mẫu: `.wb-nav`.
  - **Toolbar** nền tint accent 10%: việc trên dữ liệu đang mở (mở file, mẫu, tuỳ chọn, chạy); nút chính `button.main` ở đây, không để ở header.
  - **Tool build từ `src/`:** `@include ../data-workbench/styles/app-bar-tabs-toolbar-surfaces.css` ngay sau `base.css`, dùng `<header class="top">` + `<div class="toolbar">`. Không sửa file chung cho riêng 1 tool.
  - **Tool 1 file viết tay:** chép 2 rule dưới đây vào CSS của tool, `body` thêm 1 hàng `auto` cho toolbar. Có `.muted` hoặc thông báo `.good/.bad/.warn` trong header ⇒ chép cả phần override biến đó từ file chung.

    ```css
    header { background:#164e63; border-bottom:0; color:var(--ink); color-scheme:dark; --ink:#ecfeff; --btn:#1f6b85; --line:#4b93aa; }
    .toolbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; padding:8px 16px; background:color-mix(in srgb, var(--acc) 10%, var(--panel)); --line:color-mix(in srgb, var(--acc) 40%, var(--panel)); border-bottom:1px solid var(--line); }
    ```

- **Nút sáng / tối ☾ ☀ (mọi tool build từ `src/`):** 1 nút trong `.lang-switch`, ngay trước `VI` (`<button type="button" id="theme" title="Đổi giao diện sáng/tối"></button>`), gắn bằng `ThemePicker.bind(nút, store)`. Chưa bấm ⇒ theo lựa chọn ở trang chủ, không có thì theo hệ điều hành (2 bảng giá mặc định tối); bấm rồi ⇒ nhớ riêng từng tool. Đổi từ code: đặt `button.value` = `auto` / `light` / `dark` rồi phát event `change`. Màn hẹp dưới 360px: nút nằm trong `⋯`.
- **Cỡ giao diện Nhỏ / Vừa / Lớn (mọi tool build từ `src/`):** select `Cỡ` (`label.ui-size-label` + `select.ui-size-pick`) ở header, trước `.lang-switch`, `@include ../data-workbench/js/core/ui-size-picker-small-medium-large.js` sau `theme-picker-auto-light-dark.js`. Module `UiSize` lưu 1 khoá localStorage chung `web-tool.ui-size` (đổi ở 1 tool ⇒ mọi tool theo) và đặt `html[data-ui-size]`.
- **Tính năng che dữ liệu (ADR #50):** một công tắc chung mọi tool, **mặc định tắt**, khoá `localStorage` `web-tool.data-masking` = `on` / `off`, module `DataMasking` (`src/data-workbench/js/core/data-masking-switch.js`: `on()` · `set(v)` · `sync()` · `onChange(fn)`). Chỗ bật: ô `Tính năng che` ở header Data Workbench / FIX Parser / Điện MT (`input.masking-pick`), ⚙ Cài đặt của One Editor, chân trang chủ. Tắt ⇒ phần tử có class `mask-only` ẩn (CSS ở `base.css`), màn hình / báo cáo / link mang nguyên dữ liệu, chép link chỉ thêm dòng “⚠ Link chưa che dữ liệu.”. Code che mới phải hỏi `DataMasking.on()`; module thuần chạy trong Worker / node viết `typeof DataMasking === "undefined" || DataMasking.on()` (không có module ⇒ vẫn che).
  - `base.css` (chỉ ≥ 641px) định nghĩa `--ui-k` (hệ số chữ: .888 / .988 / 1.088 ⇒ chữ gốc ~12.4 / 13.8 / 15.2px), `--bar-py`, `--bar-gap`, `--btn-pad` cho header + toolbar. Điện thoại giữ `--ui-k` = 1 và ẩn select (ô nhập 16px chống iOS zoom).
  - CSS mới: viết cỡ chữ / icon dạng `calc(Npx * var(--ui-k, 1))`, không viết px trần. Ngoại lệ: vùng soạn code + gutter (phải khớp dòng) và editor CodeMirror (`--ed-font`).

  - **Không viết lại màu từng nút:** đổi biến CSS ngay tại header/toolbar, control bên trong tự ăn theo. Popover/dialog gắn vào `body`, không đặt trong 2 vùng này, để giữ màu trang.
  - **Kiểm:** theme sáng + tối (đổi bằng nút ☾/☀, không dùng cờ `--force-dark-mode` vì Chrome tự đảo màu); chữ đạt 4.5:1 trên nền tint — `.muted` có sẵn chỉ đạt 4.14:1 nên toolbar phải giữ override `--muted` nếu có chữ phụ.
  - **Ngoại lệ còn lại:** FIX Parser mới áp màu, chưa chia lại control (mẫu + mở file ở header).
- **Khối tác giả (bắt buộc mọi tool):** gộp vào hàng trạng thái của footer để tiết kiệm 1 hàng — `<!-- @include ../data-workbench/partials/author-credit-in-footer.html -->` trong 1 hàng flex (`.foot-row` của `base.css`, con đầu là ô trạng thái), `footer .author` tự dạt phải. Footer cuộn được thì đặt ở hàng đầu (Data Workbench), không ở hàng cuối. Ô trạng thái mà JS ghi `textContent`/`innerHTML` phải là phần tử con riêng (`<footer class="status foot-row"><span id="status"></span>…`), không phải chính footer, kẻo xoá mất khối tác giả. Mọi tool hiện có đã áp; tool 1 file không build thì chép nội dung partial + 3 rule CSS `.author`/`.foot-row`/`footer .author` từ `base.css`.

- **Đếm lượt xem GoatCounter (bắt buộc mọi tool + trang mới, ADR #17):** chép nguyên đoạn `<!-- GoatCounter … --><script>…sendBeacon…</script>` từ `index.html` vào ngay trước `</head>` (tool build từ `src/` thì sửa template); có CSP thì thêm `https://quan111.goatcounter.com` vào `connect-src`; đặt badge `<span class="gc-views" title="Lượt truy cập (GoatCounter, cập nhật mỗi ~10 phút)" hidden></span>` làm con đầu của `.lang-switch` (CSS chung ở `app-bar-tabs-toolbar-surfaces.css`) + thêm khoá đó vào từ điển EN. Không dùng `count.js` (gửi cả query).

- **Song ngữ VI/EN (bắt buộc mọi tool + `index.html`):** nút `VI | EN` ở góc trên-phải header
  (`<span class="lang-switch"><button data-lang="vi">VI</button><button data-lang="en">EN</button></span>`, `position:absolute` góc phải). Màu riêng, khác nút thường: chọn = cam đậm `#c2410c`/chữ trắng; không chọn = vàng nhạt
  `#fef3c7`, chữ `#92400e`, viền `#fcd34d`, hover `#fde68a` (dark mode: `#422006`/`#fcd34d`, chọn `#ea580c`).
  Module `I18n` (nguồn: `src/data-workbench/js/core/i18n-ui-language-vi-en.js`, **chép nguyên văn** vào tool 1 file):
  - Markup/code giữ chuỗi **tiếng Việt làm khoá**; từ điển English `I18n.add({"chuỗi VI": "English"})`; chuỗi động dùng `T("Đã nạp {n} hàng", { n })`, số dùng `I18n.num(n)`.
  - `I18n.init()` dịch text node + `title`/`placeholder` của markup tĩnh; bỏ qua vùng dữ liệu người dùng
    `textarea, pre, code, svg, table, [contenteditable], [data-i18n-skip]` (thuộc tính của chính `textarea`/`pre` vẫn dịch).
  - Ngôn ngữ: `localStorage["web_tool.lang"]` (dùng chung mọi tool) → không có thì theo `navigator.language` (`vi*` → VI, khác → EN).
  - Đổi ngôn ngữ **không reload**: `I18n.onChange(fn)` để tool dựng lại nội dung động (status, danh sách lỗi, dropdown sinh bằng JS).
  - Nội dung dữ liệu mẫu (demo/sample) viết bằng **English**, không đổi theo ngôn ngữ UI; tên tác giả không dịch.
  - **Checklist song ngữ khi thêm/sửa tool** (áp dụng cả khi chỉ thêm 1 nút/1 thông báo):
    1. Header có nút `VI | EN` + CSS màu chuẩn ở trên; `<html lang="vi">`; script gọi `I18n.init()` trước khi dựng UI động.
    2. Chép module `I18n` + `const T = I18n.t` nguyên văn từ file nguồn ở trên (sửa module ⇒ chép lại sang **mọi** tool 1 file; tool build và trang chủ dùng `@include`).
    3. Mọi chuỗi hiển thị (text, `title`, `placeholder`, status, lỗi, `prompt`/`confirm`, option sinh bằng JS, tên file tải mặc định)
       có bản English trong từ điển; chuỗi động đi qua `T("… {x} …", { x })` — **không** ghép tiếng Việt trong template literal.
    4. Nội dung dựng bằng JS phải dựng lại trong `I18n.onChange` (chạy lại hành động cuối, không làm mất dữ liệu người dùng đang sửa).
    5. Vùng chứa dữ liệu người dùng nằm trong `SKIP`, hoặc gắn `data-i18n-skip`.
    6. Card mới trong `src/home-page/home-page.template.html` ⇒ thêm bản English của tên + mô tả vào `src/home-page/js/i18n/en-home-strings.js`.
    7. Kiểm: bấm EN, chạy thử mọi chức năng, rồi dán vào DevTools Console — kết quả phải rỗng:

       ```js
       [...document.querySelectorAll("body *")].filter(e => !e.closest("script,style,textarea,pre,code,svg,table,[contenteditable],[data-i18n-skip]"))
         .flatMap(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).concat(e.title || [], e.placeholder || []))
         .filter(s => /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/.test(s) && !s.includes("Phan Ngọc Minh Quân"))
       ```

       Data Workbench có thêm test tự động `src/data-workbench/tests/i18n-dictionary-coverage.test.js`.
- Code dùng chung giữa các tool được **chép** vào từng file (chấp nhận trùng lặp để giữ tự chứa — ADR #1).
  Tool có build (Data Workbench, FIX Parser) `@include ../data-workbench/js/core/…` thay vì chép. Module dùng chung hiện có: `I18n`, `ShareCodec`, `TextUtil`, `ThemePicker` (nút sáng/tối, `:root[data-theme]`), `SavedSessions` (💾 lưu / 📂 mở / 🗑 xoá bản lưu đặt tên trong localStorage, ≤ 30), `ColFilter` (lọc cột: popover, menu chuột phải, chip) + css `styles/theme-filter-popover-chips.css` + EN `js/i18n/en-shared-theme-sessions-filters.js`. Sửa module chung ⇒ `pwsh scripts/build-single-file-tool.ps1` (build mọi tool) và chép lại sang tool 1 file.
  Ngoại lệ: Data Workbench, FIX Parser, Diagram Editor viết module ở `src/<tool>/` rồi build ghép thành 1 file (ADR #7).
- Không đưa thư viện ngoài vào; nếu bắt buộc → hỏi user và ghi ADR (đổi cam kết offline/riêng tư).
- Parser trả `fixes` thay vì throw — chỉ throw khi không thể xử lý (vd nội dung trống).
