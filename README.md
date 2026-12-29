# UAV Delivery Simulation System

## Demo Cloud và bàn giao RC3

- Mở [Web chính thức](https://uav-delivery-system.vercel.app/) hoặc chạy EXE trong thư mục Windows portable của RC3. Giữ cả thư mục khi chuyển sang máy khác.
- Cài APK Cloud trên Android qua ứng dụng Files hoặc dùng `adb install -r <apk>`. Kết nối bằng Wi-Fi hoặc dữ liệu di động. Cả ba ứng dụng dùng Backend Cloud HTTPS, nên máy demo không cần Backend, PostgreSQL hoặc ADB reverse cục bộ.
- UAV-01 dùng ESP32 mô phỏng trong Wokwi Web. Dùng `diagram.json` trong ESP32 Demo Kit và ELF Cloud do người quản trị cấp riêng. Chỉ mở một phiên UAV-01. UAV-02 và UAV-03 dùng Software Runtime trên Backend Cloud.
- Thành viên phát triển cục bộ xem [hướng dẫn RC3](docs/02-architecture/rc3-handoff.md). Tra [runbook Cloud](docs/02-architecture/production-runbook.md) về troubleshoot, backup, restore và Railway Free Trial.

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

Station Charging đã nghiệm thu trên database Phase 3 sau migration 004. UAV-02 sạc bằng Backend Scheduler, UAV-01 dùng ADC ESP32 khi tăng biến trở Wokwi. Trên database cô lập, ba UAV đã hoàn tất giao hàng trong cùng một lượt Hybrid, mỗi Order có một xác nhận. Sau tối ưu telemetry của UAV-01, khoảng cách nhận lớn nhất là 3.191 ms trong lượt này, dưới ngưỡng 8.000 ms.

## 6. Khởi động Phase 3

Các lệnh dưới đây chạy từ gốc repository với database thử nghiệm `uav_delivery_phase3_test` đã được cấu hình.

```powershell
$env:MQTT_ENABLED = 'true'
$env:MISSION_MQTT_NAMESPACE = 'uav-codex-lab'
npm.cmd --prefix apps/server start
```

Trong terminal khác, chạy `npm.cmd --prefix apps/client run dev` rồi mở `http://127.0.0.1:5173`. Để thử riêng Software Runtime của UAV-02, đặt `MQTT_ENABLED=false` trước khi chạy Backend. Với UAV-01, dùng `wokwi.toml` trong `experiments/embedded-wokwi/synchronized-uav/` để mở đúng một phiên Wokwi, rồi đợi thiết bị ONLINE ở IDLE trước khi START.

Xem [bàn giao Phase 3](docs/07-testing/phase3-acceptance.md) và [báo cáo SIT](docs/07-testing/phase3-system-integration.md) để biết cách build firmware, phục hồi Mission và đối chiếu dữ liệu.

Xem [sạc tại trạm](docs/04-database-api/station-charging.md) để biết điều kiện về trạm, quyền ADMIN thu hồi UAV-01/UAV-02, cấu hình tốc độ sạc UAV-02 và cách điều chỉnh biến trở UAV-01.

Hybrid Simulation dùng một ESP32 Wokwi cho UAV-01 và một scheduler Software Runtime chung cho UAV-02/UAV-03. Trên database Phase 3, ADMIN đã kích hoạt UAV-03 tại station-01. UAV-03 ở AVAILABLE với pin 85%, đủ điều kiện phân công và sạc theo các kiểm tra hiện hành. [Kết quả kiểm thử và commissioning UAV-03](docs/03-simulation/hybrid-uav03-plan.md).

Shared Client hỗ trợ chọn một trong năm điểm giao từ Station-01. Database Phase 3 đã có đủ năm điểm, và role runtime `uav_app` đã được bổ sung quyền đọc tên điểm. Firmware và MQTT giữ nguyên. [Biên bản triển khai và kiểm thử danh mục](docs/07-testing/multiple-delivery-points-test-results.md)

## 7. Windows Desktop

Electron dùng chung giao diện React và kết nối tới Backend Phase 3 đang chạy. Sau khi khởi động Backend, chạy `npm.cmd --prefix apps/desktop run dev` để phát triển hoặc `npm.cmd --prefix apps/desktop run package:win` để tạo bản Windows x64. [Hướng dẫn cài đặt, cấu hình và kiểm thử Desktop](docs/02-architecture/windows-desktop.md).

## 8. Android Mobile

Capacitor dùng chung React Client với Web và Desktop. APK debug đã build và chạy trên Xiaomi Android 14 qua ADB reverse. Trên database cô lập, hai UAV Software Runtime đã giao hàng và quay về, với một xác nhận cho mỗi Mission. Chạy `npm.cmd --prefix apps/mobile run apk:debug` để tạo APK khi có Android SDK Platform 37. [Hướng dẫn Android, Backend URL, ADB và kết quả kiểm thử](docs/02-architecture/android-mobile.md).

## 9. Kiểm thử tích hợp đa nền tảng

Web, Desktop và Android thật đã cùng chạy các ca Software MP-01 đến MP-12. Ba client hội tụ về cùng Mission, phiên sạc và trạng thái sau Backend restart. Xác thực fixture MP-13 đã đạt, và một lượt trước đã xác minh Hardware readiness và dock theo boot. Lượt mới nhất dừng khi WebSocket của Wokwi Simulation API đóng với mã 1006 trong bước khởi động. Bài thử Mission Hardware đa nền tảng chưa hoàn thành. MP-13 ghi FAIL và tạm hoãn kiểm thử lại, ma trận giữ 14/15 PASS. [Ma trận MP-01–MP-15 và bằng chứng](docs/07-testing/multi-platform-system-integration.md).
