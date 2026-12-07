# Audit PostgreSQL trước bàn giao UAV Delivery System

Ngày thực hiện **07/12/2026**, giờ Việt Nam. Phạm vi là PostgreSQL **18.7** đang nghe tại `127.0.0.1:5432` và các dấu vết kiểm thử có trong workspace. Checkpoint SIT cục bộ `763a82ce441e7782e9c0a6380d90fb72c9783952` trên `feature/phase3` ghi nhận **14/15 PASS**. MP-13 vẫn FAIL và tạm hoãn. [Biên bản Multi-platform SIT](multi-platform-system-integration.md)

## Tóm tắt dung lượng và phân loại

| Nhóm | Số database | Dung lượng đo bằng `pg_database_size` |
|---|---:|---:|
| A · PROTECTED | 6 | 52.986.122 byte · 50,53 MiB |
| B · KEEP FOR EVIDENCE | 16 | 152.969.456 byte · 145,88 MiB |
| C · DELETE CANDIDATE | 9 | 82.653.831 byte · 78,82 MiB |
| D · NEED REVIEW | 14 | 130.227.410 byte · 124,19 MiB |
| Tổng instance | 45 | **418.836.819 byte · 399,43 MiB** |
| Giữ theo quyết định A+B | 22 | 205.955.578 byte · 196,41 MiB |
| Giữ trong đợt dọn dự kiến A+B+D | 36 | 336.182.988 byte · 320,61 MiB |

`data_directory` là `C:/Program Files/PostgreSQL/18/data`. Các thư mục cha và thư mục dữ liệu hiển thị dạng thư mục thường, PostgreSQL chỉ có tablespace mặc định `pg_default` và `pg_global`. Hệ thống file báo ổ C còn **8,19 GiB**, ổ D còn **231,37 GiB** tại thời điểm đo. Nếu sau này xóa toàn bộ nhóm C đã duyệt, phần file database ước tính thu hồi trên **ổ C** là **82.653.831 byte · 78,82 MiB**, trên **ổ D** là **0 byte**. Con số là tổng kích thước file theo PostgreSQL. Mức trống hệ điều hành thực tế còn phụ thuộc kích thước cấp phát, ghi WAL và các tiến trình khác. Dung lượng archive giữ trên ổ D được ghi riêng bên dưới.

## Phương pháp và giới hạn

- Đọc danh mục PostgreSQL, lấy kích thước từng database theo OID, kết nối lần lượt tới 44 database cho phép, kiểm tra `current_database()` và `transaction_read_only=on` trong mỗi transaction `REPEATABLE READ READ ONLY`, rồi rollback. `template0` đọc được owner, policy kết nối và kích thước qua danh mục. Các chỉ số cần kết nối vào `template0` để trống.
- Owner của cả 45 database là role `postgres`. Cột **Kết nối** ghi khả năng mở kết nối và số session client đang kết nối / số ở trạng thái `active`. Hai ảnh chụp `pg_stat_activity` đều có **0/0** sau khi loại phiên audit. Ảnh chụp cuối cũng có 0 prepared transaction và 0 logical replication slot. Các cổng Backend kiểm tra 3000, 3001, 3108, 3109 và 8080 không có listener tại thời điểm audit.
- **Bảng** đếm bảng ngoài schema hệ thống. **Ledger** ghi migration SQL cao nhất / tổng số bản ghi trong `schema_migrations`, gồm cả seed. `004 / 7` có bốn migration và ba seed, `004 / 6` có bốn migration và hai seed, `004 / 5` có bốn migration và một seed. Database gốc `uav_delivery` không có ledger này.
- **Mission dang dở** gồm trạng thái khác `COMPLETED` và `FAILED`, theo inspector hiện tại. **Exec ACTIVE**, **Incident OPEN** và **Sạc active** dựa trên trạng thái `ACTIVE`, `OPEN` và `CHARGING` của từng bảng tương ứng. **Xác nhận** đếm dòng `delivery_confirmations`. **Audit** đếm `drone_events`. Ký hiệu `—` nghĩa là bảng hoặc phép đo không khả dụng, còn 0 là đã đếm được.
- Danh mục dùng kích thước chính xác theo byte. Các truy vấn diễn ra lần lượt nên số liệu là ảnh chụp audit theo từng database. PostgreSQL không cung cấp ngày tạo database đáng tin cậy trong danh mục đã kiểm tra. Các hậu tố số hoặc ngày chỉ được dùng để nhận diện fixture.

## Kiểm kê từng database

### A. PROTECTED (6)

| Database | Byte | MiB | Kết nối | Bảng | Ledger | UAV | Order | Mission / dang dở | Exec ACTIVE | Incident tổng / OPEN | Sạc tổng / active | Xác nhận | Audit | Lý do |
|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---:|---:|---|
| `postgres` | 8.279.743 | 7,9 | OK · 0/0 | 0 | — | — | — | — | — | — | — | — | — | Database quản trị và điểm vào cho công cụ PostgreSQL. |
| `template0` | 8.118.799 | 7,74 | Tắt · 0/0 | — | — | — | — | — | — | — | — | — | — | Template hệ thống nguyên bản. PostgreSQL tắt kết nối vào template này. |
| `template1` | 8.208.911 | 7,83 | OK · 0/0 | 0 | — | — | — | — | — | — | — | — | — | Template mặc định cho các database mới của cụm. |
| `uav_delivery` | 8.921.615 | 8,51 | OK · 0/0 | 12 | — | 3 | 9 | 8 / 0 | — | 0 / 0 | — | 0 | 0 | Database gốc của Phase 1/2 và cấu hình experiment hiện có. Chứa lịch sử 8 Mission và 1 dòng telemetry. |
| `uav_delivery_charging_isolated_mp_1796210308878` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 2 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Fixture bắt buộc giữ cho MP-13. Có audit dock boot cũ và Order `ord-793db211` PENDING, chưa liên kết Mission. |
| `uav_delivery_phase3_test` | 10.273.295 | 9,8 | OK · 0/0 | 17 | 004 / 5 | 3 | 26 | 24 / 0 | 0 | 15 / 0 | 2 / 0 | 7 | 151 | Backend Phase 3 đang cấu hình tới đây. Giữ lịch sử runtime, sạc, đối soát legacy và audit. |

### B. KEEP FOR EVIDENCE (16)

| Database | Byte | MiB | Kết nối | Bảng | Ledger | UAV | Order | Mission / dang dở | Exec ACTIVE | Incident tổng / OPEN | Sạc tổng / active | Xác nhận | Audit | Lý do |
|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---:|---:|---|
| `uav_delivery_charging_isolated_20261201_c` | 9.429.519 | 8,99 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 1 / 0 | 9 / 0 | 1 | 26 | Đối chiếu đúng ID phiên Software Charging qua restart trong biên bản. Còn 1 Mission READY và Incident `TEST_INTERLOCK`. |
| `uav_delivery_charging_isolated_acceptance_20261201` | 9.224.719 | 8,8 | OK · 0/0 | 17 | 004 / 7 | 3 | 2 | 1 / 0 | 0 | 0 / 0 | 5 / 0 | 0 | 17 | Lưu audit Hardware Charging, thu hồi dock, ADC và manual recovery. Có một Mission và năm phiên sạc đã kết thúc. |
| `uav_delivery_charging_isolated_desktop_1796189373845` | 9.683.471 | 9,23 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 2 / 0 | 0 | 0 / 0 | 2 / 0 | 2 | 22 | Fixture Desktop dev/charging và hai Mission đã giao, đúng hai ID nêu trong biên bản Windows. |
| `uav_delivery_charging_isolated_desktop_1796189500050` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Fixture được nêu đích danh cho Desktop production, executable và Web regression. Giá trị là bằng chứng login/reconnect, dù chỉ có Order seed. |
| `uav_delivery_charging_isolated_disconnect_20261201` | 9.216.527 | 8,79 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 1 / 0 | 0 | 4 | Đối chiếu đúng ID phiên sạc gián đoạn khi đóng Wokwi. Giữ kết quả ADC và audit interruption. |
| `uav_delivery_charging_isolated_hardware_20261201` | 9.462.287 | 9,02 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 2 / 0 | 0 | 0 / 0 | 4 / 0 | 0 | 25 | Có đúng hai Mission được nêu trong ca Hardware Charging chạy cùng Software Mission. Giữ lịch sử ADC và lệnh về trạm. |
| `uav_delivery_charging_isolated_hybrid_live_20261201` | 9.871.887 | 9,41 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 1 / 1 | 1 / 0 | 2 | 29 | Fixture Hardware baseline được ghi trong biên bản Hybrid. Hai xác nhận giao hàng và Incident mất thiết bị. |
| `uav_delivery_charging_isolated_hybrid_loss_20261201` | 9.699.855 | 9,25 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 1 / 1 | 1 / 0 | 0 | 18 | Ca mất Wokwi có chủ đích. Giữ Mission gián đoạn và bằng chứng hai UAV Software tiếp tục. |
| `uav_delivery_charging_isolated_hybrid_regfinal_20261201` | 9.355.791 | 8,92 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 2 / 2 | 0 | 2 / 2 | 2 / 0 | 0 | 18 | Giữ audit `SOFTWARE_COMMISSIONING_REVERTED` và hai Incident `BACKEND_RESTART` cho hồi quy commissioning/recovery. |
| `uav_delivery_charging_isolated_hybrid_retry_20261201` | 9.781.775 | 9,33 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 1 / 1 | 1 / 0 | 2 | 28 | Fixture lần đo TELEMETRY_STALE có trace. Giữ Mission bị gián đoạn và hai xác nhận Software. |
| `uav_delivery_charging_isolated_hybrid_soft_20261201` | 9.617.935 | 9,17 | OK · 0/0 | 17 | 004 / 7 | 3 | 7 | 4 / 2 | 0 | 2 / 2 | 2 / 0 | 1 | 30 | Fixture Software Hybrid đã nghiệm thu. Giữ chạy đồng thời, delivery và hai Incident restart. |
| `uav_delivery_charging_isolated_mobile_1796190635486` | 9.863.695 | 9,41 | OK · 0/0 | 17 | 004 / 7 | 3 | 5 | 4 / 0 | 0 | 0 / 0 | 3 / 0 | 3 | 38 | Fixture đối chiếu được trong biên bản Android, có kết quả trên thiết bị thật, ba xác nhận và lịch sử sạc. |
| `uav_delivery_charging_isolated_mp_1796209470920` | 9.413.135 | 8,98 | OK · 0/0 | 17 | 004 / 7 | 3 | 2 | 1 / 0 | 0 | 0 / 0 | 1 / 0 | 0 | 10 | Lượt SIT đầu có PAUSE và RETURN_HOME, đối chiếu được Mission `mis-6f45f0f5` và log cục bộ. |
| `uav_delivery_charging_isolated_mp_1796209867755` | 9.626.127 | 9,18 | OK · 0/0 | 17 | 004 / 7 | 3 | 5 | 3 / 2 | 0 | 2 / 2 | 3 / 0 | 1 | 25 | Fixture nghiệm thu Software Multi-platform. Có `mis-cb8e5710`, một xác nhận và hai Incident restart được giữ theo biên bản. |
| `uav_delivery_charging_isolated_telemetry_20261202` | 9.937.423 | 9,48 | OK · 0/0 | 17 | 004 / 7 | 3 | 5 | 4 / 1 | 0 | 1 / 1 | 1 / 0 | 3 | 37 | Fixture cửa sổ đo sau tối ưu telemetry, có ba xác nhận giao hàng và bằng chứng ca mất liên lạc. |
| `uav_delivery_charging_isolated_upgrade_20261201` | 9.601.551 | 9,16 | OK · 0/0 | 17 | 004 / 6 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 0 | Giữ mẫu nâng lên migration 004. Ledger có seed runtime cũ và thiếu seed sạc fresh, đúng dạng cần đối chiếu với ca upgrade. |

### C. DELETE CANDIDATE (9)

| Database | Byte | MiB | Kết nối | Bảng | Ledger | UAV | Order | Mission / dang dở | Exec ACTIVE | Incident tổng / OPEN | Sạc tổng / active | Xác nhận | Audit | Lý do |
|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---:|---:|---|
| `uav_delivery_charging_isolated_desktop_1796188448333` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188523795` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188596698` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188652130` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188711634` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188761467` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188810170` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796188834814` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |
| `uav_delivery_charging_isolated_desktop_1796189053395` | 9.183.759 | 8,76 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 0 / 0 | 0 | 2 | Desktop smoke có đúng Order seed `ord-001`, một tài khoản fixture tổng hợp, hai audit khởi tạo dock; không có Mission, Incident, phiên sạc, xác nhận hoặc tham chiếu đích danh. |

### D. NEED REVIEW (14)

| Database | Byte | MiB | Kết nối | Bảng | Ledger | UAV | Order | Mission / dang dở | Exec ACTIVE | Incident tổng / OPEN | Sạc tổng / active | Xác nhận | Audit | Lý do |
|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---:|---:|---|
| `uav_delivery_charging_isolated_20261201` | 9.216.527 | 8,79 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 1 / 1 | 0 | 0 / 0 | 1 / 1 | 0 | 2 | Có Mission READY và phiên CHARGING. Cần xác định ca thử đã dừng ở bước nào trước khi xử lý. |
| `uav_delivery_charging_isolated_20261201_b` | 9.216.527 | 8,79 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 2 / 2 | 0 | 0 / 0 | 2 / 0 | 0 | 5 | Còn hai Mission dang dở, trong đó có IN_PROGRESS và không có Execution ACTIVE. Hai phiên sạc đã kết thúc. |
| `uav_delivery_charging_isolated_desktop_1796188950367` | 9.216.527 | 8,79 | OK · 0/0 | 17 | 004 / 7 | 3 | 2 | 0 / 0 | 0 | 0 / 0 | 1 / 0 | 0 | 4 | Có Order thử thêm cùng một phiên sạc STOPPED. Cần đối chiếu kết quả smoke trước khi xác định giá trị bằng chứng. |
| `uav_delivery_charging_isolated_desktop_1796189135034` | 9.675.279 | 9,23 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 2 / 0 | 0 | 0 / 0 | 2 / 0 | 1 | 22 | Có hai Mission, một lần giao và một thất bại. Chưa xác định được ca Desktop nào tạo dữ liệu. |
| `uav_delivery_charging_isolated_hybrid_chghw_20261201` | 9.224.719 | 8,8 | OK · 0/0 | 17 | 004 / 7 | 3 | 2 | 1 / 0 | 0 | 0 / 0 | 5 / 0 | 0 | 17 | Có audit Hardware Charging và manual recovery. Số lượng giống fixture acceptance nhưng bản ghi nghiệp vụ khác. |
| `uav_delivery_charging_isolated_hybrid_chgsoft_20261201` | 9.339.407 | 8,91 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 2 / 0 | 4 / 0 | 1 | 18 | Có Mission READY, hai Incident OPEN và một xác nhận. Có vẻ thuộc hồi quy sạc Software Hybrid, cần đối chiếu log ca cụ thể. |
| `uav_delivery_charging_isolated_hybrid_reg_20261201` | 9.347.599 | 8,91 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 2 / 2 | 0 | 2 / 2 | 2 / 0 | 0 | 16 | Có hai Incident restart và hai Mission INTERRUPTED. Cần đối chiếu với ca hồi quy cuối trước khi quyết định giữ bản nào. |
| `uav_delivery_charging_isolated_reghw_20261201` | 9.175.567 | 8,75 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 4 / 1 | 0 | 12 | Có một phiên CHARGING còn mở và audit thử ADC. Cần xác nhận chính xác ca hồi quy Hardware. |
| `uav_delivery_charging_isolated_reghw_verify_20261201` | 9.175.567 | 8,75 | OK · 0/0 | 17 | 004 / 7 | 3 | 1 | 0 / 0 | 0 | 0 / 0 | 5 / 0 | 0 | 15 | Có năm phiên sạc đã kết thúc và audit ADC. Chưa tìm được tham chiếu chính xác đến ca tương ứng. |
| `uav_delivery_charging_isolated_regsoft_20261201` | 9.380.367 | 8,95 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 2 / 0 | 5 / 0 | 1 | 20 | Có hai Incident OPEN, một Mission READY và một xác nhận. Cần đối chiếu bằng chứng hồi quy sạc hoặc manual recovery. |
| `uav_delivery_charging_isolated_telemetry_reg_hw_20261202` | 9.224.719 | 8,8 | OK · 0/0 | 17 | 004 / 7 | 3 | 2 | 1 / 0 | 0 | 0 / 0 | 5 / 0 | 0 | 17 | Có dữ liệu hồi quy Hardware Charging riêng. Số liệu tổng hợp giống acceptance, bản ghi chi tiết khác. |
| `uav_delivery_charging_isolated_telemetry_reg_hybrid_20261202` | 9.355.791 | 8,92 | OK · 0/0 | 17 | 004 / 7 | 3 | 3 | 2 / 2 | 0 | 2 / 2 | 2 / 0 | 0 | 18 | Hai Incident restart và audit commissioning. Bản ghi chi tiết khác fixture Hybrid regfinal. |
| `uav_delivery_charging_isolated_telemetry_reg_sw_20261202` | 9.339.407 | 8,91 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 2 / 0 | 4 / 0 | 1 | 18 | Có Mission READY và hai Incident OPEN. Dữ liệu nghiệp vụ chi tiết khác fixture Hybrid charging Software. |
| `uav_delivery_charging_isolated_verify_20261201` | 9.339.407 | 8,91 | OK · 0/0 | 17 | 004 / 7 | 3 | 4 | 3 / 1 | 0 | 2 / 0 | 4 / 0 | 1 | 16 | Có xác nhận giao, Mission READY và hai Incident OPEN. Chưa xác định ca verify và bằng chứng cần giữ. |

## Tham chiếu và vòng đời fixture

- **Backend hiện hành.** Cấu hình `apps/server/.env` và mẫu `.env.example` trỏ tới `uav_delivery_phase3_test`. `apps/server/src/config/env.js` yêu cầu `PGDATABASE` và chặn DB ngoài đích Phase 3 trong cấu hình ứng dụng thường. `inspect-db.cjs` dùng cùng cấu hình hoặc preload fixture được chỉ định riêng. Tại thời điểm lấy mẫu, PostgreSQL chạy và không thấy kết nối Backend đang mở. [Cấu hình Backend](../../apps/server/src/config/env.js) · [Inspector](../../apps/server/scripts/inspect-db.cjs)
- **Database gốc.** `experiments/database-api/.env`, mẫu của experiment và fallback của `experiments/database-api/src/db.js` đều chỉ tới `uav_delivery`. SQL tham chiếu và tài liệu Phase 1/2 cũng nêu DB này. [Cấu hình experiment](../../experiments/database-api/src/db.js) · [Thiết kế database](../04-database-api/database-design.md)
- **Web, Desktop, Android.** Client dùng Backend origin qua HTTP và Socket.IO. Playwright E2E dùng DB qua Backend và dùng `STATION_CHARGING_TEST_DATABASE` làm chốt phạm vi. Desktop smoke tạo DB mới bằng `Date.now()` mỗi lần; Mobile viewport tạo DB mới mặc định và có thể dùng lại DB Mobile hợp lệ qua `UAV_MOBILE_AUTH_TEST_DATABASE` cho ca auth-only. Hai harness chạy migration/seed trên fixture mới rồi đóng app, Backend và kết nối khi xong, để lại database phục vụ đối chiếu. Hai biến override fixture vừa nêu không có giá trị trong tiến trình audit. [Client API origin](../../apps/client/src/auth/session.ts) · [Desktop smoke](../../apps/desktop/tests/smoke.mjs) · [Mobile viewport](../../apps/mobile/tests/viewport.mjs)
- **Backend regression và SIT.** Các test charging, hardware charging và Hybrid DB dùng fixture cô lập có sẵn qua biến môi trường; bản thân test không tự cấp DB. Một số ca ghi dữ liệu lâu bền để kiểm tra cập nhật đồng thời và restart, vì vậy cần fixture mới trước khi chạy lại. Harness cục bộ MP-SIT có bước tạo fixture; các harness MP-13 chẩn đoán trỏ đích danh tới fixture đã bảo vệ. Biên bản Desktop, Android, Hybrid, Station Charging và Multi-platform là căn cứ gắn DB với ca nghiệm thu. [Fixture guard](../../apps/server/tests/fixtures/charging-db.cjs) · [Station Charging](../04-database-api/station-charging.md) · [Hybrid](../03-simulation/hybrid-uav03-plan.md) · [Desktop](../02-architecture/windows-desktop.md) · [Android](../02-architecture/android-mobile.md) · [Multi-platform](multi-platform-system-integration.md)
- **Căn cứ nhóm C.** Đã rà tên DB trong mã, cấu hình, tài liệu, harness, báo cáo, log cục bộ và metadata trong workspace. Chỉ lấy kết quả khớp tên DB, không trích dòng connection string. Chín fixture được đề xuất đều tái tạo được bằng cơ chế Desktop smoke và migration/seed. Dữ liệu quan sát chỉ có một Order seed khớp điểm giao và khối lượng, một tài khoản fixture tổng hợp và hai audit dock phần mềm. Không có dữ liệu chuyến bay, sạc, sự cố hoặc bàn giao. Một số fixture còn bản ghi phiên đăng nhập chưa thu hồi trong DB; kết quả SQL không ghi nhận kết nối hoặc tiến trình sử dụng chúng. Hai fixture Desktop được tài liệu nghiệm thu nêu đích danh thuộc nhóm B, trong đó một fixture cũng có ít dữ liệu nghiệp vụ.
- **Căn cứ nhóm D.** Đã đối chiếu bản ghi nghiệp vụ của các cặp `acceptance` / `hybrid_chghw`, `acceptance` / `telemetry_reg_hw`, `hybrid_chgsoft` / `telemetry_reg_sw` và `hybrid_regfinal` / `telemetry_reg_hybrid`. Dấu vân tay ở nhiều bảng nghiệp vụ khác nhau, dù số dòng giống nhau. So sánh không dùng bảng tài khoản hoặc chi tiết phiên xác thực. Việc các fixture này còn dữ liệu riêng là lý do giữ chúng trong phạm vi chờ kiểm tra.
- **Đề xuất cho lần sửa vòng đời sau.** Mỗi lượt harness ghi manifest có DB, loại test, commit, kết quả, các mốc chạy và trạng thái giữ bằng chứng. Với smoke có thể tái tạo, dùng fixture riêng có tên gắn với run ID và xuất báo cáo đã lọc trước bước thu gom. Với regression/SIT phục vụ nghiệm thu, giữ fixture theo danh sách đã duyệt. Khi dọn, guard cần đọc danh sách DB bảo vệ, xác minh đúng cluster và đích thao tác. Quy trình audit hiện tại không sửa harness hoặc mã sản phẩm.

## Kiểm tra hai database bảo vệ

- **Phase 3** có 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN, 0 phiên sạc active. Inspector chỉ báo `ORDER_WITHOUT_UNFINISHED_MISSION` với `ord-45773963`. SQL xác nhận Order vẫn ASSIGNED, Mission `mis-f9e5e66c` vẫn COMPLETED và chưa có Delivery Confirmation. Có một event `LEGACY_DRONE_STATUS_CORRECTED` và một event `LEGACY_ORDER_OUTCOME_UNVERIFIED`. [Nghiệm thu Phase 3](phase3-acceptance.md)
- **Fixture MP-13** có Order `ord-793db211` PENDING, 0 Mission liên kết, 0 Execution ACTIVE, 0 Incident OPEN, 0 phiên sạc active và inspector không báo sai lệch. Audit dock là bằng chứng của boot cũ. [Biên bản MP-13](multi-platform-system-integration.md#lượt-tối-ưu-chuẩn-bị-mp-13-ngày-2026-12-02)

## Backup cần bảo toàn

Trong workspace và thư mục dự án cha, tìm thấy một archive PostgreSQL. `.local-backups/flight-sync-1795598643590/` chứa bốn bản sao mã nguồn, nằm ngoài tổng dung lượng backup PostgreSQL. Tìm theo các tên thư mục backup liên quan trực tiếp ở ổ D, Documents và Downloads chưa phát hiện thư mục PostgreSQL bổ sung. Phạm vi này không bao gồm bản sao nằm ngoài các vị trí đã rà hoặc bản sao từ xa.

| Tệp trên D | Database nguồn | Kích thước | Kiểm tra và mục đích |
|---|---|---:|---|
| `.local-backups/station-charging-20261201121345/phase3-before-004.dump` | `uav_delivery_phase3_test` | 61.580 byte | Custom format, gzip, 88 mục TOC, nguồn và công cụ dump đều 18.7. `pg_restore --list` và đọc toàn archive sang NUL đều thoát 0. Giữ ảnh trước migration 004. |
| `.local-backups/station-charging-20261201121345/before-evidence.json` | `uav_delivery_phase3_test` | 2.389 byte | JSON đọc được và checksum trong metadata trùng SHA-256 của dump. Giữ làm bằng chứng trước migration. |
| Tổng archive và metadata | | **63.969 byte** | Cả hai file được Git bỏ qua và chưa được Git theo dõi. |

SHA-256 archive `d2f7b09e6695e4f2ac80ad8cc0440e25f59f5c33b898ac3cd18e84de0d78cb81`. Archive có dữ liệu nội bộ và cần bảo vệ truy cập. Đây là bản trước migration 004, nên không dùng thay cho backup Phase 3 hiện hành hoặc fixture MP-13. Chưa tìm thấy archive của fixture MP-13 trong phạm vi dò. [Bằng chứng migration 004](../04-database-api/station-charging.md#migration-và-sử-dụng)

`pg_dump` và `pg_restore` phiên bản 18.7 có trong thư mục cài đặt PostgreSQL. `pg_dump --schema-only` từ Phase 3 với transaction chỉ đọc, timeout khóa riêng và đầu ra NUL thoát 0. Việc kiểm tra `pg_restore` đọc file cục bộ sang NUL. Không có backup mới hay phép restore lên database sống.

## Kế hoạch dọn dẹp chờ phê duyệt

1. Duyệt danh sách **chín DB trong nhóm C** ở trên theo tên đầy đủ. Giữ A, B và D trong đợt này. Mọi chuyển nhóm D sang C cần bằng chứng bổ sung và phê duyệt riêng.
2. Ngay trước thao tác đã được duyệt, đối chiếu lại cluster, owner, tên đích, trạng thái session, prepared transaction và các tham chiếu đang dùng. Nếu có session mới hoặc dữ liệu fixture thay đổi, dừng với DB đó để kiểm tra. Bảo toàn bản sao theo yêu cầu phê duyệt, kiểm tra manifest và checksum trước khi dùng làm phương án phục hồi.
3. Thực hiện từng DB được duyệt và đo lại số DB, dung lượng PostgreSQL và dung lượng trống trên C. Kiểm tra chỉ đọc Phase 3 cùng fixture MP-13 ngay sau đợt dọn. Cần giữ bằng chứng SIT, archive trước 004 và metadata ở D.
4. Nếu cần phục hồi về sau, xác nhận đúng nguồn backup và dùng đích riêng đã được duyệt. Việc bỏ một fixture loại bỏ lịch sử riêng của lần chạy đó và có thể làm hỏng harness nào còn trỏ cố định đến nó, nên phải đối chiếu tham chiếu trước khi thực thi.

Báo cáo này ghi nhận kiểm kê và đề xuất. Chưa có database hoặc backup nào được dọn.

## Đối chiếu trước cleanup ngày 07/12/2026

Danh sách 45 database vẫn khớp. Dung lượng đo lại là 425.757.411 byte, trong đó chín fixture đã duyệt chiếm 84.102.327 byte. Mức chênh của mỗi database bị ảnh hưởng khớp kích thước tệp cache `pg_internal.init`. Đợt cleanup dừng theo điều kiện phê duyệt khi số liệu lệch audit, trước khi tạo backup hoặc thực hiện DROP. [Biên bản kiểm tra trước cleanup](database-cleanup.md)

Sau khi người dùng chấp nhận mốc mới, đã sao lưu và kiểm tra đủ 9 archive trên ổ D rồi DROP đúng 9 fixture nhóm C. PostgreSQL còn 36 database, gồm nguyên danh sách A, B và D. Dung lượng PostgreSQL giảm từ 425.757.411 xuống 341.655.084 byte. Phase 3 và fixture MP-13 qua đối chiếu chỉ đọc sau cleanup. [Kết quả và SHA-256 từng archive](database-cleanup.md#kết-quả-sau-khi-mốc-mới-được-phê-duyệt)
