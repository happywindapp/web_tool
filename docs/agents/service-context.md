# Đồng bộ context vào repo service

Mỗi repo service có Git root riêng. Khi mở repo đó trực tiếp hoặc chạy ở cloud, agent dùng `AGENTS.md`, adapter và skills nằm trong checkout của service. Hub quản lý rule chung, memory và tài liệu nguồn. Đăng ký service trong `template.config.json` trước khi đồng bộ.

Từ hub, chạy bằng PowerShell. `-TargetRoot` là Git root của service, `-ServiceKey` khớp `services[].key`.

```powershell
./scripts/sync-service-context.ps1 -TargetRoot ../orders -ServiceKey orders

$service = @{
  TargetRoot = '../orders'
  ServiceKey = 'orders'
  ContextFile = @('docs/glossary.md')
}
./scripts/sync-service-context.ps1 @service
./scripts/sync-service-context.ps1 @service -Check
```

- Lệnh cập nhật các block `shared:hub` trong `AGENTS.md`, `CLAUDE.md` và `.github/copilot-instructions.md` (nhúng sẵn `service-rules` cho Copilot PR Review/CLI). Cấu hình VS Code do từng repo quản lý bằng trình chỉnh sửa Settings (JSONC); khuyến nghị đặt `"chat.useClaudeMdFile": false` trong `.vscode/settings.json` của repo service để Copilot VS Code (Local harness) không nạp lặp `AGENTS.md` qua `CLAUDE.md`.
- Gộp `permissions.deny` của hub (`.claude/settings.json`) vào `.claude/settings.json` của service: chỉ thêm rule còn thiếu, giữ mọi key/rule sẵn có; file không phải JSON hợp lệ ⇒ dừng và in danh sách rule để thêm tay. Chạy bằng `pwsh` để JSON được format gọn (Windows PowerShell 5.1 thụt lề rộng nhưng vẫn hợp lệ).
- Skill được phân phối vào `.agents/skills/` và `.claude/skills/`. Lệnh bảo vệ file cùng tên đã có ở service nếu nội dung khác và file chưa thuộc manifest đồng bộ.
- **Memory tự động theo service:** Mặc định lệnh tự thu thập các bài học trong `ai-context/memory/*.md` có frontmatter `service: workspace` (hoặc `all`) và `service: <ServiceKey>`, giúp agent ở repo service luôn có sẵn bài học liên quan mà không cần liệt kê tay từng file. Dùng `-NoServiceMemory` để tắt chọn tự động và `-NoServiceMemory:$false` để bật lại. Manifest lưu lựa chọn trong `autoServiceMemory` cho cả lần sync và `-Check` tiếp theo. Các file chọn trực tiếp qua `-ContextFile` vẫn được giữ.
- `-ContextFile` nhận thêm các file Markdown cần chọn trong `docs/`, `ai-context/project-context.md`, `ai-context/memory/`, hai file `ai-context/working/issues-open.md`, `ai-context/working/sprint-current.md` và `server-config.example.md`. Các file `working` và file cấu hình mẫu chỉ được sao chép khi chọn rõ; rà nội dung trước khi đưa vào Git service, vì snapshot có thể lỗi thời. Không cho phép `server-config.md` chứa giá trị thật. Bỏ qua `-ContextFile` để dùng lại danh sách đã lưu trong `.agents/service-context.json`. Truyền `-ContextFile @()` để bỏ các tài liệu chọn tay (kết hợp `-NoServiceMemory` nếu muốn gỡ toàn bộ snapshot).
- Bản sao trong `ai-context/shared/` ghi rõ đường dẫn nguồn và SHA-256 trong `AGENTS.md`. Lệnh chỉ gỡ file khi nội dung vẫn khớp lần đồng bộ trước.
- Lệnh cảnh báo link Markdown inline tương đối dạng đơn giản trong snapshot nếu đích không thuộc danh sách file được chọn; `-Check` báo lỗi khi còn link thiếu. Không tự chép thêm: chọn file cần thiết bằng `-ContextFile` hoặc thay link bằng tham chiếu rõ tới bản nguồn ở hub. Link ngoài, anchor, code, link reference-style và cú pháp phức tạp không được kiểm đầy đủ; cần rà thủ công các dạng này.
- Rà diff ở repo service rồi đưa các file sinh và manifest vào Git. `-Check` chỉ đọc và báo drift (lệch nội dung) khi chạy từ hub cùng tham số.

## Kiểm drift nhiều repo

Điền `services[].repo` là đường dẫn checkout local tuyệt đối hoặc tương đối với Git root của hub. Sau đó chạy:

```powershell
./scripts/check-service-context.ps1
./scripts/check-service-context.ps1 -ServiceKey orders,web
```

Lệnh chạy `-Check` theo manifest từng service, báo từng repo lỗi hoặc thiếu và trả exit code khác 0 nếu có lỗi hoặc link snapshot thiếu. Không fetch, clone hoặc sửa repo. Có thể chạy trong CI sau khi CI checkout hub và **tất cả** repo cần kiểm với quyền đọc phù hợp; mặc định template không tự checkout repo hay cấu hình credentials.

Xem [kịch bản smoke test](tool-compatibility.md#smoke-test-từ-checkout-sạch) để kiểm tra repo service trên mỗi môi trường.

Manifest lưu danh sách chọn tay trong `manualContext`. Khi nâng cấp từ manifest cũ, tài liệu thường được giữ và phạm vi memory được tính lại. Truyền `-ContextFile` với danh sách đầy đủ ở lần nâng cấp nếu cần giữ bài học đã chọn riêng.
Manifest cũ chưa có `autoServiceMemory` dùng mặc định bật; `-Check` (kể cả `check-service-context.ps1`) báo lệch cho tới khi chạy sync lại một lần. Với service đã từng tắt, truyền `-NoServiceMemory` ở lần đồng bộ đầu tiên sau nâng cấp để lưu lựa chọn đó.
