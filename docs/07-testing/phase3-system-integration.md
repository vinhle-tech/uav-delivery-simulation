# Kiểm thử tích hợp hệ thống Phase 3

Ngày kiểm thử 2026-12-01, nhánh `feature/phase3`, database `uav_delivery_phase3_test`.

Xem [bàn giao Phase 3 và kết quả đối soát dữ liệu đã phê duyệt](phase3-acceptance.md).

## Môi trường và công cụ

- Backend và frontend chạy cục bộ trên cổng 3000 và 5173. MQTT bridge dùng tài khoản hiện có với biến theo tiến trình `MISSION_MQTT_NAMESPACE=uav-codex-lab`. Bốn quyền MQTT của bridge đã được kiểm tra trực tiếp bằng MQTT 5 qua TLS.
- Phiên ESP32 dùng artifact đã build tại `experiments/embedded-wokwi/synchronized-uav/`. Dùng Wokwi MCP để chạy và dừng đúng phiên kiểm thử, sau đó đóng tiến trình MCP sở hữu kết nối. Dùng Playwright MCP với Chromium riêng để đăng nhập và nhấn START trong Web App.
- Chạy `node apps/server/scripts/inspect-db.cjs connection drones missions incidents consistency executions` từ gốc repository để đọc trạng thái. Chạy `npm.cmd --prefix apps/client run build` để build frontend.
- Chạy `npm.cmd --prefix apps/client run test:e2e` cho smoke mặc định. Hai bài reload cần `UAV_E2E_EMAIL`, `UAV_E2E_PASSWORD` và ID Mission thử nghiệm tương ứng trong `UAV_E2E_SOFTWARE_MISSION_ID` hoặc `UAV_E2E_HARDWARE_MISSION_ID`. Chúng sử dụng máy chủ đã chạy và không tự khởi động Wokwi. Test tắt trace cho ca đăng nhập để tránh lưu access/refresh token. Phiên đăng nhập của frontend ở bộ nhớ, nên bài reload đăng nhập lại trước khi kiểm tra Mission.

## Kết quả live

| Bước | Trạng thái | Bằng chứng |
|---|---|---|
| 7.1 Môi trường | PASS | Hai dịch vụ loopback chạy, đăng nhập API và Web thành công, bridge nhận telemetry v2 từ ESP32, pin 100%, IMU sẵn sàng, khóa hàng đóng và PWM bằng 0. Frontend build thành công. |
| 7.2 Hai UAV đồng thời | PASS | Sau khi sửa, `mis-8f8c1d06` và `mis-dbf90684` cùng EN_ROUTE, PAUSE và RESUME riêng biệt, đều COMPLETED. Hai Order DELIVERED với một xác nhận mỗi Order và hai UAV AVAILABLE. |
| 7.3 Xung đột lệnh | PASS | Phân công trùng UAV/Order, START trùng, RESUME ở EN_ROUTE, PAUSE ở PAUSED, bàn giao lại với ID mới và điều khiển sau COMPLETED đều 409. Replay đúng ID bàn giao trả receipt đã lưu. |
| 7.4 Mất kết nối | PASS | Đóng đúng phiên Wokwi của `mis-2f5287ff` khi EN_ROUTE. Broker vẫn online, thiết bị STALE, Hardware Runtime ngắt execution, UAV-01 EMERGENCY và có một Incident. UAV-02 vẫn EN_ROUTE và nhận RETURN_HOME HTTP 200. |
| 7.5 Browser Reload | PASS | Playwright MCP kiểm tra cả hai UAV khi EN_ROUTE và PAUSED. Sau đăng nhập lại, cùng Mission/Execution và revision (`3 → 3`, `4 → 4`). PAUSED giữ vị trí và không tự RESUME. |
| 7.6 Backend Restart | PASS | UAV-01 `mis-51ae8d11` và UAV-02 `mis-74836299` về INTERRUPTED với `BACKEND_RESTART`. Frontend đồng bộ. Với UAV-01, vẫn chỉ có một Execution; ESP32 xác nhận SAFE_STOP. |
| 7.7 Database Consistency | PASS WITH ACCEPTED EXCEPTION | UAV-03 đã về MAINTENANCE; không có Mission dang dở, Execution ACTIVE hoặc Incident OPEN. Kiểm tra thô còn đúng một cảnh báo cho Order legacy đã đối soát. |
| 7.8 Báo cáo | PASS | Kết quả SIT, ngoại lệ và bằng chứng đối soát được lưu trong tài liệu. |

## Điều tra START

Mission UAV-01 `mis-839a29ee` đạt preflight từ telemetry hợp lệ. Backend nhận ba mẫu có khoảng cách **2325–2461 ms**, cùng một boot, mode IDLE. Serial ghi nhận một dòng publish phản hồi lệnh và không có lỗi TLS trong khoảng thu log. Kết quả thực tế là HTTP 409 với `DEVICE_OFFLINE_REBOOT_OR_LOW_BATTERY`, snapshot còn `PRE_FLIGHT_CHECK`, drone `EMERGENCY` và Incident `9328ee0e-eb3f-4eca-bc34-85cb15f09c97`. Mã lỗi cũ gộp nhiều điều kiện nên chưa kết luận được nguyên nhân gốc, kể cả giả thuyết telemetry STALE.

Trong lượt chẩn đoán riêng khi ESP32 ở IDLE, backend nhận seq 1–10, cùng boot, khoảng cách **2142–2969 ms** theo `receivedAt`. Không có telemetry bị Device State từ chối. Sau khi dừng mô phỏng và đóng tiến trình Wokwi riêng, thiết bị chuyển STALE tại tuổi mẫu **8121 ms** trong khi broker vẫn online. Phép thử này kiểm tra phân biệt broker và thiết bị khi không có Mission sở hữu runtime.

Đã bổ sung chi tiết nguyên nhân trên Device State và Hardware Runtime. Regression ACK có nhưng telemetry trở nên STALE xác nhận runtime ghi `TELEMETRY_STALE` và ngừng gia hạn lease. Các timeout và điều kiện an toàn giữ nguyên. Lần thử START tiếp theo cần dùng Mission mới, đối chiếu `hardwareFaultDetail`, `lastTelemetryRejection`, thời điểm nhận, seq, boot và log Serial sau ACK.

Kiểm thử cục bộ sau chỉnh sửa: 81 bài backend/client PASS, 10 bài PostgreSQL PASS. Playwright smoke PASS và hai bài reload live SKIPPED vì chưa có fixture. Frontend build PASS. Firmware và artifact đã dùng giữ nguyên.

## Dữ liệu và phục hồi có kiểm soát

- `uav-03` được seed `BUSY` và không có Mission. Unified Runtime chỉ phân công UAV-01 và UAV-02. Dữ liệu này có trước lượt thử.
- `mis-f9e5e66c` đã `COMPLETED` nhưng `ord-45773963` còn `ASSIGNED`. Bản ghi không có Execution, receipt hoặc xác nhận giao hàng. Đường chuyển trạng thái legacy có thể tạo tổ hợp này vì chỉ cập nhật Mission và Drone khi hoàn tất. Không có bằng chứng để chuyển đơn thành `DELIVERED`. API hiện tại đã khóa đường điều khiển legacy.
- Hai lần thử `mis-839a29ee` và `mis-1d766942` được Manual Recovery sau khi người dùng cấp quyền. Trước khi ghi, xác nhận ba mẫu từ boot ESP32 mới ở IDLE, GPIO PWM bằng 0, khóa đóng, IMU sẵn sàng, pin ADC 78%, không có owner. Phiên ESP32 đã đóng và không có Execution ACTIVE.
- Cả hai Mission/Execution chuyển `INTERRUPTED` sang `FAILED`, hai Order sang `DELIVERY_FAILED`, đúng hai Incident sang `RESOLVED`. UAV-01/UAV-02 về `AVAILABLE`, giữ pin DB 100,00% và 79,30%. `MANUAL_TEST_RECOVERY` trong Drone Events lưu trạng thái trước và sau. Snapshot, fault và receipt vẫn gắn với Mission cũ.
- `node apps/server/scripts/recover-test-missions.cjs <mission-id>` mặc định đọc dry-run. Chỉ dùng `--apply --runtime-verified` sau khi đã có quyền riêng cho Mission thử nghiệm, xác minh runtime ở trạng thái an toàn và đóng phiên sở hữu. Script dùng transaction, xác minh SIT Command history và dừng nếu phát hiện Execution ACTIVE, giữ chỗ khác, Incident không khớp hoặc bằng chứng giao hàng mâu thuẫn.

## Timeline UAV-01 với firmware PWM mặc định

Mission `mis-00a69fc7`, boot `5b54372c-6c99dd94`. Bật `MISSION_START_DIAGNOSTICS=1` cho tiến trình backend để ghi timestamp theo đồng hồ máy, ID tương quan, trạng thái và dữ liệu an toàn của thiết bị.

| Mốc từ HTTP START | Sự kiện |
|---:|---|
| −52 ms | Playwright bắt đầu click START. |
| 0 ms | Backend nhận START, request ID `e90fda9a-4fb7-49d0-9a65-314d449045b8`. |
| +14–21 ms | Kiểm tra preflight, nhận owner với seq 4, pin ADC 100%, IMU sẵn sàng, khóa đóng. |
| +23 ms | MQTT client gửi command `fa0203a5-202d-4c65-9f5b-cf73bed3dcd7`. |
| +699 ms | Backend nhận và chấp nhận ACK schema v2, cùng command ID, boot và mode EN_ROUTE. Seq tại ACK là 4. Serial ghi nhận PWM 145 và publish ACK thành công. |
| +2070 ms | Backend chấp nhận seq 5, EN_ROUTE, PWM 145. |
| +2136 ms | HTTP 200. Scheduler tiếp tục từ TAKEOFF. |
| +5562 ms | Runtime gửi lệnh PAUSE `bf2876c9-9463-4598-9f89-5bcdb15a3ff2`. |
| +7173 ms | Backend chấp nhận ACK PAUSED với seq 5. |
| +10135 ms | Seq vẫn là 5, telemetry đã 8065 ms. Broker online, cùng boot, pin 100%, IMU sẵn sàng và không có mẫu bị từ chối. Confirm ghi `TELEMETRY_STALE`, API PAUSE trả 409, Execution tạo Incident và chuyển INTERRUPTED. |

Trong 9,70 giây thực sau START, đồng hồ Wokwi chỉ tiến từ 14,032 đến 14,432 giây mô phỏng. Các mẫu trước khi bật PWM cách nhau khoảng 2,70–3,42 giây thực. Tín hiệu này xác nhận chậm đồng hồ mô phỏng trong ca lỗi. Việc giảm tần số PWM của LED mô phỏng từ mặc định 1000 Hz xuống 100 Hz là thay đổi cần xác minh lại live. Duty cycle, servo và các timeout giữ nguyên.

Đã tái hiện độc lập lỗi lấy mốc ACK ở lần poll: nếu ACK và telemetry mới đến trong cùng khoảng chờ, phiên bản trước lấy seq mới làm mốc rồi đòi thêm một mẫu. Regression trước sửa trả `DEVICE_CONFIRM_TIMEOUT`. Bản sửa lưu seq tại thời điểm Device State nhận ACK, dùng mẫu mới hơn cùng boot và đúng mode. Ca đối chứng với telemetry đến trước ACK vẫn bị từ chối khi không có mẫu mới.

## Thử nghiệm PWM 100 Hz

Lượt `mis-aeb4b5c2` với boot `8f08e558-a618236f` vẫn trả HTTP 409 khi START. Backend chấp nhận ACK EN_ROUTE của command `4139aa0a-83ba-494c-bd7c-57f1e399d617` tại seq 4. Khi confirm dừng, seq 4 đã **8101 ms**, broker vẫn online, cùng boot, pin 100%, IMU sẵn sàng, khóa đóng và không có telemetry bị reject. Seq 5 EN_ROUTE/PWM 145 đến sau seq 4 **10108 ms**. HTTP 409 và Incident xác nhận `TELEMETRY_STALE`. Sau SAFE_STOP, seq 6–8 ghi PWM 0. Lượt thử đã được recovery theo phạm vi được cấp, sau khi kiểm tra dữ liệu SAFE_STOP cuối cùng và PID Wokwi đã thoát.

Timeline còn phát hiện nhiều SAFE_STOP ID được gửi giữa ACK dừng và mẫu telemetry mới. Regression trước khi sửa nhận hai lệnh dừng khi chỉ mong đợi một. Runtime nay chờ telemetry mới hơn seq tại ACK. Nếu mẫu mới vẫn báo mode khác SAFE_STOP, runtime có thể gửi lại. Lease vẫn bị cắt suốt thời gian fault.

Bản PWM LED 20 Hz cho lượt `mis-c42a4d9c` xác nhận START 200. Seq 4–5 cách nhau 7048 ms và PAUSE vẫn thất bại vì seq 5 đã 8073 ms dù có ACK. Lượt đã được recovery sau khi xác minh boot mới an toàn.

Firmware hiện gửi một mẫu ngay sau khi publish ACK thành công, ngoài chu kỳ định kỳ. Khi PWM hoạt động, chu kỳ theo đồng hồ mô phỏng là 200 ms thay cho 1000 ms; ở trạng thái nghỉ vẫn giữ 1000 ms. Khoảng cách >8 giây thực với chu kỳ mô phỏng 1 giây là lý do tăng tần suất mẫu. Giá trị duty, các timeout và kiểm tra ACK/telemetry cùng boot giữ nguyên.

## Mission UAV-01 hoàn tất sau bản sửa

Mission `mis-8d70770f`, Order `ord-07b50702`, boot `e5577f66-b7c16ff3`.

- START bằng Playwright trả HTTP 200 sau 881 ms tính từ lúc Backend nhận yêu cầu. ACK command `3f528573-6f9e-40ad-9cf0-6b8813ad66e1` được chấp nhận tại seq 4. Backend nhận seq 5 và mode EN_ROUTE 210 ms sau ACK. Khi PAUSE, mẫu đầu tiên với PWM 110 đến 274 ms sau ACK.
- PostgreSQL ghi tuần tự PRE_FLIGHT_CHECK, TAKEOFF, EN_ROUTE, PAUSED, RESUME, LANDING, WAITING_FOR_HANDOVER, UNLOCK, LOCK, RETURNING, COMPLETED. Revision cuối 11. Có một xác nhận giao thành công, không có Incident của Mission này. UAV về AVAILABLE. Device State xác nhận IDLE, PWM 0, khoang LOCKED và owner rỗng trước khi đóng Wokwi.
- Backend lấy được seq 1–25 từ cùng boot, khoảng cách tối đa 6066 ms. Cả firmware và frontend build PASS. Bộ backend/client 84 PASS, PostgreSQL 10 PASS.

Trong ca đồng thời, backend nhận seq 1–24 từ một boot, khoảng cách tối đa 6559 ms. Hai Mission hoàn tất và đều có một delivery confirmation, không phát sinh Incident.

## Bằng chứng khi tiếp tục SIT

- Xung đột lệnh có đủ bảy HTTP 409. Mã đã quan sát gồm `DRONE_BUSY`, `ORDER_BUSY`, `ALREADY_STARTED` và `EXECUTION_TERMINAL`. Replay đúng ID bàn giao trả receipt cũ. Order PENDING dùng để thử xung đột không giữ chỗ UAV.
- Mất kết nối `mis-2f5287ff`: START HTTP 200. Đóng Wokwi lúc EN_ROUTE, seq 5, revision 3. Khoảng 3,76 s sau khi PID Wokwi thoát, Backend ghi STALE với broker vẫn online và `TELEMETRY_STALE`; Mission/Execution INTERRUPTED ở revision 4, UAV EMERGENCY, một Incident. Tuổi mẫu tính từ telemetry cuối, theo ngưỡng 8.000 ms. Ca này xác nhận Failsafe phía Backend vì ESP32 đã dừng mô phỏng. UAV-02 `mis-74836299` vẫn EN_ROUTE tại giây mô phỏng 41 và nhận RETURN_HOME HTTP 200, sau đó gián đoạn đúng chính sách khi restart Backend.
- Reload UAV-02 `mis-409d4bc2`: EN_ROUTE giữ revision 3, pin 55,91% → 54,98%. PAUSED giữ revision 4 và Execution ACTIVE, vị trí không đổi (21,02881409; 105,85541449; cao 45 m), pin 54,98% → 54,28% và đồng hồ mô phỏng 33 → 47 s. Kết quả kiểm tra qua Playwright MCP. Sau đó bộ chạy thử bị lỗi ghi log khi Playwright Test dọn thư mục kết quả chung. Mission đã được chuyển qua quy trình restart và Manual Recovery, với một Incident RESOLVED. Lượt chuẩn bị fixture tiếp theo nhận đúng HTTP 422 `INSUFFICIENT_BATTERY` vì pin DB 52,68% dưới 55%.
- Restart UAV-01 `mis-51ae8d11`: START từ giao diện, restart Backend khi EN_ROUTE và giữ Wokwi đang chạy. Cho cùng Mission, revision 3 → 4, đúng một Execution, Mission/Execution INTERRUPTED, UAV EMERGENCY, một Incident `BACKEND_RESTART`, và UI hiển thị INTERRUPTED. Boot `645c7af2-c41d5962` giữ nguyên. Sau một lệnh SAFE_STOP, Backend nhận ACK ở seq 6 và telemetry SAFE_STOP ở seq 7 sau 220 ms, PWM [0,0,0,0], LOCKED, IMU sẵn sàng, owner rỗng. PID Wokwi 220 đã thoát. Khoảng cách telemetry lớn nhất trong ca cố ý restart là 8872 ms, tách khỏi các ca chạy liên tục.
- Đối chiếu PostgreSQL READ ONLY sau recovery cho thấy `mis-2f5287ff`, `mis-74836299`, `mis-51ae8d11` và `mis-409d4bc2` đều có Mission/Execution FAILED, Order DELIVERY_FAILED, một Incident RESOLVED, một sự kiện MANUAL_TEST_RECOVERY và 0 xác nhận giao. Final UAV-01 AVAILABLE 61,25%, UAV-02 AVAILABLE 52,68%. Hai bất thường cũ là UAV-03 được seed BUSY với 0 Mission, và Order `ord-45773963` ASSIGNED với Mission legacy `mis-f9e5e66c` COMPLETED nhưng thiếu Execution và bằng chứng giao. Nếu xử lý riêng, đối chiếu trạng thái thực của UAV-03 trước khi đổi seed hoặc trạng thái, và đối soát Order trước khi quyết định mở lại hoặc kết thúc theo nghiệp vụ.

## Hồi quy cuối

- Backend/Client 111 PASS. PostgreSQL test 12 PASS với transaction rollback. Bao gồm race ACK/telemetry, telemetry đến trước ACK, telemetry STALE, Failsafe/heartbeat, giữ SAFE_STOP tới khi có mẫu mới và software runtime.
- Playwright Test smoke PASS. Hai spec reload tái sử dụng SKIPPED trong lượt chạy mặc định (cần fixture active và tài khoản riêng). Kiểm tra reload live bắt buộc đã PASS cho cả hai UAV qua MCP. Output Playwright Test nằm ở `apps/client/test-results/playwright`. Lượt chạy trước khi đổi output đã xóa JSONL cũ trong thư mục cha; các kết quả đã quan sát được giữ trong báo cáo này và đối chiếu lại với PostgreSQL.
- Frontend build PASS. PlatformIO build PASS, RAM 14,4%, Flash 74,0%. Git bỏ qua header MQTT và cả hai artifact firmware. `git diff --check` không báo lỗi whitespace; Git có thông báo chuẩn hóa LF/CRLF trên Windows. Playwright báo xung đột giữa biến NO_COLOR và FORCE_COLOR, không ảnh hưởng kết quả.
- Khi kết thúc, cổng 3000/5173 không còn lắng nghe; PostgreSQL vẫn lắng nghe ở 5432. Wokwi MCP của phiên chính trả `running=false`, `connected=false`; các phiên Wokwi riêng của SIT đều đã đóng.

## Đối soát cuối SIT 7.7

Mã phê duyệt `PHASE3-LEGACY-RECONCILIATION-20261201`. Dry-run chỉ đọc xác nhận một hàng đủ điều kiện cho mỗi giao dịch. Khi ghi, hai giao dịch SERIALIZABLE khóa UAV-03 hoặc cặp Order/Mission tương ứng. UAV-03 chuyển BUSY → MAINTENANCE, giữ 85% và trạm `station-01`, với audit #252. Order `ord-45773963` giữ ASSIGNED, Mission `mis-f9e5e66c` giữ COMPLETED/version 5 và chỉ có audit #253 bổ sung. Chạy lại hai câu ghi trong giao dịch rollback trả 0 hàng, giữ đúng một event cho mỗi ca.

`inspect-db.cjs` nguyên trạng báo đúng một `ORDER_WITHOUT_UNFINISHED_MISSION` cho Order legacy. Theo phạm vi nghiệm thu, đây là **ngoại lệ đã được chấp nhận**, kết quả giao hàng chưa xác định. Báo cáo không đưa Order này vào nhóm đã giao, giao thất bại hoặc đang điều phối. Bản ghi UAV-01/UAV-02 giống trước giao dịch; DB còn 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN và không có sai lệch mới. Tám bài hồi quy mục tiêu PASS; Service phân công trả 409 `ORDER_BUSY` với Order legacy. Không chạy lại SIT live hoặc Wokwi.

## Khởi động lại môi trường

Chạy từ gốc repository. Terminal Backend dùng namespace trùng với header MQTT cục bộ của firmware thử nghiệm.

```powershell
$env:MQTT_ENABLED = 'true'
$env:MISSION_MQTT_NAMESPACE = 'uav-codex-lab'
npm.cmd --prefix apps/server start
```

Trong terminal riêng, chạy `npm.cmd --prefix apps/client run dev`, rồi mở `http://127.0.0.1:5173`. Khi cần Hardware Runtime, build bằng `pio run -d experiments/embedded-wokwi/synchronized-uav`, mở đúng một phiên Wokwi của dự án đó và đợi telemetry v2 ONLINE ở IDLE trước khi START. Kiểm tra UAV-02 có pin đủ tối thiểu 55% trước khi tạo Mission mới.
