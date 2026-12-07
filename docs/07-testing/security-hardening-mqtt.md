# Security Hardening B – Tách credential MQTT

Ngày 07/12/2026, giờ Việt Nam. **Security Hardening B hoàn tất với ngoại lệ do người dùng chấp nhận cho phạm vi đồ án nội bộ.** MQTT Authentication và ACL của Backend và ESP32 **PASS**. Firmware build **PASS**, kiểm tra credential trong BIN/ELF **FAIL WITH ACCEPTED RISK**, firmware runtime **NOT RUN**. PostgreSQL superuser credential rotation **NOT RUN**. Multi-platform SIT giữ 14/15 PASS, MP-13 FAIL và tạm hoãn.

Checkpoint A `e9b31024f7982b25c4854e9a3c4fd04c928fa8d0`, nhánh `feature/phase3`. Commit gồm hai tài liệu PostgreSQL và release security. Local env, backup HBA, Auth diff và artifact ngoài checkpoint. [Biên bản Hardening A](security-hardening-postgresql.md)

## 1. Phạm vi và kết quả trước rotation

| Vai trò | Nguồn cấu hình giữ bí mật | MQTT topic theo hợp đồng hiện tại |
|---|---|---|
| Backend | `experiments/mqtt-spike/.env`. Runtime `apps/server/src/simulation/hardware-mqtt.js`, MQTT watch/probe và helper MQTT của experiment đọc file này. | Publish `command`, `heartbeat`. Subscribe `telemetry`, `ack`. |
| ESP32 | `experiments/embedded-wokwi/synchronized-uav/mqtt_config.h`. `sketch.ino` dùng cấu hình và CA cục bộ lúc biên dịch. Wokwi TOML chỉ trỏ tới BIN/ELF. | Publish `telemetry`, `ack`. Subscribe `command`, `heartbeat`. |

- Hai username hiện có khác nhau, cùng broker và cổng TLS 8883. Đã đối chiếu không in secret. Hai MQTT password hiện tại vẫn trùng nhau và trùng mật khẩu `postgres`, khác mật khẩu `uav_app`. Mỗi file local chứa credential đều được Git bỏ qua.
- Namespace của firmware chính thức là `uav-codex-lab`. README và harness nghiệm thu dùng `MISSION_MQTT_NAMESPACE=uav-codex-lab` cho Backend. Fallback trong env MQTT vẫn là `uav-solo-lab`. Giữ nguyên cả hai giá trị. QoS probe độc lập chỉ dùng `uav-delivery/uav-codex-lab/dev/uav-01/` và một topic kiểm tra ngoài hợp đồng được tạo dưới namespace lab.
- TLS tới đúng broker đạt bằng trust store của Backend và bằng CA đọc từ cấu hình ESP32. Cả hai xác minh hostname và chain, thương lượng TLS 1.3 trong các kết nối thử. Đây là handshake TLS từ máy local, chưa phải MQTT CONNECT với mật khẩu mới hoặc handshake trên ESP32.
- Không thấy runtime Backend, MQTT watcher/probe hoặc kết nối TCP 8883 đang hoạt động trên máy tại thời điểm lấy mẫu. Wokwi MCP báo `running=false, connected=false`. Wokwi MCP chỉ xác minh phiên do chính server quản lý. Broker chưa được quản trị trực tiếp qua API từ phiên này, nên cần người dùng kiểm danh sách Clients ở deployment EMQX trước khi đổi và trước khi chạy probe ghi.
- Kiểm tra PostgreSQL chỉ đọc xác nhận 37 database và bảo toàn tên/OID/owner từ mốc Hardening A. Kiểm được 36 database cho phép kết nối, ghi nhận 0 Execution ACTIVE. Phase 3 giữ `ord-45773963` ASSIGNED, Mission COMPLETED và 0 xác nhận giao hàng. Fixture MP-13 giữ `ord-793db211` PENDING, 0 Mission liên kết và tài khoản ADMIN vẫn hiện diện.
- Đã sao lưu hai cấu hình MQTT trên ổ D tại `.local-backups/mqtt-rotation-20261207024351079/`, thư mục ignored với ACL hạn chế cho tài khoản hiện tại và SYSTEM. Đã đọc lại bản sao và xác minh SHA-256. Manifest lưu metadata file và dấu kiểm tra. Không ghi credential vào tài liệu.
- Lần nhập DPAPI đầu tiên đọc được. Đối chiếu trong bộ nhớ cho kết quả trùng credential `uav_app` và khác credential MQTT cũ. Đã dừng trước MQTT CONNECT và trước khi sửa file local. Chưa xác minh được trạng thái credential tương ứng trên EMQX. Nếu giá trị đó đã được lưu trên broker, cần thay riêng mật khẩu Backend ngay bằng một giá trị độc lập và đánh giá riêng việc đổi credential `uav_app` với phê duyệt của người dùng.

## 2. Thứ tự rotation và bằng chứng sẽ thu

1. Trong đúng deployment EMQX Cloud, kiểm Monitor → Clients cho hai username đang dùng và xác nhận không có phiên hoạt động. Đổi duy nhất mật khẩu Backend trong Access Control → Authentication. Nhập cùng mật khẩu vào PowerShell qua `Read-Host -AsSecureString`, transfer file DPAPI chỉ nằm trong `.local-backups/`. Không đổi username, ACL hoặc cấu hình TLS. [EMQX Cloud Authentication](https://docs.emqx.com/en/cloud/latest/deployments/default_auth.html) · [EMQX Cloud Clients](https://docs.emqx.com/en/cloud/latest/deployments/clients.html)
2. Đối chiếu bí mật mới khác mật khẩu MQTT còn lại, `postgres` và `uav_app`. Kiểm CONNECT mới thành công và một CONNECT mới bằng mật khẩu cũ bị từ chối. Cập nhật đúng khóa mật khẩu Backend local. Nếu kiểm thử thất bại, dừng ở Backend, phân tích lý do và giữ tiến trình nghiệp vụ dừng. Không tự khôi phục mật khẩu cũ.
3. Dùng hai client độc lập có client ID mới, clean session, MQTT 5, QoS 1, không retain. Hai bên subscribe/publish theo hợp đồng và đối chiếu nonce nhận được, PUBACK/SUBACK. Phép thử từ chối dùng reason code rõ ràng. Kiểm direction ngược và một topic ngoài phạm vi. Kiểm trước khi phát bất kỳ marker nào rằng không có client nghiệp vụ hoạt động, gồm thực tế trên broker do người dùng xác nhận. Payload probe không phải lệnh Mission hay telemetry schema v2. Không gửi vào namespace fallback. Không dùng CONNECT hoặc PUBACK đơn thuần làm bằng chứng ACL.
4. Sau khi Backend đạt, người dùng chuẩn bị mật khẩu ESP32 qua DPAPI riêng. Tạo mật khẩu độc lập, kiểm tra giá trị đầy đủ và kiểm tra nó có chứa nguyên chuỗi của bất kỳ credential nào cần bảo vệ hay không. Sau đó mới đổi đúng tài khoản ESP32 trên deployment. Kiểm TLS, xác minh mật khẩu cũ bị từ chối và thử đủ quyền/ngăn quyền ESP32 trước khi cập nhật duy nhất macro mật khẩu trong `mqtt_config.h`. Đóng sạch phiên MQTT do lượt kiểm thử tạo. Đối chiếu broker Clients để xác minh phiên cũ đã đóng.
5. Sau ACL ESP32 đạt, giữ bản cũ trong thư mục giới hạn ACL và kiểm SHA-256 trước khi build đè `.pio/build`. Build PlatformIO với pin toolchain hiện hành. Đo RAM/Flash, checksum BIN/ELF mới, xác minh schemaVersion 2, không còn mật khẩu MQTT cũ hoặc PostgreSQL trong artifact mới. Không sửa logic firmware. Bản mới vẫn chứa credential ESP32 mới trong binary và không dùng để chia sẻ công khai.

## 3. Artifact hiện hành cần bảo toàn

| File | Byte | SHA-256 | Bằng chứng |
|---|---:|---|---|
| `firmware.bin` | 976320 | `2d00e147f5a4dcb8c570cf015df384b69a65b0d46a8947e68e1755ac5d351acb` | Khớp chuỗi MQTT cũ và PostgreSQL cũ. |
| `firmware.elf` | 15254020 | `d45caeb065357ab450e77bff5f83f773d332067b8b131ece01574a99d9ecf6cf` | Khớp chuỗi MQTT cũ và PostgreSQL cũ. |

Hai artifact cũ vẫn nguyên tại build cục bộ ignored. **Không dùng để phát hành.** Trước khi build mới, sao chép và xác minh hai artifact cũ trong kho D hạn chế truy cập. Tách artifact bằng chứng khỏi đầu ra sẽ dùng cho demo. Chưa chạy PlatformIO, chưa upload hoặc chạy Wokwi trong lượt kiểm tra trước rotation.

## 4. Trạng thái nghiệm thu và phạm vi phát hành

| Mục | Kết quả |
|---|---|
| TLS baseline | PASS với trust store Backend và CA ESP32 trên client máy local. |
| MQTT Backend rotation, credential cũ và ACL | PASS. TLS 1.3, mật khẩu cũ bị từ chối, ACL 10/10 và kết nối lại bằng cấu hình cục bộ đã cập nhật. Xem mục 6. |
| MQTT ESP32 rotation, credential cũ và ACL | CONNECT mới đạt, credential cũ bị từ chối, ACL 10/10. Kiểm tra credential trong firmware FAIL WITH ACCEPTED RISK. Xem mục 7. |
| Firmware build mới | BLOCKED chờ ESP32 CONNECT và ACL đạt. |
| Tích hợp Backend MQTT | Chưa chạy. Phase 3 không được startup ghi, MP-13 chỉ đọc. Cần môi trường fixture phù hợp được duyệt nếu bổ sung kiểm tích hợp. |
| ESP32 runtime và Multi-platform Hardware SIT | Chưa chạy. Kết quả TLS, client độc lập và compilation có phạm vi riêng. |

Gói source dự kiến gồm `sketch.ino`, `diagram.json`, `libraries.txt`, `platformio.ini`, `wokwi.toml` không chứa secret, `mqtt_config.example.h` với placeholder, và hướng dẫn provision credential riêng rồi build tại máy người nhận. Không đưa header thật, BIN/ELF gắn credential thật hoặc token Wokwi vào gói chia sẻ. Tách MQTT sẽ không tự thu hồi mật khẩu cũ của role `postgres`. Rủi ro đó còn mở cho tới đợt rotate PostgreSQL riêng đã được phê duyệt.

## 5. Kết quả xác minh sau khi đổi mật khẩu Backend trên EMQX

Kết quả lịch sử trước khi người dùng bổ sung ACL riêng cho `uav_backend`. Mục 6 ghi kết quả kiểm tra lại.

Người dùng xác nhận đã đổi mật khẩu `uav_backend` trên đúng deployment, hai username đều hiện No data trong Monitor → Clients trước khi đổi, và giữ nguyên username, ACL, tài khoản ESP32. Kiểm lại file DPAPI trong bộ nhớ xác nhận giá trị mới khác credential Backend cũ, ESP32, `postgres` và `uav_app`. Chủ động kiểm lại máy local có 0 runtime liên quan và 0 kết nối MQTTS 8883 trước khi thử ACL.

- Credential mới CONNECT qua MQTT 5 với CONNACK `0x00`, TLS 1.3 và xác minh chứng chỉ đạt. Một phiên mới dùng password cũ nhận CONNACK `0x86` và không kết nối được.
- Bốn quyền cần thiết đều đạt, có client nhận marker độc lập. Backend publish `command`, `heartbeat`; Backend subscribe `telemetry`, `ack`. QoS 1, payload chỉ là marker kiểm thử, không phải lệnh Mission hay telemetry schema v2. Tất cả publish đặt `retain=false` và chỉ thực hiện trong namespace lab.
- Sáu phép thử cần bị từ chối đều được broker cho phép theo kết quả sau. Topic ngoài hợp đồng là một topic probe ngẫu nhiên dưới cùng namespace lab.

| Phép thử âm với Backend | Bằng chứng thực tế |
|---|---|
| Subscribe `command`, `heartbeat` | Cả hai SUBACK `0x01`, broker cấp QoS 1. |
| Publish `telemetry`, `ack` | Cả hai PUBACK `0x00`. Client quan sát độc lập nhận đúng marker ở cả hai topic. |
| Subscribe và publish topic ngoài hợp đồng | SUBACK `0x01`, PUBACK `0x00`, client quan sát độc lập nhận đúng marker. |

Không đổi ACL trong lượt này. Chưa xác định rule phía EMQX gây quyền thừa. Khi đối chiếu, kiểm tra rule theo username, rule All Users, wildcard, thứ tự match và chế độ xử lý khi không khớp rule. [EMQX Cloud Default Authorization](https://docs.emqx.com/en/cloud/latest/deployments/default_authz.html)

Đã đóng mọi phiên probe. `experiments/mqtt-spike/.env` và `mqtt_config.h` giữ nguyên checksum. Backend local vẫn trỏ tới mật khẩu cũ đã bị broker từ chối, nên chưa bật Backend MQTT. CLIXML vẫn được giữ dạng mã hóa trên D vì chưa hoàn tất cutover. Chưa rotate ESP32, chưa build firmware và chưa chạy Wokwi. Đối chiếu chỉ đọc xác nhận đủ 37 database với đúng tên, OID, owner. Ngoại lệ Phase 3 vẫn ASSIGNED/COMPLETED, Order MP-13 vẫn PENDING, 0 Mission liên kết và 1 ADMIN. Các bước tiếp theo chờ ACL Backend đạt trước khi cập nhật env và chuyển sang ESP32.

## 6. Kết quả kiểm tra lại ACL và xác minh cấu hình Backend

Người dùng bổ sung bốn Allow riêng cho `uav_backend` và đặt Deny `#` ở cuối. Phép thử dùng đúng tiền tố `uav-delivery/uav-codex-lab/dev/uav-01/` theo cấu hình chạy Phase 3. Runtime subscribe hai topic chính xác `telemetry` và `ack`. Phép thử wildcard kiểm tra từ chối ngoài hợp đồng runtime.

| Phép thử | Kết quả |
|---|---|
| Xác thực Backend | Mật khẩu mới đạt qua TLS 1.3 với chứng chỉ hợp lệ và MQTT 5 CONNACK `0x00`. Mật khẩu cũ bị từ chối với CONNACK `0x86`. |
| MQTT 5, QoS 1 | Backend 10/10 và ESP32 10/10. Với mỗi tài khoản, bốn quyền được cấp có bằng chứng client phía nhận nhận đúng marker và sáu quyền ngoài hợp đồng bị từ chối bằng PUBACK hoặc SUBACK `0x87`. |
| Subscribe wildcard | Cả Backend và ESP32 nhận SUBACK `0x87` khi subscribe `uav-delivery/uav-codex-lab/dev/uav-01/#`. |
| MQTT 3.1.1, QoS 0 | Bốn ca `command`, `heartbeat`, `telemetry`, `ack` đều nhận SUBACK `0x00` và client phía nhận nhận đúng marker. |
| Cấu hình Backend cục bộ | Chỉ `MQTT_PASSWORD` đổi trong `experiments/mqtt-spike/.env`. Một client mới đọc file này và kết nối thành công qua TLS 1.3 lúc 10:28:38 ngày 07/12/2026 (giờ Việt Nam). Git bỏ qua file và file chưa được theo dõi. |
| Dọn dẹp | Manifest xác nhận các probe đã đóng. Kiểm tra khi tiếp tục ghi nhận 0 tiến trình probe và 0 kết nối MQTT hoạt động tới cổng 8883. Đã xóa đúng file CLIXML trung gian của Backend sau khi xác minh cấu hình thành công và lưu lại manifest cùng backup. |

Kết quả PostgreSQL chỉ đọc của lượt kiểm tra lại xác nhận đủ 37 database và khớp tên, OID, owner. Ngoại lệ Phase 3 vẫn ASSIGNED/COMPLETED. Order MP-13 vẫn PENDING, có 0 Mission liên kết và fixture còn 1 ADMIN. Kết quả ESP32 ở trên chỉ áp dụng cho ACL với mật khẩu hiện tại. `mqtt_config.h` giữ nguyên checksum. Việc rotate ESP32, build firmware và kiểm thử Wokwi thuộc lượt tiếp theo.

## 7. Xác minh credential ESP32 sau khi đổi và kiểm tra firmware

Người dùng xác nhận đã đổi riêng mật khẩu `uav-codex-test` trên đúng deployment sau khi kiểm tra cả hai client offline. ACL và credential Backend được giữ nguyên. Đọc CLIXML trong bộ nhớ xác nhận giá trị mới khác từng giá trị đầy đủ của ESP32 cũ, MQTT Backend, `postgres` và `uav_app`.

| Kiểm tra | Kết quả |
|---|---|
| Xác thực | ESP32 mới và Backend kết nối qua TLS 1.3, xác minh chứng chỉ thành công. Client ESP32 dùng CA từ cấu hình firmware. ESP32 mới nhận MQTT 5 CONNACK `0x00`; kết nối độc lập bằng credential cũ nhận `0x86`. |
| ACL MQTT 5, QoS 1 | Cả ESP32 và Backend đạt 10/10. Bốn quyền đúng hợp đồng có bằng chứng nhận marker và sáu phép ngoài quyền trả PUBACK hoặc SUBACK `0x87` cho mỗi tài khoản. Cả hai subscribe wildcard `uav-delivery/uav-codex-lab/dev/uav-01/#` nhận SUBACK `0x87`. |
| MQTT 3.1.1, QoS 0 | PubSubClient 2.8 mặc định MQTT 3.1.1 và firmware dùng QoS 0 cho các luồng này. Probe dùng phiên bản giao thức 4 nhận đúng marker trên cả bốn topic `telemetry`, `ack`, `command`, `heartbeat`. Các bản tin thử đặt retain=false và không chứa lệnh điều khiển Mission. |
| Cutover local | Đã sao lưu và đối chiếu checksum header, BIN và ELF cũ trong `.local-backups/mqtt-rotation-20261207024351079/esp32-cutover/` trên D, dưới thư mục giới hạn quyền truy cập. Chỉ đổi macro `MQTT_PASSWORD` trong header local. Mã nguồn, TLS, CA, namespace, device ID và file env Backend giữ nguyên. Header, artifacts và backup đều được Git bỏ qua. |
| Firmware build | PlatformIO Core 6.2.0, `esp32doit-devkit-v1`, cấu hình dependency hiện có. Build thành công, 0 lỗi và 0 cảnh báo trong output build. RAM 47.284/327.680 byte (14,4%). Flash 969.737/1.310.720 byte (74,0%). `schemaVersion = 2` giữ nguyên. |
| Firmware runtime | NOT RUN. Chưa chạy Wokwi hoặc MP-13. |

| Artifact trong `.pio/build/esp32doit-devkit-v1/` | Kích thước | SHA-256 |
|---|---:|---|
| `firmware.bin` | 976.320 byte | `168a3360a3c2e2a81eb8d7df2267d46257d4fb3dab04908f127fca4a833011ac` |
| `firmware.elf` | 15.254.020 byte | `c71b4b4c082c93cff4aaf142d69cb089f32f72f9524b804cb60f38bc15513b30` |

**Kiểm tra credential trong cả hai artifact: FAIL WITH ACCEPTED RISK.** Mật khẩu ESP32 hiện tại chứa nguyên chuỗi mật khẩu ESP32 cũ, MQTT Backend hiện tại và cũ, `postgres` và `uav_app`. Kiểm tra byte tìm thấy các giá trị này trong chính chuỗi mật khẩu ESP32 đã biên dịch. Người dùng chấp nhận rủi ro cho phạm vi sử dụng nội bộ của đồ án, phê duyệt giữ nguyên mật khẩu, ACL và bản build hiện tại. BIN/ELF chứa thông tin đăng nhập thật và chỉ được giữ cục bộ, tuyệt đối không đưa vào gói nộp bài, Git hoặc dịch vụ mô phỏng. File CLIXML vẫn ở dạng mã hóa. Checkpoint Hardening B chỉ gồm tài liệu.

Đã đóng các client thử. Kiểm tra cuối ghi nhận 0 kết nối hoạt động tới cổng 8883. PostgreSQL được kiểm tra trước và sau trong transaction chỉ đọc. Cả hai lần đều có 37 database, 0 Hardware Mission chưa kết thúc và 0 Execution ACTIVE của UAV-01 trên Phase 3 và fixture MP-13. `ord-45773963` giữ ASSIGNED với Mission COMPLETED. `ord-793db211` giữ PENDING và chưa liên kết Mission.
