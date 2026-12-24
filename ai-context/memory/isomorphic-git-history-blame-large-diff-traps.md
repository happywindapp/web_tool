---
applies-to: all
date: 2026-12-24
service: workspace
tags: [one-editor, isomorphic-git, blame, diff, headless]
---
# Git history / Blame trong browser: diff vượt trần gán sai dòng, so với git CLI

- **Triệu chứng:** Blame gán **mọi dòng** của file cho 1 commit, không báo gì. **Nguyên nhân:** `SeqDiff.diff` trả `null` khi số thay đổi vượt trần (1.500), code coi `null` là "không có dòng chung". **Cách xử lý:** kết quả "không tính được" phải là trạng thái riêng (dòng `?` + thông báo); trước Myers, neo theo dòng xuất hiện đúng 1 lần ở cả 2 bản (patience) để đoạn cần diff nhỏ lại (`LineDiff`).
- **Đối chiếu với git thật:** `git log --name-status` khớp hoàn toàn nếu tắt rename (`--no-renames`) và merge so với parent đầu tiên. `git blame` lệch vài dòng ở đoạn lặp (dòng trống, `}`) vì có nhiều diff tối thiểu bằng nhau, không phải lỗi.
- **Test bằng node:** fs shim truyền cho isomorphic-git phải trả Promise (nó dò `readFile()` có `.catch`), nếu không nó coi là callback và treo. `GIT_CONFIG_GLOBAL=os.devNull` làm git trên Windows lỗi ⇒ dùng `-c commit.gpgsign=false`.
- **Lọc theo SHA:** so `oid.startsWith(q)`, không `includes`: số trong message ("step 12") trùng chữ số giữa SHA nên lọc ra commit lạ.
- **Nút hành động đầu dòng là hợp đồng ngầm:** thêm nút mới vào sau nút cũ; chèn lên đầu làm đổi thói quen bấm và làm hỏng test chọn `.ex-act` đầu tiên.
