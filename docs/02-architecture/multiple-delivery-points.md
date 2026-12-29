# Năm điểm giao hàng thiết lập trước

## Triển khai trên nhánh feature/phase3

Backend có `GET /api/delivery-points` cho ADMIN/OPERATOR và Execution trả thêm `delivery_point_id`. Shared Client đọc danh mục khi vào màn hình, cho phép tải lại khi lỗi, dùng cùng ID khi tạo Order và hiển thị đích trên Order, Mission Control và Cesium. Marker catalog và tuyến đã lưu của execution là các entity riêng để tọa độ lịch sử vẫn lấy từ config.

Seed `database/seeds/004_delivery_points.sql` đi cùng migrator và dùng được cho DB mới hoặc DB đã migrate. Ngày 07/12/2026, Phase 3 OID 16670 đã được sao lưu rồi bổ sung B–E và quyền `SELECT (name)` cho `uav_app` trong cùng transaction. Phạm vi SQL lấy từ hai script đã duyệt trong `database/scripts/`. Danh mục năm điểm được xác minh bằng kết nối mới `uav_app` chỉ đọc và endpoint HTTP riêng. [Biên bản triển khai và kiểm thử](../07-testing/multiple-delivery-points-test-results.md)

## Kết luận audit

Phase 3 đã hỗ trợ nhiều điểm đến ở lớp dữ liệu và bộ lập tuyến. Backend nhận `deliveryPointId` của một điểm có trong danh mục và tạo tuyến từ tọa độ của Order tương ứng. Hiện chỉ thấy Point A vì seed và database Phase 3 có đúng một điểm, API chưa có danh mục điểm giao, còn Shared Client khóa dropdown và gửi cố định `point-a`.

Phạm vi tối thiểu gồm bốn phần: dữ liệu danh mục, API danh mục, Shared React Client và quyền đọc tên điểm. Giữ Station-01, ba UAV và cách chọn runtime hiện tại. Mỗi Mission phục vụ một Order và trở về trạm. Triển khai năm điểm này không cần đổi schema, bộ điều khiển bay, firmware, MQTT hoặc mã adapter Desktop/Android.

## Schema và dữ liệu thực tế

Đối chiếu ERD, migration 001/003/004, seed 001 và catalog qua transaction chỉ đọc trên `uav_delivery_phase3_test`.

| Dữ liệu | Lưu trữ và ràng buộc |
|---|---|
| Trạm, điểm giao và tọa độ | `stations` và `delivery_points` có khóa chính `id`, tên, latitude/longitude và CHECK miền tọa độ. Cả hai bảng có thể lưu nhiều dòng. Schema hiện chưa có cột độ cao điểm đến. |
| Order | `orders.delivery_point_id` là FK bắt buộc tới `delivery_points.id`. Một Order có một điểm giao. Nhiều Order có thể trỏ cùng điểm. `weight_kg` dương. Schema hiện không có người nhận riêng. `created_by` là người tạo, không phải người nhận. |
| Mission | `missions.order_id`, `drone_id`, `station_id` là FK bắt buộc. `station_id` được sao từ trạm của UAV lúc phân công; đích được lấy qua Order. Hai unique index từng phần khóa một Mission chưa kết thúc cho mỗi Order và mỗi UAV, kể cả `INTERRUPTED`. |
| Waypoint và tuyến | Không có bảng route riêng. `waypoints` chứa `x_m/y_m/altitude_m` theo Mission, unique theo số thứ tự. Runtime hiện từ chối tuyến có waypoint đã lưu do chưa định nghĩa hệ quy chiếu. Tuyến mặc định tính theo tọa độ địa lý và tạo midpoint theo từng Mission. |
| Lịch sử | Khi START, `mission_executions.config` lưu home, delivery và waypoint, còn `snapshot` lưu trạng thái và vị trí mô phỏng. Lệnh sau START đọc config đã lưu. `mission_commands` có PK theo Mission và command ID; `delivery_confirmations.mission_id` có UNIQUE. |

Tại thời điểm audit, Phase 3 có `station-01` **21.0285, 105.8542**, `point-a` **21.0300, 105.8600**, 26 Order tham chiếu Point A, 0 waypoint rời và 23 execution có đủ dữ liệu tuyến trong config. Cả ba UAV đặt tại Station-01, cùng model Q1 (6,00 m/s, tải tối đa 1,50 kg). Lúc đọc, UAV-01/02/03 đều AVAILABLE với pin lần lượt 100%, 100%, 85%. Đây là trạng thái DB; preflight phần cứng vẫn cần trạng thái ESP32 trực tiếp.

**Dữ liệu triển khai.** Bổ sung file seed mới, ví dụ `database/seeds/004_delivery_points.sql`, bằng bốn INSERT định danh cố định. Catalog phải kiểm tra va chạm ID và tọa độ trước khi áp dụng trên DB đã có lịch sử. Chạy seed idempotent và kiểm tra đủ năm dòng; giữ nguyên `station-01` và `point-a`. Đăng ký seed mới như bước dữ liệu áp dụng cả cho DB mới lẫn DB đã migrate. Các seed cũ được ghi checksum, nên giữ nguyên file cũ. Nhập tên/SĐT người nhận riêng cho từng Order sẽ cần quyết định dữ liệu độc lập và migration cộng thêm; phiên bản tối thiểu hiển thị thông tin điểm nhận từ catalog.

## Tuyến đề xuất và mô hình năng lượng

Tọa độ B–E là điểm ảo cho đồ án. Khoảng cách là Haversine theo tọa độ, không phải tuyến bay khảo sát. Dùng `buildMissionConfig` và simulation-core hiện có, với tải 0,8 kg, hành trình 6 m/s, lên/xuống 3 m/s, cao độ mô hình 12 m ở hai đầu và 45 m hành trình. Khoảng cách tuyến đi qua midpoint làm tròn giống khoảng cách trực tiếp ở cả năm điểm. Thời gian là thời gian mô hình đi-về gồm 44 giây lên/xuống, chưa tính bàn giao, tạm dừng, tick làm tròn hay thời gian chờ phần cứng.

| ID | Tên hiển thị đề xuất | Latitude | Longitude | Cao độ điểm (m) | Một chiều (m) | Khứ hồi (m) | Bay đi-về (s) | Pin tiêu hao dự kiến | Pin cần gồm dự phòng |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `point-a` | Point A | 21.0300 | 105.8600 | 12 | 624,7 | 1.249,3 | 252,2 | 18,43% | 48,43% |
| `point-b` | Point B | 21.0307 | 105.8558 | 12 | 295,7 | 591,3 | 142,6 | 11,12% | 41,12% |
| `point-c` | Point C | 21.0260 | 105.8550 | 12 | 290,1 | 580,2 | 140,7 | 11,00% | 41,00% |
| `point-d` | Point D | 21.0290 | 105.8500 | 12 | 439,4 | 878,9 | 190,5 | 14,32% | 44,32% |
| `point-e` | Point E | 21.0258 | 105.8495 | 12 | 572,8 | 1.145,6 | 234,9 | 17,28% | 47,28% |

- Core tính năng lượng bằng thời gian bay × 0,0667 điểm phần trăm/giây + 60 giây chờ bàn giao × 0,002 điểm phần trăm/giây + ngân sách hạ cánh 1,5 điểm. START yêu cầu thêm 30 điểm phần trăm pin dự phòng và kiểm tra bán kính 2.000 m. Tải trọng là điều kiện loại trừ theo giới hạn model/core. Công thức hiện không tăng hệ số tiêu hao theo tải.
- Backend giữ ngưỡng phân công 55% trước START. Cả năm điểm đều qua preflight core ở 55% và tải 0,8 kg. Với Hardware Runtime, preflight còn kiểm tra telemetry v2, pin ADC, IMU, PWM và Cargo Lock; pin gắn vào cấu hình lấy mức thấp hơn giữa DB và thiết bị.
- RETURN_HOME chủ động dùng đường về trực tiếp. Hoàn thành bàn giao đi qua midpoint theo chiều ngược lại. Core tự tính chi phí về thẳng khi EN_ROUTE/PAUSED, tự quay về khi chạm biên dự phòng và áp dụng nhánh lỗi khi không còn đủ pin. Firmware giữ interlock và SAFE_STOP riêng. Cơ chế này không điều phối tránh va chạm hoặc phân luồng cất/hạ cánh.
- Kiểm chứng trong bộ nhớ bằng ba engine có đích A/B/C, pin 85% và tải 0,8 kg, chạy đồng thời theo bước 0,2 giây mô phỏng. Cả ba đến đúng đích, bàn giao và hoàn thành tại Station-01 sau 253,0 / 143,4 / 141,4 giây mô phỏng. Đây là kiểm chứng logic lập tuyến và tính độc lập, chưa phải chứng cứ UAV-01 chạy trên ESP32 hoặc kiểm thử đồng thời đa nền tảng.

## Backend và quyền PostgreSQL

1. Thêm `GET /api/delivery-points` dưới auth hiện có cho ADMIN/OPERATOR. Trả `id`, `name`, latitude và longitude theo thứ tự ổn định. Danh sách hữu hạn lấy từ danh mục; dùng khoảng cách theo trạm và tọa độ điểm. Nếu cần preview năng lượng trước START, dùng cùng bộ tính route hiện có tại Backend và phân biệt preview với preflight thực. Không dùng preview phía trình duyệt để cấp quyền START.
2. Giữ `POST /api/orders` với `deliveryPointId` và `weightKg`. Repository đã kiểm tra ID điểm bằng truy vấn tham số; FK vẫn là lớp kiểm soát cuối. Hệ thống chưa có API chỉnh điểm đến sau tạo. Giữ chính sách này trong phạm vi hiện tại để không thay đổi Order đã phân công và không làm lệch tuyến `READY`.
3. Giữ transaction phân công khóa Order và UAV, kiểm tải, pin, AVAILABLE và commissioning. `flight.repository.js` đã join Mission → Order → điểm giao và Station. START dựng config từ tọa độ của đúng hai đầu; lưu config cố định trong execution. Khi hiển thị lịch sử ưu tiên tọa độ trong snapshot/config, không dựng lại từ danh mục. Nếu muốn lưu luôn tên hiển thị trong lịch sử, thêm metadata tùy chọn vào JSONB, đọc tương thích bản ghi cũ; phiên bản tối thiểu chỉ dùng ID và tra danh mục bất biến.
4. Runtime registry/scheduler phân tuyến theo UAV: UAV-02/03 có Software Runtime, UAV-01 có Hardware Runtime. Scope lệnh, revision và receipt giữ theo Mission; confirmation tạo trong giao dịch, unique theo Mission. Fleet, Incident, Audit, Charging và Recovery tiếp tục dùng hợp đồng hiện tại. Trạng thái sạc hay thiếu dock vẫn chặn phân công theo luật cũ.
5. Catalog trước triển khai xác nhận `uav_app` đã đọc được `delivery_points.id/latitude/longitude`. Phase 3 nay cấp thêm duy nhất `GRANT SELECT (name) ON TABLE public.delivery_points TO uav_app;`. Shared Client dùng ID và tọa độ trạm đã có, nên không cần quyền đọc `stations.name`. Seed chạy bằng DBA/migrator, HBA và quyền ghi runtime giữ nguyên.

## Shared Client và các chỗ cố định

| Nơi | Hiện trạng và đề xuất |
|---|---|
| `apps/client/src/App.tsx` | Form tạo Order có một option `point-a` bị khóa và payload luôn gửi ID đó. Dùng dropdown từ API và khóa submit nếu danh mục chưa tải hoặc lựa chọn không hợp lệ. Hiện tên, tọa độ điểm, Station-01 và khoảng cách ước tính. Dùng điểm đã chọn để xem trước trên bản đồ. Khi hiển thị Order chờ, chi tiết và Mission Control, join theo `delivery_point_id` rồi theo `order_id`; dữ liệu lịch sử thiếu tên có thể hiển thị ID. |
| `apps/client/src/mission/mission-client.ts` | Thêm kiểu catalog/preview; kiểu Order đã có `delivery_point_id`. Chỉ mở rộng kiểu execution nếu Backend bổ sung metadata hoặc preview thực. |
| `apps/client/src/mission/MissionMap.tsx` | Bản đồ đang tạo marker và polyline theo UAV, lấy tuyến từ config execution. Hiển thị được nhiều tuyến của những UAV đang bay. Điểm đến hiện chỉ là marker gắn execution; camera khởi tạo cố định theo tọa độ trạm và tuyến ẩn khi UAV dock/READY. Thêm một marker Station-01 và năm marker catalog ngay khi mở màn hình, dùng màu UAV và nhãn đích cho tuyến đang chạy, vẽ preview READY riêng, nâng độ nổi của UAV được chọn. Giữ kéo, zoom và focus. Có thể hiển thị tuyến kế hoạch theo snapshot/config cả khi UI chưa hiển thị hình học đường về sớm thực tế. |
| `apps/client/src/data/demo.ts`, `data/flightConfigs.ts`, `map/CesiumMap.tsx`, `packages/simulation-core/src/demo-data.ts` | Demo tĩnh có hardcode `point-a`, tọa độ khác Phase 3 (21.0346, 105.8609), waypoint `wp-01..03`, và nhãn `POINT-A`. Đường dẫn App hiện dùng `MissionMap`. Cô lập demo, tránh lấy tọa độ cũ cho catalog sản phẩm. Chỉ cập nhật demo nếu còn được dùng trong nghiệm thu. |
| Cấu hình bay và tài liệu cũ | Độ cao 12/45 m, tốc độ model, 55% phân công, pin dự phòng và thời gian bàn giao là tham số luật mô phỏng. Midpoint trong runtime là công thức, không phải tọa độ cố định. Số 1,2 km trong business-process là ví dụ, không dùng để seed hay kiểm pin. Core hiện không có thời gian bay cố định theo Point A. |

Shared Client hiện tải REST theo đợt, dùng Socket.IO để cập nhật và đồng bộ khi reconnect. Danh mục chỉ đọc theo release, fetch lại khi phục hồi phiên; tránh nạp lại catalog theo mỗi tick. Giữ `mission:updated` và luồng sự kiện hiện hữu. Web, Electron và Capacitor dùng cùng Shared Client nên thay đổi ở một nơi, rồi kiểm thử và đóng gói lại trên ba nền tảng trong lượt triển khai.

## Firmware và MQTT

Backend giữ route, waypoint, thời gian, định danh Mission và trạng thái bàn giao. ESP32 nhận MQTT v2 theo `schemaVersion`, `commandId`, `deviceId`, `bootId`, `type` và `value` cho chế độ bay hoặc Cargo Lock. Sketch không nhận Mission ID, tọa độ, waypoint hay thời lượng bay. Backend điều khiển chuyển chế độ tại mốc của engine; firmware thực thi interlock, PWM, servo và SAFE_STOP, trả ACK theo command ID và phát telemetry v2. Vị trí hiển thị được tính tại Backend từ execution.

Giữ nguyên MQTT namespace, topic, TLS, ACL, credential, ACK, heartbeat, STALE, Failsafe và firmware. Các mode ESP32 và trình tự mở/khóa khoang không thay đổi theo điểm giao. Việc chạy ba mission tách theo UAV, trong đó chỉ UAV-01 đi qua MQTT.

## Thứ tự triển khai và nghiệm thu

| Bước | File dự kiến và kiểm tra |
|---|---|
| 1. Catalogue | Tạo seed mới và đăng ký tại `apps/server/scripts/migrate.cjs`. Thử idempotency trên fixture, bảo toàn tọa độ A và Station-01, checksum migration cũ, cùng lịch sử các Order/Mission. Nếu ID đã tồn tại với tọa độ khác, dừng để đối chiếu. |
| 2. REST | Thêm truy vấn và route vào `business.repository.js`, `business.service.js`, `business.controller.js`, `business.routes.js`. Xác minh read-only column grant, role, 401, 404 điểm sai và tạo Order cho cả năm ID. Nếu có API preview năng lượng, tách tính toán dùng chung từ `simulation/mission-config.js`; giữ preflight gốc. |
| 3. Giao diện | Cập nhật ba file Shared Client trong bảng phía trên. Kiểm dropdown bằng dữ liệu API, người dùng chọn B–E, thông tin đích đúng trong Order/Mission, preview, năm marker và ba route màu riêng. Kiểm reload/reconnect và Android viewport. |
| 4. Tích hợp | Thử ba Order độc lập đến A/B/C, route theo từng UAV, START/PAUSE/RESUME, bàn giao, quay về, một confirmation mỗi Mission. Thử chọn cùng UAV/Order, retry command ID, pin thấp, quá tải, dock/charging, recovery và giữ nguyên config sau START. Kiểm hai software runtime trước, rồi mới một phiên Hardware Runtime được duyệt. Kiểm Web/EXE/APK mới và cập nhật Final Regression. |

Độ phức tạp thấp ở dữ liệu và API, trung bình ở UX bản đồ và tích hợp đa nền tảng. Điểm cần chú ý là phân biệt tuyến kế hoạch với vị trí lịch sử, grant tên điểm, tên người nhận, các marker gần trạm và giới hạn phần cứng khi ba UAV hoạt động cùng lúc. Phương án quay lui là quay lại bản UI/API trước, giữ dữ liệu điểm và khóa tạo Order mới theo danh sách đã duyệt nếu cần. Bảo toàn mọi điểm đã được Order tham chiếu và toàn bộ execution lịch sử.

## Final Regression tại thời điểm tạm dừng

- Hoàn thành kiểm tra `npm ci` sạch và `npm audit` cho ba package bị ảnh hưởng, lockfile không đổi và audit 0. Bộ unit Backend đạt 96/96. AST của Auth route trùng checkpoint, xác nhận diff định dạng. Bằng chứng Hardening C trước đó giữ nguyên gồm 8 ca Socket.IO loopback, Chromium smoke và Web build output riêng.
- `uav_app` vào đúng Phase 3 qua READ ONLY; HBA chỉ cho role này vào Phase 3. Chưa có role hoặc fixture Final Regression mới. Danh sách dry-run bảo vệ 37 DB, 0 ứng viên. Không chạy Backend Phase 3.
- Desktop đóng gói Electron 45.5.0 với Cesium vào `.local-backups/final-regression-20261207/desktop/`. SHA-256 EXE `6a8435dd39eef0f79ab7972645d522d291cc8057a488926ee872fcb189d78f44`. Chưa có kết quả runtime đủ bằng chứng từ ca Electron bị ngắt. ADB đã nhận thiết bị; chưa build/cài APK mới. MQTT bridge đã có kết nối và subscribe lần đầu trong probe, chưa xác nhận reconnect. Backend tích hợp, Auth live, Software Mission qua API và đồng bộ đa nền tảng chưa hoàn tất.
- Kiểm tra khi chuyển nhiệm vụ ghi nhận không còn tiến trình test thuộc thư mục Final Regression, cả Phase 3 và fixture MP-13 có 0 Mission chưa kết thúc và 0 Execution ACTIVE. Order MP-13 `ord-793db211` vẫn PENDING và chưa liên kết Mission. Hardening C và các thay đổi local giữ nguyên; chưa tạo checkpoint regression. Multi-platform SIT lịch sử vẫn 14/15 PASS và MP-13 FAIL, tạm hoãn.
