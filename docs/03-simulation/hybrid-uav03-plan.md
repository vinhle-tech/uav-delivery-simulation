# Kế hoạch Hybrid Simulation và UAV-03

Hybrid Simulation dùng UAV-01 Hardware Runtime và UAV-02/UAV-03 Software Runtime. Hệ thống giữ một ESP32 Wokwi, một Backend và một PostgreSQL. Ba UAV đã hoàn tất lượt Hybrid trên database cô lập ngày 2026-12-02. Sau đó, API ADMIN kích hoạt UAV-03 trên database Phase 3 tại station-01 với pin giữ ở 85%.

| Thành phần | Trước thay đổi | Hướng mở rộng |
|---|---|---|
| Software Runtime | `software-runtime.js` cố định `DRONE='uav-02'` trong truy vấn active, `allowSimulation` và các route thử nghiệm | Dùng một tập ID Software chung, lọc SQL theo tập và giữ một scheduler software. Rà soát hoặc loại route thử nghiệm cũ khi không còn người gọi. |
| Unified Runtime và phân công | `allowed` và `command` phân nhánh riêng UAV-02. Gate chạy trước Business Service | Dùng cùng danh sách khả năng cho phân công, route command, recovery và truy vấn scheduler. Giữ adapter MQTT riêng UAV-01. Business Service tiếp tục khóa drone và kiểm tra AVAILABLE, tải, pin 55% cùng constraints. |
| Engine Registry | Map theo Mission ID, lưu engine/revision/simTimeSec | Giữ nguyên khóa và mỗi Mission có một engine. Dùng chung orchestrator software, đo thời gian vòng tick khi có hai engine và tránh nhân scheduler. |
| Flight configuration | `flight.repository.js` join các bảng theo Mission/Drone/Station. `mission-config.js` lấy ID, tọa độ trạm, tải, tốc độ và pin từ DB | Có thể tái sử dụng trực tiếp. Rà soát fixture prototype `flightConfigs.ts` và `demo.ts` khi chạy demo; luồng Phase 3 dùng DB và cùng preflight. |
| Charging Service | Cố định UAV-02 ở nhánh software, seed vị trí và thu hồi; `inspect-db.cjs` có allowlist hai UAV | Dùng chính sách runtime chung. Thêm chứng cứ đặt UAV-03 tại trạm có audit khi kích hoạt. Dùng cùng scheduler sạc và khóa; mở rộng kiểm tra consistency. |
| Fleet API | Repository đã trả tất cả Drone; thiếu thông tin loại Runtime và khả năng | Bổ sung metadata khả năng từ Backend để UI hiển thị đúng quyền thao tác và hạn chế lặp danh sách ID. |
| Frontend | `App.tsx` cố định danh sách polling/charging/phân công và nhãn UAV-03; `MissionMap.tsx` cố định marker; `mission-client.ts` cố định gate lệnh | Suy ra điều khiển, map và polling từ Fleet metadata. Dùng lại panel sạc software. |
| Seed và dữ liệu hiện hữu | Seed 002 đặt UAV-03 MAINTENANCE; seed 003 chỉ xác nhận vị trí cho UAV-02 | Giữ checksum các seed đã áp dụng. Thiết kế bổ sung commissioning có audit, xác minh không giữ Mission/Incident và vị trí trạm trước khi mở khả năng phân công. |

## Bài kiểm thử và tiêu chí nghiệm thu

1. Gate cho phép UAV-02/UAV-03 khi MQTT tắt, chặn UAV-03 còn MAINTENANCE, UAV không hỗ trợ và lệnh cargo hardware từ software.
2. UAV-02/UAV-03 START, EN_ROUTE, PAUSE/RESUME và về trạm độc lập. Kiểm tra cùng một order bị từ chối phân công lần hai, revision riêng và registry không lẫn engine. Restart chuyển đúng từng Execution theo chính sách hiện hành.
3. Sạc UAV-03 từ chứng cứ trạm, cạnh tranh với phân công và START. Một UAV sạc khi UAV khác bay, hai UAV sạc độc lập, pin Fleet khớp lịch sử và audit.
4. Playwright kiểm tra marker, panel sạc, giao diện điều khiển và reload từng UAV. Hồi quy một ESP32 cho UAV-01, chỉ kiểm tra một phiên Wokwi khi cần. Đo thời gian tick CPU và độ trễ khi hai software engine chạy đồng thời.

## Triển khai

- `runtime-fleet.js` dùng chung cho định tuyến Unified Runtime, truy vấn Software Runtime, Fleet API, sạc, phân công và kiểm tra DB. Một scheduler software xử lý tập Mission ACTIVE của UAV-02/UAV-03. Engine Registry và khóa theo Mission giữ nguyên. Hardware Runtime, Failsafe, chương trình ESP32 và MQTT ACL giữ nguyên.
- Kết quả Fleet gồm `runtime_kind`, `runtime_enabled` và dữ liệu trạm. UAV-03 có loại SOFTWARE ngay khi còn MAINTENANCE, nhưng khả năng vận hành tắt trước khi có audit commissioning. Web đọc lịch sử gần đây và Incident OPEN theo đúng UAV. Các lệnh khoang vật lý chỉ dành cho UAV-01. Khoang software hiện `cargoOnBoard` và thay đổi theo xác nhận bàn giao.
- Cesium dùng một Viewer, chỉ yêu cầu render khi dữ liệu đổi và dùng snapshot riêng từng UAV. Marker tại trạm cần bằng chứng dock. Snapshot cũ giữa đường được giữ làm vị trí cuối. Máy chủ đọc trạng thái sạc qua một snapshot chỉ đọc, không giữ khóa flight trong lúc Web polling.
- Không cần migration mới. Seed 001–003 và migration 004 giữ checksum. Prototype `data/demo.ts` và `data/flightConfigs.ts` giữ các fixture riêng. Chúng không cấp khả năng vận hành cho Fleet Phase 3.

## Quy trình commissioning Phase 3

1. Kiểm tra đúng `uav_delivery_phase3_test`, audit #252, UAV-03 ở MAINTENANCE, model-q1, trạm station-01, pin 85% và không có Mission history, Mission giữ chỗ, Execution ACTIVE, Incident OPEN hay phiên sạc active. Xác nhận UAV mô phỏng được đặt tại bãi trạm theo tọa độ cấu hình. Model hiện tại cho tải tối đa 1,50 kg, tốc độ 6 m/s, và cấu hình theo tuyến hiện tại dùng cao độ hành trình 45 m cùng preflight năng lượng.
2. Sau phê duyệt, đăng nhập ADMIN và gọi `POST /api/drones/uav-03/charging/commission` với `{"stationId":"station-01","confirmSimulatedPlacement":true}`. Backend khóa hàng UAV, kiểm tra điều kiện và ghi `SOFTWARE_DOCK_INITIALIZED` với nguồn `SIMULATED_COMMISSIONING`, vị trí trạm, actor, trạng thái trước/sau và pin. Cùng transaction chuyển sang AVAILABLE. Replay khi chưa có lịch sử và trạng thái khớp trả 200, không ghi trùng. Audit #252 được giữ.
3. Kiểm tra sau ghi Fleet báo SOFTWARE/AVAILABLE với pin giữ nguyên, charging báo `dock_verified`, và inspect không có sai lệch. Phân công và START vẫn phải qua các guard hiện hành.
4. Nếu cần rollback ngay sau kích hoạt, dừng thao tác mới, khóa UAV-03 trong transaction, xác nhận đúng audit commissioning và không có lịch sử Mission/phiên sạc mới hoặc Incident. Chuyển lại MAINTENANCE và ghi `SOFTWARE_COMMISSIONING_REVERTED` với actor, lý do và ID audit gốc. Backend bỏ hiệu lực bằng chứng cũ sau audit rollback. Giữ pin và tất cả lịch sử. Nếu đã có Mission hoặc phiên sạc mới, đối soát riêng trước khi yêu cầu rollback.

## Phạm vi Git checkpoint

Checkpoint `feat(simulation): support UAV-03 in the shared software runtime` gồm metadata Runtime, Fleet, commissioning, sạc, Web/Cesium, firmware, tests và tài liệu. Ba file có thay đổi ngoài phạm vi, credentials, artifact, log và dữ liệu database kiểm thử được giữ ngoài checkpoint.

## Bằng chứng kiểm thử ngày 2026-12-01

- `uav_delivery_charging_isolated_hybrid_soft_20261201`, MQTT tắt. UAV-03 bị chặn khi MAINTENANCE. Kích hoạt thử qua API ADMIN giữ 85% và cấp một audit. UAV-02/UAV-03 sạc đồng thời, sau đó UAV-03 START khi UAV-02 còn CHARGING. `mis-806d64f8` và `mis-ab59a4c7` cùng EN_ROUTE; PAUSE UAV-02 không đổi vị trí của nó trong khi UAV-03 tiến triển. Chặn trùng Order/UAV với HTTP 409. Reload giữ đúng Mission PAUSED; đổi thẻ sang UAV-03 hiển thị Mission riêng. UAV-03 hoàn tất sau bàn giao với đúng một xác nhận, UAV-02 về trạm theo RETURN_HOME. Hai Mission tiếp theo chuyển INTERRUPTED với BACKEND_RESTART khi restart; giữ chúng trong DB cô lập làm bằng chứng recovery.
- `hybrid-runtime-db.test.cjs` PASS trên DB cô lập. Audit rollback vô hiệu khả năng phân công và bằng chứng dock cũ; ADMIN có thể commissioning lại khi UAV chưa bay. Hai Mission có engine riêng, từ chối lệnh khoang hardware trên software và recovery xử lý đúng cả hai.
- 112 bài Backend/Client, 13 bài hồi quy PostgreSQL, một bài Hybrid PostgreSQL, hai bài tích hợp sạc và Playwright smoke PASS. Kiểm tra TypeScript và build Vite PASS. Build dùng `test-results/hybrid-dist` khi Windows báo EPERM với thư mục `dist` cũ. Không ghi đè `tsconfig.tsbuildinfo`.
- `uav_delivery_charging_isolated_hybrid_live_20261201` và `uav_delivery_charging_isolated_hybrid_retry_20261201`. Cả hai lượt cùng đạt EN_ROUTE ba UAV, PAUSE/RESUME riêng theo Mission và Cesium WebGL với ba thẻ UAV. Cả UAV-02/UAV-03 giao và về trạm, đúng một xác nhận thành công mỗi Mission. UAV-01 `mis-2421e675` và `mis-b9aa54b5` gián đoạn trước bàn giao. Lần có trace xác nhận `TELEMETRY_STALE`, broker vẫn online, cùng boot, ADC 100%. Seq 7→8 mất 8.869 ms thực cho 200 ms mô phỏng, vượt ngưỡng 8.000 ms. Sau đó ESP32 báo SAFE_STOP với PWM 0 và khoang LOCKED. Tiêu chí cả ba bàn giao và hoàn tất **FAIL**; không thay ngưỡng, firmware hoặc Failsafe.
- `uav_delivery_charging_isolated_hybrid_loss_20261201`. Đóng PID Wokwi 12076 sau khi cả ba EN_ROUTE. Khoảng 6,2 giây sau khi PID thoát, UAV-01 `mis-e73a7814` chuyển INTERRUPTED vì TELEMETRY_STALE; hai software Mission `mis-e8fb8e11` và `mis-316659c9` vẫn EN_ROUTE, đồng hồ 12→42 giây mô phỏng, rồi hoàn tất RETURN_HOME. Giữ Mission và Incident mở của UAV-01 trong DB cô lập làm bằng chứng. Inspect không phát hiện sai lệch trạng thái execution hoặc charging. Các phiên Wokwi chạy lần lượt và đã đóng.
- Phase 3 được đối chiếu chỉ đọc. UAV-01/UAV-02 AVAILABLE 100%, UAV-03 MAINTENANCE 85%, không có Mission, Execution đang chạy, Incident OPEN hoặc phiên sạc active. UAV-03 có 0 Mission lịch sử, 0 audit commissioning và đúng audit #252. Ngoại lệ Order legacy đã duyệt vẫn hiển thị.

Log thực tế nằm trong `apps/client/test-results/`, gồm `hybrid-software-live.jsonl`, `hybrid-three-live.jsonl`, `hybrid-three-diagnostic.jsonl` và `hybrid-controlled-loss.jsonl`. Thư mục được Git ignore.

### Mẫu hiệu năng

CPU Backend tính theo một logical core, RSS là RAM của tiến trình, event-loop p95 theo cửa sổ 2 giây với độ phân giải 20 ms. API là mẫu đơn của GET Fleet, chưa phải percentile.

| Pha | CPU Backend | RSS | Event-loop p95 | Fleet API |
|---|---:|---:|---:|---:|
| Idle, MQTT tắt, ba mẫu | 0–4,67% | 59,4–66,6 MiB | 34,37–34,50 ms | 10,5 ms ở đầu ca software |
| Hai UAV phần mềm active, ba mẫu | 3,90–14,02% | 71,9–72,7 MiB | 34,60–35,00 ms | 1,5 ms |
| Ba Mission active sau RESUME, bảy mẫu | 1,60–9,33% | 84,8–92,3 MiB | 33,98–34,60 ms | 2,5–3,9 ms qua hai lượt |

Mẫu cả host khi idle là CPU 4,9% và 11.023/16.228 MiB; khi cả ba EN_ROUTE là CPU 5,0% và 12.122/16.228 MiB. Hai mẫu host bao gồm các tiến trình khác. Khoảng cách các mẫu EN_ROUTE trong lượt chẩn đoán là 3.362–8.869 ms. Có một khoảng vượt STALE trước interlock. Cesium canvas/WebGL hoạt động; trình duyệt có báo lỗi tải tài nguyên, và FPS chưa được đo. Kiến trúc có một scheduler software, một hardware khi bật MQTT và một charging; backend có thêm vòng pump thiết bị hiện hữu. Vòng đo hiệu năng chỉ tồn tại trong tiến trình kiểm thử.

## Điều tra TELEMETRY_STALE ngày 2026-12-02

Baseline ghi seq 7→8 cùng boot, ADC 100%, broker online, 200 ms trên đồng hồ ESP32 trong 8.869 ms thực. Backend kích hoạt interlock ở ngưỡng 8.000 ms theo đồng hồ máy. Đây là khoảng cách giữa các mẫu Backend nhận, không phải phép đo độ trễ MQTT một chiều.

Bản thử rút chu kỳ phát telemetry khi PWM hoạt động từ 200 xuống 100 ms mô phỏng. Vòng lặp dùng cùng mẫu ADC mới cho cảnh báo và interlock pin; payload vẫn có lần đọc ADC riêng tại thời điểm publish. MPU6050 tiếp tục được đọc cho từng payload. Firmware giảm log Serial thành khoảng một dòng thành công mỗi giây mô phỏng; lỗi publish vẫn ghi ngay. Sau ACK hợp lệ vẫn yêu cầu phát và xác nhận telemetry mới. Giữ PWM LED 20 Hz, Boot ID, bảo vệ pin, khóa khoang, heartbeat, Failsafe và ngưỡng STALE.

Khi build đặt `PLATFORMIO_BUILD_FLAGS=-DTELEMETRY_TIMING`, dòng PROFILE ghi số liệu thời lượng mô phỏng cho IMU, ADC, serialize, publish, ghi Serial, và đỉnh khoảng cách vòng lặp đến lần báo tiếp theo. Dòng chẩn đoán này chỉ dùng ở build đo. `MISSION_START_DIAGNOSTICS=1` ghi mốc MQTT subscriber, parse JSON, acceptTelemetry và seq. Các vòng Wi-Fi/NTP/TLS có thể chờ trong lúc kết nối hoặc reconnect; ca ổn định cần đối chiếu với broker, boot và dấu hiệu retry trước khi quy lỗi. Đo CPU/RAM và event-loop theo từng cửa sổ, so sánh ba UAV trước và sau khi mở Web. Không đồng bộ được đồng hồ wall-clock giữa ESP32 mô phỏng và MQTT subscriber để đo trực tiếp độ trễ một chiều bằng các mốc này.

### Cửa sổ đo sau sửa

Một boot `197a8b1c-6280dc6` trên `uav_delivery_charging_isolated_telemetry_20261202`. Khoảng nhận tính từ hai mốc Backend liền nhau. Tỷ lệ thực/mô phỏng theo mỗi cửa sổ dùng chênh lệch đồng hồ Wokwi do MCP trả về và thời lượng thực của cửa sổ đo. CPU và RAM host bao gồm các tiến trình khác.

| Pha | Seq | Khoảng nhận theo thời gian thực | Khoảng thực / mô phỏng | CPU host | RAM host đã dùng |
|---|---|---:|---:|---:|---:|
| Idle | 3–5 | 1.957–2.122 ms | 6.433 / 3.074 ms | 14,23% | 12.404 MiB |
| UAV-01 | 8–9 | 1.992 ms | 4.254 / 167 ms | 20,94% | 12.256 MiB |
| UAV-01 và UAV-02 | 11–13 | 1.990–2.027 ms | 4.703 / 200 ms | 8,17% | 12.019 MiB |
| Ba UAV, chưa mở Web | 15–18 | 1.939–2.327 ms | 7.230 / 333 ms | 8,79% | 12.032 MiB |
| Ba UAV, có Web và Cesium WebGL | 27–29 | 1.888–1.906 ms | 6.218 / 300 ms | 10,90% | 12.846 MiB |

- Các cửa sổ có PWM cho tỷ lệ chậm khoảng 20,7–25,5 lần, so với 2,1 lần lúc idle. Độ chậm xuất hiện ngay khi chỉ UAV-01 bay. Lượt đo Web dùng Cesium WebGL ở chế độ render theo yêu cầu và polling mỗi giây sau khi lượt trước hoàn tất. Khoảng nhận không tăng trong cửa sổ đó. Các cửa sổ ngắn chỉ mô tả lượt đo này. Baseline cùng boot có khoảng nhận 8.869 ms cho 200 ms mô phỏng theo uptime ESP32, tương đương tỷ lệ 44,3 lần giữa hai mốc nhận.
- Bốn mẫu PROFILE khi PWM bật, tính bằng µs mô phỏng: MPU6050 3.428–3.568, ADC 272–273, serialize 2.044–3.982, publish 4.648–8.837, ghi Serial 625–907. Đỉnh `mqtt.loop()` 3.052–28.692 µs và đỉnh khoảng cách vòng lặp 41.000–67.000 µs theo cửa sổ profiling. `mqtt.loop()` gồm cả callback nếu nhận gói. Lệnh Serial dùng đọc theo dòng với timeout 50 ms, chỉ vào nhánh đọc khi có dữ liệu; ca này điều chỉnh cảm biến bằng control Wokwi, không gửi lệnh Serial.
- Backend nhận 55 mẫu hợp lệ trước khi kết thúc ba Mission. Khoảng giữa các mẫu liền nhau cùng có PWM là 1.178–3.191 ms. Parse JSON tối đa 0,15 ms và `acceptTelemetry` tối đa 0,73 ms; không mẫu nào trong trace này bị từ chối. Khi có Mission hoạt động, Backend dùng 0,7–21,0% của một logical core, RSS 76,5–109,6 MiB, event-loop p95 khoảng 33,9–35,3 ms. Cửa sổ đầu quá trình khởi động có p95 2.152 ms trước lúc bay. Dữ liệu chỉ ra đồng hồ mô phỏng dưới tải PWM là yếu tố chính quan sát được. Chưa tách được tác động riêng của từng tối ưu hoặc độ trễ broker/mạng một chiều.

### Kết quả nghiệm thu có kiểm soát

| UAV | Mission | Kết quả |
|---|---|---|
| UAV-01 | `mis-3e9303b2` | Hardware, COMPLETED, DELIVERED, một Delivery Confirmation |
| UAV-02 | `mis-94e64908` | Software, COMPLETED, DELIVERED, một Delivery Confirmation |
| UAV-03 | `mis-e7119ccc` | Software, COMPLETED, DELIVERED, một Delivery Confirmation |

- Cả ba cùng EN_ROUTE. PAUSE và RESUME được xác minh theo từng Mission. Cả ba quay về và ở AVAILABLE. Kiểm tra chỉ đọc đối chiếu snapshot COMPLETED với tọa độ trạm theo từng Execution và đếm đúng một bản ghi xác nhận mỗi Mission. UAV-01 ở IDLE với bốn PWM bằng 0. Hardware owner được giải phóng. Tại mốc nghiệm thu không có Mission giữ chỗ, Execution ACTIVE, Incident OPEN hoặc phiên sạc active; không có STALE ngoài dự kiến.
- Ca hồi quy pin thấp chạy sau mốc nghiệm thu, vẫn trong đúng phiên Wokwi đó. ADC xuống 24%, UAV-01 SAFE_STOP, bốn PWM bằng 0, Execution của `mis-20a3fd42` chuyển INTERRUPTED với chi tiết BATTERY_LOW. Giữ Mission và Incident OPEN `DEVICE_NOT_SYNCHRONIZED` phát sinh có chủ đích trên database cô lập làm bằng chứng. Inspect không báo sai lệch khác. Ca đóng Wokwi ngày 2026-12-01 vẫn là bằng chứng mất kết nối; không khởi động thêm phiên để thử lại cơ chế không thay đổi.
- Hồi quy ngày 2026-12-02 đạt 112 bài Backend/Client và 13 bài PostgreSQL. Một bài Hybrid PostgreSQL cùng hai bài tích hợp Software/Hardware Charging đạt trên các database cô lập riêng. TypeScript, Vite và hai build PlatformIO đạt. Build chuẩn 42,78 giây, RAM 14,4%, Flash 74,0%. Playwright smoke độc lập đạt 1/1; Chromium cũng kiểm tra 3 thẻ UAV và WebGL trong lượt Hybrid. Log `apps/client/test-results/telemetry-hybrid-live.jsonl` được Git bỏ qua. Đã xác nhận tiến trình Wokwi của ca thử thoát.

### Commissioning trên Phase 3 ngày 2026-12-02

- API xác thực tài khoản ADMIN hiện có. Trước khi ghi, kiểm tra `uav_delivery_phase3_test`, UAV-03 MAINTENANCE 85% ở station-01, không có lịch sử Mission của UAV-03, Mission dang dở, Execution ACTIVE, Incident OPEN hay phiên sạc active.
- API commissioning trả HTTP 201. Audit #291 `SOFTWARE_DOCK_INITIALIZED` ghi nguồn `SIMULATED_COMMISSIONING`, trạm, actor, pin và chuyển trạng thái MAINTENANCE → AVAILABLE. Gửi lại cùng yêu cầu trả HTTP 200 với `replayed: true`; số audit commissioning vẫn là một. Audit #252 và dữ liệu Order/Mission legacy giữ nguyên.
- Fleet và Chromium hiển thị UAV-01 Hardware Runtime, UAV-02 và UAV-03 Software Runtime. Backend kiểm tra ở chế độ MQTT tắt. Charging xác nhận `dock_verified: true` và `can_start: true` cho UAV-03. Web bật các nút phân công và sạc. Nghiệp vụ phân công và preflight được thử trong transaction rollback; pin 85% vượt yêu cầu 48,43% của tuyến thử. Không lưu Mission hoặc tạo phiên sạc trong bước xác minh.
- `inspect-db.cjs` ghi UAV-01 và UAV-02 AVAILABLE 100%, UAV-03 AVAILABLE 85%, không có Mission dang dở, Execution ACTIVE, Incident OPEN hoặc phiên sạc active. Kiểm tra nhất quán thô chỉ còn `ORDER_WITHOUT_UNFINISHED_MISSION` của `ord-45773963`, ngoại lệ legacy đã được phê duyệt. Nghiệm thu Hybrid đạt với ngoại lệ dữ liệu Phase 3 đã ghi nhận.
