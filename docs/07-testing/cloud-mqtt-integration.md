# Chuẩn bị tích hợp MQTT Cloud cho UAV-01

Môi trường đích là Railway `prolific-vibrancy / production / uav-backend` (service ID `047625b5-7b6e-4e55-b4d2-502b33c8b522`) và [Web Vercel](https://uav-delivery-system.vercel.app). Namespace riêng là `uav-cloud-demo`. Dùng một Backend owner và một phiên Wokwi Web cho UAV-01 trong namespace này.

## Topic contract và cấu hình EMQX

Backend publish `command` và `heartbeat`, subscribe `telemetry` và `ack`. ESP32 dùng các chiều tương ứng và giữ `schemaVersion = 2`. Hai runtime dùng MQTT 3.1.1 qua TLS, QoS 0, retain tắt. Backend yêu cầu đủ hai SUBACK trước khi báo MQTT ready. Nguồn đối chiếu là [hardware-mqtt.js](../../apps/server/src/simulation/hardware-mqtt.js) và [sketch.ino](../../experiments/embedded-wokwi/synchronized-uav/sketch.ino).

1. Trong đúng deployment EMQX Cloud đang dùng, mở **Access Control → Client Authentication**. Thêm hai username thường `uav-cloud-backend` và `uav-cloud-esp32`, dùng hai mật khẩu DPAPI tương ứng.
2. Mở **Client Authorization → Username** và tạo năm rule cho từng tài khoản theo thứ tự dưới đây. Kiểm tra nguồn authorization, rule Client ID và All Users có thể ảnh hưởng đến kết quả. Giữ nguyên chế độ Blacklist, All Users, ACL và tài khoản hiện hành. [EMQX Cloud Default Authorization](https://docs.emqx.com/en/cloud/latest/deployments/default_authz.html)
3. Sau khi lưu đủ hai tài khoản và mười rule, xác nhận để bắt đầu kiểm thử bằng kết nối mới.

| Thứ tự | Username | Permission | Action | Topic |
| --- | --- | --- | --- | --- |
| 1 | `uav-cloud-backend` | Allow | Publish | `uav-delivery/uav-cloud-demo/dev/uav-01/command` |
| 2 | `uav-cloud-backend` | Allow | Publish | `uav-delivery/uav-cloud-demo/dev/uav-01/heartbeat` |
| 3 | `uav-cloud-backend` | Allow | Subscribe | `uav-delivery/uav-cloud-demo/dev/uav-01/telemetry` |
| 4 | `uav-cloud-backend` | Allow | Subscribe | `uav-delivery/uav-cloud-demo/dev/uav-01/ack` |
| 5 | `uav-cloud-backend` | Deny | Publish & Subscribe | `#` |
| 1 | `uav-cloud-esp32` | Allow | Publish | `uav-delivery/uav-cloud-demo/dev/uav-01/telemetry` |
| 2 | `uav-cloud-esp32` | Allow | Publish | `uav-delivery/uav-cloud-demo/dev/uav-01/ack` |
| 3 | `uav-cloud-esp32` | Allow | Subscribe | `uav-delivery/uav-cloud-demo/dev/uav-01/command` |
| 4 | `uav-cloud-esp32` | Allow | Subscribe | `uav-delivery/uav-cloud-demo/dev/uav-01/heartbeat` |
| 5 | `uav-cloud-esp32` | Deny | Publish & Subscribe | `#` |

Hai mật khẩu được tạo bằng bộ sinh số ngẫu nhiên mật mã và lưu dưới dạng SecureString CLIXML trong `%LOCALAPPDATA%\UavDeliverySystem\cloud-mqtt`. Dùng PowerShell với đúng người dùng Windows trên máy đã tạo file. Nếu Clipboard History hoặc đồng bộ clipboard đang bật, tắt chúng trước. Chạy đoạn lấy mật khẩu, dán vào trường Password của username tương ứng và xóa clipboard sau khi lưu.

```powershell
$account = 'uav-cloud-backend' # Lặp lại với 'uav-cloud-esp32'
$path = Join-Path $env:LOCALAPPDATA "UavDeliverySystem/cloud-mqtt/$account.clixml"
$secret = Import-Clixml -LiteralPath $path
Set-Clipboard -Value ([Net.NetworkCredential]::new('', $secret).Password)
Remove-Variable secret
# Chạy sau khi dán và lưu trên EMQX
Set-Clipboard -Value ''
```

## Firmware Cloud riêng tư

Build PlatformIO Core 6.2.0, Espressif 32 7.1.3, board `esp32doit-devkit-v1`. RAM 47.284/327.680 byte (14,4%), Flash 969.769/1.310.720 byte (74,0%). Đối chiếu SHA-256 xác nhận `sketch.ino`, `diagram.json`, `libraries.txt`, `platformio.ini` và `wokwi.toml` trong bản sao khớp firmware chính thức. Cấu hình riêng chỉ thay username, password và namespace, giữ broker, CA, TLS và device ID.

Thư mục dự án riêng là `.local-backups/final-hardware-testing-20261209/private/cloud-mqtt-preparation/firmware-test/`. Artifact nằm ở `.pio/build/esp32doit-devkit-v1/` bên dưới thư mục này.

| Artifact | Byte | SHA-256 |
| --- | ---: | --- |
| `firmware.bin` | 976352 | `3ac046b0cf002642914d1b6b453b349a4466a71aa9f606c83ddfe8d8a4605c9e` |
| `firmware.elf` | 15253784 | `83e1a1713a6b255da4c47bb31b6b9828d71c3cc375916c34e2ff4310d61ddece` |

Phép quét byte trên cả hai file tìm thấy credential ESP32 Cloud, username và namespace mới. Không phát hiện credential Backend Cloud hoặc 12 giá trị đối chiếu gồm MQTT local, credential ESP32 thử nghiệm trước, PostgreSQL local/Railway, JWT và Cloud ADMIN. PASS chỉ áp dụng cho các giá trị đã đối chiếu. `mqtt_config.h` và cả hai artifact được Git ignore. Giữ các file này ngoài gói chia sẻ.

Để quét lại từ thư mục gốc repository, chạy script cục bộ bằng cùng tài khoản Windows và phiên Railway có quyền đọc các giá trị đối chiếu. Script chỉ in checksum và kết quả kiểm tra.

```powershell
& '.local-backups/final-hardware-testing-20261209/private/cloud-mqtt-preparation/verify-cloud-firmware.ps1' scan
```

## Preflight trước khi bật MQTT và upload

1. Kiểm tra EMQX Monitor để xác nhận namespace mới còn trống và không có phiên ESP32 UAV-01 khác trên broker. Firmware tạo Client ID từ MAC mô phỏng theo mẫu `wokwi-day4-uav01-…`, nên hai phiên có cùng MAC có thể ngắt kết nối của nhau dù dùng namespace khác. Đối chiếu hostname, port và chuỗi chứng chỉ với TLS có kiểm hostname/CA. Dùng kết nối mới để thử mật khẩu đúng và sai cho hai tài khoản. Kiểm TLS/Authentication trực tiếp trước, sau đó kiểm kết nối thực từ Railway và Wokwi trong lượt chạy đã duyệt.
2. Dùng MQTT 5 làm probe cho 10 ca mỗi tài khoản. Kiểm hai publish hợp lệ, hai subscribe hợp lệ, bốn thao tác ngược quyền trên bốn topic, một publish và một subscribe trên topic probe ngoài hợp đồng. Dùng client nhận độc lập để chứng minh marker được giao. Với ca từ chối, ghi PUBACK/SUBACK và đối chiếu giao nhận hoặc sự kiện authorization nếu broker đóng kết nối. Kiểm tra thêm `#`, `uav-delivery/+/dev/uav-01/telemetry`, `uav-delivery/uav-cloud-demo/dev/uav-01/#` và `$SYS/#`. Chỉ gửi marker không retained trong namespace Cloud khi runtime đã ngắt. Không publish thử vào namespace đang dùng.
3. Lặp phần tương thích trên MQTT 3.1.1/QoS 0. Ghi nhận giao nhận ở đầu nhận và mã từ chối subscribe. Xác minh từ chối publish bằng đầu nhận hoặc log authorization khi giao thức không trả mã. CONNECT và PUBACK riêng lẻ không đủ để kết luận ACL PASS. Đóng các client probe sau khi thử.
4. Đối chiếu lại SHA-256 và quét cả BIN/ELF theo credential hiện hành ngay trước lúc upload. Dừng trước khi bật MQTT hoặc upload nếu kiểm TLS, Authentication, ACL hoặc artifact chưa đủ bằng chứng.

## Cấu hình Railway để áp dụng sau phê duyệt

| Biến | Giá trị dự kiến |
| --- | --- |
| `MISSION_MQTT_NAMESPACE` | `uav-cloud-demo` |
| `MQTT_HOST` | Hostname EMQX của deployment hiện tại, nhập hostname thuần |
| `MQTT_PORT` | `8883` |
| `MQTT_USERNAME` | `uav-cloud-backend` |
| `MQTT_PASSWORD` | Secret lấy từ DPAPI của Backend Cloud |
| `MQTT_ENABLED` | `true` sau khi preflight đạt và được phê duyệt |

Giữ một replica và thực hiện bàn giao owner theo [production-runbook.md](../02-architecture/production-runbook.md). Xác minh `/ready` và `mqtt.ready=true`, ghi nhận kết nối TLS, CONNACK và đủ hai SUBACK từ Railway qua log đã lọc. Fleet chỉ xác nhận UAV-01 ONLINE sau khi có telemetry ESP32 mới.

## Kịch bản Cloud Integration Testing

1. Đăng nhập Web Vercel bằng ADMIN Cloud và xác minh Fleet, Station-01, năm điểm giao hàng. Đối chiếu commissioning và điều kiện preflight theo nghiệp vụ trước khi điều phối UAV-01.
2. Mở ESP32 Custom Application Project trên Wokwi Web và dùng `diagram.json` Cloud đã đối chiếu. Nhấn F1 trong Code Editor, chọn **Upload Firmware and Start Simulation…** và chọn ELF đã xác minh. Chạy duy nhất một phiên. Đọc Serial để xác minh WiFi, NTP, TLS và MQTT. [Wokwi ESP32 Simulation](https://docs.wokwi.com/guides/esp32) · [Wokwi ESP32 WiFi](https://docs.wokwi.com/guides/esp32-wifi)
3. Đối chiếu telemetry v2, `bootId`, `seq`, ONLINE, IDLE, ADC, IMU, PWM, servo và heartbeat. Kiểm tra Web reload/reconnect và ACK khớp command ID khi gửi lệnh qua nghiệp vụ hợp lệ.
4. Sau phê duyệt chạy Mission, thử UAV-01 đến Point B khi đủ preflight. Xác minh Delivery Confirmation duy nhất, quay về Station-01 và hoàn tất Charging qua ADC nếu thuộc phạm vi nghiệm thu. Khi nghiệm thu Hybrid Cloud, kiểm chứng UAV-02 và UAV-03 chạy Software Runtime độc lập với UAV-01.
5. Kết thúc Mission/Charging qua API hoặc UI, đóng Wokwi và xác minh không còn phiên MQTT thử nghiệm hoặc nghiệp vụ active ngoài chủ đích. Nếu cần rollback, đưa hệ thống về trạng thái an toàn, bàn giao owner theo runbook và quay về `MQTT_ENABLED=false`. Ghi kết quả Cloud riêng từng mục và giữ nguyên bằng chứng SIT/HW-01–HW-08 đã có.

## Trạng thái tại thời điểm chuẩn bị

Railway `/ready` trả API/DB OK trên database `railway`, `mqtt.enabled=false` và `mqtt.ready=false`. Chi phí dự án do Railway CLI báo khoảng 0,003108 USD (Postgres 0,001669 USD, Backend 0,001439 USD). CLI không trả số dư Free Trial. [Railway CLI Usage](https://docs.railway.com/cli/usage)

Firmware build và quét artifact đã PASS. TLS, MQTT Authentication, ACL và runtime Cloud chờ xác nhận cấu hình EMQX. Chưa thay biến Railway, upload artifact hoặc khởi động Wokwi.

## Kết quả sau khi cấu hình EMQX

| Kiểm tra | Kết quả thực tế |
| --- | --- |
| TLS | PASS. TLS 1.3 với trust store Node.js và CA của firmware. Kiểm hostname sai bị từ chối. |
| Authentication | PASS cho hai tài khoản mới. MQTT 5 và 3.1.1 nhận CONNACK `0x00` với credential đúng. Mật khẩu sai bị từ chối qua MQTT 5 với `0x86`. |
| ACL MQTT 5 | Backend 10/10, ESP32 10/10. Hai client độc lập xác nhận marker hợp lệ được giao. Các phép thử từ chối, gồm topic probe ngoài namespace, nhận `0x87`. Wildcard 8/8 bị từ chối. Probe chỉ publish trên namespace Cloud và một namespace probe riêng, tất cả client probe đã đóng. |
| MQTT 3.1.1/QoS 0 | 12/12. Bốn topic có marker thực nhận. Bốn subscribe sai chiều nhận SUBACK `0x80` và bốn publish sai chiều không đến client nhận đã đăng ký hợp lệ. |
| Backend Railway | PASS. Trước bàn giao, SQL chỉ đọc qua runtime role `uav_cloud_runtime` xác nhận đúng database `railway`, với 0 Mission dang dở, 0 Execution ACTIVE và 0 Charging Session active. Deployment cũ `15b06940-3121-45fc-b561-80fd3d679f40` đã dừng. Deployment mới `4aaa7314-4382-41c3-a4c0-d540cdbe7298` chạy một runtime. `/live`, `/ready`, `mqtt.enabled` và `mqtt.ready` đều đạt. Log có `[MISSION MQTT] CONNECTED + SUBSCRIBED`. |
| Web Vercel | PASS cho ADMIN login/logout, ba UAV hiển thị và API Fleet truy cập HTTPS. Quan sát được Socket.IO `server:hello` và quá trình nâng cấp WebSocket. Smoke không có request localhost. F5 về màn hình đăng nhập vì Web giữ phiên trong bộ nhớ. |
| Firmware trước khi mở Wokwi | SHA-256 ELF khớp giá trị đã nghiệm thu. `diagram.json` khớp firmware chính thức. Người dùng xác nhận qua EMQX Monitor không có phiên ESP32 UAV-01 cạnh tranh. |
| ESP32 Cloud Runtime | NOT RUN. Người dùng sẽ tự upload và khởi động Wokwi Web trong lượt tiếp theo. |

Tệp bằng chứng ACL đã lọc nằm tại `.local-backups/final-hardware-testing-20261209/private/cloud-mqtt-preparation/cloud-mqtt-acl-results.json`.

## Nghiệm thu Cloud Hardware Mission ngày 29/12/2026

**PASS cho chuyến UAV-01 giao hàng đến Point B.** Đối chiếu trên PostgreSQL Cloud `railway` qua SSH với transaction `READ ONLY`. Tất cả mốc thời gian dưới đây dùng UTC.

| Hạng mục | Bằng chứng |
| --- | --- |
| Order và Mission | `ord-ad3ab917` DELIVERED, `mis-29896e31` COMPLETED. START lúc 10:02:33.813, kết thúc lúc 10:03:40.673. |
| Bàn giao | Đúng một Delivery Confirmation `89b74e32-012a-49e8-9834-c5f92a47d5fa` cho Order/Mission, `successful=true`, phương thức `MANUAL`, lúc 10:03:20.495. |
| Execution và UAV | Execution COMPLETED, `fault_code=null`. UAV-01 AVAILABLE tại `station-01`, pin DB 90,45%. Không có Mission dang dở, Execution ACTIVE, Incident OPEN hoặc Charging Session active. |
| Hardware owner | Có ACK chuyển ESP32 về IDLE. Khi Execution chuyển sang COMPLETED, orchestrator gọi `hardware.finish(id)` để nhả owner của Mission nếu thiết bị ở IDLE. Kết luận dựa trên đường chạy và log. Trường `missionId` trong bộ nhớ chưa được đọc trực tiếp qua API bảo vệ. |
| MQTT | Log ghi đủ 6 ACK cho EN_ROUTE, WAITING_FOR_HANDOVER, UNLOCK, LOCK, RETURNING và IDLE. Telemetry cuối được ghi nhận IDLE, `seq=284`. Lúc audit, mẫu này đã STALE, trong khi Bridge vẫn CONNECTED và SUBSCRIBED. |
| Socket.IO | Kiểm tra hiện tại mở được transport WebSocket và từ chối anonymous đúng thiết kế. Smoke Vercel có đăng nhập đã xác minh `server:hello` ở lượt tích hợp. Audit này giữ chỉ đọc nên không tạo phiên đăng nhập để thử lại luồng socket có xác thực. |
| Railway | `/live` và `/ready` đạt, `mqtt.enabled=true`, `mqtt.ready=true`. Database chiếm 9.361.087 byte theo `pg_database_size`. Usage project tại thời điểm đọc là 0,005368 USD, gồm Backend 0,002813 USD và Postgres 0,002555 USD. CLI không hiển thị số dư Free Trial. |

Trạng thái STALE là kết quả quan sát tại thời điểm audit và được ghi riêng với bằng chứng của chuyến đã hoàn thành.
