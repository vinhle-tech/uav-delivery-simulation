# Bàn giao Windows Desktop và Android Cloud

Hai ứng dụng dùng Backend HTTPS tại `https://uav-backend-production-fa7e9c9f.up.railway.app`. Web đối chiếu tại [uav-delivery-system.vercel.app](https://uav-delivery-system.vercel.app/). Bản Cloud dùng chung Shared React Client và giao diện trắng 70%, xanh biển nhẹ 30%.

## Artifact và cách chạy

- **Windows portable.** Thư mục `apps/desktop/out/cloud/UAV Delivery System-win32-x64/`. Mở `UAV Delivery System.exe`, giữ toàn bộ thư mục khi chuyển sang máy khác. Electron nạp React và Cesium từ gói portable. Máy chạy chỉ cần Internet để truy cập Backend và bản đồ.
- **Android APK debug.** File `.local-backups/cloud-native-20261229/android/UAV-Delivery-System-Cloud-debug.apk`. Application ID `vn.uavdelivery.system`, version `0.1.0` (code 1), min SDK 26, target SDK 37. Chứng chỉ debug v2 khớp bản local đã nghiệm thu. Build dùng SDK, Gradle cache và keystore debug trên ổ D. Đã bảo toàn APK local.

Cài Android qua một trong hai cách. Chép APK sang máy, mở bằng ứng dụng Files và cấp quyền cài ứng dụng cho nguồn đó nếu Android yêu cầu. Hoặc kết nối USB để cài đè bằng ADB rồi rút USB. Ứng dụng tiếp tục kết nối qua Wi-Fi hoặc 4G, không cần ADB reverse. [Android Debug Bridge](https://developer.android.com/tools/adb)

```powershell
& 'D:\Android\Sdk\platform-tools\adb.exe' install -r '.local-backups\cloud-native-20261229\android\UAV-Delivery-System-Cloud-debug.apk'
```

## Kết quả build và kiểm thử

| Mục | Kết quả |
| --- | --- |
| Windows x64 portable | PASS với Electron 45.5.0. Toàn bộ thư mục portable 386.066.771 byte. EXE 250.417.664 byte, SHA-256 `e92be595813256fcbb5fe1a38bb2f20d25c0cb31f350ebb1175e9160bdf96a51`. ASAR SHA-256 `b93a5931b0e969471758fa5535655f6b229eafc0c2aadb9c2fd9663d65870023`. |
| Desktop runtime | PASS trên đúng EXE cuối. ADMIN login/logout, REST trả ba UAV và Point A–E, Cesium WebGL, Socket.IO và đồng bộ Fleet sau khi ngắt rồi phục hồi mạng trong renderer. Quan sát 0 request tới localhost. Các luồng tạo đơn, START, Charging và Recovery chưa được chạy lại trong lượt build này. |
| Android build | PASS. Vite production build, Capacitor sync và Gradle `assembleDebug` thành công. APK 10.441.374 byte, SHA-256 `ad490dd26f0fa83a3adc7b2a4ad4a27ca98fbedf285e7c4551e797aaf7ebe71f`. Có đủ React và bốn nhóm tài nguyên Cesium. Chứng chỉ debug v2 trùng bản đã nghiệm thu, SHA-256 `c3f09aa5f9d805ef8ccb238d9b6467e8a9eb3439eeaef68260611c6123d6e610`. |
| Quét hai gói cuối | PASS với 12 giá trị đối chiếu, kiểm JWT theo mẫu và kiểm tên file nhạy cảm. Native Cloud build đã loại token Ion mặc định có sẵn trong dependency Cesium vì bản đồ dùng OpenStreetMap. Không đưa JWT, credential MQTT hay PostgreSQL từ cấu hình vào bundle. |
| Hồi quy | Client unit 21/21 PASS và TypeScript typecheck PASS. Bài viewport cục bộ dừng ở preflight fixture trước khi truy cập DB vì bài đó yêu cầu bản loopback. Chờ kiểm thử viewport Android trên điện thoại thật. |

Gradle 9.8.2 có cảnh báo API sẽ lỗi thời với Gradle 10. Bản APK hiện dùng profile debug và định danh cũ để hỗ trợ cài đè. Build Android phải dùng `ANDROID_USER_HOME=D:\Android\User` để chọn đúng keystore đã nghiệm thu.

## Cloud Integration Testing sau bàn giao

1. Mở Web, Desktop và Android trên mạng Internet. Đăng nhập ADMIN Cloud, đối chiếu ba UAV, Station-01, năm điểm giao hàng, bản đồ Cesium và giao diện sáng. Trên Android, kiểm tra khi điện thoại dùng Wi-Fi rồi chuyển sang 4G. Đối chiếu offline, reconnect và Fleet sau khi mạng phục hồi.
2. Khi được duyệt chạy một ca kiểm thử mới, xác nhận EMQX không có phiên ESP32 UAV-01 cạnh tranh. Mở đúng một Wokwi Web với bản firmware Cloud riêng tư đã kiểm checksum. Đối chiếu telemetry v2, bootId, seq, ONLINE và IDLE trên các nền tảng. [Chuẩn bị Wokwi Cloud](cloud-mqtt-integration.md)
3. Với đầy đủ preflight, dùng Web tạo đơn Point B và START. Dùng Desktop điều khiển khoang khi đã tới điểm giao, sau đó dùng Android xác nhận bàn giao. Đối chiếu ACK, trạng thái Mission, gói hàng, đúng một Delivery Confirmation và UAV-01 về Station-01. Chỉ thao tác Charging hoặc Recovery tại trạm khi điều kiện nghiệp vụ tương ứng thỏa.
4. Kết thúc nghiệp vụ qua UI, xác minh không còn Execution ACTIVE, Incident OPEN hoặc phiên sạc active ngoài chủ đích, rồi đóng Wokwi. Ghi kết quả từng nền tảng trước khi chuẩn bị RC3.

**Android native chưa nghiệm thu.** Nghiệm thu điện thoại thật và kiểm thử đồng thời ba nền tảng thuộc lượt sau.

## Sửa lỗi tile OpenStreetMap trên Desktop Cloud

**Desktop Cloud map PASS.** Cùng phiên bản dữ liệu Cloud, bản cũ vẽ ảnh “403 Access blocked” lên bản đồ, dù request tile nhận HTTP 200. Bản sửa hiển thị đường phố Hoàn Kiếm thật, đủ Station-01, UAV-01, Point A–E và tuyến Station-01 → Point B. OSMF giải thích rằng bộ lọc chính sách có thể trả ảnh chặn dưới mã HTTP 200 và cung cấp header `x-blocked`. [Chính sách tile OSMF](https://operations.osmfoundation.org/policies/tiles/) · [Thông báo kỹ thuật OSMF](https://community.openstreetmap.org/t/technical-updates-to-the-tile-openstreetmap-org-service-openstreetmap-org-standard-layer/133421)

| Quan sát | Desktop cũ | Desktop đã sửa |
| --- | --- | --- |
| URL mẫu | `https://tile.openstreetmap.org/1/0/0.png` | Cùng URL |
| User-Agent gửi thực tế | Chuỗi mặc định Electron dạng `Mozilla/5.0 … UAVDeliverySystem/0.1.0 Chrome/156… Electron/45.5.0 Safari/537.36` | `UAVDeliverySystem/0.1.0 (+https://uav-delivery-system.vercel.app/)` |
| Referer và cache request | Không gửi Referer, Cache-Control hoặc Pragma | Không gửi các header này. Giữ cache Chromium mặc định. |
| HTTP và nội dung | 200, `image/png`, ảnh chặn. Response `Cache-Control: no-cache`. | 200, `image/png`, tile bản đồ thật. Ví dụ `Cache-Control: max-age=92257, stale-while-revalidate=604800, stale-if-error=604800`, có `Expires` và `ETag`. Mở lại cùng profile cho thấy Chromium phục vụ tile từ disk cache. |
| Attribution | “Data attribution” thu gọn | `© OpenStreetMap contributors` hiện trên bản đồ, liên kết trang bản quyền mở bằng trình duyệt hệ thống. |

Bằng chứng trước/sau xác định User-Agent mặc định là yếu tố gây chặn có thể tái hiện ở bản Desktop cũ. Kiểm tra trên một khung nhìn thực tế. Các ca zoom, pan, HTTP 403 và HTTP 200 kèm `x-blocked` dùng tile mô phỏng để tránh gửi thêm lượt thử tương tác lên máy chủ OSM. Với lỗi nguồn tile, bản Desktop hiển thị nền sơ đồ cục bộ và giữ nguyên marker, tuyến bay, điều khiển camera và Socket.IO. Ảnh nghiệm thu trong `.local-backups/cloud-native-20261229/` gồm `osm-before-fix.png`, `osm-live.png`, `osm-offline.png` và `osm-blocked-image.png`.

Kiểm thử sau sửa đạt 21/21 Client unit test và TypeScript. Web Vercel hiện tại đã kiểm tra đăng nhập, Fleet, Socket.IO và phản hồi tile bản đồ thật. APK Android giữ nguyên SHA-256 đã bàn giao. ADB không thấy thiết bị trong lượt này nên chỉ xác minh hồi quy tĩnh Android. Không redeploy Vercel hoặc build lại APK.

Bản sửa Desktop nằm tại `apps/desktop/out/cloud-osm-fix/UAV Delivery System-win32-x64/`. EXE `UAV Delivery System.exe` có SHA-256 `0e29a9825ee7be7b21cc0c7af05dd9e7a68357cb7bc02e07d5a9698a2b594503`. ASAR SHA-256 `c880e35dd5d816888e317316d1d8aa844ce66a08838133f545827f3ac65e7b54`. Dùng toàn bộ thư mục portable. Chưa đóng gói RC3.

Nếu OSM tiếp tục giới hạn việc sử dụng, giữ nền sơ đồ cục bộ và đánh giá OpenFreeMap. Dịch vụ cung cấp vector tiles công khai miễn phí, không cần tài khoản hoặc API key, nhưng cần renderer hỗ trợ vector tiles và attribution phù hợp để tích hợp. Đây không phải URL raster thay trực tiếp vào Cesium. [OpenFreeMap](https://openfreemap.org/)
