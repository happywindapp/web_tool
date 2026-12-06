---
applies-to: all
date: 2026-12-06
service: workspace
tags: [securities-exam-calculator, study, subject-filter, i18n, vm-test, TVTC-BLPHCK]
---
# Máy tính bài tập CK: nguồn luật, filter môn học, bẫy test

- **Triệu chứng:** thêm dạng bài/môn mới phải trích lại PDF/PPT (~45 phút/agent); môn mới thêm vào `study/` nhưng không có trong filter môn của máy tính, hoặc dạng bài không hiện khi lọc môn.
- **Nguyên nhân:** luật + test case đã trích nằm ở `plans/reports/researcher-261130-1511-ptdtck-calculation-types.md` và `...-trading-calculation-types.md`; filter môn đọc `Calc.SUBJECTS` + `spec.src` (+ `Calc.TAB_SRC` cho tab Khớp lệnh), không tự suy ra từ `study.html`.
- **Cách xử lý đúng:**
  - Đọc 2 report trên trước khi thêm dạng bài.
  - Môn mới: làm theo `docs/tools/securities-exam-calculator.md` mục "Thêm môn mới" — `src` = mã đề `study/<MA_DE>.html` (chuỗi hoặc mảng), dạng bài nhiều môn dùng mảng thay vì spec trùng. Test `calculator-specs-match-textbook-answers.test.js` chặn `src` lạ.
  - Khớp lệnh (ATO/ATC, liên tục) thuộc cả CBTTCK lẫn MG-DT-CK (đề CBTTCK có ATO, MG có khớp lệnh) ⇒ `TAB_SRC.match`.
  - Quy ước đã chốt: ATO/ATC 3 bước (KL max → gần giá khớp gần nhất/tham chiếu → giá cao hơn), "KL dư nhỏ nhất" chỉ là tuỳ chọn; MP dư → LO giá khớp cuối ± 1 bước; trả lãi nửa năm: YTM = 2 × r kỳ, MD = D/(1+y/m).
  - Template tool mới phải include `theme-filter-popover-chips.css` (chứa `:root[data-theme]`), thiếu thì select Giao diện vô tác dụng.
  - Chuỗi không dấu ("Mua", "KL") lọt test i18n (test chỉ bắt chữ có dấu) ⇒ kiểm EN bằng headless.
  - Môn QLQ (quản lý quỹ): 14 dạng riêng ở `js/calcs/portfolio-*` + `fund-performance-*`, chuỗi EN ở `js/i18n/en-fund-management-calculator-strings.js`; bài thầy Trí dùng phương sai **tổng thể** (chia n). Số viết cứng trong `S.raw` (vd `0,5`) không đổi theo ngôn ngữ ⇒ dùng ký hiệu (`½`) hoặc `S.f`.
  - Môn PS (phái sinh): 15 dạng ở `js/calcs/derivatives-futures-margin-and-pricing-*` + `derivatives-option-pricing-and-otc-rate-*`, chuỗi EN ở `js/i18n/en-derivatives-calculator-strings.js`; ví dụ số của slide + chỗ slide sai ở `docs/study/ps.md`.
  - Môn PT-BC-TC-DN (phân tích BCTC): tab `fsa`, 12 dạng ở `js/calcs/financial-statement-*`, chuỗi EN ở `js/i18n/en-financial-statement-analysis-calculator-strings.js`; quy ước: bình quân (đầu+cuối)/2, năm 360 ngày, ROI = EBIT/tổng vốn bình quân, g = ROE × b, CP thưởng tính từ đầu năm (VAS 30); đáp án tài liệu sai ở `docs/study/pt-bc-tc-dn.md`. View gọi `T(r.label)` ⇒ nhãn kết quả phải là khoá tĩnh (không `T("… {x}")`). Headless: ô `#find` không tìm theo spec id ⇒ duyệt bằng tab + chip `#inBody > :first-child > button`.
  - Môn TVTC-BLPHCK (tư vấn tài chính & BLPH): tab `advise`, 10 dạng ở `js/calcs/advisory-project-appraisal-*` + `underwriting-commitment-*`, chuỗi EN ở `js/i18n/en-financial-advisory-and-underwriting-calculator-strings.js`; quy ước: B/C = PV dòng thu / PV dòng chi (dòng âm sau năm 0 tính vào chi), PP lấy lần cộng dồn về ≥ 0 cuối cùng, EBIT < lãi vay ⇒ không thuế, ROA trong ROE đòn bẩy là EBIT/tổng vốn (trước thuế ⇒ ROE = [ROA + (ROA − rD)·D/E](1 − t), không dùng rE = rU + (rU − rD)(1 − t)D/E), "tối thiểu – tối đa" có 2 lựa chọn `minmax` (slide môn này: cam kết chắc chắn lượng sàn) và `minmax-cancel` (đề CBTTCK: dưới sàn hủy cả đợt). Số đếm môn trong nhãn filter = spec riêng + spec dùng chung có `src` chứa môn.
  - Mọi file calcs chung 1 global scope ⇒ grep tên helper trước khi khai báo (`growth` đã có ở time-value-of-money). Ô `list` tuỳ chọn cần `{ ...FP.list(...), opt: true }`; UI `isBad` đã cho list `opt` rỗng. Tham số thứ 4 của `FP.list` là hint hiển thị, không phải placeholder.
  - So ngưỡng tiền/giá có thập phân (ký quỹ duy trì, hoà vốn) phải dùng epsilon theo độ lớn: giá VN30F 1 chữ số lẻ × hệ số nhân 100.000 làm `bal < mm` sai khi số dư đúng bằng mức duy trì. Cổ tức/coupon có thời điểm ngoài [0, T] ⇒ `S.fail`, đừng chiết khấu.
  - Test vm: `assert.deepEqual` mảng khác realm luôn fail ⇒ so `JSON.stringify`/`.length`. `node --test <thư mục>` báo fail giả ⇒ truyền danh sách file `*.test.js`.
