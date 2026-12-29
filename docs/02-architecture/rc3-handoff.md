# Hướng dẫn bàn giao RC3

## Demo Cloud

| Thành phần | Cách sử dụng |
| --- | --- |
| Web | Mở [uav-delivery-system.vercel.app](https://uav-delivery-system.vercel.app/) và đăng nhập bằng tài khoản được quản trị viên cấp riêng. |
| Windows | Mở `UAV Delivery System.exe` trong thư mục portable `Desktop/UAV Delivery System-win32-x64/`. EXE chưa ký số. Giữ đầy đủ các file bên cạnh EXE. |
| Android | Dùng `Android/UAV-Delivery-System-Cloud-Remember-debug.apk`. Có thể cài đè bản cùng application ID và cùng chứng chỉ debug qua `adb install -r`, hoặc cài trực tiếp từ file APK. Chạy qua Wi-Fi/4G. |
| Wokwi | Dùng `ESP32-Demo-Kit/diagram.json` và ELF Cloud do quản trị viên cấp riêng. Trong ESP32 Custom Application Project, nhấn F1 → **Upload Firmware and Start Simulation…**. Chờ ONLINE và IDLE trước START, chỉ chạy một UAV-01. |

Cloud demo dùng Railway PostgreSQL và Backend Cloud HTTPS. Máy trình diễn chỉ cần Internet. Mạch và UAV là mô phỏng. Với Hardware Charging, giữ biến trở cố định cho đến khi phiên báo CHARGING, rồi tăng dần và kiểm tra phiên COMPLETED ở 100%. ELF Cloud được cấp qua kênh riêng vì chứa credential dành cho mô phỏng. [Hướng dẫn Wokwi Cloud](../07-testing/cloud-mqtt-integration.md)

## Phát triển local

1. Mở `Source-Code/`. Dùng Node.js 24 và PostgreSQL 18. Tạo database phát triển riêng tên `uav_delivery_phase3_test` trên instance local của thành viên.
2. Sao chép `apps/server/.env.example` sang `apps/server/.env`, điền credential PostgreSQL local. Giữ `MQTT_ENABLED=false` để phát triển Software Runtime. Dùng cấu hình local riêng khi cần MQTT.
3. Chạy từ thư mục gốc Source Code.

```powershell
npm.cmd --prefix packages/simulation-core ci
npm.cmd --prefix packages/simulation-core run build
npm.cmd --prefix apps/server ci
npm.cmd --prefix apps/client ci
npm.cmd --prefix apps/server run migrate
node apps/server/scripts/init-auth-secret.cjs
npm.cmd --prefix apps/server start
```

Thiết lập tài khoản phát triển bằng script trong `apps/server/scripts/` theo [hướng dẫn Backend](../04-database-api/phase3-backend-handoff.md). Chạy `npm.cmd --prefix apps/client run dev` ở terminal riêng và mở `http://127.0.0.1:5173`. Android build cần Android Studio, SDK/JDK tương thích và keystore local riêng. [Windows Desktop](windows-desktop.md) · [Android](android-mobile.md)

## Xử lý sự cố và vận hành

- Nếu Web, Desktop hoặc Android cùng mất kết nối, kiểm tra [Railway readiness](https://uav-backend-production-fa7e9c9f.up.railway.app/ready) và Free Trial trong Railway Dashboard. `railway usage` báo chi phí sử dụng, còn số dư credit cần kiểm tra trực tiếp trên Dashboard.
- Nếu UAV-01 OFFLINE hoặc STALE, kiểm tra Wi-Fi, NTP, TLS và MQTT trên Serial Monitor. Giữ các interlock và dùng quy trình recovery qua ADMIN nếu đủ điều kiện.
- Trước thay đổi Cloud, sao lưu logical dump vào vùng private, đối chiếu SHA-256 và chỉ diễn tập restore trên đích cô lập. [Runbook backup/restore](production-runbook.md) · [Nghiệm thu Cloud](../07-testing/final-cloud-integration-testing.md)

RC3 gồm APK debug và EXE chưa ký số. Demo Cloud phụ thuộc hạn mức hosting, kết nối mạng và backup thủ công tại một thời điểm. Giữ kết quả SIT và Hardware Charging trong tài liệu nghiệm thu tương ứng.
