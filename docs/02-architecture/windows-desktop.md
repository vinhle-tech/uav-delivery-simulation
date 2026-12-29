# UAV Delivery System trên Windows

## Kiến trúc

`apps/desktop` chứa Electron Main Process, preload, công cụ build và Playwright Electron smoke test. Renderer là bản React, TypeScript và Cesium từ `apps/client`. Web và Desktop dùng chung REST client, Socket.IO, phân quyền và điều khiển Mission. Token nằm trong bộ nhớ phiên React. Đóng ứng dụng yêu cầu đăng nhập lại khi mở.

Backend Phase 3 chạy riêng, dùng cấu hình PostgreSQL và MQTT hiện có. Desktop gọi REST và dùng một kết nối Socket.IO sau đăng nhập. Khi Socket.IO kết nối lại, Dashboard đánh thức vòng polling sẵn có để đọc lại Backend. Khi dữ liệu cũ, Dashboard khóa điều khiển. Lỗi mạng không tự phát lại lệnh Mission.

Renderer production được phục vụ tại `uav-desktop://app/` từ `app.asar` hoặc bản renderer cục bộ. Backend CORS và Socket.IO cho phép chính xác origin này cùng các origin Web cục bộ hiện có. Preload chỉ cung cấp Backend origin đã kiểm tra. BrowserWindow bật sandbox, context isolation và web security, tắt Node integration. CSP production giới hạn scripts vào bundle, kết nối API vào origin đã cấu hình và giữ OpenStreetMap cho bản đồ. Mission Map dùng `CesiumWidget` từ Cesium Engine để giữ WebGL và marker trên Desktop. Cấu hình này cho phép WebAssembly của Cesium trong khi CSP vẫn chặn JavaScript eval của bộ widgets Knockout. Điều hướng từ Renderer, popup, webview, tải xuống và yêu cầu quyền đều bị chặn. TLS và CORS tiếp tục do Chromium thực thi.

Dependency mới thuộc riêng `apps/desktop`: Electron 45.5.0, Electron Packager 20.3.1, Electron Fuses 2.1.3 và Playwright Test 1.65.1. Các phiên bản được khóa trong `apps/desktop/package-lock.json`. Môi trường tích hợp là Windows x64, Node 24.16.0 và npm 11.13.0. Bản đóng gói tắt RunAsNode và NODE_OPTIONS, bắt buộc tải ứng dụng từ ASAR. [Electron Security Checklist](https://www.electronjs.org/docs/latest/tutorial/security) · [Electron Fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)

## Chạy và đóng gói

Chạy tại thư mục gốc bằng PowerShell. Cài dependency nếu checkout mới và khởi động một Backend trong terminal riêng.

```powershell
npm.cmd --prefix apps/client ci
npm.cmd --prefix apps/server ci
npm.cmd --prefix packages/simulation-core ci
npm.cmd --prefix packages/simulation-core run build
npm.cmd --prefix apps/desktop ci
npm.cmd --prefix apps/server start
```

Backend URL mặc định là `http://127.0.0.1:3000`. Có thể đặt `$env:UAV_DESKTOP_BACKEND_URL = 'http://127.0.0.1:3108'` trong terminal trước khi mở Electron. Giá trị phải là origin HTTPS hoặc HTTP loopback. Khi dùng HTTPS từ xa, Backend đó phải cho phép Desktop origin và dùng chứng chỉ được Chromium tin cậy.

```powershell
npm.cmd --prefix apps/desktop run dev
npm.cmd --prefix apps/desktop run build
npm.cmd --prefix apps/desktop start
npm.cmd --prefix apps/desktop run package:win
```

Dev khởi động Vite tại cổng 5173 và đóng Vite khi Electron thoát. Production dùng `apps/desktop/renderer`, chạy độc lập với Vite. Lệnh package tạo thư mục portable `apps/desktop/out/UAV Delivery System-win32-x64`. Mở `UAV Delivery System.exe` trong thư mục đó và giữ các file đi kèm. Bản portable cục bộ chưa ký số, có thể bị SmartScreen cảnh báo. Installer chưa được tạo.

Tool đóng gói chỉ nhận Main, preload, cấu hình URL, metadata và React/Cesium build. Vite Desktop tắt đọc `.env` và tắt chuyển biến môi trường từ shell sang React. Launcher chỉ chuyển Backend URL cùng các biến Windows cơ bản khi spawn Electron. Giữ các thư mục `renderer` và `out` ngoài Git.

## Kiểm thử

Sau khi package, chạy `npm.cmd --prefix apps/desktop test`. Có thể thêm `-- dev` hoặc `-- production packaged` để chọn chế độ. Smoke test dùng Playwright Electron và một Backend trên cổng 3108 với MQTT tắt. Dùng `npm.cmd --prefix apps/desktop test -- web` để chạy ca hồi quy Web thật qua Chromium và Backend fixture trên cổng 3000. Mỗi lượt tạo database cô lập mới có tiền tố `uav_delivery_charging_isolated_desktop_` và dùng tài khoản fixture ngẫu nhiên. Cần PostgreSQL cục bộ với quyền tạo database. Tiến trình test đóng Backend, Vite và Electron do chính nó tạo. Database cô lập được giữ để đối chiếu. [Playwright Electron API](https://playwright.dev/docs/api/class-electron)

Các ca phần cứng tiếp tục dựa vào bằng chứng nghiệm thu Hybrid. Chất lượng hiển thị nền bản đồ OpenStreetMap phụ thuộc kết nối mạng và GPU của máy chạy ứng dụng.

### Kết quả ngày 2026-12-02

| Ca | Kết quả thực tế |
|---|---|
| Electron dev | PASS. Đăng nhập, ba thẻ UAV, Socket.IO và Cesium tạo được ngữ cảnh WebGL. |
| Electron production và executable portable | PASS. Cả hai chạy với Renderer đóng gói, không mở Vite. Đăng nhập, ba thẻ UAV, Socket.IO và WebGL đều đạt. |
| Mất Backend và reconnect | PASS. Sau khi dừng Backend, giao diện báo ngắt và khóa điều khiển với dữ liệu cũ. Khi Backend hoạt động lại, Socket.IO kết nối lại và Dashboard đọc dữ liệu mới. |
| Charging | PASS. UAV-03 tăng pin rồi dừng qua UI. UAV-02 sạc từ mức seed 35% tới mục tiêu bằng Backend Scheduler. Fixture dùng tốc độ sạc 100%/phút trên database cô lập. |
| Hai Software Mission | PASS. UAV-02 `mis-dc2b56dc` và UAV-03 `mis-647c8bba` cùng EN_ROUTE. PAUSE UAV-02 giữ vị trí trong khi UAV-03 tiếp tục. Sau RESUME và bàn giao, cả hai COMPLETED, Order DELIVERED và mỗi Mission có một xác nhận. |
| Web regression | PASS. Chromium mở Web qua Vite, đăng nhập Backend thật trên database cô lập, hiển thị ba UAV, kết nối Socket.IO và mở Cesium WebGL. Smoke Playwright độc lập, 16 test Client, 23 test Backend có liên quan và TypeScript đều đạt. |
| Security review | PASS trong phạm vi tích hợp. CORS chỉ cho các origin đã đăng ký. Production có CSP, preload chỉ chứa Backend origin và chặn popup. Fuses và 403 mục trong ASAR đã được rà soát. Kiểm tra dấu vết bí mật cục bộ và dữ liệu thử nghiệm trong ASAR đạt. |
| Kiểm tra Phase 3 | Chỉ đọc. Hai UAV đầu AVAILABLE 100%, UAV-03 AVAILABLE 85%, kiểm tra nhất quán vẫn chỉ có ngoại lệ Order legacy đã duyệt. |

Ca dev và nghiệp vụ dùng `uav_delivery_charging_isolated_desktop_1796189373845`. Ca production, executable và Web dùng `uav_delivery_charging_isolated_desktop_1796189500050`. Các cửa sổ Electron được chạy tuần tự. Firmware, Wokwi và cấu hình MQTT giữ nguyên.

### Tài nguyên

Mẫu khoảng một giây trên Windows x64. Tổng working set Electron cộng từ bốn tiến trình Electron khi mở. Working set có thể tính trùng trang bộ nhớ dùng chung. CPU host gồm các tiến trình khác và chỉ phản ánh các mốc lấy mẫu.

| Mốc ca dev | CPU host | RAM host đã dùng | Working set Electron | CPU theo Electron |
|---|---:|---:|---:|---:|
| Trước khi mở | 4,63% | 12.454 MiB | 0 MiB | 0% |
| Hiển thị Cesium | 39,31% | 13.594 MiB | 891 MiB | 20,82% |
| Hai UAV software đang bay | 64,36% | 13.158 MiB | 784 MiB | 1,60% |
| Sau khi đóng | 29,12% | 12.615 MiB | 0 MiB | 0% |

Reconnect và đóng ứng dụng đã được kiểm tra trong smoke test. Chưa chạy đo dài hạn để kết luận về rò rỉ bộ nhớ.
