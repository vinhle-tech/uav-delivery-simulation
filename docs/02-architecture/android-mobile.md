# UAV Delivery System trên Android

## Kiến trúc

`apps/mobile` chứa cấu hình Capacitor, gói npm, công cụ build, project `android/` và Playwright viewport test. `www/` là bundle production của React, TypeScript, Vite và Cesium dùng chung từ `apps/client`. Capacitor chép bundle vào Android assets. App ID là `vn.uavdelivery.system`, tên hiển thị là **UAV Delivery System**.

Native app dùng WebView tại `https://uav-mobile.localhost`. Backend hiện có dùng danh sách origin tường minh cho REST và Socket.IO. Token của React nằm trong bộ nhớ và yêu cầu đăng nhập lại khi mở mới. Backend giữ kiểm tra quyết định phân công, điều khiển Mission, sạc, Incident, Recovery và phân quyền. Mobile đọc cùng dữ liệu với Web và Desktop.

Menu điều phối thu gọn ở viewport nhỏ. Android Back lùi lịch sử để đóng menu trước, sau đó dùng hành vi thu nhỏ ứng dụng khi không còn trang để lùi. App dùng safe-area, bàn phím resize và vùng chạm tối thiểu 44 px cho form và nút điều phối. Khi chuyển background, Dashboard hủy các lượt đọc đang chạy và ngắt Socket.IO. Foreground tạo lại một vòng polling và một socket, đồng thời khóa điều khiển tới khi nhận snapshot mới. Lỗi mạng không phát lại command Mission.

Capacitor Core, CLI và Android khóa ở 9.0.0, plugin App ở 9.0.2. Node 24.16.0 và npm 11.13.0 đã chạy được build/sync. Android template dùng API 37 để compile/target, API 26 là minSdk, Gradle Wrapper 9.8.2, AGP 9.4.1 và Java source level 21. Máy có Oracle JDK 25.0.1. Dùng JDK đi kèm Android Studio để giảm sai khác toolchain. [Capacitor 9 và thiết lập môi trường](https://capacitorjs.com/docs/getting-started/environment-setup) · [Plugin Capacitor App](https://capacitorjs.com/docs/apis/app)

## Cấu hình Backend

Backend Phase 3 mặc định lắng nghe tại `127.0.0.1:3000`. Trên điện thoại thật, ưu tiên **ADB reverse qua USB** để dùng địa chỉ này. Cách này cũng có thể dùng với emulator khi đã có sẵn. Kết nối HTTP debug chỉ cho phép host `127.0.0.1`. Đường đi qua `10.0.2.2` HTTP và IP LAN HTTP chưa cấu hình vì nằm ngoài ngoại lệ loopback. Để dùng điện thoại qua Wi-Fi hoặc triển khai thật, cung cấp HTTPS origin được thiết bị tin cậy và trỏ tới Backend hiện có. API local hiện bind loopback nên IP LAN trỏ trực tiếp vào cổng 3000 sẽ không hoạt động với cấu hình đó.

Production yêu cầu `UAV_MOBILE_BACKEND_URL` là HTTPS origin hợp lệ, không kèm đường dẫn, tham số hoặc thông tin đăng nhập. Vite Mobile tắt đọc `.env` và không đưa biến môi trường từ shell vào bundle. CSP chỉ cho phép endpoint đã chọn, WebSocket tương ứng và OpenStreetMap. WebView giữ kiểm tra mixed content và TLS. Android production từ chối cleartext. Resource overlay debug chỉ mở cleartext tới loopback.

## Build và cài Android

1. Cài Android Studio 2026.1.4 trở lên. Trong SDK Manager cài **Android SDK Platform 37**, **Android SDK Build-Tools** và **Platform-Tools**. Có thể bỏ qua Emulator và system image khi dùng điện thoại thật.
2. Kiểm tra `ANDROID_HOME` trỏ tới SDK, thêm `platform-tools` vào PATH của terminal hoặc dùng đường dẫn đầy đủ tới `adb.exe`. Nếu cần, đặt `JAVA_HOME` trỏ tới JDK đi kèm Android Studio cho Gradle. Nên dùng Android System WebView cập nhật trên thiết bị.
3. Chạy các lệnh từ thư mục gốc của repository. Trên checkout mới, cài dependencies của Client và Mobile trước.

```powershell
npm.cmd --prefix apps/client ci
npm.cmd --prefix apps/mobile ci
npm.cmd --prefix apps/mobile run sync:debug
npm.cmd --prefix apps/mobile run apk:debug
```

Trên máy Windows có SDK ở ổ D và ít chỗ trống ở ổ C, thiết lập các biến sau trong terminal trước khi chạy lệnh build APK. Chúng chỉ áp dụng cho tiến trình PowerShell hiện tại và các tiến trình con.

```powershell
$env:ANDROID_HOME = 'D:\Android\Sdk'
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:GRADLE_USER_HOME = 'D:\Android\Gradle'
$env:ANDROID_USER_HOME = 'D:\Android\User'
$env:TEMP = 'D:\Android\Temp'
$env:TMP = $env:TEMP
$env:JAVA_TOOL_OPTIONS = '-Djava.io.tmpdir=D:/Android/Temp'
$env:npm_config_cache = 'D:\Android\NpmCache'
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
New-Item -ItemType Directory -Force -Path $env:GRADLE_USER_HOME,$env:ANDROID_USER_HOME,$env:TEMP,$env:npm_config_cache
```

Khi build APK thành công, output dự kiến là `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Bật USB debugging trên điện thoại, chấp nhận hộp thoại xác thực thiết bị và chạy các lệnh sau. Có thể chép APK sang điện thoại để cài thủ công, nhưng vẫn cần đường kết nối Backend phù hợp.

```powershell
adb devices -l
adb reverse tcp:3000 tcp:3000
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

Sau khi Backend chạy, mở **UAV Delivery System** và đăng nhập. Để chuẩn bị bundle dùng HTTPS, đặt `$env:UAV_MOBILE_BACKEND_URL = 'https://api.example.invalid'` thành địa chỉ thật rồi chạy `npm.cmd --prefix apps/mobile run sync`. Lệnh này đồng bộ bản web cho Android. APK debug, release signing, AAB và phân phối Google Play là các bước độc lập. [Android Studio](https://developer.android.com/studio) · [Android Debug Bridge](https://developer.android.com/tools/adb)

## Kiểm thử

```powershell
npm.cmd --prefix apps/mobile run sync:debug
npm.cmd --prefix apps/desktop run build
npm.cmd --prefix apps/mobile run test:viewport -- --desktop
```

Đóng các tiến trình đang dùng cổng 3000 và 5173 trước khi chạy fixture. Test tạo một database cô lập có tiền tố `uav_delivery_charging_isolated_mobile_`, tắt MQTT và đóng Chromium trước khi khởi động Electron. Database cô lập được giữ để audit. Playwright đo viewport Chromium và kiểm thử luồng giao diện với Backend thật. Vòng đời Android, bàn phím ảo, Back hệ thống và vận hành APK cần xác minh tiếp trên thiết bị.

Trên máy tích hợp, `apk:debug` đã chạy thành công với Android Studio Rabbit 2, SDK Platform 37.0, JBR 25.0.4.1, Gradle 9.8.2 và AGP 9.4.1. Build-Tools 36.0.0 và 37.0.0 đã được kiểm tra. SDK lưu API tại `platforms/android-37.0`, nên script nhận cả tên thư mục này và `android-37`. Command-line Tools vẫn thiếu `sdkmanager.bat` trong thư mục `cmdline-tools/latest`. Gradle dùng các thành phần SDK đã có để build.

### Kết quả ngày 2026-12-02

| Ca | Kết quả |
|---|---|
| Bundle React/Cesium và Capacitor sync | PASS. Native assets chứa bundle production. Build cấu hình production từ chối HTTP và nhận HTTPS. |
| Mobile viewport 390×844 và 844×390 | PASS trên Chromium với touch context. Menu mở/đóng, Back theo lịch sử, Fleet ba UAV, vùng chạm và chiều rộng viewport đạt. Cesium có WebGL. |
| REST, Socket.IO và Authorization | PASS. Backend chấp nhận origin Android đã đăng ký với phiên hợp lệ và từ chối origin ngoài danh sách. |
| Mission và Charging | PASS trên Mobile viewport. UAV-03 tăng pin và dừng sạc. Mission `mis-dc9ffd4b` chạy START/PAUSE/RESUME, bàn giao, hoàn tất và ghi đúng một xác nhận. |
| Lifecycle và phiên | PASS trên Chromium. Mô phỏng background ngắt polling và socket, foreground đọc lại dữ liệu. Dừng rồi khởi động lại Backend được kiểm chứng. Reload, logout và hết hạn phiên về màn hình đăng nhập. |
| Web/Desktop regression | PASS. Chromium Web và Electron production lần lượt đăng nhập, hiện ba UAV, kết nối Socket.IO và mở Cesium. TypeScript và 39 test hồi quy đạt. |
| Android build | PASS. `assembleDebug` thành công trong 4 phút 9 giây. APK 10.437.582 byte, app ID `vn.uavdelivery.system`, tên `UAV Delivery System`, minSdk 26, targetSdk 37. Chữ ký debug v2, React/Cesium, cấu hình loopback debug và kiểm tra bí mật đều đạt. |
| Android live | Xem biên bản điện thoại thật ở phần tiếp theo. |

Tất cả kiểm tra có ghi dùng một database `uav_delivery_charging_isolated_mobile_1796190635486`, MQTT tắt. Ca session hết hạn dùng lại database này. Sau kiểm thử không còn Mission dang dở, Execution ACTIVE, Incident OPEN hoặc phiên sạc active trên database cô lập.

Mẫu host khoảng một giây trong ca viewport ghi CPU và RAM toàn máy lần lượt là 5% và 11.468 MiB trước Chromium, 85% và 11.838 MiB khi mở Cesium, 46% và 12.438 MiB sau chuỗi Web/Desktop và đóng trình duyệt. Các mẫu này bao gồm tiến trình khác. Chưa đo tải trên Android.

Trước và sau build native, ổ C còn 2,02 rồi 1,52 GiB và ổ D còn 232,17 rồi 231,37 GiB. Gradle home trên ổ D chiếm khoảng 0,72 GiB sau lượt build lạnh. Gradle chạy tối đa hai worker, heap 1.536 MiB và daemon dùng một lần.

### Điện thoại Android thật ngày 2026-12-02

Máy Xiaomi 22127RK46C (`socrates`), Android 14 (API 34), System WebView 128.0.6613.88. APK debug đã cài được dùng lại. ADB reverse chuyển cổng 3000 từ máy sang cổng 3000 trên Windows. Database `uav_delivery_charging_isolated_mobile_1796190635486` được tái sử dụng sau kiểm tra nhất quán, với MQTT tắt. Không tạo database mới.

| Ca điện thoại thật | Kết quả |
|---|---|
| Login, REST, Socket.IO, Fleet và Cesium | PASS. WebView thật chạy tại `https://uav-mobile.localhost`. Phiên ADMIN hợp lệ, yêu cầu thiếu token bị 401, ba UAV xuất hiện và canvas tạo được WebGL2. |
| Portrait và IME | PASS. Quan sát viewport dọc 412×880 CSS px, không tràn chiều ngang, màn hình báo năm điểm chạm. Bàn phím Android xuất hiện ở ô đăng nhập. |
| Landscape, Android Back và dialog | PASS. Điện thoại xoay thật sang viewport 880×378 rồi về dọc 412×880, không tràn chiều ngang. Phím Back hệ thống đóng menu và giữ dashboard. Hộp thoại xác nhận xuất hiện và hủy an toàn. |
| Kéo và thu phóng bản đồ | PASS với xác nhận trực tiếp của người dùng trên điện thoại. Người dùng thấy đường phố, kéo được bằng một ngón và thu phóng bằng hai ngón. CDP ghi sự kiện pointer/touch vào canvas và 54 tile OpenStreetMap trả thành công. Ảnh chụp CDP chủ yếu là nền xanh nên không dùng làm bằng chứng về hình ảnh hiển thị. |
| Hai Software Mission | PASS. UAV-02 `mis-609f3d2b` và UAV-03 `mis-ea4f39ea` đều START và EN_ROUTE. PAUSE giữ vị trí UAV-02 trong khi UAV-03 tiến triển. Sau RESUME và bàn giao, cả hai về trạm, COMPLETED, Order DELIVERED và mỗi Mission có đúng một xác nhận. |
| Charging | PASS. UAV-02 sạc tới mục tiêu. UAV-03 tăng pin rồi dừng từ UI. |
| RETURN_HOME, Incident và quyền | PASS. Gửi lệnh RETURN_HOME cho `mis-df95cda0` từ điện thoại. Mission về trạm và COMPLETED, Order DELIVERY_FAILED theo luồng về trước bàn giao, số xác nhận bằng 0. Các mục Incident, Mission gần đây và nhật ký hiển thị; OPERATOR đọc Incident được HTTP 200 và dock recovery trả HTTP 403. |
| Background, foreground, reconnect | PASS. Không có lượt polling Fleet trong cửa sổ quan sát khi xuống nền. Sau khi Backend khởi động lại, Socket.IO và dữ liệu Fleet phục hồi, có ba lượt polling trong 3,3 giây và không phát lại command. |
| Reload phiên, logout và mở lại | PASS. Phiên fixture hết hạn và logout đưa app về màn hình đăng nhập. Force-stop rồi mở lại yêu cầu đăng nhập. Lượt ghi nhận không có lỗi JavaScript qua sự kiện `pageerror`. |

ADB ban đầu bị treo khi cổng reverse mất đầu Backend, và Xiaomi chặn quyền giả lập phím hệ thống cùng quyền đổi cài đặt xoay màn hình. Lượt đạt reconnect dùng relay TCP chỉ trên loopback Windows cổng 3000, chuyển tới Backend fixture trên 3109. Relay giữ cổng ADB trong lúc Backend thực sự dừng và khởi động lại. Cấu hình đóng gói của app giữ nguyên.

ADB `am start -W` ghi cold start 845 ms lúc kiểm tra và 410 ms khi mở lại trong ca cuối. Tổng PSS tiến trình ứng dụng tại ba mốc lần lượt là 147.738 KiB ở Login, 180.844 KiB khi Cesium hiện và 183.816 KiB khi hai Software UAV bay. Các số này là mẫu tức thời từ `dumpsys meminfo`. Mẫu CPU tiến trình chính không đủ để kết luận tải render riêng của WebView.

Sau kiểm thử, database cô lập có 0 Mission dang dở, Execution ACTIVE, Incident OPEN và phiên sạc active. Kiểm tra nhất quán không ghi bất thường. Mobile đạt nghiệm thu trong phạm vi điện thoại thật và Software Runtime với MQTT tắt. Kiểm thử đồng thời ba nền tảng nằm ngoài lượt này.
