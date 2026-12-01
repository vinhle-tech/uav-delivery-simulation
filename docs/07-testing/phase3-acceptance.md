# Bàn giao và nghiệm thu Phase 3

Nghiệm thu ngày 2026-12-01 trên nhánh `feature/phase3`, database `uav_delivery_phase3_test`. SIT 7.1–7.6 và 7.8 PASS. SIT 7.7 **PASS WITH ACCEPTED EXCEPTION**. Mã phê duyệt cho cả hai giao dịch là `PHASE3-LEGACY-RECONCILIATION-20261201`.

Tài liệu này giữ số liệu tại checkpoint Phase 3. Sau checkpoint đã áp dụng migration 004 và nghiệm thu Software Charging lẫn Hardware Charging trên Phase 3; các ca lỗi hardware đã được kiểm thử riêng trên database cô lập. Xem [tiến độ Station Charging](../04-database-api/station-charging.md#kết-quả-kiểm-thử) và [phương án Hybrid UAV-03](../03-simulation/hybrid-uav03-plan.md).

- Dry-run khớp đúng một hàng cho mỗi giao dịch. Bằng chứng trước/sau được lưu cục bộ tại `apps/client/test-results/phase3-legacy-reconciliation.json` trong vùng Git ignore.
- Audit #252 (`LEGACY_DRONE_STATUS_CORRECTED`) ghi UAV-03 BUSY → MAINTENANCE, giữ pin 85% và `station-01`. UAV-01 vẫn AVAILABLE 61,25%, UAV-02 vẫn AVAILABLE 52,68%; cả hai bản ghi UAV giữ nguyên.
- Audit #253 (`LEGACY_ORDER_OUTCOME_UNVERIFIED`) đánh dấu đúng cặp `ord-45773963` ASSIGNED và `mis-f9e5e66c` COMPLETED, version 5. So sánh toàn bộ hai bản ghi trước/sau khớp. Vẫn 0 Execution và 0 Delivery Confirmation cho cặp legacy. Cả hai event lưu đúng mã phê duyệt và tác nhân DB.
- Chạy lại hai câu ghi trong giao dịch rollback trả 0 hàng, số event giữ nguyên. Bốn checksum đã áp dụng khớp file và ledger trước/sau giống nhau. Seed bootstrap mới dành cho database mới; bài hồi quy trong bảng tạm xác minh điều kiện và khả năng chạy lại.
- Kiểm tra thô còn một `ORDER_WITHOUT_UNFINISHED_MISSION` đã được chấp nhận. Giữ nguyên `inspect-db.cjs`. Kết quả là 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN và không có bất thường mới.

## Kiến trúc và quy trình vận hành

- Web React/TypeScript với Cesium đọc snapshot từ Backend Node.js/Express, sử dụng API có xác thực và Socket.IO. Backend sở hữu vòng lặp mô phỏng và revision. PostgreSQL lưu Order, Mission, Execution, command receipt, xác nhận giao, sự kiện và Incident.
- UAV-01 chạy Hardware Runtime đồng bộ với ESP32 Wokwi qua MQTT v2/TLS. UAV-02 chạy Software Runtime độc lập. UAV-03 hiển thị “Chưa hỗ trợ” và bị loại khỏi luồng phân công. Chạy song song UAV-01/02, điều khiển bay, điều khiển khoang, bàn giao, mất kết nối, reload và restart đã được kiểm thử.
- Backend trước đây đọc seq ở lần poll thấy ACK. Nếu telemetry sau ACK đã đến trước lần poll đó, Backend lại chờ thêm một mẫu. Thiết bị nay chỉ xác nhận khi có mẫu mới hơn seq ghi tại ACK, cùng boot và đúng trạng thái. SAFE_STOP sau ACK đợi mẫu mới trước khi cân nhắc gửi lại. Khi Wokwi bị chậm với PWM hoạt động, chu kỳ cũ từng tạo khoảng cách telemetry 10.108 ms so với ngưỡng STALE 8.000 ms. Firmware nay phát telemetry ngay sau ACK thành công, với chu kỳ 200 ms khi PWM hoạt động và 1.000 ms khi nghỉ theo đồng hồ mô phỏng. **PWM 20 Hz dành cho LED mô phỏng. Động cơ UAV vật lý cần thông số điều khiển riêng.** Các timeout và Failsafe hiện hữu giữ nguyên.
- Từ gốc repository, đặt `$env:MQTT_ENABLED = 'true'` và `$env:MISSION_MQTT_NAMESPACE = 'uav-codex-lab'` trong terminal Backend rồi chạy `npm.cmd --prefix apps/server start`. Terminal Frontend chạy `npm.cmd --prefix apps/client run dev`. Mở `http://127.0.0.1:5173`. Với mô phỏng software độc lập, đặt `MQTT_ENABLED=false`. Kết nối Backend dùng database thử nghiệm hiện có. Lệnh migrate chỉ dùng khi cần khởi tạo hoặc nâng schema đã được cấp quyền.
- Chạy `pio run -d experiments/embedded-wokwi/synchronized-uav`, mở đúng một phiên Wokwi theo `wokwi.toml` tại firmware, xác nhận telemetry v2 ONLINE ở IDLE, IMU sẵn sàng, khóa đóng và PWM bằng 0. Giữ header MQTT và artifact build trong vùng Git ignore.
- Đăng nhập Operator, tạo Order, chọn UAV đủ điều kiện rồi phân công và START. Dùng PAUSE, RESUME hoặc RETURN_HOME theo trạng thái. Khi chờ bàn giao, thao tác khoang và xác nhận kết quả thực tế. Kiểm tra trạng thái Order và trạng thái về trạm của Mission riêng biệt.
- Khi gián đoạn, đọc `node apps/server/scripts/inspect-db.cjs connection drones missions incidents consistency executions`. Với Mission SIT đã được cấp quyền, dry-run `node apps/server/scripts/recover-test-missions.cjs <id>`. Sau khi xác minh runtime an toàn và đã đóng phiên sở hữu, mới dùng `--apply --runtime-verified`. Script kiểm tra receipt SIT, Incident, bằng chứng giao hàng và giữ snapshot cùng lịch sử. Hai giao dịch đối soát phía dưới có phạm vi riêng.

## UAV-03

Seed `001_demo.sql` đặt UAV-03 ở `BUSY` để minh họa ca `DRONE_BUSY` trong test plan cũ. DB có cùng thời điểm cập nhật UAV-03 và áp dụng seed, 0 Mission, 0 Drone Event, 0 mẫu telemetry, 0 Incident. Schema hỗ trợ AVAILABLE, RESERVED, BUSY, CHARGING, MAINTENANCE và EMERGENCY. BR-02/SRS yêu cầu chặn phân công khi UAV chưa sẵn sàng. Unified Runtime chặn cả phân công và lệnh đối với UAV-03; Web hiển thị “Chưa hỗ trợ” và khóa nút phân công.

`MAINTENANCE` là trạng thái ngoài khai thác phù hợp trong schema hiện có. `OFFLINE` từng xuất hiện ở prototype, còn PostgreSQL hiện không hỗ trợ giá trị này. Seed bootstrap mới áp dụng cho database mới và giữ nguyên checksum của seed lịch sử. Khi chạy lại migrate trên database cũ, bootstrap mới không tự cập nhật UAV-03. Tính năng runtime cho UAV-03 nằm ngoài Phase 3.

**Giao dịch đã áp dụng** — `BUSY → MAINTENANCE`, giữ pin 85%, trạm, lịch sử và khả năng từ chối phân công. SQL được lưu để đối chiếu. Hai giao dịch khóa các hàng liên quan và chỉ COMMIT khi RETURNING có đúng một hàng; nếu thiếu điều kiện, lỗi hoặc kết quả ngoài dự kiến thì ROLLBACK. `session_user` lưu danh tính kết nối DB và `approval_ref` liên kết tới phê duyệt.

```sql
BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT current_database(), session_user;
SELECT id, status, station_id, battery_pct, updated_at
FROM drones WHERE id = 'uav-03' FOR UPDATE;

WITH changed AS (
  UPDATE drones SET status = 'MAINTENANCE', updated_at = now()
  WHERE current_database() = 'uav_delivery_phase3_test'
    AND btrim(:'approval_ref') <> ''
    AND id = 'uav-03' AND status = 'BUSY'
    AND station_id = 'station-01' AND battery_pct = 85
    AND updated_at = '2026-11-28 04:36:52.678153+00'::timestamptz
    AND NOT EXISTS (SELECT FROM missions WHERE drone_id = 'uav-03')
    AND NOT EXISTS (SELECT FROM incidents WHERE drone_id = 'uav-03')
    AND NOT EXISTS (SELECT FROM telemetry WHERE drone_id = 'uav-03')
    AND NOT EXISTS (SELECT FROM drone_events WHERE drone_id = 'uav-03')
  RETURNING id
)
INSERT INTO drone_events (drone_id, event_type, details)
SELECT id, 'LEGACY_DRONE_STATUS_CORRECTED',
       jsonb_build_object('before', 'BUSY', 'after', 'MAINTENANCE',
                          'reason', 'UNSUPPORTED_RUNTIME_SEED',
                          'dbActor', session_user, 'approvalRef', :'approval_ref')
FROM changed
RETURNING id, drone_id, event_type;

-- Sau khi đối chiếu: COMMIT; hoặc ROLLBACK;
```

## Order legacy ord-45773963

Order `ASSIGNED`, 0,8 kg, point-a, không có người tạo gắn vào bản ghi. Mission duy nhất `mis-f9e5e66c` trên UAV-01 ở `COMPLETED`, version 5; START 04:42:43.937 UTC và FINISH 04:42:43.960 UTC ngày 28/11. Không có Drone Event, Mission Command, Execution/snapshot, telemetry gắn Mission, waypoint, Incident hay Delivery Confirmation theo Mission hoặc Order. Ledger cho thấy Mission có trước migration Auth và Mission Execution. Seed chỉ tạo `ord-001`.

Đây là mẫu của luồng demo cũ. `mission-flow.ps1` thực hiện năm chuyển trạng thái và ghi rõ Order vẫn ASSIGNED. Service legacy cập nhật Mission và Drone, thiếu cập nhật kết quả Order. Không có log để quy kết chắc chắn lần chạy script cụ thể. Migration tạo bảng Execution và Command, còn backfill kết quả giao cần chứng cứ từ thời điểm giao. API Phase 3 chặn đường lệnh legacy (409 `USE_EXECUTION_API`), và Execution Store ghi trạng thái Mission, Order, Drone và xác nhận bàn giao trong transaction. Hồi quy SQL của orchestrator xác nhận bàn giao có bằng chứng mới cho đơn DELIVERED. Không phát hiện đường API hiện tại tái tạo cặp COMPLETED/ASSIGNED.

**Giao dịch đã áp dụng** — giữ Order `ASSIGNED → ASSIGNED` và Mission `COMPLETED → COMPLETED`, ghi một event đánh dấu **chưa xác định kết quả giao**. Báo cáo liệt kê riêng Order legacy này và loại khỏi nhóm đã giao, giao thất bại và đang điều phối. Phân loại chỉ áp dụng cho đúng cặp ID và audit event còn phù hợp trạng thái. Service phân công trên bản ghi thực trả HTTP 409 `ORDER_BUSY` trước khi tạo Mission; Web chỉ đưa Order PENDING vào danh sách phân công. Nếu có bằng chứng mới, đối soát với chủ dữ liệu trước khi lập phương án thay đổi trạng thái riêng.

```sql
BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT current_database(), session_user;
SELECT m.id, m.version, m.status AS mission_status, o.id AS order_id,
       o.status AS order_status
FROM missions m JOIN orders o ON o.id = m.order_id
WHERE m.id = 'mis-f9e5e66c' AND o.id = 'ord-45773963'
FOR UPDATE OF m, o;

INSERT INTO drone_events (drone_id, mission_id, event_type, details)
SELECT m.drone_id, m.id, 'LEGACY_ORDER_OUTCOME_UNVERIFIED',
       jsonb_build_object('orderId', o.id, 'orderStatus', o.status,
                          'missionStatus', m.status, 'missionVersion', m.version,
                          'reason', 'LEGACY_DEMO_NO_HANDOVER_EVIDENCE',
                          'dbActor', session_user, 'approvalRef', :'approval_ref')
FROM missions m JOIN orders o ON o.id = m.order_id
WHERE current_database() = 'uav_delivery_phase3_test'
  AND btrim(:'approval_ref') <> ''
  AND m.id = 'mis-f9e5e66c' AND m.drone_id = 'uav-01'
  AND m.status = 'COMPLETED' AND m.version = 5
  AND m.finished_at = '2026-11-28 04:42:43.960047+00'::timestamptz
  AND o.id = 'ord-45773963' AND o.status = 'ASSIGNED'
  AND NOT EXISTS (SELECT FROM missions x WHERE x.order_id = o.id AND x.id <> m.id)
  AND NOT EXISTS (SELECT FROM mission_executions e WHERE e.mission_id = m.id)
  AND NOT EXISTS (SELECT FROM mission_commands c WHERE c.mission_id = m.id)
  AND NOT EXISTS (SELECT FROM telemetry t WHERE t.mission_id = m.id)
  AND NOT EXISTS (SELECT FROM waypoints w WHERE w.mission_id = m.id)
  AND NOT EXISTS (SELECT FROM incidents i WHERE i.mission_id = m.id)
  AND NOT EXISTS (SELECT FROM delivery_confirmations c WHERE c.mission_id = m.id OR c.order_id = o.id)
  AND NOT EXISTS (SELECT FROM drone_events d WHERE d.mission_id = m.id)
RETURNING id, mission_id, event_type;

-- Sau khi đối chiếu: COMMIT; hoặc ROLLBACK;
```

## Sạc tại trạm

Chưa có luồng sạc hoạt động trong Backend, Web hay scheduler. Schema đã có `CHARGING`, và BR-02/SRS có quy tắc từ chối UAV đang sạc. BR-04 yêu cầu kiểm tra năng lượng cho cả tuyến và dự phòng. Điều kiện 55% khi phân công là ngưỡng bài lab, song song với preflight theo tuyến lúc START. UAV-02 hiện AVAILABLE ở 52,68% và sẽ bị từ chối phân công. Các ghi chú cũ về sạc thủ công không phải API hay quy trình vận hành đã triển khai.

Đề xuất giai đoạn tiếp theo bổ sung phiên sạc mô phỏng tại trạm, giới hạn cho UAV sẵn sàng ở trạm, không giữ Mission. Khởi động và kết thúc phiên có quyền xác thực, log, trạng thái CHARGING, tiến độ theo thời gian và xử lý restart. Kiểm thử khóa phân công trong lúc sạc, kết thúc đúng một lần và kiểm tra lại preflight khi phân công. Với UAV-01, pin thiết bị tiếp tục tham gia kiểm tra an toàn riêng.

## Rà soát và điều kiện nghiệm thu

- Hồi quy nghiệm thu có 8 PASS cho gate runtime, seed/constraint và orchestrator trên DB, cùng kiểm tra Service từ chối Order legacy. Không mở Wokwi hoặc chạy lại SIT. Bằng chứng trước đó gồm 111 Backend/Client PASS, 12 PostgreSQL PASS, Playwright smoke PASS, reload live cả hai UAV, Frontend và firmware build PASS.
- Cấu hình bridge và firmware thử nghiệm khớp host và port. Namespace mặc định của bridge khác header, nên cần biến tiến trình khi chạy ca hardware. Header, file môi trường, bin và ELF được Git bỏ qua và chưa được theo dõi. Kiểm tra literal bí mật hiện tại đủ dài trên các file Git đang theo dõi hoặc chưa ignore không thấy khớp. Cả hai artifact chứa mật khẩu cục bộ, cần giữ trong vùng được cấp quyền.
- `playwright.config.ts` đặt output trong `test-results/playwright`, tách khỏi log tích hợp ở thư mục cha. SHA-256 của JSONL còn lại giữ nguyên sau khi chạy smoke với `--reporter=list` và cùng cấu hình output. Lượt dùng bộ reporter mặc định in smoke PASS nhưng chưa thoát, nên đã dừng và chạy lại với reporter dòng. HTML report, output, auth storage và snapshot MCP đều được ignore. Các JSONL mất do Playwright dọn output cũ gồm `uav-start-after-fix.jsonl`, `uav-start-pwm20.jsonl`, `uav-start-active-telemetry.jsonl`, `uav-sit-concurrent.jsonl`, `uav-sit-disconnect-restart.jsonl`, `uav-sit-hardware-restart.jsonl` và JSONL của lần reload UAV-02 đầu. Báo cáo SIT giữ các mốc đã đọc về ACK/seq/boot, khoảng cách telemetry, xung đột HTTP, reload, mất kết nối và SAFE_STOP. Các kết quả còn truy được đã đối chiếu với PostgreSQL. Không tái tạo các JSONL gốc từ số liệu tóm tắt.
- Lượt nghiệm thu cập nhật `README.md`, `phase3-acceptance.md` và `phase3-system-integration.md`. Seed bootstrap, migrator, regression test và ignore snapshot MCP là thay đổi từ lượt chuẩn bị. Backend, Frontend và firmware giữ nguyên trong lượt nghiệm thu.
- Điều kiện nghiệm thu Phase 3 đã đạt với ngoại lệ đã phê duyệt. UAV-02 hiện dưới ngưỡng phân công. Báo cáo NFR đa nền tảng và tần suất/độ trễ telemetry cần kiểm chứng riêng ở giai đoạn tiếp theo.

## Git checkpoint đề xuất

Nhánh `feature/phase3` có thay đổi chưa stage. Gom theo các nhóm dưới đây và review trước khi stage.

- Backend và database gồm `apps/server/src/server.js`, `device-state.js` cùng cấp, `apps/server/src/repositories/{flight,mission-execution}.repository.js`, `apps/server/src/simulation/`, các script mới trong `apps/server/scripts/` (inspect, preview, recovery, hai smoke runtime), các thay đổi ở script init auth/migrate, regression trong `apps/server/tests/`, migration `003_mission_execution.sql` và seed `002_runtime_demo.sql`.
- Web gồm `apps/client/src/App.tsx`, `apps/client/src/mission/`, `apps/client/tests/mission-client.test.cjs`, `apps/client/e2e/`, `apps/client/playwright.config.ts`, `package.json`, `package-lock.json` và `.gitignore` của client.
- Firmware gồm `sketch.ino`, `platformio.ini`, `wokwi.toml` và `.gitignore` trong `experiments/embedded-wokwi/synchronized-uav/`.
- Tài liệu gồm `README.md`, hai báo cáo Phase 3 trong `docs/07-testing/` và năm tài liệu runtime/mission mới trong `docs/04-database-api/`.

Giữ ngoài checkpoint `apps/client/tsconfig.tsbuildinfo` đã sinh khi build, workspace IDE, log, snapshot trình duyệt, local config, token và artifact firmware. Review riêng `experiments/architecture/phase2-audit.mjs` vì thay đổi công cụ Phase 2 có sẵn ngoài phạm vi nghiệm thu này. Commit message đề xuất `feat(phase3): checkpoint mission runtime and SIT acceptance`.

## Phạm vi tiếp theo

Master Prompt §V xếp hoàn thiện Desktop, Mobile, kiểm thử toàn hệ thống, tài liệu và demo sau SIT bước 7. Kiến trúc §3/§11 và cấu trúc monorepo chọn Electron cho Windows, Capacitor cho Android, cùng React UI và Backend có thẩm quyền. SRS FR-01–FR-10 xác định nghiệp vụ MVP và NFR-01 yêu cầu cùng tài khoản, chức năng và dữ liệu. Thứ tự dưới đây là đề xuất triển khai trong phạm vi đó.

| Ưu tiên | Phạm vi | Tiêu chí nghiệm thu |
|---|---|---|
| 1 | Sạc mô phỏng tại trạm theo BR-02/BR-04, ưu tiên trước demo nhiều Mission. | Sạc có quyền và audit, chỉ khi UAV ở trạm không giữ Mission, khóa phân công khi CHARGING, xử lý restart nhất quán, giữ preflight theo tuyến. |
| 2 | Hoàn thiện luồng MVP dùng chung rồi đóng gói Windows bằng Electron và Android bằng Capacitor. | Cài và mở được trên hai nền tảng, đăng nhập cùng tài khoản; các luồng UAV, Order, Mission, bản đồ, telemetry, Incident và lịch sử dùng cùng API/dữ liệu. Đối chiếu khoảng trống FR-05 như Abort trước khi chốt. |
| 3 | Kiểm thử chéo Web/Windows/Android qua cùng Backend. | Lệnh trùng trả receipt, xung đột revision trả 409, reconnect lấy snapshot mới. Đóng một Client không dừng mô phỏng; đo NFR-06 riêng và đối chiếu khi restart hoặc mất thiết bị. |
| 4 | Tài liệu cài đặt, vận hành và demo xuyên nền tảng. | Một lượt demo lặp lại được qua tạo, phân công, điều khiển và bàn giao, kèm ca lỗi và khôi phục. Log minh chứng loại trừ bí mật. |

SRS đặt mục tiêu ba UAV ảo, trong khi Phase 3 hỗ trợ runtime cho hai UAV. Đây là chênh lệch cần nhóm xác nhận khi chốt phạm vi MVP đa nền tảng. Sạc được ưu tiên theo phê duyệt hiện tại; A* và thu phí thật không thuộc kế hoạch bàn giao này.
