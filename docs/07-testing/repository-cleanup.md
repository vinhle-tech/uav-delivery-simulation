# Repository Cleanup Phase 1

Ngày 07/12/2026, giờ Việt Nam. Nhánh `feature/phase3`, HEAD `a010c8cf3f2c77c2f6508388cb561104aa0797ea`. Kết quả **hoàn thành 2/4 đường dẫn**. Windows không cấp quyền xóa hai thư mục build còn lại. [Phạm vi và số liệu audit gốc](repository-audit.md)

## Kiểm tra và kết quả từng đường dẫn

Index trống trước cleanup. Đã kiểm tra diff, tham chiếu, kích thước, Git ignore, đường dẫn tuyệt đối dưới workspace ổ D, và reparse point ở mọi phần tử trước khi xóa đệ quy. Hai thư mục build có cấu trúc Vite gồm `assets/`, `cesium/` và `index.html`, đúng dung lượng audit. Không thấy Backend, build hoặc harness đang dùng bốn đường dẫn. Playwright MCP và Wokwi MCP ở chế độ tiến trình nền, không trỏ vào chúng. Tham chiếu còn lại là ghi nhận audit, tài liệu nghiệm thu lịch sử và quy tắc ignore. Harness MP-13 sử dụng thư mục TEMP cha, tự sinh lại cache khi cần. Log, ảnh, harness và các gói demo độc lập được giữ.

| Đường dẫn đã phê duyệt | Byte | Kết quả |
|---|---:|---|
| `apps/client/tsconfig.tsbuildinfo` | 385 | Sao lưu, đối chiếu byte, bỏ Git tracking và xóa cache working tree. |
| `apps/client/test-results/mp13-temp/node-compile-cache/` | 2.190.720 | Đã xóa đúng thư mục cache Node. TEMP cha và bằng chứng MP-13 còn nguyên. |
| `apps/client/test-results/hybrid-dist/` | 13.418.405 | Còn nguyên. PowerShell báo Access denied tại CSS đầu tiên. File mở đọc độc quyền được, không có dấu hiệu khóa tại thời điểm kiểm tra. |
| `apps/client/test-results/telemetry-dist/` | 13.418.405 | Còn nguyên sau lần thử riêng. ACL thừa kế cho nhóm của tiến trình chỉ cấp Write và ReadAndExecute, không có quyền Delete. |

Đã bỏ **2.191.105 byte nội dung** ở các đích được duyệt. Còn **26.836.810 byte** trong hai thư mục build. Windows hiện chạy tài khoản không phải Administrator, và quyền hiệu dụng hiện có không xóa được hai đích. Cần tài khoản có quyền xóa đối với hai đường dẫn chính xác hoặc quyền Delete được cấp đúng phạm vi trước khi thử lại. ACL và ownership đã được giữ nguyên.

Người dùng đã duyệt tạm giữ `hybrid-dist/` và `telemetry-dist/` khi lưu checkpoint Repository Cleanup. Hai thư mục vẫn được Git bỏ qua. Không cần thay đổi quyền Windows cho checkpoint này.

## Cache TypeScript và Git ignore

- Cache JSON có metadata phiên bản TypeScript. Blob working tree khác blob ở HEAD. Bản sao nguyên byte tại `.local-backups/repository-cleanup-phase1-20261207-085327/tsconfig.tsbuildinfo`, có `cache-backup.json` ghi blob và checksum. SHA-256 đã kiểm tra lại `d0bab2bee8e5f5c4ae58bb2dd9ef2e584a0d8906a86be0aec97439b393ebe1e2`.
- Root `.gitignore` thêm `/.local-backups/`, `*.dump`, `*.pgdump`, `.env`, `.env.*` có ngoại lệ mẫu, `node_modules/` và `*.tsbuildinfo`. Bổ sung ngoại lệ `!.env.*.example` trong ignore của Backend để rule cục bộ giữ các mẫu theo môi trường. Giữ rule cũ theo app cho Vite/Playwright, Desktop out, Android build và `local.properties`, PIO/BIN/ELF và `mqtt_config.h`. Rule cũ trong `.git/info/exclude` còn nguyên.
- Git index chỉ có staged deletion của **cache TypeScript** từ `git rm --cached`. Hai file ignore và hai biên bản chưa stage. Nguồn Auth, `phase2-audit.mjs`, local workspace và báo cáo audit lịch sử được giữ nguyên. HEAD không đổi.

## Dung lượng trước và sau

Snapshot trước xóa được lấy sau khi lưu rule ignore. Snapshot sau xóa gồm bản sao cache và metadata, trước khi tạo hai biên bản. Kích thước workspace là tổng nội dung file kể cả `.git`, dependency và thư mục backup có ACL.

| Chỉ số | Trước | Sau | Chênh lệch |
|---|---:|---:|---:|
| Tổng nội dung workspace | 1.355.862.519 byte | 1.353.671.908 byte | −2.190.611 byte |
| File | 24.085 | 23.696 | −389 |
| Thư mục | 4.194 | 4.193 | −1 |
| Dung lượng trống ổ C | 9.642.639.360 byte | 9.640.464.384 byte | −2.174.976 byte |
| Dung lượng trống ổ D | 248.433.471.488 byte | 248.436.654.080 byte | +3.182.592 byte |

Workspace giảm ròng thấp hơn tổng nội dung đã xóa vì có backup và metadata Git. Dung lượng trống đo ở hai thời điểm còn chịu ảnh hưởng cấp phát NTFS và hoạt động khác trên máy. Không quy toàn bộ biến động ổ D cho cleanup.

## Xác minh nhẹ sau cleanup

- `git diff --check` và `git diff --cached --check` đạt. Git báo chuyển LF sang CRLF ở một số working files.
- Client và simulation-core đạt TypeScript `--noEmit --incremental false`. **16/16 test** Client Auth và Mission helper đạt. Đây là unit/typecheck, không phải regression engine/ứng dụng đa nền tảng.
- `git check-ignore --no-index` đạt 16 ca phải ignore và 11 ca phải giữ, bao gồm migration, lockfile, Gradle wrapper, Android manifest, firmware source, test source, mẫu env/MQTT và tài liệu nghiệm thu. Xác nhận APK, EXE và hai firmware artifact chính thức vẫn tồn tại.
- Multi-platform SIT vẫn 14/15 PASS, MP-13 FAIL và tạm hoãn. Mốc 36 database lấy từ biên bản đã nghiệm thu. Tác vụ này không tạo fixture hay thao tác PostgreSQL. Các thay đổi dependency, credential, Auth và gói phát hành chờ phê duyệt riêng. [Kế hoạch bảo mật](release-security-plan.md)
