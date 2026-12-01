# Kế hoạch Hybrid Simulation và UAV-03

Phạm vi tiếp theo đã chọn là UAV-01 Hardware Runtime, UAV-02 và UAV-03 Software Runtime. Giữ một ESP32 Wokwi, một Backend và một PostgreSQL. Tài liệu này là kết quả audit; UAV-03 vẫn MAINTENANCE ở checkpoint Station Charging.

| Thành phần | Hiện tại | Mở rộng đề xuất |
|---|---|---|
| Software Runtime | `software-runtime.js` cố định `DRONE='uav-02'` trong truy vấn active, `allowSimulation` và các route thử nghiệm | Dùng một tập ID Software chung, lọc SQL theo tập và giữ một scheduler software. Rà soát hoặc loại route thử nghiệm cũ khi không còn người gọi. |
| Unified Runtime và phân công | `allowed` và `command` phân nhánh riêng UAV-02. Gate chạy trước Business Service | Dùng cùng danh sách khả năng cho phân công, route command, recovery và truy vấn scheduler. Giữ adapter MQTT riêng UAV-01. Business Service tiếp tục khóa drone và kiểm tra AVAILABLE, tải, pin 55% cùng constraints. |
| Engine Registry | Map theo Mission ID, lưu engine/revision/simTimeSec | Giữ nguyên khóa và mỗi Mission có một engine. Dùng chung orchestrator software, đo thời gian vòng tick khi có hai engine và tránh nhân scheduler. |
| Flight configuration | `flight.repository.js` join các bảng theo Mission/Drone/Station. `mission-config.js` lấy ID, tọa độ trạm, tải, tốc độ và pin từ DB | Có thể tái sử dụng trực tiếp. Rà soát fixture prototype `flightConfigs.ts` và `demo.ts` khi chạy demo; luồng Phase 3 dùng DB và cùng preflight. |
| Charging Service | Cố định UAV-02 ở nhánh software, seed vị trí và thu hồi; `inspect-db.cjs` có allowlist hai UAV | Dùng chính sách runtime chung. Thêm chứng cứ đặt UAV-03 tại trạm có audit khi kích hoạt. Dùng cùng scheduler sạc và khóa; mở rộng kiểm tra consistency. |
| Fleet API | Repository đã trả tất cả Drone; thiếu thông tin loại Runtime và khả năng | Bổ sung metadata khả năng từ Backend để UI hiển thị đúng quyền thao tác và hạn chế lặp danh sách ID. |
| Frontend | `App.tsx` cố định danh sách polling/charging/phân công và nhãn UAV-03; `MissionMap.tsx` cố định marker; `mission-client.ts` cố định gate lệnh | Suy ra điều khiển, map và polling từ Fleet metadata. Dùng lại panel sạc software. |
| Seed và dữ liệu hiện hữu | Seed 002 đặt UAV-03 MAINTENANCE; seed 003 chỉ xác nhận vị trí cho UAV-02 | Giữ checksum các seed đã áp dụng. Thiết kế bổ sung commissioning có audit, xác minh không giữ Mission/Incident và vị trí trạm trước khi mở khả năng phân công. |

## Bài kiểm thử và tiêu chí nghiệm thu

1. Gate cho phép UAV-02/UAV-03 khi MQTT tắt, chặn UAV-03 còn MAINTENANCE, UAV không hỗ trợ và lệnh cargo hardware từ software.
2. UAV-02/UAV-03 START, EN_ROUTE, PAUSE/RESUME và về trạm độc lập. Kiểm tra cùng một order bị từ chối phân công lần hai, revision riêng và registry không lẫn engine. Restart chuyển đúng từng Execution theo chính sách hiện hành.
3. Sạc UAV-03 từ chứng cứ trạm, cạnh tranh với phân công và START. Một UAV sạc khi UAV khác bay, hai UAV sạc độc lập, pin Fleet khớp lịch sử và audit.
4. Playwright kiểm tra marker, panel sạc, giao diện điều khiển và reload từng UAV. Hồi quy một ESP32 cho UAV-01, chỉ kiểm tra một phiên Wokwi khi cần. Đo thời gian tick CPU và độ trễ khi hai software engine chạy đồng thời.
