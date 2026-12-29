# Sạc pin mô phỏng tại trạm

Station Charging **PASS** trên `uav_delivery_phase3_test` ngày 2026-12-01. Các ca lỗi an toàn và chạy đồng thời dùng database cô lập.

## Phạm vi và bằng chứng UAV ở trạm

Backend và PostgreSQL là nguồn pin Software Runtime của UAV-02 và UAV-03. Telemetry ADC v2 là nguồn pin khi sạc UAV-01. Trạm phải tồn tại, UAV phải AVAILABLE, pin dưới mục tiêu, không giữ Mission ở READY/IN_PROGRESS/PAUSED/RETURNING/INTERRUPTED, không có Execution ACTIVE và không có Incident OPEN. UAV-03 cần commissioning ADMIN trước khi dùng trên Phase 3. [Phương án kích hoạt UAV-03](../03-simulation/hybrid-uav03-plan.md)

Có hai bằng chứng vị trí hợp lệ. Khi database demo được khởi tạo mới, seed ghi `SOFTWARE_DOCK_INITIALIZED` cho UAV-02 được đặt ở bãi trạm, và bằng chứng chỉ dùng khi chưa có Mission đã khởi chạy hoặc Execution. Sau đó, hệ thống dùng Mission di chuyển gần nhất. Mission, Execution và snapshot đều phải COMPLETED, đúng UAV/Mission, tốc độ bằng 0, cùng trạm, tọa độ snapshot khớp home đã lưu và tọa độ ngang home khớp trạm hiện tại. Độ cao snapshot phải khớp độ cao home của Simulation Core. Nếu lịch sử mới nhất thiếu bằng chứng, Backend trả `DOCK_NOT_VERIFIED` dù Fleet báo AVAILABLE.

Sau Manual Recovery, Admin chọn **Thu hồi mô phỏng về trạm** và xác nhận Mission gần nhất. Backend chỉ cho phép UAV-02 AVAILABLE, không giữ Mission, Active Execution, Incident OPEN hoặc phiên sạc, và có đúng Mission/Execution FAILED cùng sự kiện MANUAL_TEST_RECOVERY. Backend ghi sự kiện `SOFTWARE_DOCK_RECOVERED` với tọa độ cuối, vị trí đặt lại tại trạm, Mission version, Execution revision và người thao tác. Sự kiện đặt lại có hiệu lực cho phiên bản lịch sử đã kiểm tra. Snapshot và pin được giữ nguyên; telemetry không bị tạo. Khi có Mission mới, chứng cứ dựa trên Mission gần nhất. UAV-02 của Phase 3 đã được thu hồi theo quy trình này từ snapshot PAUSED của `mis-409d4bc2`.

Với UAV-01 từng bay, dùng snapshot Mission hoàn tất tại trạm hoặc thao tác thu hồi mô phỏng ADMIN sau Manual Recovery. Thu hồi UAV-01 dùng cùng điều kiện nghiệp vụ với UAV-02 và buộc có ESP32 v2 ONLINE, IDLE, PWM 0, khoang LOCKED, IMU sẵn sàng, không owner và không fault. Audit `HARDWARE_DOCK_RECOVERED` ghi vị trí đặt lại trong mô phỏng, boot, seq và ADC từ mẫu thật. Bằng chứng thu hồi còn hiệu lực với cùng boot và phiên bản Mission/Execution; snapshot bay cũ vẫn được giữ. Với UAV-01 chưa từng bay trong database lab, dùng xác nhận bãi trạm khởi tạo `HARDWARE_DOCK_INITIALIZED`.

## Trạng thái, transaction và restart

| Điều kiện | Drone | Phiên |
|---|---|---|
| Yêu cầu hợp lệ | AVAILABLE → CHARGING | Tạo CHARGING, revision 0 |
| Tick dưới mục tiêu | CHARGING | Cập nhật pin và revision |
| Đạt mục tiêu | CHARGING → AVAILABLE | COMPLETED, TARGET_REACHED |
| Operator/Admin dừng dưới mục tiêu | CHARGING → AVAILABLE | STOPPED, OPERATOR_STOP |
| Mất điều kiện an toàn hoặc dữ liệu lệch | CHARGING → EMERGENCY nếu Drone vẫn CHARGING | INTERRUPTED, SAFETY_INTERLOCK; giữ mức pin cuối |

Khóa dòng `drones` là điểm tranh chấp chung giữa bắt đầu sạc, scheduler, dừng sạc và phân công. Mission START kiểm tra lại trạng thái dưới cùng khóa. Trạng thái/pin Fleet, phiên và audit bắt đầu hoặc kết thúc được cập nhật cùng transaction. UUID do client sinh để retry. Cùng UUID, actor, UAV và mục tiêu trả phiên đã có; khác yêu cầu trả xung đột. Dừng lại phiên terminal trả trạng thái hiện có và không thêm audit.

Một scheduler Backend quét các phiên CHARGING mỗi giây. Với UAV-02, scheduler tính từ pin ban đầu và `started_at` đã lưu theo đồng hồ PostgreSQL, làm tròn xuống 0,01 điểm phần trăm. Sau restart, thời gian Backend dừng vẫn được tính và pin giữ đơn điệu. Rate mặc định là **10 điểm phần trăm/phút**, cấu hình qua `STATION_CHARGE_PCT_PER_MINUTE` từ 0,01 đến 100 với tối đa hai chữ số thập phân. Đây là tham số mô phỏng. Sau sạc vẫn kiểm tra ngưỡng phân công 55% và preflight theo tuyến.

Với UAV-01, vòng quét chỉ tiêu thụ ADC thực. Điều kiện gồm schema v2, đúng device ID, ONLINE, cùng boot, seq tiến, IDLE, không owner hay fault, PWM [0,0,0,0], khoang LOCKED và IMU sẵn sàng. Metadata boot/seq của mẫu ban đầu và mẫu tăng pin nằm trong audit cùng transaction. Nếu ADC vượt mục tiêu, phiên dừng ở mục tiêu còn Fleet lưu ADC thật. ADC giảm, reboot, mất kết nối, STALE hoặc mất interlock kết thúc phiên INTERRUPTED; UAV ở EMERGENCY để xác minh. Restart Backend chờ mẫu tươi trong cửa sổ STALE hiện hữu 8 giây khi chưa nhận mẫu trên tiến trình mới; tiếp tục chỉ với cùng boot và seq hợp lệ. Không thay đổi timeout hay Failsafe. API trả `rate_pct_per_minute` và ETA là null cho phần cứng; cột rate bắt buộc của migration 004 được giữ để tương thích schema và phần sạc ADC không sử dụng giá trị này.

`charging_sessions` lưu UUID, UAV/trạm, trạng thái, pin ban đầu/hiện tại/mục tiêu, rate, các mốc thời gian, người bắt đầu/dừng, lý do kết thúc và revision. Foreign key, CHECK pin/trạng thái và partial unique index bảo đảm tối đa một phiên CHARGING mỗi UAV. `drone_events` lưu CHARGING_STARTED, CHARGING_STOPPED, CHARGING_COMPLETED hoặc CHARGING_INTERRUPTED với ID phiên, pin, trạm, revision và actor nếu có. `inspect-db.cjs charging` kiểm tra chênh lệch Fleet và xung đột với Mission.

## API

Tất cả route dùng xác thực và phân quyền ADMIN/OPERATOR của Phase 3. Tiền tố là `/api/drones/:droneId/charging`.

| Phương thức và đường dẫn | Kết quả |
|---|---|
| GET tiền tố | Pin/trạng thái Fleet, `can_start`, lý do `blocked`, `active_session`. Trạng thái đủ điều kiện xét mục tiêu mặc định 100%. |
| POST `/dock-recovery` | ADMIN. JSON `{ "missionId": "<ID>", "confirmSimulationRecovery": true }`. Ghi vị trí đặt lại sau thu hồi mô phỏng. UAV-01 cần thêm interlock ESP32. |
| POST `/dock-initialization` | ADMIN, chỉ UAV-01 chưa từng bay. JSON `{ "confirmInitialSimPad": true }`. Ghi xác nhận quan sát bãi trạm khởi tạo, gắn với boot ESP32. |
| POST `/commission` | ADMIN, cho UAV-03 MAINTENANCE chưa có Mission. JSON `{ "stationId": "station-01", "confirmSimulatedPlacement": true }`. Xác nhận đặt tại trạm và chuyển AVAILABLE trong cùng transaction với audit. |
| POST `/sessions` | JSON `{ "sessionId": "<UUID>", "targetBatteryPct": 80 }`. Mục tiêu tùy chọn, mặc định 100%. HTTP 201 khi tạo, 200 khi replay. |
| GET `/sessions/:sessionId` | Thông tin phiên và `estimated_seconds` nếu còn CHARGING. |
| POST `/sessions/:sessionId/stop` | Chốt pin đến thời điểm dừng, hoặc trả trạng thái đã kết thúc. |
| GET `/sessions?limit=20&offset=0` | Lịch sử mới nhất trước, tối đa 100 hàng một trang. |

Lỗi dùng dạng `{ error: { code, message } }`, gồm 400 dữ liệu sai, 401/403 xác thực hoặc phân quyền, 404 UAV/phiên không tồn tại, 409 trạng thái cản trở sạc và 503 `CHARGING_SCHEMA_REQUIRED` trước khi áp dụng migration.

## Migration và sử dụng

`004_station_charging.sql` chỉ bổ sung bảng và index. Migration cũ và checksum giữ nguyên. `003_charging_demo.sql` chỉ chạy cùng bootstrap database mới. Khi nâng database đã có dữ liệu, không dựng lại lịch sử vị trí, sửa trạng thái UAV hay thay pin. Trước khi migration được phê duyệt cho `uav_delivery_phase3_test`, Backend vẫn chạy Mission bình thường và endpoint sạc trả 503.

Migration 004 đã được phê duyệt và áp dụng vào `uav_delivery_phase3_test` bằng `npm.cmd --prefix apps/server run migrate`. Ledger cũ giữ nguyên và dữ liệu 15 bảng cũ khớp trước/sau. Không chạy lại seed demo. Bản sao lưu custom-format `.local-backups/station-charging-20261201121345/phase3-before-004.dump` đã được kiểm tra bằng pg_restore liệt kê và đọc toàn archive. SHA-256 `d2f7b09e6695e4f2ac80ad8cc0440e25f59f5c33b898ac3cd18e84de0d78cb81`. Dump có dữ liệu nội bộ và được Git ignore.

Với Software Runtime đặt `MQTT_ENABLED=false`, chạy Backend và Web như README. Đăng nhập, chọn UAV-02 và bấm **Sạc pin** khi đủ điều kiện. Với UAV-01, dùng namespace của ESP32, xem trạng thái ONLINE trên Web rồi tăng dần biến trở pin bằng giao diện Wokwi. Web hiển thị phần trăm thật và không ước lượng thời gian sạc hardware. Bấm **Dừng sạc** để chốt phiên. Sau reload, đăng nhập lại và chọn UAV để đồng bộ phiên.

Fixture kiểm thử chỉ chạy khi `STATION_CHARGING_TEST_DATABASE` trỏ tới database mới có tiền tố `uav_delivery_charging_isolated_`. Dùng preload `--require ./apps/server/tests/fixtures/charging-db.cjs` cho migrator và test server. Sau migrate, chạy `node --require ./apps/server/tests/fixtures/charging-db.cjs --test apps/server/tests/charging.test.cjs apps/server/tests/charging-db.test.cjs` trên database cô lập mới. Bài test tạo dữ liệu lâu bền để các kết nối cạnh tranh thật; cần database cô lập mới cho lần chạy kế tiếp. E2E cần test account cung cấp qua `STATION_CHARGING_E2E_EMAIL` và `STATION_CHARGING_E2E_PASSWORD`, server và Web loopback. Chạy `npm.cmd --prefix apps/client run test:e2e -- station-charging.spec.ts --reporter=list`.

## Kết quả kiểm thử

- PostgreSQL 18.7 cô lập xác minh bootstrap mới, chạy lại migration qua ledger và nâng từ checkpoint Phase 3. Bản nâng giữ pin UAV-02 ở 35% của seed cũ, thiếu chứng cứ vị trí trả DOCK_NOT_VERIFIED. Bản bootstrap mới có bằng chứng đặt UAV-02 tại trạm. Hai bài sạc unit/integration PASS; inspect-db trên fixture cuối trả rỗng cho cả consistency, executions và charging.
- Lượt tích hợp có 112 bài Backend/Client PASS, 13 bài hồi quy PostgreSQL trên database Phase 3 PASS, 2 bài tích hợp sạc Software/Hardware trên database cô lập PASS và Frontend build PASS. Playwright Chromium smoke và E2E sạc 2 PASS. E2E kiểm tra API yêu cầu xác thực, thao tác bắt đầu, khóa phân công, reload/đăng nhập lại, tiến độ tăng và dừng sạc.
- Restart tiến trình Backend thật trên DB cô lập giữ phiên `08abeae1-1e2b-4e99-9933-87107db14c31` và mốc bắt đầu. Revision 1 → 2, pin 66,92% → 67,38%, khớp thời gian từ mốc đã lưu. Phiên dừng qua API, lịch sử có STOPPED, audit đúng một lần cho bắt đầu và dừng.
- Live Phase 3 có audit thu hồi #268. OPERATOR bị từ chối 403 khi cố thu hồi, ADMIN ghi một audit và replay không tạo trùng. Pin lúc thu hồi giữ 52,68%, snapshot và Mission giữ nguyên. Phiên `c5a48be5-3407-4f78-8433-67eb6da27285` khởi đầu từ Web ở 52,68%, nhận 409 khi phân công, giữ ID sau reload/restart. Revision 4 → 5, 59,18% khớp công thức. Phiên đạt 100% ở revision 46, UAV AVAILABLE và audit STARTED/COMPLETED. Phân công hợp lệ và preflight (cần 48,43%) thử trong transaction rollback; không để lại Mission mới.

- Live Wokwi MCP và Playwright MCP trên database cô lập kiểm tra ADC thật 50 → 64 → 75 → 89 → 100%. Ca 64 → 75 đi qua restart Backend cùng boot, revision 1 → 2. Hai UAV sạc độc lập; Software Mission `mis-60612861` đã EN_ROUTE khi UAV-01 vẫn sạc. Web reload khôi phục phiên, phân công UAV-01 trả 409, dừng thủ công và hoàn tất tự động đều hoạt động. Hardware Mission `mis-6d25d112` START từ 100%, EN_ROUTE, rồi về trạm.
- Ca reboot mô phỏng mất telemetry đủ lâu để phiên bị INTERRUPTED với TELEMETRY_STALE trước khi nhận boot mới. Kiểm thử PostgreSQL riêng xác nhận khi boot mới đến trước khi hết cửa sổ STALE, phiên ngắt với DEVICE_REBOOTED và pin không tăng.
- Ca đóng riêng Wokwi PID 13452 giữa phiên `407c4946-d242-4a62-87f2-e36c4cf7ea8f` ghi nhận broker vẫn sẵn sàng nhưng thiết bị STALE. Khoảng 8,85 giây từ mẫu cuối đến quan sát, phiên INTERRUPTED và UAV EMERGENCY, giữ ADC 62%. PID đã thoát. Các thử nghiệm Wokwi chạy lần lượt và dùng đúng namespace thử nghiệm.
- Nghiệm thu Hardware Charging trên Phase 3 ghi audit thu hồi #285 cho `mis-51ae8d11`. Cùng boot `b0f52315-f10334cb` ở IDLE, seq 3, PWM [0,0,0,0], cargo LOCKED, IMU sẵn sàng, ADC 62%. Snapshot và Mission lịch sử giữ nguyên. Replay thu hồi không thêm audit.
- Phiên `dd473246-bd29-4e60-b97a-ca8906e3014d` khởi đầu từ Web, giữ ID sau reload, tăng theo ADC 62% → 73% → 86% → 100%. Backend trả 409 khi thử phân công trong phiên. Phiên COMPLETED ở revision 3 với một audit bắt đầu, ba audit ADC và một audit hoàn tất. Phân công, kiểm tra năng lượng tuyến 48,43% và adapter Hardware với ADC 100% đều đạt trong probe rollback-only.
- Kiểm tra cuối Phase 3 ghi UAV-01 AVAILABLE 100%, UAV-02 AVAILABLE 100%, UAV-03 MAINTENANCE 85%. Có 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN và 0 phiên sạc active. Còn đúng cảnh báo raw Order legacy đã được duyệt; mục charging rỗng. Wokwi và các tiến trình Web kiểm thử đã đóng. Pin hardware trong DB là mẫu ADC cuối đã lưu. Lần chạy mô phỏng với boot mới cần kiểm tra lại bằng chứng thu hồi gắn boot.

## Hardware Charging trong Wokwi

| Phương án | Ưu điểm | Giới hạn |
|---|---|---|
| Điều chỉnh potentiometer Wokwi có kiểm soát, đọc ADC qua telemetry thật | Giữ ADC/ESP32 là nguồn pin, không sửa firmware hoặc ACK, Failsafe và MQTT ACL ở Phase 3 | Cần một phiên Wokwi sở hữu, đọc telemetry cùng boot và kiểm tra mất kết nối; không suy ra vị trí về trạm chỉ từ ADC. |
| Mô hình sạc trong firmware | Quản lý sạc gần nguồn pin và có thể tự chạy trong mô phỏng | Cần thiết kế lại nguồn ADC/sạc, hợp đồng MQTT, nhận dạng phiên và đồng bộ restart giữa Backend và ESP32. |

Đã dùng phương án potentiometer. Wokwi MCP chỉ được dùng trong kiểm thử. Người vận hành có thể dùng điều khiển potentiometer của Wokwi như thường lệ. Firmware, MQTT ACL, ACK, PWM và Failsafe giữ nguyên.

## Checkpoint đề xuất

Sau review, stage riêng module sạc, route và store, tích hợp Backend/Web, hai file SQL bổ sung, các bài kiểm thử tương ứng và tài liệu. Giữ ngoài checkpoint file IDE, `tsconfig.tsbuildinfo`, backup, JSONL kiểm thử và artifact firmware. Message đề xuất `feat(charging): integrate station recovery and ESP32 ADC sessions`. Chưa commit hoặc push.
