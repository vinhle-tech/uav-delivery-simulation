# UAV Delivery Simulation System

## 1. Giới thiệu

Hệ thống điều phối, giám sát và mô phỏng UAV giao hàng
chặng cuối trên Web, Mobile và Desktop.

## 2. Mục tiêu

- Mô phỏng đội UAV giao hàng.
- Xây dựng bộ điều khiển UAV ảo.
- Quản lý đơn hàng và nhiệm vụ bay.
- Giám sát telemetry theo thời gian thực.
- Đồng bộ dữ liệu giữa ba nền tảng.

## 3. Công nghệ dự kiến

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express
- Realtime: Socket.IO
- Database: PostgreSQL
- Simulation: CesiumJS
- Mobile: Capacitor
- Desktop: Electron

## 4. Thành viên

- TV1: Frontend & UI/UX
- TV2: Backend & Database
- TV3: Simulation & Flight Controller

## 5. Trạng thái

Phase 3 đã hoàn tất SIT. Các bước 7.1–7.6 và 7.8 PASS. Bước 7.7 **PASS WITH ACCEPTED EXCEPTION** vì một Order demo lịch sử đã được đối soát, kết quả giao hàng chưa xác định.

Kế hoạch tiếp theo là hoàn thiện ứng dụng Windows Desktop và Android, kiểm thử chung Web/Windows/Android, cập nhật tài liệu và chuẩn bị demo. Sạc mô phỏng tại trạm là hạng mục ưu tiên còn thiếu.

## 6. Khởi động Phase 3

Các lệnh dưới đây chạy từ gốc repository với database thử nghiệm `uav_delivery_phase3_test` đã được cấu hình.

```powershell
$env:MQTT_ENABLED = 'true'
$env:MISSION_MQTT_NAMESPACE = 'uav-codex-lab'
npm.cmd --prefix apps/server start
```

Trong terminal khác, chạy `npm.cmd --prefix apps/client run dev` rồi mở `http://127.0.0.1:5173`. Để thử riêng Software Runtime của UAV-02, đặt `MQTT_ENABLED=false` trước khi chạy Backend. Với UAV-01, dùng `wokwi.toml` trong `experiments/embedded-wokwi/synchronized-uav/` để mở đúng một phiên Wokwi, rồi đợi thiết bị ONLINE ở IDLE trước khi START.

Xem [bàn giao Phase 3](docs/07-testing/phase3-acceptance.md) và [báo cáo SIT](docs/07-testing/phase3-system-integration.md) để biết cách build firmware, phục hồi Mission và đối chiếu dữ liệu.
