---
name: pr-description
description: Chuẩn PR description của workspace — 2 template khác nhau cho fix bug và feature mới, title conventional commit dưới 70 ký tự. Dùng khi user nhờ "viết PR description", "tạo PR", "PR body", "message PR".
---

# PR description

Title: conventional commit prefix (`feat:`/`fix:`/`refactor:`/...), dưới 70 ký tự.

## Fix bug

```
## Document:
## Test time:
## Root cause:
## Summary/Fix:
## Impact:
## Test plan:
```

## Feature mới

```
## Document:
## Summary:
## Impact:
## Test plan:
```

## Giải thích field
- `Document`: link ticket (Jira / GitHub issue / Azure DevOps) và/hoặc spec trong `docs/`.
- `Test time` (chỉ fix bug): thời điểm + môi trường (UAT/local) + business date đã verify.
- `Root cause` (chỉ fix bug): nguyên nhân gốc, không chỉ triệu chứng.
- `Impact`: phạm vi ảnh hưởng, rủi ro regression, module/flow liên quan; đổi contract liên service → liệt kê bên gọi + thứ tự deploy.
- `Test plan`: checklist các bước đã/cần verify.

KHÔNG tự chạy `gh pr create` / `git push` — đưa PR body + lệnh cho user tự chạy.
