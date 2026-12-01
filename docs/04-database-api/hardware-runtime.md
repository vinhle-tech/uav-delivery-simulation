# Giai đoạn 3 – Ngày 3 – Phần 5B: Hardware Mission Runtime

**Chỉ dùng cho mô phỏng Wokwi, không dùng cho UAV thật.** Giữ nguyên firmware v2 và diagram đang chạy tốt.

## Cài đặt
1. Kết thúc chuyến bay đang chạy; dừng Backend, Frontend, Wokwi và mọi MQTT watcher/bridge cũ có khả năng điều khiển UAV-01. Sao lưu hai file nếu đã chỉnh riêng: `apps/server/src/server.js`, `apps/server/src/simulation/mission-orchestrator.js`.
2. Copy `apps/`, `docs/` vào repo. Hai file trên được cập nhật; các module còn lại là mới. Không copy `.env`, không đổi SQL migration, không cài npm mới.
3. Trong `apps/server`: `node --test tests/hardware-device.test.cjs tests/hardware-orchestrator.test.cjs tests/unified-runtime.test.cjs tests/mission-orchestrator.test.cjs tests/mission-config.test.cjs tests/software-runtime.test.cjs` (41 tests). `node --test tests/mission-orchestrator-db.test.cjs tests/mission-config-db.test.cjs tests/mission-execution-db.test.cjs` (8 tests, DB thật).
4. Đảm bảo database `uav_delivery_phase3_test`, UAV-01 AVAILABLE, pin DB >=90, không có Mission đang hoạt động. Không sửa status thủ công. Nếu pin thấp, mô phỏng sạc khi không có Mission đang hoạt động (xem hướng dẫn chat).
5. `MQTT_ENABLED=true` trong `apps/server/.env`, giữ JWT/PG config; broker config cũ ở `experiments/mqtt-spike/.env`. Mở Wokwi v2 và để ở IDLE, cargo LOCKED, ADC >=90%. Không chạy bridge demo. `npm start` trong `apps/server`; chờ `[MISSION MQTT] CONNECTED + SUBSCRIBED` và `[MISSION RUNTIME] UAV-01/02 READY`.
6. Terminal khác cùng thư mục: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-hardware-runtime.ps1`. Nhập mật khẩu OPERATOR đã lưu; script tạo Order/Mission thật trong DB test, giữ lại kết quả. Không chạy lại nếu script dừng giữa chừng. Lưu Mission ID. Không mở Frontend cũ vì đường điều khiển demo đã bị khóa.

## API
- GET `/api/missions/:id/execution`, POST `/api/missions/:id/execution/commands` (JWT ADMIN/OPERATOR).
- POST body `commandId`, `command`, `expectedRevision`, và `success` chỉ với CONFIRM_HANDOVER. LOCK/UNLOCK chỉ dành cho UAV-01 tại điểm giao; lưu receipt trong `mission_commands`.
- GET `/api/devices/uav-01`: trạng thái device + hardwareFault, missionId, confirmedMode, openedForHandover.
- Trong môi trường SIT, đặt `MISSION_MQTT_NAMESPACE=uav-codex-lab` cho tiến trình Backend trước khi chạy. Broker và tài khoản vẫn lấy từ cấu hình MQTT hiện có. Kiểm tra tài khoản bridge có quyền subscribe telemetry/ack và publish command/heartbeat trong namespace đã chọn.
- `lastTelemetryRejection` ghi lý do và thời điểm gần nhất ở lớp Device State. `hardwareFaultDetail` bổ sung nguyên nhân cụ thể của lỗi chốt ở Hardware Runtime và xuất hiện trong phản hồi lệnh khi xác định được.
- Các đường chuyển trạng thái cũ và POST trực tiếp device bị chặn (409). UAV-03 không được phân công. MQTT_ENABLED=false chỉ bật phần mềm UAV-02.

## Thiết kế/giới hạn
- Hai orchestrator/scheduler riêng, một MQTT client; giữ `flight-sync.js`, `mqtt-bridge.js` cũ để tham khảo nhưng không gọi chúng từ server mới.
- START kiểm tra pin bằng min(DB,ADC), IMU, boot, IDLE, khóa, PWM. Mỗi thay đổi mode/cargo chờ ACK đúng command ID và telemetry có seq mới, rồi mới commit. Với lỗi, cắt heartbeat và gửi SAFE_STOP khi kết nối cho phép; firmware watchdog là fallback, không thể đảm bảo nhận lệnh khi offline.
- Handover tạm giữ đồng hồ engine ở WAITING_FOR_HANDOVER tối đa 180 giây thực để thao tác servo. Quá hạn -> INTERRUPTED. Không tự reset/restart chuyến bay lỗi; UAV giữ EMERGENCY. Nếu hardwareFault xuất hiện, lưu Mission ID và log, không reset DB thủ công. Nếu recovery đánh dấu mission lỗi, phải xử lý nghiệp vụ trước khi thử tiếp.
- MQTT/DB không có distributed transaction. Nếu publish/ACK thành công nhưng commit lỗi, dừng lease và không tin engine; lần xử lý sau interrupt execution đã lưu. Nếu lỗi ngay START trước bản ghi execution đầu tiên, Mission có thể vẫn READY/RESERVED, cần đối chiếu log/device thủ công; không tự retry. Receipt chống replay ở cấp DB khi đã commit; không đảm bảo exactly-once MQTT sau crash.
- Chỉ một backend process sở hữu mô phỏng, chưa hỗ trợ multi-instance. Kiểm thử PostgreSQL, MQTT thực tế, PowerShell, hai UAV đồng thời và restart thực hiện trên máy người dùng. Chưa ghi bảng telemetry lịch sử; chưa cập nhật frontend (Bước 6). Không đưa thông tin xác thực vào Git.
