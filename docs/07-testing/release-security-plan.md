# Kế hoạch bảo mật trước phát hành

Ngày 07/12/2026, giờ Việt Nam. Đánh giá chỉ đọc trên nhánh `feature/phase3`. Mục tiêu là tách credential, xử lý advisory Socket.IO và hoàn thiện kiểm thử phát hành. Multi-platform SIT vẫn 14/15 PASS. [Biên bản cleanup](repository-cleanup.md)

## 1. Credential và phạm vi ảnh hưởng

| Nguồn | Vai trò và bằng chứng | Mức ưu tiên |
|---|---|---|
| `apps/server/.env` và `experiments/database-api/.env` | Hai cấu hình PostgreSQL cục bộ dùng cùng PGUSER và cùng PGPASSWORD. Rotate role này ảnh hưởng cả Backend lẫn experiment. Kiểm tra các tác vụ maintenance, migration và fixture kế thừa biến kết nối trước khi thực hiện. | P0 |
| `experiments/mqtt-spike/.env` | Backend hardware transport đọc cấu hình này để kết nối EMQX qua MQTT TLS. Các probe của experiment cũng dùng cấu hình đó. | P0 |
| `experiments/embedded-wokwi/synchronized-uav/mqtt_config.h` | Tài khoản MQTT UAV khác username Backend. Phép đối chiếu cho thấy mật khẩu của hai tài khoản MQTT trùng nhau và trùng với mật khẩu PostgreSQL ở trên. | P0 |
| `.pio/build/esp32doit-devkit-v1/firmware.bin`, `firmware.elf` dưới firmware chính thức | Cả hai có chuỗi khớp mật khẩu trong header. `wokwi.toml` trỏ tới hai artifact này. Các artifact đang ignored, có thể bị lộ khi gửi hoặc chia sẻ ngoài Git. Kiểm kê người nhận và phiên Wokwi trước đây theo bằng chứng hiện có, không suy đoán mức độ phát tán. | P0 |
| `apps/server/.env` phần JWT, biến xác thực Wokwi, biến E2E và session fixture | JWT không trùng các credential phát hiện dùng lại theo phép so sánh cục bộ. Wokwi token là quyền riêng. E2E đọc biến môi trường. Rotate hoặc thu hồi riêng nếu phát hiện bằng chứng phơi lộ. | P1 có điều kiện |
| `apps/client/test-results/`, `playwright-report/`, `.local-backups/` | Log, trace và archive có thể chứa dữ liệu xác thực, session hoặc thông tin tài khoản. Giữ ACL, hạn chế chia sẻ, rà từng artifact trước khi xuất. Audit lịch sử trước đó không thấy khớp ở 429 blob text reachable và 321 file text tracked trong phạm vi đã dò. Giới hạn gồm dữ liệu cũ đã đổi, artifact binary và nội dung ngoài refs. | P1 |

### Thứ tự đề xuất và phương án quay lui

1. Ghi manifest của môi trường, role và cấu hình phụ thuộc. Dừng chia sẻ firmware hiện hành; xác định lại những bản đã từng được gửi tới Wokwi hoặc bên nhận khác. Chuẩn bị đường kiểm tra Backend bằng Software Runtime khi hardware ngắt.
2. Tách PostgreSQL khỏi MQTT trước. Dùng credential PostgreSQL mới riêng, ưu tiên role được phân quyền tối thiểu phù hợp với Backend và role riêng cho experiment nếu triển khai cho phép. Cập nhật các cấu hình liên quan trong cửa sổ đã duyệt. Kiểm tra kết nối tới đúng DB, app Auth/REST, migration guard và fixture guard. Nếu lỗi, quay lại cấu hình/schema tương thích qua role an toàn đã chuẩn bị. Tránh tái kích hoạt credential dùng chung đã nghi phơi lộ.
3. Tạo credential MQTT riêng cho từng vai trò Backend, UAV và probe nếu cần. Giữ quyền ACL đã nghiệm thu theo đúng topic. Kiểm tra MQTT TLS và các quyền allow/deny bằng namespace thử nghiệm, rồi chuyển Backend và firmware có phối hợp. Giữ namespace sản phẩm, telemetry, ACK, heartbeat, STALE và Failsafe.
4. Build firmware thay thế với tài khoản thử có quyền tối thiểu. Kiểm tra hash, Artifact/Git ignore, broker TLS, telemetry v2, ACK, heartbeat và preflight trong đúng một phiên được duyệt. Artifact cũ chỉ xử lý sau khi artifact mới đã kiểm chứng. Rollback bằng phiên bản code cũ được build lại với credential còn an toàn. Nếu không có đường hardware an toàn, quay về Software Runtime cho demo thay vì dùng lại binary cũ.
5. Gói phát hành nên mang source và cấu hình mẫu hoặc artifact dùng profile demo riêng có ACL giới hạn và tuổi thọ ngắn. Bản BIN/ELF build theo môi trường cá nhân giữ nội bộ. Không gắn giá trị thật vào docs, Git, manifest phát hành, log hoặc artifact định chia sẻ.

Cần người dùng phê duyệt cửa sổ thay đổi PostgreSQL/EMQX, tài khoản/role và áp dụng credential mới, build và gửi artifact thay thế nếu cần. Lượt cleanup chưa rotate, upload hoặc chỉnh ACL.

## 2. Dependency advisory

Đã đọc cả bảy lockfile và đối chiếu phiên bản đang cài với phiên bản resolve. `apps/server` và `experiments/database-api` cùng có chuỗi bên dưới. `apps/client` có nhánh client. Lockfile Desktop, Mobile và simulation-core không chứa các package này. `experiments/mqtt-spike` có `mqtt → ws 8.23.0` đã đạt mốc vá của advisory ws. Kết quả audit trước đó trên bộ lockfile này là 5 mục High mỗi Server/experiment database-api và 3 mục High ở Client. Các mục được quy theo package bị ảnh hưởng, có chung advisory gốc. Wrapper đóng gói shared renderer nên vẫn phụ thuộc kết quả xử lý Client.

| Package | Đang cài và quan hệ | Advisory, dải ảnh hưởng và mốc vá |
|---|---|---|
| `engine.io` | 6.6.12, gián tiếp qua Socket.IO Server 4.8.4 | GHSA-c8pq-854x-25q2 / CVE-2026-144306, <6.6.13; phiên bản vá 6.6.13. Còn dùng ws thuộc dải lỗi ở lockfile hiện tại. |
| `ws` | 8.21.3 ở Server, Client, database-api. Cha gồm engine.io, engine.io-client, socket.io-adapter và mqtt tùy lockfile | GHSA-37g9-w4hg-h9qr / CVE-2026-140009, nhánh 8.x là >=8.0.0 <8.23.0; mốc vá 8.23.0. Registry có 8.23.1. |
| `engine.io-client` | 6.6.8, gián tiếp qua socket.io-client 4.8.4 | Ảnh hưởng tái suy dẫn qua ws. Metadata 6.6.8 vẫn yêu cầu `ws ~8.21.0`; chưa có bản client mới hơn ở thời điểm tra. |
| `socket.io-adapter` | 2.5.8, gián tiếp qua socket.io 4.8.4 | Ảnh hưởng qua ws. Registry có 2.5.9 dùng `ws ^8.23.0`, nằm trong range của Socket.IO. |
| `socket.io-client`, `socket.io` | 4.8.4, phụ thuộc trực tiếp ở các app/experiment tương ứng | Giữ phiên bản 4.8.4 cho bản vá hẹp. Kiểm chứng toàn bộ nhánh transitive thực tế, gồm cả dependency được copy/bundle vào Desktop và Mobile. |

Cả hai advisory mô tả rủi ro từ chối dịch vụ do cạn bộ nhớ khi peer mạng tiếp cận được đường transport có phiên bản ảnh hưởng. Với Engine.IO, Backend liên quan trực tiếp khi phục vụ transport đó. Với ws, đánh giá riêng WebSocket peer của các đường Node/server, CLI/test và backend origin mà wrapper sử dụng. Trình duyệt/WebView dùng WebSocket native theo build và runtime, cần xác minh bundle thay vì đồng nhất dependency tồn tại trong lockfile với khả năng ảnh hưởng renderer. Backend nghe trên loopback giảm khả năng tiếp cận từ xa. Port forward, proxy và bản demo dùng mạng dùng chung làm thay đổi điều kiện tiếp cận. [Engine.IO advisory API](https://api.github.com/advisories/GHSA-c8pq-854x-25q2) · [ws advisory](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)

### Bản vá nhỏ nhất để trình duyệt

- Giữ Socket.IO server/client 4.8.4. Resolve Engine.IO **6.6.13** và adapter **2.5.9** ở Server và database-api, cùng nhánh ws **tối thiểu 8.23.0**. Range hiện tại của Socket.IO chấp nhận hai phiên bản này.
- `engine.io-client@6.6.8` khai báo `ws ~8.21.0`, nên cập nhật lockfile đơn thuần chưa thể loại mọi bản ws 8.21.3. Ưu tiên bản upstream cập nhật range khi có. Nếu cần phát hành sớm, trình duyệt riêng một override có phạm vi dưới `engine.io-client` ở các package bị ảnh hưởng, rồi xác minh cây resolve và npm audit. Đây là cập nhật ngoài range do package cha khai báo, cần test tương thích trước khi phát hành. Không áp override chung cho toàn repo theo mặc định.
- Metadata Engine.IO/Socket.IO/ws đều chấp nhận Node thấp hơn Node 24.16 đang dùng. Đây là kiểm tra engine range, chưa xác nhận hành vi transport. Kiểm tra REST/Socket auth, handshake và fallback, reconnect, refresh/revoke, Web Chromium, Desktop Electron và Capacitor Android (background/foreground), cộng Socket.IO test của database-api. Sau duyệt, kiểm MQTT TLS và phạm vi ACL nếu cây resolve của MQTT thay đổi do dedupe. Không dùng audit fix hoặc nâng major tự động.

## 3. Authentication chưa commit

Chỉ `apps/server/src/routes/auth.routes.js` có diff trong nhóm Auth. So sánh HEAD với working tree bằng TypeScript AST cho cây cú pháp giống nhau, bỏ qua định dạng, dấu nháy và dấu phân nhóm cú pháp tương đương. Diff hiện tại chỉ định dạng. Không có bằng chứng xác định tác giả hoặc lý do chỉnh format.

Giới hạn 30 lượt/phút mỗi tiến trình, tối đa hai đăng nhập đồng thời, `Retry-After`, giải phóng slot trong `finally` và `Cache-Control: no-store` đã có ở HEAD. Diff không đổi role, JWT algorithm/claims, session rotation/revoke, REST route, Socket.IO hay logic reconnect Web/Desktop/Mobile. Rủi ro hiện hữu của bể quota dùng chung là client khác có thể bị 429 khi tải login tăng. Nghiệm thu file format riêng nếu muốn giữ. Trước bất kỳ thay đổi chức năng nào, thử login hợp lệ/sai, 429 và giải phóng slot khi client ngắt, expiry, refresh cạnh tranh, replay/logout/revoke, role enforcement REST/Socket, reconnect khi Backend restart và foreground Android. Unit test đã chạy trong cleanup chỉ bao gồm Client Auth và Mission helper.

## 4. Readiness, Mission route và fixture lifecycle

| Tầng cần xác minh | Dấu hiệu hiện có | Ý nghĩa |
|---|---|---|
| Process | Backend tồn tại hoặc cổng bind | Có thể còn đang recover và gắn route. |
| API và PostgreSQL | `GET /health` sau khi đăng ký route, truy vấn DB và tên DB mong đợi | DB đúng đích và HTTP phục vụ. Hardware có thể chưa bật. |
| MQTT | Broker session sẵn sàng và subscription đã xác nhận | Chưa khẳng định UAV có telemetry mới. |
| UAV hardware | `GET /api/devices/uav-01` qua role phù hợp, broker ready và telemetry v2 mới, trạng thái ONLINE | Chỉ xác nhận liên lạc. |
| Preflight | Kiểm theo Mission và dữ liệu hiện hành, gồm trạng thái, owner, pin, IMU, PWM/khoang và dock khi nghiệp vụ yêu cầu | Chỉ gửi lệnh khi thỏa điều kiện; giữ ngưỡng STALE/ACK hiện tại. |

Harness nên log riêng deadline và kết quả từng tầng, xác minh DB fixture qua health trước khi thao tác và tránh gửi lại lệnh khi kết quả chưa rõ. Route legacy `POST /api/missions/:id/:action` bị unified runtime đăng ký trước business route và trả 409 `USE_EXECUTION_API`; giữ phản hồi này. Lệnh chuẩn đi qua `POST /api/missions/:id/execution/commands` với revision và command ID. Chưa sửa endpoint hoặc startup.

Manifest fixture đề xuất gồm run ID, cluster, DB name, OID, owner, script và commit tạo fixture, thời điểm tạo, trạng thái PASS/FAIL, hạn giữ, nội dung bằng chứng và quyết định retention. Demo/SIT/FAIL cần giữ tới khi duyệt. Fixture tạm của PASS chỉ là ứng viên sau khi lưu kết quả. Dry-run đối chiếu đúng identity, allowlist của chính lượt tạo và danh sách bảo vệ, liệt kê lý do trước mọi hành động. Dừng khi có client, prepared transaction, owner/OID khác, dữ liệu bất thường, fixture được config dùng hoặc trùng danh sách bảo vệ. Bảo vệ `postgres`, `template0`, `template1`, `uav_delivery`, `uav_delivery_phase3_test`, fixture MP-13 và toàn bộ database đã giữ ở đợt cleanup. Chưa triển khai cleanup tự động.

## 5. Điều kiện phát hành và phê duyệt còn lại

- Phê duyệt rotation theo role, cập nhật config có phối hợp, redaction và quyền chia sẻ artifact. Xác nhận secrets không nằm trong các gói dự định bàn giao, các credential cũ đã thu hồi sau chuyển đổi.
- Phê duyệt bản vá hẹp Engine.IO/adapter/ws và quyết định override client nếu upstream chưa có bản phù hợp. Chạy audit lại các lockfile, kiểm tra cây resolve và toàn bộ kiểm thử auth/realtime/phân nền tảng đã liệt kê trước khi kết luận advisory đã xử lý.
- Duyệt diff format Auth tách riêng nếu cần checkpoint. Duyệt bản đóng gói/signed artifact và checksum trên Web, Windows, Android sau khi xác minh runtime. MP-13 chỉ được đánh dấu PASS khi có bằng chứng Hardware đa nền tảng riêng.
- Nếu tiếp tục dọn hai thư mục build, cần tài khoản có quyền xóa đúng hai đích đã duyệt. Tác vụ security review giữ nguyên ACL, backup, firmware, dependency, Database và mã nghiệp vụ.

## 6. Trạng thái Security Hardening A ngày 07/12/2026

Checkpoint cleanup `b56cf469e4a0ec5d155f694e8a7565390270fc17` đã được lưu cục bộ. Người dùng chấp nhận tạm giữ hai thư mục build chịu giới hạn quyền Windows. Tách credential PostgreSQL đang **BLOCKED trước rotate**. Backend và experiment dùng chung `postgres`, là superuser đăng nhập duy nhất và owner của 36 database. Đã xác nhận một profile pgAdmin local trỏ cùng role. Cần chốt các consumer và chuẩn bị phiên nhập bí mật tương tác. Kết nối PostgreSQL bằng credential hiện tại và kiểm tra chỉ đọc Phase 3/MP-13 đạt. Chưa thực hiện rotate PostgreSQL hoặc MQTT. [Biên bản PostgreSQL và phương án khôi phục](security-hardening-postgresql.md)

Người dùng chưa đồng ý đổi mật khẩu `postgres` hoặc cập nhật pgAdmin4 cùng đợt. Đã chuẩn bị phương án role runtime `uav_app` chỉ cho Phase 3, có ma trận GRANT theo cột, tách migrator/fixture và giới hạn kết nối qua HBA do PUBLIC đang cấp CONNECT. Chưa tạo role, cấp quyền, đổi HBA hay cập nhật local env. MP-13 và các DB bằng chứng giữ cấu hình hiện hành. Mật khẩu superuser cũ từng trùng MQTT vẫn là rủi ro riêng. Tách role ứng dụng và rotate MQTT từng vai trò không thu hồi credential PostgreSQL cũ. Security Hardening A vẫn **BLOCKED**. [Thiết kế, kịch bản kiểm thử và rollback](security-hardening-postgresql.md#7-phương-án-thay-thế-đã-audit-chưa-triển-khai)

### Kết quả rollout role runtime đã phê duyệt

**PostgreSQL runtime least privilege: PASS.** Backend fixture chạy và kiểm thử thực tế bằng `uav_app`. Sau khi test đạt, local Backend được chuyển sang role này và kết nối đọc Phase 3 thành công qua IPv4/IPv6. HBA chỉ còn allow TCP loopback tới Phase 3 cho `uav_app`. Fixture kiểm thử đã được giữ và đóng quyền truy cập runtime. Tổng 37 database gồm đủ 36 database ban đầu.

**PostgreSQL superuser credential rotation: NOT RUN.** Mật khẩu `postgres` cũ từng trùng MQTT và vẫn là rủi ro phát hành. Chưa rotate MQTT, build firmware hoặc thay dependency. [Bằng chứng triển khai, kiểm thử và rollback](security-hardening-postgresql.md#8-triển-khai-role-runtime-đã-được-phê-duyệt)

## 7. Security Hardening B

Checkpoint Hardening A là `e9b31024f7982b25c4854e9a3c4fd04c928fa8d0`. Preflight MQTT xác minh TLS, hiện trạng 37 database và backup hai cấu hình cục bộ trên D. Lần đầu dừng trước MQTT CONNECT vì giá trị nhập qua DPAPI trùng mật khẩu PostgreSQL của `uav_app`. Các artifact cũ vẫn chứa credential đã dùng chung với `postgres`; giữ riêng và không đưa vào gói phát hành. [Biên bản Hardening B](security-hardening-mqtt.md)

### Kết quả sau đổi mật khẩu Backend, trước khi bổ sung ACL

**MQTT Backend authentication PASS, ACL FAIL.** Giá trị nhập lại độc lập với các mật khẩu hiện tại. Broker chấp nhận CONNECT mới qua TLS 1.3 và từ chối mật khẩu Backend cũ. Bốn quyền cần thiết đạt, nhưng broker cũng cho Backend publish/subscribe ngoài phạm vi, có bằng chứng giao nhận marker trên topic ngoài hợp đồng. Chưa cutover `.env`, giữ file CLIXML mã hóa và chưa chuyển sang ESP32. Tài khoản superuser PostgreSQL cũ vẫn chưa rotate. [Bằng chứng SUBACK, PUBACK và bản tin nhận được](security-hardening-mqtt.md#5-kết-quả-xác-minh-sau-khi-đổi-mật-khẩu-backend-trên-emqx)

### Kết quả kiểm tra lại sau khi bổ sung ACL

**MQTT Backend rotation và ACL: PASS.** Backend và ESP32 đều đạt 10/10 ca ACL. Hai phép subscribe wildcard bị từ chối với `0x87`. MQTT 3.1.1/QoS 0 đạt cả bốn topic. Backend đã kết nối lại qua TLS 1.3 với `experiments/mqtt-spike/.env` đã cập nhật. File được Git bỏ qua, các probe đã đóng và file CLIXML trung gian của Backend đã được xóa. Bước tiếp theo là rotate riêng ESP32, xác minh lại quyền rồi build firmware trong lượt được cấp quyền. Credential superuser PostgreSQL cũ vẫn chờ xử lý riêng. [Bằng chứng kiểm tra lại](security-hardening-mqtt.md#6-kết-quả-kiểm-tra-lại-acl-và-xác-minh-cấu-hình-backend)

### Kết quả sau khi đổi mật khẩu ESP32

**Hardening B hoàn tất với ngoại lệ được người dùng chấp nhận cho đồ án nội bộ.** MQTT Authentication và ACL của Backend và ESP32 **PASS**, firmware build **PASS**, kiểm tra credential trong BIN/ELF **FAIL WITH ACCEPTED RISK**, firmware runtime **NOT RUN**. Mật khẩu ESP32 cũ bị broker từ chối. Backend và ESP32 đạt 10/10 ACL và bốn luồng MQTT 3.1.1/QoS 0 nhận đúng bản tin thử. Giữ mật khẩu, ACL và bản build hiện tại. BIN/ELF chứa credential thật chỉ được giữ cục bộ và phải loại khỏi gói nộp bài. Checkpoint chỉ gồm tài liệu. PostgreSQL superuser credential rotation vẫn **NOT RUN**. Multi-platform SIT giữ 14/15 PASS, MP-13 FAIL và tạm hoãn. [Bằng chứng build và kiểm tra artifact](security-hardening-mqtt.md#7-xác-minh-credential-esp32-sau-khi-đổi-và-kiểm-tra-firmware)

## 8. Security Hardening C

- Áp dụng bản vá cho `apps/server`, `apps/client` và `experiments/database-api`. Giữ Socket.IO server/client 4.8.4 và Engine.IO Client 6.6.8. Lockfile server và database-api nâng Engine.IO lên 6.6.13 và adapter lên 2.5.9. Cả ba resolve `ws` 8.23.1. Override chỉ áp dưới `engine.io-client` vì range upstream vẫn là `~8.21.0`. [Advisory ws](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)
- `npm ls` xác nhận cây cài đặt hợp lệ và `npm audit` trả về 0 lỗ hổng cho cả ba package tại thời điểm kiểm tra. Chỉ các phiên bản trong phạm vi bản vá thay đổi. MQTT có thể dùng bản ws được dedupe trong transport WebSocket. Đường MQTT của Backend dùng `mqtts://`, ánh xạ tới TLS trực tiếp trong thư viện đang cài.
- Đạt 8 ca Socket.IO loopback với polling và WebSocket, kiểm tra từ chối auth thử, trao đổi sự kiện có ACK và reconnect. Backend unit test đạt 23/23, Playwright Chromium smoke độc lập đạt 1/1. Production build Web có đủ HTML và Cesium assets trong thư mục output mới được Git bỏ qua. Output mặc định `dist` gặp lỗi quyền ghi đè `EPERM`.
- Các ca loopback dùng fixture riêng. Luồng đăng nhập nghiệp vụ, MQTT live, Desktop và Android chưa được chạy lại trong lượt vá dependency này.

## 9. Final Regression sau triển khai năm điểm

Checkpoint dependency `6b79931`, checkpoint điểm giao `5128d07` và checkpoint MQTT reconnect được tách riêng. Hồi quy dùng Backend đầy đủ dưới `uav_app` trên fixture đã sao lưu. Cầu MQTT backend đạt reconnect sau sửa về quản lý SUBACK, giữ nguyên credential và ACL. Hardening B tiếp tục giữ **FAIL WITH ACCEPTED RISK** cho credential artifact. PostgreSQL superuser rotation và firmware runtime vẫn **NOT RUN**; MP-13 vẫn **FAIL, tạm hoãn** với SIT lịch sử **14/15 PASS**. [Bằng chứng, giới hạn và trạng thái từng nền tảng](final-regression-testing.md)
