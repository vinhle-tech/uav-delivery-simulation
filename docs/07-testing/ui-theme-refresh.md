# UI Theme Refresh

Ngày 09/12/2026 · `feature/phase3` · Checkpoint nền `79f18ae`. Theme sáng dùng trắng làm nền chính, xanh biển nhạt cho sidebar, vùng chọn và phần nhấn. Tỷ lệ trắng/xanh là định hướng thị giác của giao diện. Lớp bản đồ Cesium vẫn dùng dữ liệu bản đồ hiện có.

## Design tokens

Nguồn dùng chung là `apps/client/src/styles.css`. Electron và Android dùng các giá trị tương ứng cho phần shell native.

| Vai trò | Màu |
|---|---|
| Trang, card, header, input | `#FFFFFF` |
| Nền phụ và disabled | `#F8FAFC` |
| Sidebar và vùng xanh nhạt | `#EFF6FF` |
| Vùng chọn và hover | `#DBEAFE` |
| Viền chọn | `#60A5FA` |
| Primary, hover, chữ xanh đậm | `#2563EB`, `#1D4ED8`, `#1E40AF` |
| Chữ chính và phụ | `#1E293B`, `#64748B` |
| Viền card, viền xanh, viền input | `#E2E8F0`, `#BFDBFE`, `#7A8CA5` |
| Thành công | `#16A34A`; badge nền `#DCFCE7`, chữ `#166534` |
| Cảnh báo | `#D97706`; badge nền `#FEF3C7`, chữ `#92400E` |
| Lỗi và an toàn | `#DC2626`; badge nền `#FEF2F2`, chữ `#B91C1C` |
| Offline | Nền `#E2E8F0`, chữ `#475569` |
| Route UAV-01, UAV-02, UAV-03 | `#A65310`, `#1D4ED8`, `#087D68` |

Primary có chữ trắng trên xanh đậm. Secondary, input và dropdown dùng nền trắng. Focus có outline xanh; disabled dùng nền xám nhạt và chữ muted. Badge dùng nhãn trạng thái cùng màu ngữ nghĩa. EMERGENCY, lỗi giao hàng và lỗi phần cứng đỏ; STALE và pin ADC thấp có cảnh báo. Legend dùng chính token màu của polyline và marker. Tọa độ, camera, dữ liệu map, tương tác, cập nhật telemetry, route history và lệnh nghiệp vụ giữ nguyên.

Tương phản tính theo cặp màu giao diện chính: chữ trắng trên primary **5,17:1**, chữ phụ trên trắng **4,76:1**, badge cảnh báo **6,37:1**, badge lỗi **5,91:1**.

## Giao diện và phạm vi

- Đăng nhập, dashboard, sidebar/drawer mobile, Fleet, Order và disclosure danh sách Order, phân công, Mission Control, Charging, Incidents, Mission gần đây, nhật ký snapshot và bề mặt bản đồ đều dùng theme sáng.
- Nút focus bản đồ, nhãn Station-01 và năm điểm, ba UAV và màu tuyến được đồng nhất với theme. Màu tuyến vẫn phân biệt theo UAV.
- Electron dùng theme native sáng và nền trắng khi mở cửa sổ. Android dùng splash xanh nhạt, nền cửa sổ trắng, biểu tượng status/navigation bar tối. Desktop preload/IPC/CSP, Android app ID, ký debug, quyền và network security giữ nguyên.
- Repo không có màn Settings riêng hoặc bảng/biểu đồ thời gian thực trong Dashboard hiện hành. Disclosure, progress và các vùng thông báo hiện hữu được giữ. Native prompt của thành phần demo không được gắn thêm vào màn hiện hành.

## File thay đổi

- Web shell và Shared Client: `apps/client/index.html`, `apps/client/src/App.tsx`, `apps/client/src/styles.css`, `apps/client/src/styles-day3.css`, `apps/client/src/auth/auth.css`, `apps/client/src/device/device-panel.css`, `apps/client/src/mission/mission.css`, `apps/client/src/mission/MissionMap.tsx`.
- Native shell: `apps/desktop/main.cjs`, `apps/mobile/android/app/src/main/res/values/styles.xml`, `apps/mobile/android/app/src/main/java/vn/uavdelivery/system/MainActivity.java`.
- Biên bản: tài liệu này. Artifact, harness visual và ảnh nằm trong thư mục local Git ignore.

## Kiểm thử và artifact

Fixture giao diện cung cấp HTTP và Socket.IO cục bộ với dữ liệu tổng hợp. Fixture phục vụ trang hiện có và các trạng thái hiển thị; thao tác ghi nghiệp vụ bị từ chối. Test không startup Backend Phase 3, không cấp quyền, không kết nối PostgreSQL và không thay đổi fixture OID 35066.

- Client unit **16/16**, Playwright smoke **1/1**. Web typecheck và production build đạt. Lượt build dùng output riêng để tránh ghi đè `dist` đã nghiệm thu.
- Chromium desktop **1440×900** và mobile **390×844** đạt kiểm tra UI. Đã kiểm login, nút hiện mật khẩu, thông báo lỗi, focus bàn phím, dropdown đủ năm điểm, Fleet, Mission Control, Charging, critical incident, hai polyline có màu khác nhau và không tràn ngang. Ca catalog đang tải, lỗi, retry và danh mục trống đạt; nút focus bản đồ bấm được.
- Desktop **Build PASS / Native UI PASS**. Đã mở EXE mới, kiểm theme hệ thống sáng, login, thông báo Backend offline, Cesium, rồi đóng và mở lại. EXE SHA-256 `07f99a9ae001acd95a52f97ad1ec2b62d4f6dfca9f3b5ef82a572d59a249f104`.
- Android **Build PASS**. APK **11.806.684 byte**, SHA-256 `fed6285a751b85107992f2d90ad029ab9c433e375d7b54f8d15dcb920b598aac`. Đã đối chiếu app ID `vn.uavdelivery.system`, Min SDK 26, Target SDK 37 và chữ ký debug khớp bản đã nghiệm thu. Kết quả kiểm thử trên máy thật ở mục bên dưới.
- Thư mục gốc artifact `.local-backups/ui-theme-refresh-20261209/`. Web production ở `web/`, EXE ở `desktop-final/UAV Delivery System-win32-x64/UAV Delivery System.exe`, APK ở `android/app-debug.apk`. APK cũ được giữ riêng và kiểm SHA-256 trước Gradle build.
- Ảnh trước có sẵn tại `.local-backups/final-regression-five-points-20261207/web-regression.png`. Ảnh theme mới và JSON kiểm thử nằm dưới thư mục gốc artifact. Các ảnh chỉ chứa dữ liệu giao diện thử.

Ảnh sau trong `screenshots/` gồm `login-desktop.png`, `dashboard-desktop.png`, `mission-control-desktop.png`, `fleet-desktop.png`, `orders-desktop.png`, `charging-desktop.png`, `incidents-desktop.png`, `login-mobile.png`, `dashboard-mobile.png`, `mobile-controls.png` và ảnh Electron. Build Gradle có thông báo API Gradle cũ; build thành công.

## Kiểm thử Android trên điện thoại thật ngày 09/12/2026

ADB 37.0.3 chuyển từ `offline` sang `device` sau khi điện thoại được kết nối lại và ADB server dùng LIBUSB. Đã cài đè bằng `adb install -r`. SHA-256 của APK trên điện thoại khớp artifact ngày 09/12/2026. Dùng `adb reverse tcp:3000 tcp:3000` để truy cập fixture HTTP/Socket.IO qua loopback. Fixture cung cấp dữ liệu tổng hợp chỉ đọc và không kết nối PostgreSQL.

- **PASS** Login, Dashboard, Navigation, Fleet, Orders, Mission Control, Charging, Incidents và History (snapshot Mission gần đây). Ảnh Android thực tế ở kích thước 1080 × 2400 cho thấy nền trắng, vùng xanh nhạt, chữ tối dễ đọc và thanh trạng thái/thanh điều hướng sáng. Kiểm tra ở chế độ dọc không phát hiện tràn ngang. Điểm giao hàng có đúng Point A–E và chọn được Point B.
- **PASS** Cesium hiển thị ô bản đồ, cho phép dùng nút đến UAV đang chọn và nhận thao tác kéo/cuộn qua WebView. Ba tuyến UAV có màu riêng trên bản đồ và trong chú giải. Ca này dùng điều khiển WebView trên điện thoại; cử chỉ chụm hai ngón thủ công chưa được xác nhận lại trong lượt theme.
- **PASS** Cảnh báo `EMERGENCY`, `DELIVERY_FAILED` và incident `CRITICAL` hiển thị tông đỏ. Dữ liệu Charging cho thấy tiến độ và History hiển thị nhật ký snapshot từ fixture.
- **PASS** Giao diện báo Socket.IO mất kết nối và Dashboard hiện trạng thái chờ dữ liệu khi fixture ngắt Socket.IO và trả HTTP 503. Sau khi fixture phục hồi, Socket.IO tự kết nối lại, Dashboard hiện «Đồng bộ Backend» và ảnh toàn màn hình xác nhận bản đồ có dữ liệu. Khi fixture trả HTTP 503 với body rỗng, banner còn hiển thị lỗi kỹ thuật `Unexpected end of JSON input`.
- Đã lưu 10 ảnh chụp toàn màn hình từ thiết bị và 2 ảnh WebView trên cùng điện thoại cho trạng thái offline/reconnect. Xem `review-contact.jpg` và `validation.json` trong `.local-backups/ui-theme-refresh-20261209/screenshots/android-native/`. Harness và ảnh đã kiểm tra Git ignore.
- ADB qua LIBUSB bị gián đoạn khi truyền thêm ảnh. Chuyển về giao diện ADB Windows khôi phục kết nối. Kiểm tra cuối xác nhận ứng dụng đang mở ở Dashboard. Giữ fixture giới hạn ở `127.0.0.1:3000` và ADB reverse để duyệt giao diện trên điện thoại.

## Duyệt giao diện

Ngày 09/12/2026, người dùng kiểm tra trực tiếp trên điện thoại và xác nhận **7/7 PASS**. Giao diện chính thức dùng nền trắng chủ đạo (70%) và xanh nước biển nhẹ (30%). Bố cục và màu đã chốt.

SIT lịch sử giữ kết quả **14/15 PASS**. MP-13 **FAIL** và đang tạm hoãn. Hardware Runtime và Wokwi ở ngoài phạm vi nghiệm thu UI.

## Xử lý HTTP và build cuối

Client dùng chung từng gọi `response.json()` trước khi xét HTTP status. Khi phản hồi 503 rỗng, lỗi parse thoát ra trước bước xử lý status và xuất hiện trong banner. `apps/client/src/http.ts` đọc body an toàn, giữ status của lỗi HTTP, và giữ mã/thông báo nghiệp vụ khi Backend trả JSON hợp lệ. Body rỗng được chấp nhận cho 204/205. Lỗi mạng, timeout và 503 thiếu thông tin nghiệp vụ hiển thị «Mất kết nối Backend. Hệ thống chưa thể kết nối với máy chủ. Vui lòng kiểm tra kết nối mạng.»

Luồng xác thực tiếp tục đọc 401 trước khi parse, gom các lần refresh đồng thời và thử lại đúng một lần với token mới. HTTP 403, 5xx và lỗi mạng không tự gửi lại lệnh. Polling và Socket.IO tiếp tục phục hồi sau khi fixture hoạt động trở lại.

- Client unit **21/21 PASS**, TypeScript typecheck **PASS**, Playwright smoke **1/1 PASS**. Các test bao gồm 200 JSON hợp lệ, 204 rỗng, 503 rỗng/JSON, lỗi không phải JSON, mất mạng, timeout, 401/refresh và 403.
- Web production **Build PASS / Runtime PASS**. Chromium hiển thị đúng thông báo tiếng Việt khi nhận 503 rỗng và khi mất mạng. Cả hai ca tự đồng bộ lại.
- Windows Desktop **Build PASS / Runtime PASS**. EXE đóng gói hiển thị đúng thông báo với 503 rỗng và tự đồng bộ lại. SHA-256 `0a2dba09dc2d795babfa7960ed7f825d5cae74b44c3a8b4a7ea4f3eb5dc90188`.
- Android **Build PASS / Runtime PASS** trên Redmi K60 Pro. Cài đè bằng `adb install -r` và xác minh SHA-256 trên điện thoại. WebView hiển thị đúng thông báo với 503 rỗng và tự đồng bộ lại. APK debug **11.807.269 byte**, app ID `vn.uavdelivery.system`, chữ ký khớp bản đã nghiệm thu, SHA-256 `42e93360a086089bd556ebf3b1362c49a402f49b62f295769f33f26f9a673cd7`. Gradle vẫn báo API cũ sẽ không tương thích với Gradle 10.
- Artifact cuối tại `.local-backups/ui-final-20261209/`. Web ở `web/`, EXE ở `desktop/UAV Delivery System-win32-x64/UAV Delivery System.exe`, APK ở `android/app-debug.apk`, ảnh kiểm thử và báo cáo ở `runtime/`. Artifact đã duyệt trước đó giữ tại `.local-backups/ui-theme-refresh-20261209/`; SHA-256 của EXE và APK cũ vẫn khớp biên bản.
- PostgreSQL 18.7 được kiểm tra trong transaction chỉ đọc trên `uav_delivery_phase3_test`. Có **38 database**, không có Mission dang dở, Execution `ACTIVE`, Incident `OPEN` hoặc phiên sạc `CHARGING`. Kiểm tra thô chỉ báo ngoại lệ đã duyệt `ord-45773963` (`ASSIGNED`) với `mis-f9e5e66c` (`COMPLETED`).
- Đã đóng fixture loopback, Web preview, Electron và harness. Kiểm tra sau cùng không còn tiến trình kiểm thử, listener ở cổng 3000/5274 hay ánh xạ ADB forward/reverse. Fixture và backup vẫn được lưu trên ổ D.
- Nghiệm thu UI hoàn tất và các artifact sẵn sàng cho bước Final Hardware Testing. Ca 503/reconnect sử dụng fixture cục bộ. Final Regression toàn bộ và Final Hardware Testing chưa được chạy trong lượt này.
