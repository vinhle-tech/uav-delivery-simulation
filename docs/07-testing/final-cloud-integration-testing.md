# Nghiệm thu tích hợp Cloud cuối

Môi trường `prolific-vibrancy / production`, Backend `uav-backend`, PostgreSQL `railway` và MQTT namespace `uav-cloud-demo`. Web chính thức tại [uav-delivery-system.vercel.app](https://uav-delivery-system.vercel.app/). Dự án dùng ESP32 và UAV mô phỏng.

## Các kết quả đã xác minh

| Ca | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Cloud readiness và artifact | PASS | `/ready` báo API, PostgreSQL và MQTT Bridge sẵn sàng. PostgreSQL 18.7, giao dịch audit `READ ONLY`; đủ 3 UAV và Point A–E. Desktop và APK khớp checksum ghi trong [biên bản Remember Me](remember-me.md). |
| Thiết bị Android | PASS | ADB nhận Redmi K60 Pro (`22127RK46C`). APK cài sẵn có checksum của bản Cloud cũ. Đã cài đè đúng APK Remember Me bằng `adb install -r`, kiểm hash `ab8a30c87eb0cdd0e61b23545c2441fb8f4e6762fc519ae8c58440a2b9f92083` và gắn CDP qua ADB forward. Quy trình giữ dữ liệu ứng dụng. |
| Authentication, Remember Me và reconnect | PASS | Ba ứng dụng đăng nhập ADMIN, nhận trạng thái Socket.IO, ngắt mạng qua CDP rồi kết nối lại. Web reload và Android force-stop/mở lại khôi phục phiên mà không nhập mật khẩu. Đóng/mở Desktop có bằng chứng trên cùng checksum EXE trong [biên bản Remember Me](remember-me.md). Lượt này cả ba đăng xuất thành công; sau logout, Android mở lại về màn hình đăng nhập. |
| Software Charging | PASS | UAV-02 bắt đầu từ 35% và hoàn tất ở mục tiêu 55%, session `8a10fee2-997e-45fc-aa05-228b5a44bc6d`. Đọc lại đúng Session ID và xác nhận UAV trở về AVAILABLE trước khi phân công. |
| Commissioning | PASS | API ADMIN kích hoạt UAV-03 ở Station-01. Pin 85% tại thời điểm commissioning. Audit `#15`; gửi lại cùng nội dung trả `replayed=true`. |
| Software Runtime đồng thời | PASS | UAV-02 `mis-7a161a0b` / `ord-74f46c95` tới Point D và UAV-03 `mis-8d4592ad` / `ord-7e5571d0` tới Point E cùng EN_ROUTE. PAUSE giữ nguyên vị trí UAV-02 khi đồng hồ mô phỏng UAV-03 vẫn chạy. RESUME, bàn giao và quay về HOME đều đạt, hai Execution COMPLETED và hai Order DELIVERED. Tài khoản thử nghiệm nhận 449 sự kiện execution qua Socket.IO. |
| Xuyên nền tảng | PASS | Web tạo `ord-4a92b61f` tới Point C; Desktop phân công UAV-03 vào `mis-eb162fb1`. Android START, Desktop PAUSE, Web RESUME, Android xác nhận bàn giao. Trạng thái PAUSED nhìn thấy từ các client còn lại, vị trí đứng yên có kiểm chứng, rồi tới tọa độ điểm giao và quay về đúng HOME. PostgreSQL xác nhận Order DELIVERED, Mission và Execution COMPLETED, đúng một Delivery Confirmation thành công. |
| Database cuối | PASS | Có 5 chuyến đã đối chiếu, gồm chuyến UAV-01 lịch sử, 3 chuyến Software và chuyến Hardware trong lượt này. Mỗi chuyến có đúng một Delivery Confirmation thành công. Cả ba UAV AVAILABLE tại Station-01. Pin DB sau retest Hardware là 100% cho UAV-01; UAV-02 và UAV-03 trước đó lần lượt 41,64% và 58,62%. Sau retest có 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN và 0 phiên sạc active. Software Charging có audit `CHARGING_COMPLETED` #17. |
| Độc lập với máy phát triển | PASS | Cả ba client gửi request nghiệp vụ tới Backend Cloud HTTPS. Harness ghi 0 request Backend loopback. ADB forward chỉ dùng cho WebView DevTools và đã gỡ sau ca thử. Danh sách ADB reverse trống trước và sau. |
| Hardware Mission UAV-01 | PASS | Wokwi Web chạy firmware Cloud. Mission `mis-55ce231f` tới Point B, Order `ord-27fbdcb7` DELIVERED, Execution COMPLETED, đúng một Delivery Confirmation. Backend nhận 6 ACK, trong đó có mở/khóa khoang và IDLE. UAV-01 quay về Station-01, hardware owner `null`. |
| Hardware Charging Cloud, lần đầu | FAIL | Phiên `cfb8e3c1-93f3-4c94-b58e-1e1bbb5aa2bd` từ 91% bị INTERRUPTED. Audit #53–55 ghi ba mẫu liên tiếp seq 257–259 cùng 87%, thấp hơn mức chấp nhận 91% bốn điểm. Lý do nghiệp vụ `ADC_DECREASED`, stop reason `SAFETY_INTERLOCK`. API ADMIN đã phục hồi UAV-01 tại dock với ADC thật 100%, giữ nguyên bản ghi INTERRUPTED. |
| Hardware Charging Cloud, retest | PASS | Phiên mới `f64ce57e-67d6-4ada-b64f-f0d625d68521` bắt đầu ở 95%, kết thúc COMPLETED ở 100% với `TARGET_REACHED`. Audit #58–59 đối chiếu ADC 100% tại seq 362 trên cùng boot ID. UAV-01 AVAILABLE ở Station-01. Sau khi phiên đã chốt, ADC có mẫu 0% tại seq 364 rồi đọc lại 100% tại seq 412. Hardware owner vẫn `null`. Kết quả lưu trong DB và phiên INTERRUPTED trước đó được bảo toàn. |
| Backup PostgreSQL Cloud | PASS | `pg_dump -Fc` qua SSH, TLS 1.3 `verify-full`. Archive 75.452 byte; `pg_restore --list`, đọc toàn archive và SHA-256 đều đạt. Railway volume backup theo lịch chưa được cấu hình trong phạm vi này. |
| Restore diễn tập | PASS | Restore thật vào đúng một DB ứng dụng `uav_delivery_staging_restore` trên PostgreSQL tạm bind `127.0.0.1:60048`. Khớp fingerprint của 17 bảng, constraints, index, ledger và kiểm tra role runtime; instance đã dừng. [Quy trình backup và restore](../02-architecture/production-runbook.md) |

Deployment Railway `5aeb7919-3beb-40c3-b564-0477e76dba91` báo READY với một runtime và MQTT Bridge ready sau ca tích hợp. Bộ lọc tại thời điểm đó không phát hiện lỗi scheduler, owner hoặc migration trong 13 dòng log. PostgreSQL báo 9.688.767 byte ở mốc audit, volume cấp 500 MB. CLI báo khoảng 0,01810 USD đã dùng trong Free Trial ở mốc đó và không hiển thị số dư credit. Trước buổi demo kiểm tra lại tín dụng trên Railway Dashboard. [Railway CLI Usage](https://docs.railway.com/cli/usage) · [Railway Volume Backups](https://docs.railway.com/volumes/backups)

Hai Execution Software ở trạng thái active chồng lấp khoảng 66,5 giây theo mốc UTC trong PostgreSQL (13:56:09.207–13:57:15.695). Bằng chứng harness đã lọc nằm tại `.local-backups/final-cloud-software-results.json` và `.local-backups/final-cloud-platforms-results.json`.

## Backup và restore ngày 30/12/2026

Archive nghiệm thu `.local-backups/cloud-database-backup-20261229T182324Z/railway.dump`. SHA-256 `87d50a9e54bbeb79e0610f58d389330f0d63e30f27d75e4ee717b2c5e4dc01c5`. Manifest và TOC nằm trong cùng thư mục private trên ổ D, được Git ignore, chỉ tài khoản Windows hiện tại và SYSTEM có quyền truy cập. Cloud `railway` được đọc qua một snapshot nhất quán lúc 01:23:34 giờ Việt Nam. Kết nối TLS 1.3 xác minh CA và hostname; thử sai hostname bị từ chối.

Snapshot khớp 17 bảng và 6 mục ledger. Dữ liệu restore có 5 Order, 5 Mission, 5 Execution, 5 Delivery Confirmation, 5 Charging Session (4 COMPLETED, 1 INTERRUPTED) và 61 audit event. Có đủ Station-01, 5 điểm giao hàng và 3 UAV AVAILABLE. Không có Mission dang dở, Execution active, Incident OPEN, phiên sạc active hay sai lệch liên kết Delivery Confirmation. Role runtime được tái lập từ script grant production và xác minh bằng mật khẩu riêng của fixture. Thời gian đến khi xác minh quyền runtime là 7,05 giây trên máy local.

Lượt đầu đã tạo archive đọc được nhưng harness Windows bị timeout khi khởi động `pg_ctl` qua pipe. Đã dừng instance lượt đầu và kiểm catalog xác nhận chưa tạo database nghiệm thu. Lượt sau tạo snapshot mới, restore một database duy nhất và dừng instance thành công. Cả hai archive được bảo toàn trên ổ D. Cloud và Phase 3 không nhận thao tác restore. Backup thủ công đáp ứng checkpoint này; vẫn cần lịch lưu bản sao mã hóa ngoài máy nếu muốn giảm RPO và rủi ro mất ổ D. Thời gian fixture chưa phải RTO của toàn bộ Cloud.

## Quy trình lặp lại ca Hardware qua Wokwi Web

1. Kiểm tra chỉ một ESP32 mô phỏng UAV-01 kết nối broker. Dùng `diagram.json` và ELF riêng tư của namespace `uav-cloud-demo`. ELF đã đối chiếu lại SHA-256 `83e1a1713a6b255da4c47bb31b6b9828d71c3cc375916c34e2ff4310d61ddece`; sơ đồ khớp bản chính thức. Dùng Wokwi Web, mở Serial để xác nhận Wi-Fi, NTP, TLS và MQTT. [Hướng dẫn Wokwi Cloud](cloud-mqtt-integration.md)
2. Giữ biến trở khoảng 85–95% và giữ ổn định suốt chuyến bay. Trước START, kiểm telemetry v2 mới, bootId và seq, ONLINE, IDLE, IMU, khoang LOCKED, bốn PWM bằng 0, dock đã xác minh, pin đủ và không có xung đột. Nếu cần khôi phục dock, dùng API ADMIN và interlock hợp lệ.
3. Tạo Order Point B. Theo dõi ACK khớp lệnh, telemetry và trạng thái lúc đi, tới điểm giao, mở rồi khóa khoang, xác nhận bàn giao và quay về Station-01. Đối chiếu đúng một Delivery Confirmation và hardware owner đã nhả.
4. Khi dock và trạng thái cho phép, bắt đầu Hardware Charging. Giữ nguyên biến trở đến khi Web/Backend xác nhận `CHARGING`, rồi tăng từng nấc đến 100%. Ghi Session ID, ADC và audit `CHARGING_COMPLETED`; đối chiếu phiên COMPLETED, UAV-01 AVAILABLE và không còn phiên active. Chỉ dừng Wokwi khi không còn Mission hoặc Charging active.

## Chuẩn bị bàn giao RC3 và GitHub

| Chủ đề commit đề xuất | File thuộc phạm vi |
| --- | --- |
| Production deployment | `Dockerfile`, `.dockerignore`, `apps/server/.env.production.example`, `apps/server/scripts/migrate.cjs`, `apps/server/scripts/bootstrap-admin.cjs`, `apps/server/src/config/{env,profile}.js`, `apps/server/src/db.js`, `apps/server/src/middlewares/http.js`, `apps/server/src/server.js`, `apps/server/src/routes/business.routes.js`, `apps/server/src/simulation/{runtime-owner,hardware-mqtt}.js`, `apps/server/tests/{production-profile,hardware-mqtt-reconnect}.test.cjs`, `database/scripts/production-runtime-grants.sql`, `database/seeds/production/001_catalog.sql`, `apps/client/{.env.example,vercel.json,vite.config.ts,package.json}` và các file cấu hình Cloud trong `apps/desktop/`, `apps/mobile/tooling.mjs`. |
| Hardware Charging hồi quy | `apps/server/src/repositories/charging.repository.js`, `apps/server/src/routes/charging.routes.js`, `apps/server/src/services/charging.service.js`, `apps/server/tests/{charging,hardware-charging-db}.test.cjs`, phần Charging/Recovery của `apps/client/src/App.tsx` và `docs/07-testing/final-hardware-testing-results.md`. |
| Desktop OpenStreetMap | `apps/desktop/{main.cjs,tooling.mjs}`, `apps/client/src/mission/{MissionMap.tsx,mission.css}` và tài liệu `cloud-native-validation.md`. |
| Remember Me | `apps/client/src/auth/{AuthGate.tsx,auth.css,session.ts}`, `apps/client/tests/auth-client.test.cjs`, `apps/server/src/controllers/browser-auth.controller.js`, `apps/server/src/repositories/auth.repository.js`, `apps/server/src/routes/auth.routes.js`, `apps/server/src/services/{auth.service,token}.js`, IPC Electron trong `apps/desktop/{main,preload}.cjs`, `apps/mobile/native-bridge.mjs`, `MainActivity.java`, `UavSessionVault.java`, phần rewrite của `apps/client/vercel.json` và `remember-me.md`. |
| Bàn giao | `docs/02-architecture/production-deployment-plan.md`, `docs/02-architecture/production-runbook.md`, `docs/07-testing/{cloud-mqtt-integration,cloud-native-validation,remember-me,final-cloud-integration-testing}.md`. |

Rà soát theo hunk cho các file giao nhiều chủ đề. Đối chiếu riêng `apps/client/src/device/{DevicePanel.tsx,useSyncedFlight.ts}`, `apps/server/scripts/list-regression-fixtures.cjs`, tài liệu chuẩn bị Hardware và các file Gradle sinh từ Capacitor trước khi quyết định stage. Giữ ngoài checkpoint các thay đổi audit experiment, workspace IDE, `.env` thật, credential DPAPI, artifact firmware, EXE, APK, log, backup và test harness cục bộ. Không dùng `git add .`.

Hardware Cloud đã PASS sau retest và backup/restore thủ công đã PASS. Các bước bàn giao sau khi được phê duyệt:

1. Chốt commit nguồn theo danh sách đã rà, chạy `git diff --cached --check` và quét secret. Build từ commit đã chốt hoặc đối chiếu manifest build hiện tại với mã nguồn tại commit. Kiểm lại APK, chữ ký, EXE và cấu hình endpoint Cloud.
2. Tạo `UAV-Delivery-System-RC3.zip` riêng và giữ RC2. Kèm manifest `SHA256SUMS`, phiên bản, nguồn build, checklist demo, hướng dẫn cài đặt và các giới hạn. Gói chia sẻ gồm native artifact đã qua quét, firmware nguồn và cấu hình mẫu. Giữ toàn bộ dump, bản restore, credential và ELF Cloud trong vùng private.
3. Cập nhật ref GitHub, đối chiếu `origin/feature/phase3` và `origin/main`, push nhánh đã duyệt rồi tạo PR `feature/phase3` → `main`. Đính kèm báo cáo nghiệm thu và checksum. Chờ review và các kiểm tra bắt buộc trước khi merge theo phê duyệt.
4. Sau khi merge được duyệt, tạo tag đề xuất `v0.1.0-rc.3` tại đúng commit release đã kiểm chứng và lập GitHub Release ở chế độ draft/pre-release. Chỉ gắn ZIP và checksum đã rà soát, ghi chú giới hạn như APK debug và backup thủ công. Publish khi được phê duyệt. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

Chưa đóng gói RC3, tạo tag, commit, push hoặc merge trong lượt audit này.
