# 0001 — Hub là knowledge hub điều phối AI, không phải runtime

- **Status:** accepted

## Context

Nhiều AI tool cùng làm trên nhiều service có Git root riêng. Cần một nơi giữ rule, tài liệu nguồn, bài học và workflow mà không trộn với code nghiệp vụ.

## Decision

`c:/_web_tool` chỉ chứa rule (`AGENTS.md`), tài liệu (`docs/`), context AI (`ai-context/`) và skills (`.agents/skills/`). Code thật sống ở repo service riêng, đăng ký trong `template.config.json` (workspace này là 1 repo duy nhất nên không dùng file đó).

## Consequences

- Docs ở hub mô tả hệ thống và cách điều phối; chi tiết runtime của service nằm trong `readme.md` của repo đó.
- Phiên mở thẳng repo service cần bootstrap riêng → [service-context](../agents/service-context.md).
