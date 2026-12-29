# Final Hardware Testing — HW-01 đến HW-08

Ngày 09/12/2026 · Nhánh `feature/phase3` · Mốc ứng dụng `1dcd62d`. Lượt retest dùng fixture `uav_delivery_charging_isolated_points_20261207` (OID **35066**), firmware test riêng và build UI cuối ngày 09/12/2026. SIT lịch sử giữ **14/15 PASS** và MP-13 lịch sử **FAIL, tạm hoãn**. Kết quả retest ghi riêng bên dưới. [Biên bản chuẩn bị](final-hardware-testing-preparation.md)

**Nghiệm thu tổng hợp ngày 29/12/2026 đạt 8/8 PASS.** HW-05 đạt khi kết hợp bằng chứng giao hàng và quay về trạm ngày 09/12 với bằng chứng sạc hoàn tất trên Wokwi Web ngày 29/12. Xem mục nghiệm thu cuối tài liệu.

## Preflight

- Người dùng xác nhận EMQX Monitor → Clients hiển thị No Data và còn **4 phút Wokwi CI**. MCP cục bộ trước lượt chạy trả `running=false`, `connected=false`. CLI và 11 công cụ MCP hiện có không cung cấp số dư quota. Ước tính Point B theo tốc độ 6 m/s, hành trình 296 m một chiều, tốc độ lên/hạ 3 m/s và chênh cao 33 m là khoảng **143 giây bay danh định**, chưa tính boot, bàn giao và sạc. [Giới hạn Wokwi CI](https://docs.wokwi.com/wokwi-ci/getting-started#simulation-time-and-limits)
- Đối chiếu SHA-256 của BIN/ELF test, EXE và APK đều khớp bản đã nghiệm thu. Web production có index và asset Cesium. Dùng lại APK đã cài, xác minh SHA-256 trực tiếp trên điện thoại. Bằng chứng MQTT chuẩn bị đạt TLS, ACL 10/10 cho tài khoản test và 10/10 hồi quy Backend.
- Kiểm tra DB chỉ đọc trước lượt chạy xác nhận 38 database. Fixture có năm điểm giao hàng, ba UAV AVAILABLE và 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN, 0 phiên sạc active, 0 kết nối khác. `uav_app` đọc được Phase 3.
- Sao lưu custom archive gồm **55.913 byte**, SHA-256 `0015a2451b10b38f4ee99ce1208ffab3fffd4c9005f9c315b143431ab5228291`. Bản sao HBA có SHA-256 `1430dded2d718cc2f54b51c35513e5b180a05ac8f2817ea5eb213f6aa32bec12`. `pg_restore --list` và đọc toàn bộ archive đạt. Lượt này không restore vào database khác. Backup ở `.local-backups/final-hardware-testing-20261209/private/hw-backup-2026-12-09T06-38-15-434Z/`.
- Backend runtime đã xác nhận đúng OID 35066 và role `uav_app`, dùng `MISSION_MQTT_NAMESPACE=uav-codex-lab` trong tiến trình fixture. MQTT bridge báo ready. Web, EXE và Android thật đều đăng nhập bằng ADMIN tạm được duyệt, kết nối Socket.IO và đọc cùng danh sách ba UAV trước khi mở Wokwi.

## Kết quả từng ca

| Ca | Kết quả | Bằng chứng |
|---|---|---|
| HW-01 · Startup | **PASS** | Một yêu cầu startup. MCP xác nhận `running=true`, `connected=true` sau khoảng 16,4 giây từ yêu cầu. Serial ghi Wi-Fi kết nối, NTP đồng bộ, MPU6050 READY, khoang LOCKED và PWM `0,0,0,0`. Backend nhận boot `c09f7ec3-2965ce65`. |
| HW-02 · MQTT và telemetry | **BLOCKED** | Bridge ready. UAV-01 ONLINE, MQTT nhận telemetry schema v2, seq `1 → 2` cùng boot, IDLE, pin ADC 100%. Đã xác nhận dock qua API. Lỗi harness trước START khiến chưa có bằng chứng ACK lệnh hoặc heartbeat được firmware nhận. |
| HW-03 · Point B | **FAIL** | Web tạo và phân công `ord-3ef87051` / `mis-70552cf3` cho UAV-01 tới Point B. Harness trả `MODULE_NOT_FOUND` khi nạp `mission-config` để kiểm preflight. Ca dừng trước START. |
| HW-04 · PWM, servo, IMU, ADC | **BLOCKED** | Có bằng chứng PWM idle cả bốn kênh bằng 0, khoang khóa, MPU6050 ready và ADC đọc 100%. Chưa ghi PWM khi bay, chu trình mở/khóa servo hoặc phản hồi khi thay đổi biến trở. |
| HW-05 · Giao hàng, về trạm và sạc | **NOT RUN** | Chưa START, bàn giao, quay về hay tạo phiên sạc. |
| HW-06 · Hybrid | **NOT RUN** | Đã có phân công riêng UAV-02/Point D và UAV-03/Point E. Cả ba Mission đều chưa START, nên chưa có bằng chứng đồng thời. |
| HW-07 · Retest MP-13 | **BLOCKED** | Web, EXE và Android thật cùng qua preflight REST/Socket.IO trên fixture OID 35066. Chưa có bằng chứng đồng bộ Mission đang chạy, telemetry lúc bay hay Delivery Confirmation trên cả ba nền tảng. |
| HW-08 · Nhất quán và dọn dẹp | **PASS cục bộ sau thu hồi được phê duyệt** | Đã đóng transport Wokwi, Backend và các client thử nghiệm, gỡ ánh xạ ADB, thu hồi GRANT và khôi phục HBA đúng SHA-256 trước lượt chạy. Sau thu hồi ba phân công, có 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN, 0 phiên sạc active. Việc thu hồi tài khoản MQTT tạm trên EMQX do người dùng thực hiện. |

## Dừng ca và sử dụng quota

Đường dẫn import trong phần bổ sung của harness cục bộ được tính từ thư mục cũ. Khi chuyển harness sang `.local-backups/`, import `mission-config` không còn trỏ vào Backend. Đã sửa đường dẫn và chuyển import lên đầu harness để lỗi tương tự xuất hiện trước khi mở Wokwi. `node --check` đạt cho harness sau sửa. Bản sửa nằm trong thư mục Git ignore và chưa được chạy lại với Wokwi. Lượt này không ghi nhận WebSocket 1006.

MCP ghi nhận **11,739 giây mô phỏng** ở lần đọc status cuối trước khi đóng transport. Từ yêu cầu START simulator đến khi tiến trình đóng khoảng **51,5 giây thực**. Mức quota bị tính và số dư hiện tại chưa được xác nhận trên dashboard. Lượt này gọi startup đúng một lần và chỉ sử dụng artifact test đã quét.

## Đối soát sau thu hồi

Người dùng phê duyệt thu hồi đúng ba phân công chưa bay. Dry-run và transaction kiểm tra OID, khóa đúng Mission, Order và UAV, đối chiếu trạng thái, pin và việc chưa có Execution, lệnh, telemetry theo Mission hay xác nhận giao hàng. Sau commit, cả ba Mission được lưu `FAILED` trước START, ba Order trở về `PENDING`, ba UAV trở về `AVAILABLE` với pin giữ nguyên. Audit `FINAL_HW_ASSIGNMENT_RELEASED_BEFORE_START` phân biệt đây là thu hồi phân công. Không tạo Execution hay Delivery Confirmation.

| UAV | Mission | Order | Audit | Pin |
|---|---|---|---:|---:|
| UAV-01 | `mis-70552cf3` | `ord-3ef87051` | 93 | 90% |
| UAV-02 | `mis-93d57fe5` | `ord-10c1c4e1` | 94 | 99,20% |
| UAV-03 | `mis-56d342f6` | `ord-30506bb7` | 95 | 84,29% |

HBA khớp bản sao trước thử. Tài khoản `uav_app` bị từ chối trên fixture (`28000`) và tiếp tục truy cập Phase 3. ADMIN tạm của lượt thử đã được xóa sau logout vì không có tham chiếu nghiệp vụ. PostgreSQL vẫn có 38 database. Phase 3 giữ `ord-45773963` ASSIGNED với Mission COMPLETED. Fixture MP-13 lịch sử giữ `ord-793db211` PENDING và 0 Mission liên kết. Lần thử sau cần đánh giá dock theo lịch sử fixture hiện tại, vì nhánh khởi tạo dock lần đầu yêu cầu UAV chưa có Mission lịch sử.

Bằng chứng `events.jsonl` và `result.json` ở `.local-backups/final-hardware-testing-20261209/private/hw-run-1796798746533/`. Biên bản dry-run và apply lần lượt ở `release-unstarted-dry-run.json` và `release-unstarted-apply.json` trong cùng thư mục `private/`. Backup được giữ lại. Chưa commit hoặc push.

## Thu hồi tài khoản MQTT tạm

Trong đúng deployment EMQX, kiểm tra **Monitor → Clients** cho username `uav-wokwi-final-test`. Sau khi xác nhận không còn phiên, xóa tài khoản đó trong **Access Control → Authentication**, rồi xóa đúng năm rule mang username đó trong **Authorization → Username**. Giữ nguyên tài khoản, mật khẩu và ACL của `uav_backend` và `uav-codex-test`. [EMQX Authentication](https://docs.emqx.com/en/cloud/latest/deployments/default_auth.html) · [EMQX Authorization](https://docs.emqx.com/en/cloud/latest/deployments/default_authz.html)

## Retest sau khi sửa harness

Lượt retest giữ riêng kết quả lượt đầu ở trên. Người dùng xác nhận Wokwi CI còn khoảng **3 phút** (47/50 phút đã dùng), EMQX Monitor → Clients không có phiên cạnh tranh và tài khoản MQTT tạm còn hiệu lực. Tài khoản và năm rule của tài khoản tạm tiếp tục được giữ để người dùng quyết định sau retest.

- Rà soát harness ghép, phần runtime, scope PostgreSQL, backup, module quan sát, script dry-run và hợp đồng API. Đã sửa đọc `executionStatus` ở phản hồi POST, kiểm tiến triển Hybrid bằng `snapshot.simTimeSec` trên hai mẫu ACTIVE, nạp module trước startup, tách logic dock khi fixture đã có lịch sử và dừng chờ khi transport Wokwi đóng. Dùng lại đúng artifact firmware và UI đã đối chiếu hash.
- Dry-run đạt cú pháp và module resolution của **8 file**, đọc và xác minh archive, đối chiếu hash firmware test, EXE và APK, đối chiếu Web production, kiểm hợp đồng command, và chạy ba hành trình trong bộ nhớ. Point B/D/E hoàn tất danh định lần lượt **143,6 / 191,6 / 235,8 giây**. Ca dry-run không tạo Mission thật, không kết nối Wokwi hoặc broker. Hồi quy Backend về Auth, Socket.IO, Mission, Hardware và MQTT reconnect **37/37 PASS**.
- Backup mới **56.381 byte**, SHA-256 `20ee7310373ff85f33818c1818b2dc126420739110201f946c7fd0975c349630`. `pg_restore --list` và đọc toàn bộ archive đạt. Backup tại `.local-backups/final-hardware-testing-20261209/private/hw-backup-2026-12-09T07-04-47-204Z/`.
- Lần chuẩn bị đầu Backend `/health` đạt, nhưng MQTT Bridge không ready trong 18 giây. Harness đóng runtime, phục hồi HBA và thu hồi GRANT trước khi mở simulator. Khi tiếp tục, probe độc lập xác nhận TLS 1.3, CONNACK `0` cho hai tài khoản và SUBACK `[0,0]` cho Backend. Không publish trong probe. Lần chuẩn bị tiếp theo Bridge ready sau 1,84 giây.

### Kết quả retest

| Ca | Kết quả | Bằng chứng |
|---|---|---|
| HW-01 · Startup | **PASS** | Wokwi xác nhận running/connected sau khoảng 46,1 giây từ yêu cầu khởi động. Serial xác nhận Wi-Fi, NTP, MPU6050 và MQTT cùng subscription. Boot ID `16541728-56dfe165`. |
| HW-02 · MQTT và telemetry | **PASS** | UAV-01 ONLINE, telemetry v2 cùng boot và seq tăng. Backend đối chiếu ACK đúng Command ID, sau đó nhận EN_ROUTE. START được firmware chấp nhận qua chốt heartbeat và an toàn trong firmware. |
| HW-03 · Point B | **PASS** | Mission `mis-3e3fa645` của Order `ord-c119f8c6` đến tọa độ `21.0307, 105.8558` ở cao độ 12 m. Preflight 0,8 kg, ADC 100%, pin DB 90%, ngưỡng năng lượng dự báo 41,12%. |
| HW-04 · Linh kiện | **PASS** | PWM khi bay `[145,145,145,145]` và về `[0,0,0,0]` khi đỗ. Desktop mở và khóa khoang, ACK và telemetry xác nhận. MPU6050 mẫu `(0.00, 0.00, 9.81)`. Biến trở làm ADC đổi 100% → 85%. |
| HW-05 · Giao hàng, về trạm và sạc | **FAIL ở bước hoàn tất sạc** | Android xác nhận một lần, UAV RETURNING rồi COMPLETED tại Station-01. Web mở phiên sạc thành công ở 85%. Harness đọc sai trường ID trong phản hồi tạo phiên và không sang bước tăng ADC về 100%. |
| HW-06 · Hybrid | **PASS** | Hai snapshot cách nhau 2,4 giây cho thấy cả ba Mission cùng ACTIVE và `simTimeSec` của cả ba tăng `0 → 9`. Đối chiếu sau chạy xác nhận từng Mission đều COMPLETED, DELIVERED, đúng một Delivery Confirmation thành công. |
| HW-07 · MP-13 retest | **PASS** | Web START, Desktop điều khiển khoang, Android thật xác nhận bàn giao. Ba nền tảng hiển thị cùng ID Mission, nhận telemetry EN_ROUTE và thấy COMPLETED/DELIVERED. Kết quả MP-13 lịch sử giữ nguyên. |
| HW-08 · Nhất quán và dọn dẹp | **PASS cục bộ với UAV-01 đang EMERGENCY** | HBA/GRANT đã thu hồi. Sau khi kết thúc phiên sạc theo nhánh `DEVICE_OFFLINE` của Charging Service, fixture còn 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN, 0 phiên sạc active và 0 kết nối khác. |

| UAV | Điểm | Mission | Order | Xác nhận giao thành công | Trạng thái UAV cuối |
|---|---|---|---|---:|---|
| UAV-01 | B | `mis-3e3fa645` | `ord-c119f8c6` | 1 | EMERGENCY, 85% sau khi phiên sạc bị ngắt an toàn |
| UAV-02 | D | `mis-3f6b4e3f` | `ord-a34a11ff` | 1 | AVAILABLE, 86,45% |
| UAV-03 | E | `mis-942229f0` | `ord-8368082b` | 1 | AVAILABLE, 68,58% |

### Sạc, quota và hậu kiểm

API trả `201` với dạng `{ session, replayed }`. Harness đọc `started.id` thay vì `started.session.id`, nên poll không nhận diện phiên sạc và hết hạn. Sau khi Wokwi và Backend đã đóng, đối chiếu audit `CHARGING_STARTED` #119 với đúng boot và phiên `b0738f70-9c4b-48e5-9d0b-67e071f1eace`. Chạy đúng một tick của Charging Service trên phiên đó trong fixture OID 35066, với phần cứng thực sự không còn kết nối. Service ghi `INTERRUPTED`, `SAFETY_INTERLOCK`, audit #121 với lý do `DEVICE_OFFLINE` và giữ pin 85%. UAV-01 ở EMERGENCY theo cơ chế an toàn hiện hữu. Đã sửa parser phản hồi trong harness và kiểm chứng cục bộ. Chưa chạy lại HW-05.

Mở đúng **một** phiên simulator cho retest. Trước START, harness kiểm ngân sách 143,6 giây bay danh định cộng 20 giây cho bàn giao, chuyển trạng thái và kết thúc phiên. MCP đo **20,261 giây mô phỏng** ở status cuối. Thời gian thực từ yêu cầu start đến khi transport đóng là **148,7 giây**. Mức trừ quota trên dashboard chưa xác nhận lại. Phiên dừng do lỗi xử lý phản hồi sạc, chưa chạm ngưỡng cắt quota.

Đã đóng Wokwi, Backend, Web preview, Desktop, Android và các kết nối MQTT thử. Không còn listener cục bộ, ADB forward/reverse hoặc session fixture. HBA khớp SHA-256 gốc, fixture từ chối `uav_app` với `28000`, Phase 3 vẫn đọc được. Cả **38 database** được bảo toàn. `ord-45773963` giữ ASSIGNED/Mission COMPLETED và `ord-793db211` giữ PENDING, chưa liên kết Mission. Giữ tài khoản MQTT tạm, ACL, backup và lịch sử. Chưa commit hay push.

Bằng chứng runtime ở `.local-backups/final-hardware-testing-20261209/private/hw-run-1796800555725/events.jsonl`. Đối soát trạng thái cuối và Hybrid dùng `retest-final-db.json`. Kết quả xử lý phiên sạc nằm ở `retest-charging-cleanup.json`, cùng thư mục `private/`. Các kết quả này cập nhật trạng thái sau khi `result.json` của runtime dừng ở HW-05.

## Rà soát nghiệm thu

**Final Hardware Testing đạt 7/8 PASS, 1 FAIL.** HW-05 đạt giao hàng, RETURNING, COMPLETED tại Station-01 và bắt đầu sạc từ ADC 85%. Hoàn tất sạc đến 100% chưa được xác minh trong retest này. Kết quả MP-13 lịch sử vẫn **FAIL** trong ma trận **14/15 PASS**. **MP-13 retest PASS** vì ba nền tảng vận hành cùng Mission Hardware và cùng nhận kết quả hoàn thành. Tổng hợp hai lượt, **15/15 mục tiêu tích hợp SIT đã có bằng chứng PASS**. Phép đo PAUSE/RESUME đa nền tảng đã đạt ở MP-07 lịch sử. Retest Hardware không lặp lại phép đo đó. [Ma trận SIT lịch sử](multi-platform-system-integration.md)

Đối chiếu `events.jsonl` với bản ghi fixture xác nhận boot ESP32, telemetry MQTT v2, ACK START và EN_ROUTE, PWM, hai thao tác khoang, dữ liệu MPU6050 và ADC. Heartbeat được suy ra từ việc firmware chấp nhận START qua chốt `heartbeatSeen` và thời hạn heartbeat. Log không có phép đo riêng khoảng cách bản tin heartbeat. Hai mẫu Hybrid tách nhau 2,4 giây và xác nhận ba Execution ACTIVE cùng tiến triển. Truy vấn cuối đã đối chiếu đúng một Delivery Confirmation thành công cho từng điểm B/D/E.

Audit hợp đồng API xác nhận POST tạo sạc trả HTTP 201 cùng `{ session, replayed: false }`, replay trả HTTP 200 cùng ID lồng và `replayed: true`. GET/POST stop của một phiên trả đối tượng phiên trực tiếp. Harness đọc `session.id` từ envelope lúc tạo và `active_session.id` ở trạng thái UAV. Các phản hồi tạo Order/Mission dùng `id` trực tiếp. Phản hồi POST command dùng `executionStatus`, còn GET Execution dùng `execution_status`. Regression `charging.test.cjs` **2/2 PASS** qua route và Charging Service thực với store trong bộ nhớ. Dry-run của parser cũng đạt kiểm tra nhận envelope hợp lệ và từ chối đối tượng phiên phẳng. Các test này không sử dụng Wokwi, MQTT hoặc DB ghi.

Hardware Charging từng đạt bằng ADC thực trong fixture cô lập (50% → 64% → 75% → 89% → 100%) và trên Phase 3 với phiên `dd473246-bd29-4e60-b97a-ca8906e3014d` (62% → 73% → 86% → 100%, COMPLETED ở revision 3). Đây là bằng chứng nghiệm thu trước, tách riêng ca HW-05 hiện tại. [Biên bản Station Charging](../04-database-api/station-charging.md)

Kiểm tra lại bằng transaction chỉ đọc xác nhận UAV-01 **EMERGENCY, 85%** chỉ trên fixture OID 35066. Trên Phase 3 `uav_delivery_phase3_test` (OID 16670), UAV-01 **AVAILABLE, 100%**, `uav_app` vẫn đọc được, và `ord-45773963` giữ ASSIGNED với Mission COMPLETED. Cả hai DB có 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN và 0 phiên sạc active. Cụm vẫn có **38 database**. Recovery trên fixture để sau, cần ESP32 thực sự ONLINE, telemetry mới, dock được xác minh và luồng recovery phù hợp với trạng thái hiện tại. Không reset hoặc ép trạng thái trong lượt audit.

### Sạc bổ sung và chuẩn bị đóng gói

- Phương án không dùng thêm CI quota là ca sạc tại bàn với ESP32 DevKit và cảm biến tương thích, nếu có thiết bị và firmware test được cấp phép kết nối MQTT. Dùng fixture cô lập và xác minh đường recovery/dock trước. Giới hạn ca thử ở một phiên sạc, ghi mẫu ADC, cùng ID phiên, audit ADC, một audit COMPLETED và trạng thái UAV sau đạt 100%. Firmware mô phỏng hiện dùng giả định môi trường Wokwi, nên cần kiểm tra khả năng chạy trên thiết bị thật và cấu hình Wi-Fi trước khi chọn phương án. Chưa xác minh khả năng dùng Wokwi for VS Code với MQTT/TLS của dự án mà không tiêu hao CI quota. Lượt audit dùng **0 quota**, số dư trên dashboard chưa đo lại. Giữ tài khoản MQTT test cho tới quyết định của người dùng. [Wokwi Offline Mode](https://docs.wokwi.com/vscode/offline-mode)
- Chốt manifest Web production, gói Windows kèm `resources/app.asar`, APK, SHA-256 và cấu hình Backend tương ứng. Ghi rõ APK đã thử là bản debug qua ADB reverse. Chuẩn bị HTTPS và quy trình ký release nếu phát hành.
- Chuẩn bị hướng dẫn cài và chạy Backend/PostgreSQL, cấu hình mẫu, checklist smoke từng nền tảng và danh sách giới hạn đã biết. Loại `.env` thật, MQTT credential, firmware có credential, backup và log test khỏi gói chia sẻ. Giữ riêng bằng chứng nghiệm thu và backup.

## Nghiệm thu HW-05 ngày 29/12/2026

| Lượt | Bằng chứng |
|---|---|
| 09/12 · Fixture OID 35066 | UAV-01 giao tại Point B, quay về Station-01 và bắt đầu sạc ở 85%. Harness đọc sai ID nên chưa xác minh được hoàn tất sạc. Kết quả lượt này vẫn là 7/8 PASS. |
| 27/12 · Demo cổng 55432 | Phiên `1f1321f5-552c-4b2d-959b-ffafb4e54b6a` bắt đầu ở 78%, gián đoạn ở 93% với lý do `ADC_DECREASED`, audit #14. ADMIN đã khôi phục UAV-01 qua API và ghi audit #15. Phiên cũ vẫn `INTERRUPTED` ở 93%. |
| 29/12 · Wokwi Web và demo cổng 55432 | Người dùng điều chỉnh biến trở. Transaction chỉ đọc trên `uav_delivery_phase3_test` tại `127.0.0.1:55432` xác minh phiên mới nhất `249408df-8db4-443c-8688-c5e29388d2ba` bắt đầu lúc 14:21:37, hoàn tất lúc 14:21:43 giờ Việt Nam, trạng thái `COMPLETED`, mục tiêu và pin cuối đều 100%, lý do `TARGET_REACHED`. |

Audit cùng boot `44277e57-3495441c` ghi ADC 78% tại seq 40 (bắt đầu, #17), 94% tại seq 45 (#18) và 100% tại seq 46 (#19). Audit `CHARGING_COMPLETED` #20 ghi đúng Session ID và ADC 100%. UAV-01 ở `AVAILABLE`, pin 100%, tại Station-01. Cụm demo có 0 phiên sạc active. Lượt bổ sung thực tế bắt đầu ở **78%**. Mốc 85% được ghi nhận ở lượt 09/12.

**HW-05 PASS. Final Hardware Testing tổng hợp 8/8 PASS.** Nghiệm thu kết hợp giao hàng và quay về trạm của lượt 09/12 với sạc trực tiếp hoàn tất của lượt 29/12. Kết quả gián đoạn của các lượt trước và MP-13 lịch sử được giữ trong biên bản. Lượt đối soát này chỉ truy vấn demo, dùng 0 phút Wokwi CI. Đóng gói chờ phê duyệt.
