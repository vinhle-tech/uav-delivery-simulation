# Remember Me trên Web, Desktop và Android

Checkbox **Ghi nhớ đăng nhập trong 7 ngày** dùng chung giao diện đăng nhập. Bỏ chọn giữ phiên trong bộ nhớ. Khi chọn, thời hạn được PostgreSQL chốt lúc tạo phiên, tối đa 168 giờ. Mỗi lần refresh xoay token với cùng thời hạn. Backend vẫn tra phiên hiện hành để xác minh access token và role. Khôi phục gặp lỗi mạng cho phép thử lại mà không xóa kho phiên.

| Nền tảng | Vị trí lưu | Cơ chế |
| --- | --- | --- |
| Web | Cookie first-party `__Host-uav-remember` trên Web Vercel | `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, hết hạn tuyệt đối. Vercel rewrite ba endpoint `/api/auth/browser/*` đến Railway. Backend yêu cầu Origin chính xác, JSON, header `X-UAV-Session` và từ chối Fetch Metadata cross-site. REST Fleet và Socket.IO vẫn kết nối Railway trực tiếp bằng access token trong bộ nhớ. |
| Windows | File mã hóa trong user profile của Electron | Electron `safeStorage` bất đồng bộ với kho khóa do Windows bảo vệ. IPC chỉ dành cho frame chính thuộc `uav-desktop://app/`. |
| Android | Private SharedPreferences chứa ciphertext | Khóa AES-GCM đặt trong Android Keystore. Capacitor bridge chỉ gọi đọc, ghi hoặc xóa bản ghi phiên được giới hạn kích thước. |

Web dùng Web Locks để tuần tự hóa refresh giữa các tab. Sau lỗi truyền tải giữa lúc rotate, client có thể gửi lại cùng mã yêu cầu để khôi phục kết quả đã commit. Mã yêu cầu có thể lưu trong localStorage, còn access token và refresh token thực không được ghi vào đó. Refresh token cũ với mã khác bị từ chối. Logout đã xác nhận thu hồi phiên trên server và xóa cookie hoặc bản ghi mã hóa tương ứng.

## Kết quả nghiệm thu kỹ thuật

- **API và PostgreSQL cô lập.** 108 bài Backend unit PASS, 23 bài Client PASS và TypeScript PASS. Bảy bài DB Mission, Charging, Hardware Charging và Hybrid Runtime PASS trên PostgreSQL fixture cổng 55497. Instance fixture đã dừng. Không cần migration hoặc thay đổi grant.
- **Playwright cô lập.** PASS cho hai lựa chọn đăng nhập, reload hai tab cùng lúc, kiểm thuộc tính cookie và CSRF, thời hạn giữ nguyên, thử lại cùng mã rotate khi đáp ứng bị thất lạc, mất Backend, restart Backend, mở lại trình duyệt, logout và từ chối phiên hết hạn.
- **Railway Cloud.** Backend mới `5aeb7919-3beb-40c3-b564-0477e76dba91`, một runtime. Trước bàn giao có 0 Mission dang dở, 0 Execution ACTIVE và 0 Charging Session active. API READY và MQTT Bridge READY. Deployment PostgreSQL và biến MQTT hiện hữu được giữ nguyên.
- **Vercel Cloud.** [Web chính thức](https://uav-delivery-system.vercel.app/) PASS cho login thường, login ghi nhớ, reload, đóng/mở lại Chromium, khôi phục Fleet và Socket.IO, logout và mở lại về màn hình đăng nhập. Cookie có domain chính thức của Web. Kiểm tra thêm ba phiên API độc lập bằng Web và hai origin native. Web logout thu hồi đúng phiên Web, hai phiên native tiếp tục hợp lệ trước khi được dọn.
- **Windows Cloud.** Chạy đúng EXE cuối. PASS cho phiên tạm, kiểm ciphertext trên đĩa, đóng/mở và khôi phục Fleet/Socket.IO, logout xóa file và mở lại về màn hình đăng nhập. Bản thử đầu dùng safeStorage đồng bộ và lỗi giải mã sau khi dừng tiến trình. Artifact bàn giao đã chuyển sang API bất đồng bộ và vượt qua kiểm thử mở lại.
- **Android Cloud.** Build React production, Capacitor sync, Gradle `assembleDebug` và xác minh chữ ký PASS. Đã kiểm plugin Keystore trong APK. Application ID `vn.uavdelivery.system`, checksum chứng chỉ debug khớp bản local. ADB không có thiết bị, nên đóng/mở, background/foreground và kiểm thử ba thiết bị thực tế còn chờ nghiệm thu.

## Artifact bàn giao

| Artifact | Vị trí trong repository | SHA-256 |
| --- | --- | --- |
| EXE Windows x64 | `apps/desktop/out/cloud-remember/UAV Delivery System-win32-x64/UAV Delivery System.exe` | `8e6a1b11fdcbb2bd69dab40fc8a61c8034c60f937ecd115330a877794d87db94` |
| Android APK debug | `.local-backups/remember-release-20261229/UAV-Delivery-System-Cloud-Remember-debug.apk` | `ab8a30c87eb0cdd0e61b23545c2441fb8f4e6762fc519ae8c58440a2b9f92083` |

Hai gói đã quét 12 giá trị credential đối chiếu, mẫu JWT và tên tệp nhạy cảm. APK dùng cùng chứng chỉ debug nên hỗ trợ cài đè bằng `adb install -r` hoặc mở file APK trên điện thoại. Khi chạy bản portable, giữ nguyên cả thư mục chứa EXE. Bản Desktop giữ sửa User-Agent, cache và fallback OpenStreetMap. Chưa đóng gói RC3.
