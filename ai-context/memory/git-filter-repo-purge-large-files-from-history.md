---
applies-to: all
date: 2026-12-08
service: workspace
tags: [git, filter-repo, history, large-files]
---
# Xoá file nặng khỏi lịch sử Git bằng git-filter-repo

- **Triệu chứng:** `.git` phình (735 MB do `Documents/<môn>/` — 283 file ôn thi ~445 MB, nay ở `D:\Document\Chung chi Chung Khoan\`); GitHub từ chối file > 100 MB.
- **Nguyên nhân:** xoá file ở commit mới không xoá blob trong lịch sử; ref ẩn `refs/agents/*` (checkpoint của agent host) và `refs/codex/*` vẫn giữ blob sống.
- **Cách xử lý đúng:** git-filter-repo 2.47 cài ở `C:/_devtools/git-filter-repo` (`pip install --target`, không có trên PATH). Backup mirror trước, `git update-ref -d` các ref `refs/agents/*`, `refs/codex/*`, rồi `PYTHONPATH=/c/_devtools/git-filter-repo python -m git_filter_repo --path <dir>/ --invert-paths --force`. Tool tự gỡ remote `origin` ⇒ user tự `git remote add` + force-push (AI không push). Lần 2026-12-08: `.git` 735 MB → 30 MB, backup ở `C:/_web_tool-backup-261208.git`.
