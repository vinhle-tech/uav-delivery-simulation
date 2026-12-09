# Final Regression trên phiên bản năm điểm giao hàng

Ngày 07/12/2026, Windows, PostgreSQL 18.7. Checkpoint dependency `6b79931`, checkpoint chức năng `5128d07`. Bằng chứng mới tại `.local-backups/final-regression-five-points-20261207/`. Backup, HBA, ma trận quyền và snapshot ở thư mục Git ignore riêng `.local-backups/final-regression-five-points-20261207-secure/`, giới hạn ACL cho người thực thi và SYSTEM.

## Phạm vi và fixture

Tái sử dụng `uav_delivery_charging_isolated_points_20261207`, OID **35066**, owner **postgres**, Run ID hồi quy `final-regression-five-points-20261207`. Manifest cũ khớp DB. Mục đích là hồi quy Backend, xác thực, Software Runtime và ba loại client trên phiên bản năm điểm. Chính sách giữ fixture và toàn bộ chứng cứ. Dry-run liệt kê 38 database được bảo vệ và 0 ứng viên cleanup.

Preflight ghi nhận 0 Mission dang dở, Execution ACTIVE, Incident OPEN và phiên sạc active. Đã sao lưu fixture bằng custom archive, **46.895 byte**, SHA-256 `b5d27ca18405189952f0d3b7aa7da64ac992b6331a5276a53ebab13c5ad848d7`. Danh mục và giải mã toàn bộ archive đạt. Chưa restore vào database. Đã lưu snapshot toàn bảng, quyền hiện hành và bản sao HBA trước khi cấp quyền.

Trên fixture, Backend dùng `uav_app` với 129 mục GRANT trực tiếp mô phỏng đúng ma trận Phase 3, gồm `SELECT (name)`. Rule HBA tạm thời chỉ chấp nhận `uav_app` từ `127.0.0.1/32` vào đúng fixture và đứng trước rule reject. Không thay đổi quyền Phase 3 hoặc mật khẩu. Tài khoản DBA chỉ dùng để sao lưu, provision/thu quyền và đối soát.

## Kết quả đã xác nhận

| Hạng mục | Kết quả |
|---|---|
| Dependency | Giữ bằng chứng `npm ci` sạch, lockfile tái tạo được, audit 0 trên ba package. Socket.IO 4.8.4, Engine.IO 6.6.13, adapter 2.5.9, `ws` 8.23.1, override dưới Engine.IO Client. |
| Backend đầy đủ | PASS. Health và kết nối PostgreSQL xác nhận role `uav_app`, đúng fixture; startup, scheduler phần mềm, REST và Socket.IO đã chạy. |
| Recovery khi restart | PASS. Restart khi Mission `mis-9a83e43f` đang EN_ROUTE tạo `BACKEND_RESTART` và INTERRUPTED. Quy trình recovery hiện có kết thúc Mission/Execution thành FAILED, Incident RESOLVED, Order DELIVERY_FAILED, không tạo confirmation. Audit `MANUAL_TEST_RECOVERY` và `SOFTWARE_DOCK_RECOVERED` ghi nhận đúng UAV-02; snapshot giữ nguyên qua xử lý. Lệnh kiểm thử ban đầu kỳ vọng HTTP 200 cho dock recovery, API trả 201. Kiểm tra DB chỉ đọc xác minh thao tác và audit đã hoàn thành. |
| Authentication | AST của diff Auth trùng checkpoint. Login ADMIN/OPERATOR, sai mật khẩu, JWT sai/hết hạn, refresh, logout 204 và token bị thu hồi 401 đã kiểm tra. Socket không token bị từ chối. Socket có token nhận sự kiện và kết nối lại. |
| MQTT Backend | PASS sau sửa lỗi reconnect. MQTT.js tự subscribe trước handler khiến handler không nhận đủ kết quả để đặt readiness. Bridge tắt auto-resubscribe của thư viện và giữ handler hiện có chờ SUBACK. Kết nối đầu và reconnect qua TLS 1.3 đều nhận SUBACK `[0,0]` cho `telemetry` và `ack`, readiness trở về true. Dùng cấu hình Backend hiện tại và namespace lab. Probe publish 0 và đã đóng phiên. Không chạy lại ma trận ACL. |
| Software Runtime | PASS với UAV-02 đến D (`mis-4a288ec4`) và UAV-03 đến E (`mis-8e937fee`) cùng lúc, bằng role `uav_app`. Hai route khác nhau. PAUSE một UAV giữ vị trí, UAV kia tiếp tục. RESUME, giao hàng, một confirmation mỗi Mission, về Station-01, COMPLETED và sạc UAV-02 đạt 100%. Phân công lại Order bị 409. |
| Web | PASS login/logout, năm điểm, tạo Order D, Cesium canvas, điều khiển Mission, reload và Socket.IO. Tái sử dụng bằng chứng snapshot map của chính phiên bản này về năm marker và hai tuyến, TypeScript và production build output riêng. |
| Desktop build | PASS, Electron 45.5.0 và ASAR có Cesium. SHA-256 EXE `ed5460ec3be9fd9da7db160b131021e27e78cf0ec558b19c12786aaddc624517`. Bản EXE cũ giữ riêng. |
| Android build | PASS, Capacitor sync và Gradle. Debug app ID `vn.uavdelivery.system`, SDK 26–37, React/Cesium assets, endpoint `127.0.0.1:3000`. Bảo toàn APK cũ. Lần cài đầu bị từ chối do chữ ký khác, đã kiểm tra và build lại bằng debug keystore gốc trên ổ D. |
| Desktop runtime | PASS trên EXE thực. Đăng nhập, Fleet, dropdown năm điểm, tạo Order E, Cesium, Socket.IO và Mission Control nhận PAUSE. UI báo offline khi Backend dừng, reconnect khi Backend lên lại, đóng/mở và đăng nhập lại đạt. |
| Android native | PASS trên điện thoại USB. Đã cài cập nhật APK ký bằng keystore gốc mà không gỡ ứng dụng. Login, dropdown năm điểm, tạo Order B, Fleet, Cesium, hai lần phân công, Mission Control nhận PAUSE, Socket.IO reconnect. Sau lệnh về Home và mở lại ứng dụng, màn điều phối truy cập được và Socket.IO sẵn sàng. APK dùng cho máy thật có **10.438.974 byte**, SHA-256 `e2135d57752e0184751987cf4b88dd28e196d1a05c559f1f2c6dfcae54942a66`. |
| Đồng bộ đa nền tảng | PASS. Web tạo Order D và gửi START cho UAV-02. Desktop tạo Order E. Android phân công cả hai Order. Desktop và Android nhận PAUSE của UAV-02 trong khi UAV-03 tiếp tục cập nhật. Hai Mission `mis-3ae8fcc3` và `mis-606f6c61` hoàn thành, mỗi Mission một confirmation, hai UAV về Station-01 và UAV-02 sạc đến 100%. Tái mở/reconnect sau restart Backend không đổi snapshot đã hoàn thành. Bằng chứng `runtime-cross-platform.json`. |

Lượt đồng bộ đầu tiên bị preflight từ chối vì pin UAV-03 thấp sau các lượt bay. Lượt đạt dùng API sạc chuẩn để đưa cả hai UAV về 100% trước phân công, giữ nguyên ngưỡng và thuật toán. Lượt chạy lại cũng chờ trang Electron sẵn sàng và dùng chế độ CDP tương thích WebView. Các điều chỉnh này nằm trong harness.

## Quản lý dữ liệu, quyền và checkpoint

Sau lượt tích hợp và recovery, fixture còn 0 Mission chưa kết thúc, 0 Execution ACTIVE, 0 Incident OPEN và 0 phiên sạc active. Đã đóng Backend và client thử nghiệm. Đã thu hồi đúng 129 GRANT, gỡ dòng HBA có tag và reload. Bản HBA sau dọn dẹp khớp SHA-256 trước thử. Kết nối `uav_app` vào fixture bị từ chối với `28000`, kết nối Phase 3 vẫn hoạt động trong READ ONLY. Snapshot Phase 3, fixture MP-13 và danh mục 38 database trước/sau giữ nguyên, gồm `ord-45773963` và `ord-793db211`. Manifest vòng đời `fixture-lifecycle-manifest.json` đánh dấu giữ fixture và chứng cứ. Kết quả dọn dẹp cuối nằm trong `final-database-verification.json`. Không DROP.

Backend unit **101/101** và TypeScript typecheck đạt trong lượt hồi quy. Ngày 09/12/2026, test `hardware-mqtt-reconnect.test.cjs` xác nhận bridge chờ đủ hai SUBACK khi kết nối, giữ readiness false nếu một topic bị từ chối, và khôi phục readiness ở lần reconnect thành công. SUBACK không biến thiết bị thành ONLINE nếu thiếu telemetry mới. Suite Backend **102/102 PASS**, nhóm bridge, device state, flight sync và hardware orchestrator **29/29 PASS**.

Probe lại EMQX ngày 09/12/2026 xác nhận hai CONNECT qua TLS 1.3, hai SUBACK `[0,0]`, readiness lần lượt true → false → true → false sau khi đóng. Probe không publish và không khởi động Wokwi.

Checkpoint dependency, điểm giao và bản sửa MQTT reconnect được tách riêng. Bản sửa MQTT chỉ đổi `resubscribe` để callback subscribe của bridge làm nguồn duy nhất xác định readiness sau SUBACK. ACK, heartbeat, STALE và Failsafe giữ nguyên. Authentication formatting, backup, firmware và những thay đổi ngoài phạm vi không được stage. Không push.

Hardening B giữ ngoại lệ được chấp nhận, kiểm tra credential trong BIN/ELF **FAIL WITH ACCEPTED RISK**. PostgreSQL superuser rotation **NOT RUN**. Firmware mới runtime và Hardware Runtime tới điểm mới **NOT RUN**. Multi-platform SIT lịch sử **14/15 PASS**, MP-13 **FAIL, tạm hoãn**. Trước packaging, loại artifact firmware chứa credential và các backup/test profile khỏi gói. Nghiệm thu Hardware Runtime theo lượt riêng.
