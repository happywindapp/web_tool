# Lịch vạn niên — `tools/vietnamese-lunar-calendar.html`

> File **sinh ra** từ `src/vietnamese-lunar-calendar/` — sửa nguồn rồi `pwsh scripts/build-single-file-tool.ps1 -Tool vietnamese-lunar-calendar`.
> Test: `node --test src/vietnamese-lunar-calendar/tests/*.test.js`.

## 1. Người dùng & mục đích

Người Việt cần xem ngày âm, đổi ngày âm ↔ dương, chọn ngày/giờ tốt (cưới hỏi, khai trương, xuất hành), tra can chi, tiết khí, ngày lễ —
không quảng cáo, chạy offline, không gửi dữ liệu đi đâu.

## 2. Review công cụ tham khảo (2026-11)

| Trang | Điểm mạnh lấy theo | Điểm yếu tránh |
|-------|--------------------|----------------|
| lichngaytot.com | Chi tiết ngày đầy đủ nhất: giờ hoàng đạo kèm can chi + thần, trực (nên/kỵ), sao, tuổi xung ngày/tháng, Hỷ/Tài/Hắc thần, Khổng Minh, Lý Thuần Phong, ngũ hành ngày, tiết khí có giờ giao | Lịch chìm giữa 40–55k ký tự menu, tử vi, popup |
| 24h.com.vn | Lưới tháng gọn: dương to, âm nhỏ, mùng 1 dạng `1/10`, tên lễ thay can chi trong ô, tuần bắt đầu Thứ Hai | Chi tiết ngày sơ sài; nhiều quảng cáo |
| lichvannien365.com | Thần ngày ("Thiên Lao Hắc Đạo"), ngày lễ âm lịch | Chỉ tên chi cho giờ; có khối link cờ bạc |
| vnexpress.net/lich-van-nien | — | Render bằng JS, HTML tĩnh rỗng |

Đã đối chiếu thuật toán với trang ngày của lichngaytot (`/xem-ngay-tot-xau-DD-MM-YYYY`): 12/11/2026, 17/02/2026, 25/07/2025 (tháng 6 nhuận) khớp toàn bộ trường;
thêm 11 ngày kiểm Khổng Minh (nhóm tháng 2 và 3) + trực quanh ngày giao tiết Lập đông 2026. Các ca này nằm trong test.

## 3. Contract (đổi là breaking)

| Vào | Dạng |
|-----|------|
| `?data=` / link (ô nhập ngày + nút “Xem ngày” + 📅 trên toolbar đã bỏ theo yêu cầu user 2026-11-16 — chọn ngày bằng lưới, ◀ ▶, tháng/năm, Hôm nay) | `12/11/2026`, `12-11-2026`, `2026-11-12` (dương) · `âm 15/8/2026`, `âm lịch: 15/8/2026`, `lunar 15/8/2026`, `al 15/8/2026` (âm) · tháng nhuận: `âm 1/6n/2025`, `âm 1/6 nhuận/2025`, `lunar 1/6leap/2025` |
| `?demo=<key>` | Tab Lịch: `tet`, `mid-autumn`, `leap`, `solar`, `term`, `t2` (Thứ Sáu `2026-02-13` trước Tết Bính Ngọ, tự bật lớp Lịch giao dịch, thấy T+2 nhảy qua kỳ nghỉ — không ghi đè `localStorage`) (chỉ qua URL — user bỏ dropdown “Samples” của tab Lịch 2026-11-16 cho gọn toolbar). Tab Tử vi: `horo-1986` (nam, 11/01/1986 01:30 — sinh trước Tết ⇒ tuổi Ất Sửu), `horo-2015` (nam, 25/07/2015 10:30). Tab SIM: `sim-sequence`, `sim-loc-phat`, `sim-than-tai`, `sim-lunar-birth`, `sim-no-birth`. Không còn mẫu lỗi (theo yêu cầu 11/2026) — lỗi nhập vẫn được báo khi gõ tay. Nạp rồi chạy, xoá `demo` khỏi URL |
| `?tab=` | `cal` (mặc định), `horo` hoặc `sim`; không có thì mở tab dùng lần trước |
| `?panel=` | Mở thẳng một công cụ: `conv`, `calc`, `find`, `annual`, `year`, `alarm`, `search`, `terms`, `holidays`, `ritual`, `profiles`, `folk`; giá trị khác bị bỏ qua |
| `?trading=1` | Hiện lớp Lịch giao dịch cho lần mở này, không lưu |
| Link chia sẻ | `vietnamese-lunar-calendar.html#pako:<base64url(zlib(JSON))>`, payload tab Lịch `{ "date": "YYYY-MM-DD", "cc": bool, "moon": bool, "wx": bool, "trd": bool }` (`cc` = hiện can chi trong ô, `moon` = hiện tuần trăng, `wx` = bật thời tiết, `trd` = bật lớp Lịch giao dịch; tỉnh/vị trí **không** vào link); tab Tử vi `{ "tab": "horo", "name", "male": bool, "birth": "dd/mm/yyyy", "lunar": bool, "time": "HH:mm" hoặc "", "year": int }`; tab SIM `{ "tab": "sim", "sim": string, "male": bool, "birth": "dd/mm/yyyy" hoặc "", "lunar": bool, "time": "HH:mm" hoặc "" }` — tên, số SIM và ngày sinh nằm sau `#`, không lên server. Đọc thêm `#base64:`. `?data=` mang ngày thô (đi lên server — chỉ dùng cho chuỗi ngắn) |
| localStorage | `web_tool.lang` (chung), `web_tool.vietnamese-lunar-calendar.theme`, `…cc`, `…moon`, `…trading`, `…trdEvents`, `…horoView`, `…tab`, `…wx`, `…wxPlace` (id tỉnh hoặc `here`), `…wxHere` (`{lat, lon, name}` — tọa độ làm tròn 0,01° + tên địa danh), `…notes` (ghi chú chung), `…dayNotes` (ghi chú theo ngày `{id, jd, text, at}`), `…annualEvents` (sự kiện lặp hằng năm âm/dương `{id, title, kind, calendar, d, m, note}`), `…alarms` (kèm `repeat: "once"\|"daily"\|"weekdays"`) + `…alarmOpts` (`{tone, notify}`), `…favorites` (mục yêu thích của 5 tab Đọc mỗi ngày), `…simCompare` (tối đa 50 số SIM so sánh), `…remindDays` (`0\|3\|7\|14`) + `…remindMoon`, `…profiles` (sổ hồ sơ gia đình/đối tác tối đa 50 hồ sơ, không vào `#pako:`). sessionStorage `…wx3.<lat>,<lon>` = cache JSON Open-Meteo 30 phút (daily + hourly), `…aqi.<lat>,<lon>` = cache AQI/PM2.5 30 phút. Không lưu tên / ngày sinh ở tab Tử vi/SIM; sao lưu/khôi phục JSON chỉ chạy trên máy (đồng bộ cả `WeatherApp.reload()`, `SimCompare.reload()`, `FamilyProfilesView.reload()`, `CalSearchView.reload()`, `HoroApp.reload()`) |

- Payload không tin cậy: chỉ đọc `date` (string, qua `DateText.parse`) và `cc`/`moon`/`wx`/`trd` (boolean). Link hỏng ⇒ báo ở `#note`, không đổi ngày đang xem.
- Tool không có "bài đang soạn" nên không cần `↶ Khôi phục bản trước`: nạp link/mẫu chỉ đổi ngày được chọn.
- Ngày mở mặc định = hôm nay theo đồng hồ máy người dùng.

## 4. Luật nghiệp vụ / catalog

Mọi phép tính theo **giờ Việt Nam UTC+7** (không đổi theo múi giờ máy). Phạm vi năm 1800–2199.

| Mục | Luật | Module |
|-----|------|--------|
| Đổi dương ↔ âm | Thuật toán Hồ Ngọc Đức (sóc + trung khí, tháng 11 chứa Đông chí, tháng nhuận = tháng đầu không có trung khí). Giữ nguyên công thức kinh độ mặt trời độ chính xác thấp của bản gốc để khớp lịch VN đã in. Sửa 1 lỗi biên của bản gốc (ước lượng `k` lệch 2 tháng ⇒ ra ngày âm `0`, vd 13/04/1877, 07/05/2054). Tết 1985 VN = 21/01/1985 (khác TQ do UTC+7) | `LunarCal` |
| Can chi | Năm `(y+6)%10, (y+8)%12`; tháng âm `(12y+m+3)%10`, chi `(m+1)%12`, tháng nhuận dùng can chi tháng gốc; ngày `(jd+9)%10, (jd+1)%12`; can giờ Tý = `(can ngày % 5)·2` | `CanChi` |
| Nạp âm, ngũ hành ngày | 30 cặp nạp âm theo chỉ số lục thập hoa giáp; quan hệ can–chi: sinh ⇒ Bảo/Nghĩa nhật, khắc ⇒ Chế/Phạt nhật, đồng hành ⇒ Chuyên nhật | `CanChi`, `Almanac.dayRelation` |
| Tiết khí | Kinh độ mặt trời biểu kiến (Meeus + chương động/quang sai) **lúc 0h đầu ngày**; ngày giao tiết vẫn thuộc tiết cũ, kèm nhãn "… bắt đầu hôm nay". Giờ giao tính bằng Newton, sai ≤ ~6 phút so với lichngaytot ⇒ hiển thị `≈HH:mm` | `CanChi.solarTerm` |
| Ngày/giờ hoàng đạo | 12 thần (Thanh Long … Câu Trận), hoàng đạo = Thanh Long, Minh Đường, Kim Quỹ, Bảo Quang, Ngọc Đường, Tư Mệnh. Thanh Long khởi ở Thân với chi Tý/Ngọ, mỗi cặp chi lùi 2. Giờ: theo chi ngày. Ngày: theo chi **tháng âm** (tháng nhuận = tháng gốc) | `Almanac.hourGod/dayGod` |
| Trực | `(chi ngày − chi tháng tiết) mod 12`, tháng tiết mở ở Lập xuân = Dần | `Almanac.truc` |
| Nhị thập bát tú | `(jd + 11) mod 28`, 0 = Giác (khớp Giác–Thứ Năm) | `Almanac.mansion` |
| Hướng xuất hành | Hỷ thần theo can ngày (Giáp/Kỷ ĐB, Ất/Canh TB, Bính/Tân TN, Đinh/Nhâm N, Mậu/Quý ĐN); Tài thần theo bảng 10 can; Hắc (Hạc) thần: từ Kỷ Dậu 44 ngày đi ĐB‑Đ‑ĐN‑N‑TN‑T‑TB‑B (6/5 ngày luân phiên), từ Quý Tỵ 16 ngày lên trời | `Almanac.directions` |
| Lý Thuần Phong | `(tháng âm − 1 + ngày âm − 1 + giờ) mod 6` trên Đại An, Tốc Hỷ, Lưu Niên, Xích Khẩu, Tiểu Cát, Tuyệt Lộ | `Almanac.lyThuanPhong` |
| Khổng Minh | Tháng 1/4/7/10: chu kỳ 6 (Đường Phong…); 2/5/8/11: chu kỳ 8 (Thiên Đạo…); 3/6/9/12: chu kỳ 8 bắt đầu Chu Tước | `Almanac.khongMinh` |
| Tuổi xung | Can chi có **chi đối xung** hoặc **can xung** (Giáp–Canh, Ất–Tân, Bính–Nhâm, Đinh–Quý; Mậu/Kỷ không có), chỉ giữ cặp có nạp âm khắc nhau (2 chiều) — áp cho ngày và tháng | `Almanac.clashes` |
| Ngày kỵ | Nguyệt kỵ (5, 14, 23), Tam nương (3, 7, 13, 18, 22, 27), Dương công kỵ nhật (13 ngày cố định) | `Almanac.taboos` |
| Tuần trăng | Tuổi trăng lúc 20h giờ VN = thời điểm − điểm sóc gần nhất (`LunarCal.newMoon`, cùng thuật toán đổi lịch) ⇒ 8 pha 🌑🌒🌓🌔🌕🌖🌗🌘 (`round(tuổi / 29.53 × 8) mod 8`). Checkbox **Mặt trăng** hiện icon trong ô ngày; chi tiết ngày luôn có dòng Tuần trăng. Test: mọi mùng 1 = 🌑, mọi rằm = 🌕 trong 2025–2026 | `MoonPhase.of` |
| Ngày lễ | 21 ngày dương + 14 ngày âm + Giao thừa (ngày cuối tháng Chạp); tháng nhuận không có lễ âm; `off` = nghỉ lễ chính thức (nền đỏ nhạt). Ngày dương có **năm áp dụng**: `off` = 1 (luôn nghỉ) hoặc năm bắt đầu nghỉ, `since` = năm bắt đầu có ngày đó. **24/11 Ngày Văn hóa Việt Nam**: có và nghỉ từ 2026 (Nghị quyết 28/2026/QH16, hiệu lực 01/07/2026). **27/7 Thương binh Liệt sĩ**: nghỉ từ 2027 theo dự thảo sửa Bộ luật Lao động (Bộ Nội vụ 09/11/2026, **chưa được Quốc hội thông qua** — user chốt 2026-11-15 đánh dấu trước; nếu luật không qua thì bỏ `2027` ở dòng đó) | `Holidays.of(d, m, lunar, year)` |
| Thời tiết | Open-Meteo `/v1/forecast` 1 request/tỉnh: `daily` (mã WMO, nhiệt độ cao/thấp, độ ẩm TB, khả năng mưa tối đa, lượng mưa, gió max, UV max, mọc/lặn) `past_days=92` + `forecast_days=16`, `current` (nhiệt độ, cảm giác, độ ẩm, mã WMO), `timezone=Asia/Ho_Chi_Minh`. Mã WMO gộp 12 nhóm (Trời đẹp, Ít mây, Có mây, Nhiều mây, Sương mù, Mưa phùn, Mưa nhẹ, Mưa, Mưa to, Tuyết, Dông, Dông mưa đá). Địa điểm: 34 tỉnh/thành sau sáp nhập 07/2025, tọa độ trung tâm hành chính (tỉnh có trung tâm khác tên ghi kèm, vd `Gia Lai (Quy Nhơn)`), mặc định TP. Hồ Chí Minh; 📍 dùng `navigator.geolocation`, làm tròn 0,01° (~1 km), rồi tra tên địa danh qua BigDataCloud reverse geocoding (`locality, principalSubdivision`, vd "📍 Hoàn Kiếm, Hà Nội"; lỗi ⇒ "📍 Vị trí của tôi"). Checkbox **Thời tiết** mặc định bật: ô ngày có icon + mô tả + thấp–cao + 💧độ ẩm (điện thoại chỉ icon + nhiệt độ cao); Chi tiết ngày có mục Thời tiết (bây giờ, ngày đang chọn, 6 ô hôm nay + 5 ngày tới dàn hết chiều ngang — bấm 1 ngày để chọn; nút **📊 Biểu đồ thời tiết** mở hộp thoại 3 chế độ — Theo mùa (xuân 2–4, hạ 5–7, thu 8–10, đông 11–1; nhiệt độ hằng ngày + mưa/độ ẩm, so với TB các năm khác), Theo năm (nhiệt độ hằng ngày, theo tháng: nhiệt độ TB/mưa, độ ẩm/số ngày mưa), Nhiều năm 10/30 năm (nhiệt độ TB năm + xu hướng bình phương nhỏ nhất, mưa năm + số ngày mưa, khí hậu TB theo tháng) — dữ liệu `archive-api.open-meteo.com` (ERA5, trễ ~5 ngày, cache sessionStorage), SVG tự vẽ có tooltip; giai đoạn chưa hết không so tổng mưa; nút **Xem thêm ngày, chi tiết** mở bảng tới ~15 ngày: thời tiết, nhiệt độ, độ ẩm, khả năng + lượng mưa, gió max, UV, giờ mặt trời mọc/lặn) | `Weather`, `WeatherText`, `WeatherView`, `WeatherApp`, `WeatherHistory`, `WxStats`, `WxChart`, `WxChartsView`, `WeatherCharts` |
| Báo thức / đếm ngược | Bấm **đồng hồ kim** ⇒ hộp “⏰ Báo thức / Đếm ngược”: Báo thức = **ngày đang chọn trên lịch** + giờ 1–12 · phút · AM/PM (giờ đã qua bị từ chối); Đếm ngược = giờ/phút/giây tính từ lúc bấm; chọn kiểu âm báo (**Chuông chuẩn · Dịu nhẹ · Nhịp nhanh** + nút `🔊 Thử`), opt-in **Thông báo hệ thống** (Browser Notification API, offline); ghi chú ≤ 200 ký tự; danh sách + ✕ xóa. Lưu localStorage `…alarms` `[{id, at (ms), note}]` và `…alarmOpts`. Mỗi giây `Alarms.tick()`: tới giờ ⇒ hộp “⏰ Tới giờ!” (có **Snooze +5 / +10 phút**) + ghi chú + bíp Web Audio lặp mỗi 1,5 s (tối đa 1 phút) tới khi bấm Tắt; báo thức quá giờ lúc đóng trang kêu ngay khi mở lại. Còn báo thức ⇒ đồng hồ số đầu lịch thành “⏰ 01:23:45” (≥ 1 ngày: “4n 18:34:53”) tới báo thức gần nhất, tooltip = giờ + ghi chú; ô ngày có báo thức hiện ⏰. Chỉ kêu khi trang đang mở | `Alarms` |
| Dành cho bạn | Nút **👤 Của tôi** (toolbar) mở hộp nhập ngày sinh dương lịch **gõ dd/mm/yyyy** (+ 📅 chọn trên lịch; không dùng ô `type=date` gõ tay vì thứ tự ngày/tháng theo ngôn ngữ trình duyệt — en-US là mm/dd, từng làm 11/01/1986 thành 01/11/1986 ⇒ Bính Dần), dòng xem trước “= Âm … · tuổi … · mệnh …” trước khi lưu, giờ sinh (không bắt buộc, datalist như tab Tử vi), giới tính → localStorage `…me` `{d, m, y, hour?, minute?, male}`, không vào link chia sẻ. Mỗi ngày được chấm (`PersonalDay.day`): xung khắc tuổi (`Almanac.clashes` chứa trụ năm sinh) −3 / chi đối xung −2 / lục hại −1 / lục hợp, tam hợp +2 / trùng chi +0,5; nạp âm ngày sinh mệnh +1, cùng hành +0,5, khắc mệnh −1; ngày có hành dụng thần bát tự +1, kỵ thần −1; hoàng đạo +1 / hắc đạo −0,5; mỗi ngày kỵ −0,5 ⇒ ≥3 Rất hợp ★, ≥1 Hợp, >−1,5 Ngày bình thường, còn lại Cẩn trọng ⚠. Lịch tháng: 🎂 sinh nhật dương/âm, ★, ⚠ cạnh số ngày + chú giải. Chi tiết ngày mục **Dành cho bạn** (trên ghi chú ngày): xếp loại + điểm, lý do ✓/✗, lời khuyên, số ngày cá nhân (thần số học, 1–9) + ý nghĩa, giờ hoàng đạo không xung tuổi (★ = hợp tuổi), hướng Sinh Khí của cung mệnh + Tài/Hỷ thần hôm nay, màu của dụng thần | `PersonalDay`, `PersonalText`, `Me` |
| Đầu Chi tiết ngày | 3 ô: **Dương lịch** (+ tuần ISO-8601 · ngày thứ N/365|366 · cung hoàng đạo ngày) · **Âm lịch** (+ tuần trăng tên ngắn (`MoonPhase.short`) · còn N ngày tới Rằm/Mùng 1 · nhãn ✓ Hoàng đạo/✗ Hắc đạo, viền xanh/đỏ) · **Đồng hồ kim** theo giờ máy: mặt 12 giờ + vành 24 giờ chia 12 canh Tý…Hợi (Tý ở đỉnh, tô vàng giờ hoàng đạo của hôm nay, canh hiện tại tô đậm, tam giác đỏ = vị trí hiện tại trên vành 24 giờ), cung ngày/đêm vàng/xám theo mọc–lặn của dữ liệu thời tiết (không có thì ẩn), dòng “Giờ Sửu (1–3h) · hoàng đạo”. Thanh dưới 3 ô: tiến độ năm (%, còn N ngày), lễ dương lịch gần nhất (bấm để chọn ngày), tiết khí hiện tại · còn N ngày → tiết sau. Điện thoại: ô đồng hồ xuống hàng riêng | `HeroFacts`, `AnalogClock` |
| Danh ngôn · Sách · Phim · English · Kiến thức | Khung **5 tab** + nút **🎓 Study** (mở `../study.html` tab mới) trong Chi tiết ngày (dưới ghi chú ngày), tab đang mở lưu `…readsTab`; trên điện thoại hàng tab 1 dòng cuộn ngang. Mỗi ngày 1 mục cố định cho mỗi tab (băm `jd`, mỗi tab 1 salt); 🔄 đi tiếp trong danh sách đã lọc (bước nguyên tố cùng nhau với độ dài nên duyệt hết rồi mới lặp), đổi ngày thì về mục mặc định; **☆/★** lưu yêu thích + nút **📑** mở danh sách đã lưu theo tab (`…favorites`, tối đa 200 mục/tab); ⚙ chọn chủ đề được hiện (`…topics` = `{quote, book, movie, english, link}` mảng id, rỗng = tất cả; Kiến thức chia 3 nhóm Công nghệ / Khoa học & xã hội / Đời sống, tick nhóm = bật/tắt cả nhóm). **Danh ngôn** 393 câu, chủ đề suy từ tác giả (Tục ngữ – ca dao · Danh nhân Việt Nam · Triết lý phương Đông · Danh nhân phương Tây). **Sách** 320 quyển, 9 chủ đề (`BookTopics`). **Phim** ~225 phim (`MoviesA/B/C`, gộp bỏ trùng theo tên), 9 thể loại gồm “Học English”. **English** ~354 từ/cụm từ (`EnglishA/B`, bỏ trùng theo từ): IPA, từ loại, CEFR, nghĩa (UI EN hiện định nghĩa tiếng Anh), câu ví dụ + bản dịch; 🔊 đọc từ và câu bằng `speechSynthesis` của trình duyệt (giọng en-US, không gọi mạng; trình duyệt không hỗ trợ thì ẩn nút). **Kiến thức** ~206 trang web, 15 chủ đề, link mở tab mới `rel="noopener noreferrer"` — tool không gọi tới; URL kiểm tra 2026-11-16 (vài trang chặn bot giữ lại: Investopedia, Krebs on Security, Cambridge Dictionary, British Council LearnEnglish) | `DailyPick`, `DailyReads` |
| Lịch sử | Cuối pane Lịch tháng: **Lịch sử thế giới** + **Lịch sử Việt Nam** của tháng đang xem, 8 sự kiện/tháng mỗi phần (192 sự kiện, ngày dương lịch, chỉ giữ sự kiện chắc ngày), xếp theo ngày; trùng ngày đang chọn thì tô nền; bấm ngày ⇒ chọn ngày đó năm đang xem | `HistoryWorld`, `HistoryVietnam`, `HistoryView` |
| Ghi chú | **Bảng ghi chú chung** (dưới lịch tháng, bên phải danh sách ngày quan trọng): thêm (Ctrl+Enter) / sửa / xóa, mới nhất trên cùng, không theo ngày. **Ghi chú theo ngày**: nút 📝 ở thanh Chi tiết ngày hoặc trong mục “Ghi chú ngày này” (trên Danh ngôn) để thêm / sửa / xóa; ô ngày có ghi chú hiện 📝. Cả hai lưu localStorage (`…notes`, `…dayNotes`), tối đa 500 ký tự/ghi chú, không vào link chia sẻ | `NoteBoard`, `DayNotes` |
| Lịch giao dịch (T+n) | Lớp bật/tắt bằng nút **📈 Lịch giao dịch** (toolbar, mặc định tắt, lưu `…trading`; khi tắt không thay đổi DOM/hành vi cũ). Ngày giao dịch = Thứ Hai–Thứ Sáu không nằm trong bảng nghỉ sàn `CLOSED` chính thức HOSE/HNX **2025–2027** (2025: 12 ngày, 2026: 14 ngày, 2027: 13 ngày; Thứ Bảy làm bù vẫn là `weekend` không giao dịch; nguồn: `docs/tools/vn-securities-calculator.md` mục 3.5). Năm ngoài `CLOSED` suy dự kiến từ `Holidays.of(...).off` (5 ngày làm việc Tết từ Giao thừa, Quốc khánh + 1 ngày từ 2021, các lễ khác + nghỉ bù khi rơi T7/CN) và gắn cờ `estimated: true` (dấu `*`). Hỗ trợ `addTradingDays(jd, n)` (cả `n = 0` và `n < 0`), `countTradingDays(jdFrom, jdTo)` (đếm phiên có dấu `(a, b]`), `adjust(jd, rule)` (`following` / `modified-following` / `preceding` / `unadjusted`), và **đáo hạn phái sinh VN30F/VN100F** (`futuresExpiry(y, m)`, `isFuturesExpiry`, `nextFuturesExpiry` — Thứ Năm tuần thứ 3 hàng tháng, tự lùi phiên liền trước nếu trùng ngày nghỉ). Lưới tháng khi bật làm mờ + gạch ngày không giao dịch, gắn badge **`F`** ngày đáo hạn phái sinh, hiện chú giải + dấu `*` ở ngày nghỉ dự kiến. Chi tiết ngày hiện khối **📈 Lịch giao dịch**: trạng thái + lý do, phiên liền trước/kế tiếp (nếu ngày nghỉ), đáo hạn phái sinh hiện tại/kế tiếp, chip T+1/T+2/T+3 bấm nhảy ngày, ô `T ± n` (`-365..365`), ô **Đến ngày** (`dd/mm/yyyy` + 📅) đếm số phiên, và nút **🧮 Máy tính CK** mở `vn-securities-calculator.html` kèm `#pako:` mang ngày giao dịch đang chọn. Module `TradingDays` dùng chung cho `tools/vn-securities-calculator.html` | `TradingDays`, `TradingView` |
| Tiện ích mở rộng (`🧰 Tiện ích ▾`) | Gom gọn trong 1 menu trên toolbar tab Lịch (không phình thanh công cụ): **🔍 Tìm ngày tốt** (`AuspiciousFinder`/`AuspiciousFinderView`: lọc theo 7 mục đích, khoảng tối đa 366 ngày, cuối tuần/ngày thường, tránh ngày kỵ, tùy chọn hợp tuổi `👤 Tôi`) · **🕯️ Ngày giỗ & Kỷ niệm lặp hằng năm** (`AnnualEvents`/`AnnualEventsView`: lặp theo Âm lịch tự xử lý tháng thiếu 30→29 hoặc Dương lịch 29/2→28/2, đánh dấu trên lưới + Chi tiết ngày, danh sách 60 ngày tới, **xuất `.ics` RFC 5545** cho 1–5 năm kèm tùy chọn lễ âm lịch VN) · **⇄ Đổi ngày Âm ↔ Dương & Tính ngày** (`DateCalc`/`DateCalcDialog`: đổi 2 chiều có tháng nhuận, đếm số ngày/tuần/năm-tháng-ngày/T2–T6/phiên CK, cộng/trừ ± ngày kèm nút nhanh +7/+30/+49 Chung thất/+100 Tốt khốc/+1–2 năm âm Giỗ đầu–Giỗ hết) · **📅 Xem lịch cả năm & 🖨️ In/PDF** (`YearOverview`: lưới 12 tháng thu gọn + `@media print` cho cả lịch tháng và cả năm) · **💾 Sao lưu / Khôi phục JSON** (`BackupData`: xuất/nhập toàn bộ dữ liệu `localStorage` cá nhân offline, kiểm schema chặt, cho chọn Gộp hoặc Thay thế). Ngoài ra tab Tử vi có nút **💑 So tuổi** (`CompatCalc`/`CompatView`: so 2 người theo ngũ hành nạp âm, địa chi, thiên can, cung phi bát trạch, thần số học & hoàng đạo) và tab SIM có nút **⚖️ So sánh SIM** (`SimCompare`: dán tối đa 50 số hoặc bấm `📌 So sánh` từ SIM đang chấm, xếp hạng theo điểm/10, xuất CSV) | `AuspiciousFinder`, `AnnualEvents`, `DateCalc`, `CompatCalc`, `SimCompare`, `YearOverview`, `BackupData` |

Nội dung "nên/kỵ" của trực là tóm tắt phổ biến, tham khảo — không phải luật chuẩn duy nhất.

### Tab Tử vi (tham khảo, giải trí — ghi rõ trên UI)

Vào: họ tên (tùy chọn, chỉ dùng cho thần số học), giới tính, ngày sinh (gõ tay hoặc nút 📅 mở bộ chọn ngày của trình duyệt — chọn ngày dương, ô được ghi theo radio: Âm lịch ⇒ tự đổi sang ngày âm, tháng nhuận có `n`; mở bộ chọn nhảy tới ngày đang gõ) + giờ sinh (gõ hoặc chọn trong datalist 24 mốc giờ kèm canh giờ, `BirthPickers`) + radio **Dương lịch** (mặc định) / **Âm lịch** cạnh giờ sinh (âm lịch: tháng nhuận thêm `n`, vd `15/4n/2020`; tiền tố `âm …` vẫn được nhận dù đang chọn Dương lịch), giờ sinh (tùy chọn), năm âm cần xem.
Lỗi: ngày không tồn tại, ngày sau hôm nay, giờ sai ⇒ viền đỏ ô lỗi + trạng thái `✖`.

| Mục | Luật | Module |
|-----|------|--------|
| Tứ trụ | Năm/tháng/ngày theo âm lịch (sinh trước Tết ⇒ năm âm trước); giờ = chi `⌊(h+1)/2⌋`; **giờ Tý muộn 23–24h ⇒ trụ ngày + can giờ tính sang hôm sau** | `BirthChart.compute` |
| Mệnh, màu, số | Nạp âm năm sinh; màu hợp = hành bản mệnh + hành sinh mệnh, màu kỵ = hành khắc mệnh; số Hà Đồ (Thủy 1,6 · Hỏa 2,7 · Mộc 3,8 · Kim 4,9 · Thổ 5,0) | `BirthChart` |
| Cung mệnh bát trạch | Nam `(1999 − năm âm) mod 9 + 1`, nữ `(năm âm − 1977) mod 9 + 1`; 5 ⇒ nam Khôn / nữ Cấn. 8 hướng Sinh Khí … Tuyệt Mệnh theo bảng bát trạch | `BirthChart.kua` |
| Tuổi hợp/xung | Tam hợp, lục hợp, xung (đối chi), lục hại theo chi năm sinh | `BirthChart.compat` |
| Sao chiếu mệnh | Cửu Diệu theo tuổi mụ, chu kỳ 9 bắt đầu tuổi 10 — nam: La Hầu, Thổ Tú, Thủy Diệu, Thái Bạch, Thái Dương, Vân Hớn, Kế Đô, Thái Âm, Mộc Đức; nữ: Kế Đô, Vân Hớn, Mộc Đức, Thái Âm, Thổ Tú, La Hầu, Thái Dương, Thái Bạch, Thủy Diệu. Đã khớp lichngaytot năm 2027 (Canh Ngọ, Ất Sửu, nam/nữ) | `YearFortune.forYear` |
| Tam Tai · Kim Lâu · Hoang Ốc | Tam Tai theo nhóm tam hợp (Thân Tý Thìn ⇒ Dần Mão Thìn …); Kim Lâu = tuổi mụ mod 9 ∈ {1,3,6,8}; Hoang Ốc = `(⌊tuổi/10⌋ − 1 + tuổi mod 10) mod 6` trên Nhất Cát … Lục Hoang Ốc | `YearFortune` |
| Thái Tuế, ngũ hành năm | Năm tuổi / xung / hại / hợp Thái Tuế theo chi; nạp âm năm ↔ mệnh (sinh, khắc, đồng hành) | `YearFortune` |
| Điểm năm | Sao (±2) + ngũ hành năm (−2…+2) + Thái Tuế (−2…+1) − Tam Tai 2 − Kim Lâu 1 − Hoang Ốc xấu 1 ⇒ Tốt ≥ 3, Khá ≥ 1, Trung bình ≥ −1, còn lại Cần thận trọng | `YearFortune` |
| Thần số học | Pythagoras: A=1 … I=9 lặp lại; tên bỏ dấu (Đ→D); Y là nguyên âm khi không đứng cạnh nguyên âm khác; giữ số bậc thầy 11/22/33; năm cá nhân = ngày + tháng + năm (rút gọn); 4 đỉnh cao, chặng 1 kết thúc ở tuổi `36 − số chủ đạo` | `Numerology` |
| Tương lai gần / xa | 12 tháng âm tới (can chi tháng hợp/xung/hại tuổi + tháng cá nhân) · 10 năm sau năm sau (sao, hạn, đánh giá) | `YearFortune.months`, `HoroView` |

Pane **Bản mệnh** chia thành các khối `<details>` (mở/thu gọn được): Tổng quan · Tứ trụ & cân bằng ngũ hành (đếm hành của 4 can + 4 chi, 3 can + 3 chi nếu không rõ giờ; hành thiếu ⇒ gợi ý màu + hướng) + Nhật chủ (can ngày sinh, 10 lời luận) · Mệnh nạp âm (tính cách, điểm mạnh/yếu, nghề, sức khỏe, hướng, màu, số) · 12 con giáp (tính cách + lời khuyên, tuổi hợp/xung) · Cung hoàng đạo theo ngày dương (`NatalExtra.zodiac`: Bạch Dương 21/3 … Song Ngư 19/2–20/3; nguyên tố = chỉ số mod 4, tính chất = mod 3; "hợp nhất" = cùng nguyên tố, "cũng hợp" = Lửa↔Khí, Đất↔Nước) · Ngày sinh theo lịch vạn niên (thần hoàng/hắc đạo, trực, 28 tú, tiết khí của ngày sinh dương) · Bát trạch · Thần số học + nghề hợp + biểu đồ ngày sinh 3×3 và 8 mũi tên (đủ 3 số ⇒ mũi tên sức mạnh, vắng cả 3 ⇒ mũi tên trống; `NatalExtra.birthGrid`) · 4 đỉnh cao.
Diễn giải thêm (`NatalExplain`, `js/i18n/natal-profile-explanations-vi-en.js`): đoạn chân dung ở Tổng quan, hình tượng 30 mệnh nạp âm, ý nghĩa 4 trụ (năm/tháng/ngày/giờ ↔ giai đoạn đời), ý nghĩa hành vượng + hành thiếu kèm cách bổ sung, ý nghĩa tam hợp/lục hợp/xung/hại, Đông/Tây tứ mệnh.
Văn bản luận giải chi tiết viết theo cặp VI/EN trong `js/i18n/horoscope-detail-texts-vi-en.js` (`HoroDetail`), khóa `T()` là bản tiếng Việt.

### Tab SIM phong thủy (tham khảo, giải trí — ghi rõ trên UI)

Vào: số di động (10 số `0…`, hoặc `+84…`/`84…` 11 số; dấu cách/chấm/gạch được bỏ qua), giới tính, ngày + giờ sinh chủ SIM (tùy chọn) + radio Dương lịch (mặc định) / Âm lịch như tab Tử vi. Đổi radio khi đã có ngày sinh ⇒ tính lại ngay.
Lỗi: có chữ cái, sai độ dài, ngày sinh không tồn tại / sau hôm nay, giờ sai ⇒ viền đỏ ô lỗi + trạng thái `✖`. Lần đầu mở tab, nếu tab Tử vi đã có ngày sinh thì chép sang.

Review công cụ tham khảo (11/2026). Đối chiếu số liệu với simkinhdich trên 8 ca (5 số SIM, 7 ngày sinh) — các ca nằm trong test `sim-feng-shui-pure-modules.test.js`:

| Nguồn | Lấy theo | Ghi chú |
|-------|----------|---------|
| simkinhdich.com | Quẻ chủ = (tổng 5 số đầu mod 8, tổng 5 số cuối mod 8) Tiên thiên, dư 0 = Khôn; hào động = tổng mod 6; hành SIM = tổng rút gọn 1–9 tra Hậu Thiên; tứ trụ bát tự năm theo **Lập xuân**, tháng theo **tiết khí**; tàng can 1 · 0.7/0.3 · 0.6/0.3/0.1; "quẻ quan trọng hơn điểm" | Khớp 100% quẻ chủ, hào động, hành SIM, tứ trụ và lực ngũ hành (đến 0.1) ở mọi ca. Khác: trang **không** đẩy trụ ngày sang hôm sau khi sinh giờ Tý muộn 23–24h (tool đẩy, giống tab Tử vi) |
| viettopreview.vn | Trọng số nhóm: Ngũ hành 3 · Kinh Dịch 3 · Âm dương 2 · Cửu tinh 1 · Dân gian 1; âm dương 6:4 đủ điểm khi bù can năm sinh; quẻ hung = 0, loại Thuần Khảm, Vị Tế; cửu tinh = có số vượng khí (8/9) | Trang duy nhất có thuật toán + thang điểm đầy đủ |
| 35express.org, abcdonline.vn | Ngũ hành 3 · Cửu tinh 1 · Âm dương 2 · Kinh Dịch 2 · Dân gian 2; số → hành theo Hậu Thiên | Cửu tinh còn tính theo vận 8 (2004–2023) — đã cũ |
| tienphong.vn, simthanglong.vn | Âm dương chẵn = âm; nút = hàng đơn vị của tổng; cặp 68/86/39/79/38/78; dụng thần – hỷ thần từ bát tự | simthanglong render kết quả thành ảnh; bỏ phương pháp "4 số cuối chia 80" |
| tuvitinh.com, kinhdich.app | Mức cát hung 64 quẻ (tuvitinh đủ 64 quẻ); lời đoán từng quẻ (kinhdich.app) | Chỉnh 7 quẻ khi ≥ 2 nguồn nói ngược tuvitinh: Thái, Đoài → Đại cát; Thuần Khảm, Khốn, Đại Quá → Hung; Tùy, Lâm → Cát |
| HuggingFace `change_number` (數字能量學) | Bảng 8 sao cặp số (Sinh Khí 14/41/67/76/39/93/28/82 …) | Khớp bảng `SimText.STAR8` |

| Tiêu chí (tối đa) | Luật | Module |
|-------------------|------|--------|
| Âm dương (2) | Chẵn = âm, lẻ = dương. 5:5 ⇒ đủ; 6:4 ⇒ đủ nếu bên nhiều hơn bù can năm sinh (can dương ⇒ nhiều chẵn, can âm ⇒ nhiều lẻ), không thì 0.75; 7:3 ⇒ 0.5; lệch hơn ⇒ 0 | `SimScore.yinYang` |
| Ngũ hành SIM – mệnh (1) | Hành SIM = tổng các số rút gọn 1–9 theo Hậu Thiên (1 Thủy, 2/5/8 Thổ, 3/4 Mộc, 6/7 Kim, 9 Hỏa; số 0 lẻ = Thủy); so mệnh nạp âm năm âm lịch: SIM sinh mệnh 1 · cùng hành 0.75 · mệnh khắc SIM 0.5 · mệnh sinh SIM 0.25 · SIM khắc mệnh 0 | `SimNumber`, `SimScore.natal` |
| Bổ khuyết tứ trụ (2) | Tứ trụ bát tự (`BaziUseful.solarPillars`: năm đổi ở Lập xuân, tháng theo tiết khí lúc sinh, can tháng Ngũ Hổ Độn; ngày/giờ từ `BirthChart`). Lực hành: can 1, chi theo tàng can. Nhật chủ vượng khi hành cùng loại + hành sinh nó ≥ 45% (chi tháng tính gấp đôi). Nhược ⇒ dụng thần = hành **yếu hơn** trong {cùng loại, sinh nó}; vượng ⇒ hành yếu nhất trong {nó sinh, nó khắc, khắc nó}. Điểm theo vai trò hành SIM: dụng 1 · hỷ 0.75 · nhàn 0.4 · cừu 0.2 · kỵ 0 | `BaziUseful` |
| Quẻ chủ (1.5) · quẻ hỗ (1) | 64 quẻ thứ tự Văn Vương, mức Đại cát 1 · Cát 0.75 · Bình 0.5 · Hung 0; quẻ hỗ = hào 2–4 / 3–5; quẻ biến (đảo hào động) chỉ để luận | `SimHexagram`, `SimText.HEX` |
| Thể – Dụng (0.5) | Quái có hào động (1–3 ⇒ hạ, 4–6 ⇒ thượng) là Dụng; Dụng sinh Thể hoặc tỷ hòa 1 · Thể khắc Dụng 0.75 · Thể sinh Dụng 0.25 · Dụng khắc Thể 0 | `SimHexagram` |
| Cửu tinh (1) | Vận Huyền Không 20 năm theo năm hiện tại (vận 1 = 1864, vận 9 = 2024–2043). SIM có số sao vượng (vận 9 ⇒ 9) 1 · có số sinh khí (2 sao kế: 1, 2) 0.6 · chỉ có số thoái khí (8) 0.4 · không có 0 | `SimScore.nineStar` |
| Dân gian (1) | 0.4 × nút/10 (nút = tổng mod 10, 0 ⇒ 10) + 0.4 × tỷ lệ cặp cát bát tinh (bỏ 0 và 5 rồi ghép cặp liền nhau; Sinh Khí, Thiên Y, Diên Niên, Phục Vị là cát) + đuôi số 0.2 đẹp / 0.1 thường / 0 kiêng (tứ/ngũ/lục quý, tam hoa, sảnh ≥ 3, taxi, lặp, gánh, 68/86/39/79/38/78, đuôi năm sinh; kiêng 49, 53) | `SimNumber.pairs/folk` |

Tổng /10 = điểm đạt / tổng tối đa của các tiêu chí tính được × 10 (không có ngày sinh ⇒ bỏ 2 tiêu chí theo chủ, tối đa 7).
**Quẻ chủ Hung ⇒ điểm tối đa 4.9** (hiện tag "Quẻ chủ Hung" + lý do) vì mọi nguồn coi quẻ chủ là yếu tố quyết định. Xếp loại: ≥ 8 Rất tốt · ≥ 6.5 Tốt · ≥ 5 Trung bình · còn lại Chưa hợp.
Pane **Chấm điểm**: khối Tổng kết (lời khuyên theo xếp loại, điểm mạnh = tiêu chí đạt ≥ 75%, cần cân nhắc = < 40%), mỗi tiêu chí hiện kết quả · ý nghĩa của kết quả · cách tính (`SimExplain`, `js/ui/sim-score-explanations.js`).
Mệnh nạp âm, tuổi, cung mệnh vẫn theo năm âm lịch (tập quán VN); chỉ phần tứ trụ/dụng thần dùng lịch tiết khí ⇒ bảng tứ trụ ở tab SIM có thể khác tab Tử vi (tab Tử vi tính trụ năm/tháng theo âm lịch).

**Chưa có:** Bát hạn (chưa tìm được bảng nguồn đáng tin; 4 điểm dữ liệu thu được không khớp chu kỳ đơn giản nào).

### Nâng cấp đợt 2026-12-30/31 (Plan 11 phase)
- **Quick wins (P01):** `WeatherApp.reload()` khi restore JSON · lưu bền `simCompare` · nút `🖨️ In / PDF` + CSS `@media print` tự bung `<details>` cho tab Tử vi & SIM · `Ctrl+Enter`/`Esc` ở `DayNotes` · nút lịch `📅` ở `afDlg`/`dcDlg`/`cpDlg` · khối `📜 Ngày này năm xưa` trong `DayDetail`.
- **Nhắc sớm & Tìm nhanh (P02):** `CalSearch` + `CalSearchView` — dải `#upStrip` (0/3/7/14 ngày + tùy chọn Rằm/Mùng 1), hộp `🔍 Tìm nhanh` (`/` · `Ctrl+K` · `?panel=search`) không dấu xuyên 5 nguồn, sự kiện cá nhân & ghi chú ngày trong `#events`.
- **`.ics` nâng cao & Xem cả năm (P03):** `IcsExport` (`VALARM` 0/1/3/7 ngày, gập dòng theo byte UTF-8 ≤ 75 octets, kèm Rằm/Mùng 1, 24 tiết khí, ghi chú ngày, lịch sàn/đáo hạn phái sinh) · `YearAnalytics` + `YearOverview` 3 tab (Lưới 12 tháng có lọc `👤 Tôi`, 24 Tiết khí kèm giờ giao, Kỳ nghỉ dài & gợi ý ghép phép).
- **Văn khấn & Checklist lễ cúng (P04):** `RitualData` (15 bài) + `RitualEngine` + `RitualView` (tự điền ngày âm/dương, can chi, tên người giỗ, gợi ý tại `DayDetail`, chỉnh cỡ chữ, chép, in A4).
- **Sổ hồ sơ gia đình & Tìm ngày tốt 2 tuổi (P05):** `FamilyProfiles` (≤ 50 hồ sơ, migration từ `me`, không vào `#pako:`) + chọn nhanh ở Tử vi/SIM/So tuổi/`afDlg` · `AuspiciousFinder` lọc đồng thời 2 tuổi và giờ tốt an toàn cho cả hai.
- **Phong thủy dân gian 3-trong-1 (P06):** `FolkTools` + `FolkToolsView` (Làm nhà & gợi ý tuổi mượn · Xông đất đầu năm · Năm sinh con hợp bố mẹ).
- **Tìm dãy SIM theo mẫu (P07):** `SimPattern` + `SimPatternView` (≤ 4 wildcard = 10.000 tổ hợp, quét theo mẻ ≤ 12 ms khớp 100% `SimScore.evaluate`, loại quẻ Hung, ghim thẳng sang `SimCompare`).
- **Lịch giao dịch nâng cao (P08):** `MarketSchedule` (độc lập, không sửa `trading-days-vn.js`): đồng hồ phiên UTC+7 live, tính ngược `T−2` & `ĐKCC ↔ GDKHQ`, checkbox phụ `Mốc ETF & BCTC` (`E`/`B`).
- **Thời tiết theo giờ/AQI, Đọc mỗi ngày & Báo thức (P09):** `WeatherHourly` (24h tới trên cùng endpoint `wx3.` + AQI/PM2.5 từ `air-quality-api.open-meteo.com`, ADR #18) · `DailyReadsSearch` (tìm 5 kho + flashcard English `★`/CEFR) · `Alarms` (preset 5/15/25/45/60p + lặp hằng ngày/T2–T6).
- **Lá số Tử Vi Đẩu Số 12 cung (P10):** `TuViCore` + `TuViStars` + `TuViTexts` + `TuViView` (Nam phái phổ biến VN: 12 cung, Thân, Ngũ hành Cục, 14 chính tinh M/V/Đ/B/H, Lục Cát/Lục Sát/Lộc Tồn/Bác Sĩ/Thái Tuế/Tràng Sinh/Tứ Hóa/Tuần/Triệt, Đại vận/Tiểu vận/Lưu niên, đồ hình 4×4 + Tam phương Tứ chính SVG, danh sách mobile, tải SVG vector, in A4).

## 5. Module & luồng

```text
src/vietnamese-lunar-calendar/
  vietnamese-lunar-calendar.template.html    # khung + @include
  styles/lunar-calendar-month-grid-and-day-detail.css · trading-calendar-layer.css
  js/calendar/  lunar-solar-conversion-ho-ngoc-duc.js (LunarCal) · can-chi-solar-terms-nap-am.js (CanChi)
                auspicious-days-hours-almanac.js (Almanac) · vietnam-solar-lunar-holidays.js (Holidays) · trading-days-vn.js (TradingDays) · date-text-parser.js (DateText)
  js/i18n/      en-lunar-calendar-ui-strings.js · en-trading-calendar-ui-strings.js · en-almanac-terms.js · weather-codes-and-vn-provinces-vi-en.js (WeatherText)
                daily-quotes-*.js (QuotesClassic/QuotesVietnam/QuotesWorld) · book-of-the-day-*.js (Books…) · *-history-events-by-month-vi-en.js (HistoryWorld/HistoryVietnam)
  js/weather/   open-meteo-daily-weather-client.js (Weather: url, parse, load + cache)
  js/horoscope/ birth-chart-pillars-and-feng-shui.js (BirthChart) · yearly-fortune-stars-and-age-taboos.js (YearFortune)
                pythagorean-numerology-name-and-birth.js (Numerology) · horoscope-interpretation-texts.js (HoroText)
  js/samples/   demo-dates-registry.js (DEMOS) · horoscope-demo-profiles.js (HORO_DEMOS)
  js/horoscope/ western-zodiac-and-element-balance.js (NatalExtra)
  js/ui/        month-grid-view.js (MonthGrid) · day-detail-pane.js (DayDetail) · horoscope-tab-view.js (HoroView) · horoscope-natal-profile-view.js (HoroProfile)
                horoscope-tab-controller.js (HoroApp) · lunar-calendar-app.js (tab + điều phối)
                weather-cell-and-forecast-view.js (WeatherView) · weather-location-controller.js (WeatherApp)
                daily-quote-and-book-pickers.js (DailyQuote, BookOfDay) · history-this-month-view.js (HistoryView) · note-board-controller.js (NoteBoard) · day-notes-controller.js (DayNotes) · trading-calendar-view.js (TradingView)
  tests/        lunar-calendar-pure-modules.test.js · trading-days-vn.test.js · horoscope-pure-modules.test.js · i18n-dictionary-coverage.test.js · weather-open-meteo-parse.test.js · daily-quotes-books-history-data.test.js
```

Ô nhập/mẫu/link → `DateText.parse` → `jd` → `select(jd)` → `MonthGrid.build` (lưới + sự kiện trong tháng) + `DayDetail.render` + thanh trạng thái.
Lỗi nhập ⇒ ô nhập viền đỏ + trạng thái `✖ …`, không đổi ngày đang xem. Module dùng chung từ Data Workbench: `I18n`, `ShareCodec`, `Dom`, `ThemePicker`, `PhoneLayout`.

Phím: `← → ↑ ↓` đổi ngày (focus trong lưới), `PageUp/PageDown` đổi tháng, `Home` về hôm nay, `Enter` ở ô nhập = Xem ngày.

### Chuyển tab mang theo ngày sinh

Tab Lịch: **🔮 Xem tử vi** / **📱 Xem SIM** lấy ngày đang chọn (dương lịch) làm ngày sinh — khóa khi chọn ngày sau hôm nay. Tab Tử vi: **📱 Xem SIM**; tab SIM: **🔮 Xem tử vi** — mang ngày sinh, loại lịch, giờ sinh, giới tính (`useBirth`). Tên ở tab Tử vi và số SIM ở tab SIM giữ nguyên; tab SIM chưa có số ⇒ chỉ chép ngày sinh, focus ô số SIM.

## Điện thoại

- Tab ở hàng cuối header (📅 Lịch · 🔮 Tử vi · 📱 SIM phong thủy); mỗi tab có toolbar, pane-switch và dòng trạng thái riêng.
- Tab Tử vi: form xuống dòng, trang cuộn được, 2 pane **Bản mệnh** · **Vận hạn** cao 85dvh. Tab SIM tương tự với 2 pane **Chấm điểm** · **Luận giải**.
- Tab Lịch: 2 pane trong carousel: **Lịch tháng** (pane 0, mặc định) · **Chi tiết ngày** (pane 1). Chạm 1 ô ngày, 1 sự kiện, hoặc `Xem ngày` ⇒ tự sang pane 1; nạp mẫu/link ⇒ pane 1.
- Điều hướng tháng (◀ tháng năm ▶) nằm trên thanh của pane Lịch tháng nên luôn thấy; toolbar cuộn ngang, `Xem ngày` ghim trái.
- Desktop > 900px không có `#split` kéo đổi tỉ lệ: lưới tháng và chi tiết có bề rộng tự nhiên, tỉ lệ cố định 1.15 : 1.
- Không có thao tác chỉ-hover: thông tin trong `title` của ô (âm lịch, can chi, thần) đều có trong pane chi tiết.

## Giới hạn

- Năm 1800–2199. Trước 1968 lịch VN thực tế có lúc dùng UTC+8; tool luôn tính UTC+7 (giống lịch Hồ Ngọc Đức).
- Giờ giao tiết sai số vài phút (công thức Meeus rút gọn).
- Thời tiết là request dữ liệu duy nhất của tool (ADR #18; ngoài beacon đếm lượt xem GoatCounter): chỉ có ~3 tháng qua + 16 ngày tới (tháng khác ô trống, chi tiết ghi “Chưa có dữ liệu”); là 1 điểm trên tọa độ trung tâm tỉnh, không phải trung bình cả tỉnh; ngày đã qua là số liệu mô hình/phân tích lại, không phải trạm đo. Không có mạng / bị chặn ⇒ mục Thời tiết báo `✖ Không tải được thời tiết`, lịch vẫn chạy. Open-Meteo miễn phí cho dùng phi thương mại (giới hạn 10k request/ngày/IP).
- Dựng 1 tháng ≈ 42 ô × (đổi lịch + tiết khí) — tức thời; test round-trip 146k ngày chạy ~6 giây.
- **Lịch giao dịch (Bảo trì hằng năm):** bảng ngày nghỉ sàn chính thức `CLOSED` trong `src/vietnamese-lunar-calendar/js/calendar/trading-days-vn.js` hiện cập nhật đến hết năm **2027**. Hằng năm khi HOSE/HNX công bố thông báo lịch nghỉ giao dịch năm mới (bao gồm ngày hoán đổi/nghỉ bù), cần bổ sung năm mới vào `CLOSED_ROWS`, cập nhật test `trading-days-vn.test.js` rồi build lại cả `vietnamese-lunar-calendar` và các tool dùng chung `TradingDays` (`pwsh scripts/build-single-file-tool.ps1 -Check`). Các năm chưa có trong bảng được tính dự kiến theo luật và đánh dấu `*` trên UI; không bao gồm lịch nghỉ riêng ngân hàng hoặc tạm ngừng giao dịch đột xuất.
