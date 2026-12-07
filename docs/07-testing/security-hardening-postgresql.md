# Security Hardening A – Phân tách credential PostgreSQL

Ngày 07/12/2026, giờ Việt Nam. [Mục 8](#8-triển-khai-role-runtime-đã-được-phê-duyệt) ghi kết quả rollout; [mục 9](#9-quyền-catalog-điểm-giao-phase-3) ghi cập nhật quyền catalog hiện hành. Các mục 1–7 lưu snapshot và thiết kế trước rollout. Khi đó Backend và experiment cùng dùng superuser `postgres`, pgAdmin có một profile trỏ tới cùng instance và role, và chưa tiếp nhận mật khẩu cho role runtime mới.

Checkpoint Repository Cleanup `b56cf469e4a0ec5d155f694e8a7565390270fc17` trên `feature/phase3`. Commit chỉ gồm hai Git ignore, việc bỏ track cache TypeScript và ba tài liệu đã duyệt. `hybrid-dist/` và `telemetry-dist/` được tạm giữ, không thay đổi Windows ACL. [Biên bản cleanup](repository-cleanup.md)

## 1. Snapshot chỉ đọc

| Hạng mục | Kết quả |
|---|---|
| Instance | PostgreSQL 18.7 tại `127.0.0.1:5432`, data directory trên ổ C. |
| Backend | Xác thực bằng cấu hình hiện tại và SELECT trong transaction chỉ đọc trên `uav_delivery_phase3_test` đạt. |
| Experiment database-api | Mở kết nối mới bằng cấu hình experiment tới `uav_delivery`, xác thực và kiểm quyền đọc Fleet đạt. |
| Role hiệu lực | Cả hai dùng `postgres`, credential hiện tại khớp nhau. Role là superuser đăng nhập duy nhất, có CREATEROLE, CREATEDB, REPLICATION và BYPASSRLS. |
| Phạm vi database | `postgres` sở hữu cả 36 database và có privilege CONNECT trên 36. Có thể mở kết nối thông thường vào 35 database. `template0` tắt kết nối qua `datallowconn`. |
| Phương thức auth trên TCP loopback | HBA IPv4 `127.0.0.1` và IPv6 `::1` dùng SCRAM-SHA-256. Không có lỗi parse HBA ở lần đọc. Phép kiểm credential cũ sau này cần mở phiên mới qua TCP loopback. |
| Phiên và service | Không có client PostgreSQL khác trong ảnh chụp. Dịch vụ `postgresql-x64-18` đang chạy. Không thấy listener Backend 3000/3108/3109 hoặc Vite 5173 tại thời điểm kiểm tra. |
| Ngoài repository | Hồ sơ SQLite cục bộ của pgAdmin có một profile `localhost`/loopback, cổng 5432 và role `postgres`. Chỉ đọc metadata đích. Chưa xác định pgAdmin có lưu mật khẩu, ai dùng profile hoặc lịch sử vận hành định kỳ. |
| Môi trường tiến trình | Không thấy override PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE/PGSERVICE/PGSERVICEFILE/PGPASSFILE ở PowerShell kiểm tra. Không thấy file pgpass mặc định trong APPDATA của tài khoản hiện tại. Kết quả này chỉ áp dụng cho tài khoản và tiến trình đã kiểm tra. |
| Công cụ quản trị | `psql` và `pg_dump` 18.7 có sẵn. |

## 2. Các phụ thuộc credential đã xác định

| Nguồn cấu hình hoặc công cụ | Phạm vi |
|---|---|
| `apps/server/.env` qua `apps/server/src/config/env.js` và `src/db.js` | Runtime Backend và PostgreSQL pool. Cấu hình hiệu lực khớp file local. File thật ignored và không bị track. |
| `experiments/database-api/.env` qua `experiments/database-api/src/db.js` | Experiment legacy đọc `uav_delivery`. File thật ignored và không bị track. |
| `apps/server/scripts/migrate.cjs`, `database/migrations/`, `database/seeds/` | Migrator dùng pool Backend và DB guard. Seed được migrator áp dụng theo ledger và điều kiện fresh-install. Không chạy migrator/seed trong phiên audit này. |
| `apps/server/scripts/inspect-db.cjs`, `tests/fixtures/charging-db.cjs` | Inspector dùng pool Backend hoặc fixture preload với `STATION_CHARGING_TEST_DATABASE`. Test Backend/charging, Desktop smoke, Mobile viewport và các harness SIT/MP-13 cục bộ lấy cùng cấu hình cơ sở. Một số harness còn cần CREATEDB để tạo fixture. |
| `psql`, `pg_dump`, backup phase 3 và cleanup | Tác vụ quản trị/backup đã dùng credential PostgreSQL lấy từ cấu hình Backend. Archive cũ vẫn giữ nguyên. pgAdmin là client có profile phụ thuộc role ngoài repo. |
| Tài khoản ADMIN/OPERATOR UAV, JWT, MQTT, Wokwi | Xác thực lớp ứng dụng, broker và mô phỏng có cơ chế riêng. Lần hardening A chỉ chuẩn bị PostgreSQL. Không coi mật khẩu ADMIN UAV là mật khẩu kết nối database. |

## 3. Phương án và việc cần người dùng xác nhận

**Phương án ngắn hạn ưu tiên** là đổi mật khẩu role `postgres` trong một cửa sổ đã xác nhận sau khi rà toàn bộ consumer, gồm pgAdmin, các script và ứng dụng local chạy không thường xuyên. Phương án này giữ nguyên owner, grant và bootstrap hiện hành, đồng thời loại mật khẩu PostgreSQL đang trùng MQTT nếu hoàn tất. Phạm vi ảnh hưởng lớn vì đây là superuser đăng nhập duy nhất.

**Phương án dài hạn** là tách role runtime giới hạn khỏi role migrate/backup/quản trị. Cần phê duyệt riêng trước khi tạo role, xác định quyền theo từng route và test. Runtime cần CONNECT vào DB đích, USAGE schema, quyền đọc/ghi những bảng runtime thực dùng và quyền sequence tương ứng. Migration và quản trị fixture cần dùng cơ chế quyền riêng. Chưa cấp grant và chưa đổi owner. Chuyển app sang role riêng cũng chưa loại bỏ mật khẩu bị dùng lại của `postgres`; credential quản trị vẫn cần được xử lý riêng.

Người dùng cần xác nhận profile pgAdmin sẽ được cập nhật cùng lúc, và liệt kê mọi client, scheduled task hoặc dịch vụ còn dùng role `postgres` ngoài hai cấu hình repository. Kết quả không có phiên client khác ở một thời điểm chưa đủ xác nhận danh sách consumer. Sau khi chốt danh sách, nhập mật khẩu trực tiếp trong phiên terminal tương tác riêng bằng PowerShell `Read-Host -AsSecureString` hoặc lệnh tương tác `\password postgres` của `psql`, theo quy trình đã thống nhất. Chỉ mở prompt này khi chuẩn bị chuyển đổi đủ cấu hình. Giá trị mới phải khác credential MQTT và giá trị hiện tại. Không gửi qua chat, dòng lệnh, shell history hoặc log. Không ghi giá trị dưới dạng tham số lệnh; chỉ dùng trong tiến trình rotate hoặc env local ignored đã bảo vệ.

## 4. Chuyển đổi, khôi phục và điều kiện PASS

1. Chốt role, consumer và cửa sổ bảo trì. Kiểm tra lại HBA, đích TCP và danh mục. Mở và giữ một phiên quản trị đã xác thực cho đến khi xác minh kết nối mới. Chỉ dừng tiến trình thuộc dự án nếu cần. Chuẩn bị bản cập nhật hai local env mà không sao chép bí mật vào log hoặc tài liệu. Giữ nguyên các khóa khác như JWT và MQTT.
2. Đổi đúng mật khẩu `postgres` qua nhập bí mật tương tác, cập nhật đồng bộ Backend, experiment, pgAdmin và consumer đã xác định. Dùng một kết nối TCP SCRAM mới để kiểm tra credential mới. Giữ phiên quản trị cũ mở để khôi phục quyền truy cập nếu client mới không xác thực.
3. Dùng một kết nối TCP mới khác với credential cũ trong bộ nhớ của tiến trình đã duyệt. Chỉ coi PASS khi PostgreSQL còn phục vụ và trả lỗi xác thực mật khẩu, chẳng hạn SQLSTATE `28P01`. Lỗi mạng không chứng minh credential cũ đã bị thu hồi.
4. Dùng credential mới chạy inspector và kiểm tra schema bằng `pg_dump` chuyển đầu ra sang NUL nếu cần. Kiểm experiment, rồi khởi động đúng Backend với `MQTT_ENABLED=false` khi đã xác minh không còn dữ liệu runtime giữ chỗ hoặc phiên sạc active. Chờ health đúng tên DB. Kiểm REST, auth/role, Fleet/Order/Mission/Charging bằng các phép đọc. Dùng luồng app login/logout hợp lệ khi có credential app riêng đã được cấp; không reset account. Không phát lệnh Mission hoặc tạo fixture mới.
5. Nếu cập nhật client thất bại, ưu tiên dùng phiên quản trị còn mở để xác nhận hoặc đặt credential an toàn thay thế và đồng bộ lại các consumer. Không bật HBA `trust`, không đổi owner, không reset tài khoản. Tái kích hoạt mật khẩu đã dùng chung chỉ có thể là phương án khẩn cấp nếu người dùng phê duyệt riêng; giữ phiên DBA mở để tránh cần phương án đó. Nếu không thể giữ đường khôi phục đã xác minh, hoãn rotate.

## 5. Kết quả bảo toàn

- Tên, OID và owner của cả 36 database khớp manifest sau cleanup. Không tạo role hoặc database, không đổi grant/owner, không sửa local env và không thao tác backup.
- Phase 3 chỉ báo `ORDER_WITHOUT_UNFINISHED_MISSION` đã được phê duyệt với `ord-45773963`. Order `ASSIGNED`, Mission `mis-f9e5e66c` `COMPLETED`, chưa có Delivery Confirmation, đủ hai audit legacy.
- Fixture MP-13 có `ord-793db211` `PENDING`, 0 Mission liên kết và một tài khoản ADMIN. Inspector trả rỗng. Lượt audit không sửa tài khoản hay gọi login.
- Kết nối bằng credential PostgreSQL **hiện tại** đạt. Credential mới, phép từ chối credential cũ, Backend startup/readiness, Authentication/Authorization của ứng dụng và pg_dump sau rotate đều chưa chạy. Multi-platform SIT vẫn 14/15 PASS, MP-13 FAIL và tạm hoãn.

## 6. Danh mục quyền của role postgres

Cột cuối là khả năng kết nối thông thường theo `datallowconn` và privilege `CONNECT`. Role sở hữu tất cả database trong bảng.

| Database | Owner | Kết nối thông thường |
|---|---|---|
| `postgres` | `postgres` | Có |
| `template0` | `postgres` | Tắt qua datallowconn |
| `template1` | `postgres` | Có |
| `uav_delivery` | `postgres` | Có |
| `uav_delivery_charging_isolated_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_20261201_b` | `postgres` | Có |
| `uav_delivery_charging_isolated_20261201_c` | `postgres` | Có |
| `uav_delivery_charging_isolated_acceptance_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_desktop_1796188950367` | `postgres` | Có |
| `uav_delivery_charging_isolated_desktop_1796189135034` | `postgres` | Có |
| `uav_delivery_charging_isolated_desktop_1796189373845` | `postgres` | Có |
| `uav_delivery_charging_isolated_desktop_1796189500050` | `postgres` | Có |
| `uav_delivery_charging_isolated_disconnect_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hardware_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_chghw_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_chgsoft_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_live_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_loss_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_reg_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_regfinal_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_retry_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_hybrid_soft_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_mobile_1796190635486` | `postgres` | Có |
| `uav_delivery_charging_isolated_mp_1796209470920` | `postgres` | Có |
| `uav_delivery_charging_isolated_mp_1796209867755` | `postgres` | Có |
| `uav_delivery_charging_isolated_mp_1796210308878` | `postgres` | Có |
| `uav_delivery_charging_isolated_reghw_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_reghw_verify_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_regsoft_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_telemetry_20261202` | `postgres` | Có |
| `uav_delivery_charging_isolated_telemetry_reg_hw_20261202` | `postgres` | Có |
| `uav_delivery_charging_isolated_telemetry_reg_hybrid_20261202` | `postgres` | Có |
| `uav_delivery_charging_isolated_telemetry_reg_sw_20261202` | `postgres` | Có |
| `uav_delivery_charging_isolated_upgrade_20261201` | `postgres` | Có |
| `uav_delivery_charging_isolated_verify_20261201` | `postgres` | Có |
| `uav_delivery_phase3_test` | `postgres` | Có |

## 7. Phương án thay thế đã audit, chưa triển khai

**Trạng thái Security Hardening A vẫn BLOCKED.** Người dùng chưa đồng ý cập nhật pgAdmin4 cùng đợt với Backend và experiment. Theo thông tin người dùng, không có dự án hoặc dịch vụ khác dùng role `postgres` trên instance này. Giữ nguyên role, mật khẩu, hồ sơ pgAdmin4 và tất cả kết nối hiện tại. Phương án ưu tiên mới là thiết kế role runtime `uav_app` cho Backend, để chờ phê duyệt thực thi riêng. Mục 3–4 ở trên mô tả phương án rotate trực tiếp đã đề xuất trước quyết định này.

Đã đối chiếu repository SQL với catalog PostgreSQL 18.7 qua transaction chỉ đọc. Instance vẫn có 36 database, `uav_app` chưa tồn tại. Cả 16 bảng runtime và mọi cột trong ma trận dưới đây tồn tại ở Phase 3 và fixture MP-13. Kiểm tra sự tồn tại của cột không thay cho kiểm thử thực chạy dưới role mới.

### 7.1 Phạm vi database và quyền nhận qua PUBLIC

| Database | Quyết định đề xuất |
|---|---|
| `uav_delivery_phase3_test` | Đích duy nhất của `uav_app` trong đợt chuyển đổi đề xuất. Sau phê duyệt, dùng bộ GRANT chính xác ở mục 7.3. |
| `uav_delivery_charging_isolated_mp_1796210308878` | Giữ làm bằng chứng và giữ cấu hình đang dùng. Đã đối chiếu schema chỉ đọc. Nếu sau này cần kiểm MP-13 với role tối thiểu, duyệt riêng role fixture hoặc phạm vi kết nối và grants trong cửa sổ riêng. |
| `uav_delivery` | Experiment database-api giữ thông tin kết nối hiện tại. SQL experiment có Order/Mission/telemetry legacy, nhưng runtime Phase 3 không gọi nó. Nếu chuyển experiment sau này, thiết kế profile riêng theo các bảng/quyền của nó. |
| Database triển khai sản phẩm | Chưa xác định tên hoặc môi trường. Khi provisioning được duyệt, áp dụng ma trận cho môi trường đó với login riêng từng môi trường và owner/migrator riêng. Không dùng dữ liệu demo hoặc fixture bằng chứng làm DB triển khai mặc định. |
| Database hệ thống và các fixture khác | Không cấp quyền trực tiếp, không đổi owner hay grant hiện tại. |

- `PUBLIC` có **CONNECT trên cả 36 database**. `template0` có `datallowconn=false`. `PUBLIC` có **TEMPORARY trên 34 database** ngoài `template0` và `template1`, gồm Phase 3, MP-13 và `uav_delivery`. Login mới nhận các quyền này dù đặt `NOINHERIT`. Role đặc biệt `pg_database_owner` có thành viên ngầm là owner DB hiện tại, không cấp membership hoặc ownership đó cho runtime.
- Ở Phase 3, MP-13 và `uav_delivery`, schema `public` thuộc `pg_database_owner` và PUBLIC có USAGE, không có CREATE. Kiểm tra cả `postgres` và `template1` cho cùng kết quả schema. Không thấy PUBLIC ACL ở bảng, cột hoặc sequence trong schema public của năm database kiểm tra. Không thấy custom routine, user trigger, default ACL riêng hoặc RLS ở các bảng public đã kiểm tra. Các bảng và sequence Phase 3 vẫn thuộc `postgres`.
- Chỉ cấp CONNECT vào Phase 3 **không giới hạn đăng nhập** vào các DB khác do quyền PUBLIC cộng dồn. Lựa chọn đề xuất để giữ ACL hiện tại của 36 DB là chặn theo user/database trong HBA. HBA là thay đổi cấu hình riêng, phải được duyệt trước khi bật login. Tránh REVOKE PUBLIC hàng loạt. TEMPORARY ở Phase 3 vẫn là quyền nhận qua PUBLIC ngay cả khi HBA chỉ cho kết nối Phase 3. Các hàm/catalog mà PUBLIC được phép cũng vẫn có thể thấy. [PostgreSQL privileges](https://www.postgresql.org/docs/18/ddl-priv.html) · [GRANT và quyền từ PUBLIC](https://www.postgresql.org/docs/18/sql-grant.html)

Mẫu HBA cho **đợt triển khai đã duyệt**, đặt trên các rule tổng quát, kiểm tra mọi đường kết nối IPv4, IPv6 và local. Hiện file có bốn rule host và hai rule local. Giữ các rule cũ dành cho `postgres` và pgAdmin. Kiểm tra parse và một kết nối mới qua role quản trị trước khi bật role runtime.

```text
host  uav_delivery_phase3_test  uav_app  127.0.0.1/32  scram-sha-256
host  uav_delivery_phase3_test  uav_app  ::1/128       scram-sha-256
host  all                       uav_app  all          reject
local all                       uav_app               reject
```

PostgreSQL chọn rule HBA khớp đầu tiên. Chặn HBA theo role giúp bảo toàn quyền PUBLIC và hành vi các client hiện hữu. [PostgreSQL HBA](https://www.postgresql.org/docs/18/auth-pg-hba-conf.html)

### 7.2 Quyền runtime theo câu SQL thực tế

Startup dùng `current_database()`, health dùng `SELECT 1`, charging startup dùng `to_regclass`. Recovery và scheduler cần các quyền đọc/ghi bên dưới ngay cả khi không gọi từ REST. Socket.IO revalidate dùng cùng truy vấn Auth, và emit qua Node. Phân quyền ADMIN/OPERATOR do middleware và service xét, không cần cấp role PostgreSQL khác cho từng người dùng. Hardware MQTT và Software scheduler đi qua repository hiện hành. [Startup](../../apps/server/src/server.js) · [Auth repository](../../apps/server/src/repositories/auth.repository.js) · [Business repository](../../apps/server/src/repositories/business.repository.js) · [Mission repository](../../apps/server/src/repositories/mission-execution.repository.js) · [Charging repository](../../apps/server/src/repositories/charging.repository.js) · [Mission preflight SQL](../../apps/server/src/repositories/flight.repository.js)

| Bảng public | SELECT | INSERT | UPDATE | Căn cứ |
|---|---|---|---|---|
| `users` | `id`, `email`, `full_name`, `role`, `password_hash` | — | — | Tìm user, xác minh password hash, vai trò của Auth/REST/Socket. |
| `auth_sessions` | `id`, `user_id`, `refresh_token_hash`, `expires_at`, `revoked_at` | `id`, `user_id`, `refresh_token_hash`, `expires_at` | `refresh_token_hash`, `rotated_at`, `revoked_at` | Tạo phiên, rotate refresh, revoke và revalidate. Logout là UPDATE, không DELETE. |
| `stations` | `id`, `latitude`, `longitude` | — | — | Fleet, bãi sạc, tọa độ home. |
| `drone_models` | `id`, `max_payload_kg`, `cruise_speed_mps` | — | — | Giới hạn tải và tốc độ cấu hình tuyến. |
| `delivery_points` | `id`, `latitude`, `longitude` | — | — | Validate Order và đích Mission. |
| `waypoints` | `mission_id` | — | — | Phát hiện tuyến tùy chỉnh trong preflight. |
| `drones` | Toàn bảng | — | `status`, `battery_pct`, `updated_at` | Fleet, giữ chỗ, pin, tick và charging/commissioning. |
| `orders` | Toàn bảng | `id`, `delivery_point_id`, `weight_kg`, `status` | `status` | Tạo Order, điều phối và cập nhật trạng thái. |
| `missions` | Toàn bảng | `id`, `order_id`, `drone_id`, `station_id` | `status`, `version`, `started_at`, `finished_at` | Phân công, giữ chỗ và ghi trạng thái Mission. |
| `mission_executions` | Toàn bảng | `mission_id`, `config`, `snapshot`, `revision`, `execution_status`, `fault_code` | `snapshot`, `revision`, `execution_status`, `fault_code`, `updated_at` | Read, snapshot/revision, tick và recovery cả Hardware/Software. |
| `mission_commands` | `mission_id`, `command_id`, `actor_user_id`, `request`, `result` | `mission_id`, `command_id`, `actor_user_id`, `command`, `expected_revision`, `request`, `result` | — | Receipt idempotency, append command. |
| `charging_sessions` | Toàn bảng | `id`, `drone_id`, `station_id`, `status`, `initial_battery_pct`, `current_battery_pct`, `target_battery_pct`, `rate_pct_per_minute`, `started_at`, `updated_at`, `initiated_by` | `current_battery_pct`, `status`, `stop_reason`, `stopped_by`, `updated_at`, `finished_at`, `revision` | Bắt đầu, đọc, lịch sử, tick, dừng và gián đoạn. |
| `drone_events` | `id`, `drone_id`, `mission_id`, `event_type`, `details` | `drone_id`, `mission_id`, `event_type`, `details`, `created_at` | — | Điều kiện dock và audit append-only. |
| `incidents` | `id`, `drone_id`, `mission_id`, `incident_type`, `severity`, `status`, `created_at` | `id`, `drone_id`, `mission_id`, `incident_type`, `severity`, `details` | — | Đọc cảnh báo và tạo sự cố theo fault/recovery. |
| `delivery_confirmations` | — | `id`, `order_id`, `mission_id`, `successful`, `method`, `failure_reason` | — | Ghi xác nhận kết thúc Mission. |
| `telemetry` | Toàn bảng | `drone_id`, `mission_id`, `sim_time_s`, `x_m`, `y_m`, `z_m`, `battery_pct` | — | Route demo ADMIN hiện hành có INSERT/RETURNING. |

- Toàn bảng ở các dòng SELECT tương ứng với `SELECT *` hoặc `RETURNING *` của code hiện tại. Cột được liệt kê bao gồm cột dùng trong JOIN, predicate, ORDER BY và RETURNING. `SELECT … FOR UPDATE` cần thêm UPDATE trên ít nhất một cột của mỗi bảng được lock; các bảng `drones`, `orders`, `missions` và `mission_executions` đã có cột update nghiệp vụ. Không cần mở UPDATE cho bảng chỉ được đọc. [Quyền PostgreSQL theo thao tác](https://www.postgresql.org/docs/18/ddl-priv.html)
- Runtime không có SQL DELETE/TRUNCATE hoặc DDL, không cần quyền `REFERENCES` để dùng khóa ngoại có sẵn. Audit log và receipt được append, Incidents chỉ đọc/tạo từ runtime. Giải quyết Incident qua script quản trị là phạm vi khác. `users.password_hash` cần cho login. Hạn chế quyền đọc ở cấp cột, nhưng một login runtime có thể đọc mọi dòng của các cột được cấp; bảo vệ credential của role tương ứng.
- `telemetry` và `drone_events` có `id GENERATED ALWAYS AS IDENTITY` với sequence riêng, catalog xác nhận dependency identity. Code INSERT bỏ qua `id`; executor PostgreSQL 18 sinh identity nội bộ, nên dự thảo **không cấp USAGE, SELECT hoặc UPDATE trực tiếp trên sequence**. Kiểm INSERT sinh ID trong fixture được duyệt; kiểm direct `nextval`, `currval` và `setval` bị từ chối khi thiếu quyền sequence. Không xem ROLLBACK là cách hoàn nguyên việc đã tiêu thụ sequence. [Identity columns](https://www.postgresql.org/docs/18/ddl-identity-columns.html) · [PostgreSQL 18 executor](https://raw.githubusercontent.com/postgres/postgres/REL_18_STABLE/src/backend/executor/execExprInterp.c) · [Sequence functions](https://www.postgresql.org/docs/18/functions-sequence.html)
- `pg_catalog` có USAGE cho PUBLIC. Các hàm hệ thống cần thiết như `current_database`, `to_regclass`, `now`, `clock_timestamp` đã có EXECUTE cho PUBLIC, không cần GRANT FUNCTION. `pg_advisory_xact_lock` cũng có EXECUTE cho PUBLIC; mã runtime không cần dùng nó. Thiếu DDL hoặc quyền ledger vẫn ngăn runtime chạy migration. `schema_migrations` không có trong ma trận runtime. Nếu gói release loại route telemetry demo ADMIN bằng một thay đổi được duyệt, xem lại toàn bộ quyền trên `telemetry`.

### 7.3 SQL đề xuất, chưa chạy

Bước DBA dùng role hiện tại, tạo role ở trạng thái khóa để tránh mở các kết nối được PUBLIC cấp trước khi thiết lập HBA. Áp dụng phần GRANT object khi đã xác nhận kết nối DBA tới đúng `uav_delivery_phase3_test`. Không dùng lệnh theo toàn schema, không cấp quyền tương lai tự động, không cấp membership. Bảo toàn tất cả owner.

```sql
CREATE ROLE uav_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD NULL;

GRANT CONNECT ON DATABASE uav_delivery_phase3_test TO uav_app;

-- Run the rest only in uav_delivery_phase3_test, as DBA, after target checks.
BEGIN;
GRANT USAGE ON SCHEMA public TO uav_app;
GRANT SELECT (id, email, full_name, role, password_hash)
  ON TABLE public.users TO uav_app;
GRANT SELECT (id, user_id, refresh_token_hash, expires_at, revoked_at)
  ON TABLE public.auth_sessions TO uav_app;
GRANT INSERT (id, user_id, refresh_token_hash, expires_at)
  ON TABLE public.auth_sessions TO uav_app;
GRANT UPDATE (refresh_token_hash, rotated_at, revoked_at)
  ON TABLE public.auth_sessions TO uav_app;
GRANT SELECT (id, latitude, longitude)
  ON TABLE public.stations TO uav_app;
GRANT SELECT (id, max_payload_kg, cruise_speed_mps)
  ON TABLE public.drone_models TO uav_app;
GRANT SELECT (id, latitude, longitude)
  ON TABLE public.delivery_points TO uav_app;
GRANT SELECT (mission_id)
  ON TABLE public.waypoints TO uav_app;
GRANT SELECT
  ON TABLE public.drones TO uav_app;
GRANT UPDATE (status, battery_pct, updated_at)
  ON TABLE public.drones TO uav_app;
GRANT SELECT
  ON TABLE public.orders TO uav_app;
GRANT INSERT (id, delivery_point_id, weight_kg, status)
  ON TABLE public.orders TO uav_app;
GRANT UPDATE (status)
  ON TABLE public.orders TO uav_app;
GRANT SELECT
  ON TABLE public.missions TO uav_app;
GRANT INSERT (id, order_id, drone_id, station_id)
  ON TABLE public.missions TO uav_app;
GRANT UPDATE (status, version, started_at, finished_at)
  ON TABLE public.missions TO uav_app;
GRANT SELECT
  ON TABLE public.mission_executions TO uav_app;
GRANT INSERT (mission_id, config, snapshot, revision, execution_status, fault_code)
  ON TABLE public.mission_executions TO uav_app;
GRANT UPDATE (snapshot, revision, execution_status, fault_code, updated_at)
  ON TABLE public.mission_executions TO uav_app;
GRANT SELECT (mission_id, command_id, actor_user_id, request, result)
  ON TABLE public.mission_commands TO uav_app;
GRANT INSERT (mission_id, command_id, actor_user_id, command, expected_revision, request, result)
  ON TABLE public.mission_commands TO uav_app;
GRANT SELECT
  ON TABLE public.charging_sessions TO uav_app;
GRANT INSERT (id, drone_id, station_id, status, initial_battery_pct, current_battery_pct, target_battery_pct, rate_pct_per_minute, started_at, updated_at, initiated_by)
  ON TABLE public.charging_sessions TO uav_app;
GRANT UPDATE (current_battery_pct, status, stop_reason, stopped_by, updated_at, finished_at, revision)
  ON TABLE public.charging_sessions TO uav_app;
GRANT SELECT (id, drone_id, mission_id, event_type, details)
  ON TABLE public.drone_events TO uav_app;
GRANT INSERT (drone_id, mission_id, event_type, details, created_at)
  ON TABLE public.drone_events TO uav_app;
GRANT SELECT (id, drone_id, mission_id, incident_type, severity, status, created_at)
  ON TABLE public.incidents TO uav_app;
GRANT INSERT (id, drone_id, mission_id, incident_type, severity, details)
  ON TABLE public.incidents TO uav_app;
GRANT INSERT (id, order_id, mission_id, successful, method, failure_reason)
  ON TABLE public.delivery_confirmations TO uav_app;
GRANT SELECT
  ON TABLE public.telemetry TO uav_app;
GRANT INSERT (drone_id, mission_id, sim_time_s, x_m, y_m, z_m, battery_pct)
  ON TABLE public.telemetry TO uav_app;
COMMIT;
```

Sau khi HBA và grant được kiểm chứng, trong psql tương tác của DBA đặt `password_encryption` là `scram-sha-256` cho phiên nhập và dùng lệnh `\password uav_app`. Người dùng nhập trực tiếp bằng prompt ẩn. Mật khẩu phải độc lập với `postgres`, MQTT Backend và MQTT ESP32. Không đưa secret vào SQL, tham số shell hay log. Sau đó mới bật login bằng SQL dưới đây, khi đã được duyệt:

```sql
ALTER ROLE uav_app LOGIN;
```

Cập nhật riêng `PGUSER=uav_app` và `PGPASSWORD` trong `apps/server/.env` ignored hoặc secret inject vào tiến trình runtime. Giữ nguyên host/port/DB. Kiểm tra biến môi trường tiến trình vì `dotenv` hiện không ghi đè giá trị đã có. Legacy experiment và pgAdmin giữ nguyên. Entry Backend hiện chấp nhận user bất kỳ qua `PGUSER`, nên chưa cần sửa logic nghiệp vụ để dùng role này cho Phase 3. Nếu triển khai database tên khác hoặc host khác, `env.js` hiện có guard hardcode Phase 3 + loopback. Cần thay bằng profile đích được duyệt và kiểm thử từ chối kết nối nhầm; không bỏ guard chung.

### 7.4 Runtime, công cụ quản trị và fixture

| Công cụ | Phân tách đề xuất |
|---|---|
| `migrate.cjs` và seed | Tiến trình DBA/migrator dùng credential riêng, được quyền CREATE trên schema, DDL của các object liên quan, REFERENCES cho schema migration và quyền tệp ledger/seed phù hợp. Owner của object hiện tại vẫn là `postgres`; migration sửa chúng do owner/DBA đã duyệt thực hiện. Không cấp quyền DDL hoặc ledger cho runtime. |
| `init-auth-users.cjs` | Dùng luồng quản trị danh tính riêng vì có INSERT/UPDATE password hash và lock users. Runtime có SELECT theo API, không dành cho bootstrap account. |
| `inspect-db.cjs` | Đọc với giao dịch READ ONLY. Đề xuất dùng credential inspector/DBA riêng. Phạm vi thực là SELECT trên missions (CTE SELECT *), và cột liên quan của drones, orders, incidents, charging_sessions, mission_executions cùng catalog hệ thống. Các mục nghiệp vụ nằm trong quyền đọc runtime hiện đề xuất, nhưng inspector cần quyền nhìn metadata phù hợp để kiểm kê đầy đủ. Không thêm quyền ghi cho inspector. |
| `preview-mission-config.cjs` | Chạy mô phỏng/preflight bằng truy vấn đọc; có thể dùng profile inspector được cấp cột flight-config tương ứng hoặc chỉ dùng DBA trong giai đoạn chuyển tiếp. |
| `recover-test-missions.cjs --apply` | Công cụ vận hành có ghi và resolve Incident; giữ profile quản trị đã duyệt, không mở UPDATE incidents cho runtime. Dry-run đọc vẫn đi đúng DB guard. |
| Preload `charging-db.cjs`, Desktop smoke, Mobile viewport, MP-SIT, test DB | Hiện nhiều harness tái dùng cfg Backend cho bootstrap, CREATE DATABASE, seed/users và truy vấn chuẩn bị. Trước khi chạy các ca này với role hạn chế, tách bước provision dưới DBA/provisioner khỏi backend của fixture chạy dưới login giới hạn riêng. Cấp identity, role/DB scope và grants cho đúng fixture đã duyệt; không nới `uav_app` bằng CREATEDB hoặc quyền vào MP-13 để giữ test cũ chạy. Harness chỉ đọc/không cần provision dùng profile phù hợp. |
| Backup/restore và experiment database-api | Backup dùng profile backup/DBA của đúng DB, không dùng credential runtime để dump tất cả. Restore do role có quyền sở hữu thích hợp chạy. Experiment không sử dụng `uav_app` trong đợt này. |

Cách thay mã về sau nếu muốn tách triệt để là cung cấp profile tiến trình riêng cho migrator, inspector và provisioner; giữ DB guard và kiểm tra role/DB kỳ vọng trong harness. Chưa sửa những script này.

### 7.5 Kịch bản kiểm thử và rollback sau phê duyệt

1. **Kiểm tra danh tính và quyền.** Dùng kết nối TCP SCRAM mới, xác nhận `session_user`/`current_user` là `uav_app`, đúng Phase 3, role không có membership, không là superuser/owner. So ACL hiệu lực theo cột, cùng `has_schema_privilege`, `has_sequence_privilege` và kiểm tra grant option. Thử đăng nhập mới tới `postgres`, `uav_delivery`, MP-13 và một fixture khác phải bị HBA từ chối. Kiểm tra role `postgres` và pgAdmin vẫn đi rule hiện tại, không đổi profile. Xác nhận PUBLIC TEMP trên Phase 3 vẫn là hành vi dự kiến trừ khi có phê duyệt khác.
2. **Ca cho phép.** Bắt đầu bằng SELECT/health và chạy readiness Backend với MQTT tắt, sau khi kiểm tra không có Mission active/phiên sạc cần scheduler ghi. Kiểm REST Fleet/Order/Mission/Charging, login/refresh/logout và role trên lớp API/Socket. Đặt các ca tạo Order, assign, lock/revision, tick/recovery, charging, telemetry demo, audit/incident và confirmation trên fixture được phê duyệt độc lập. Test Hardware có thể dùng adapter mock trước; ca Wokwi hoặc thay đổi firmware là nhiệm vụ riêng. Các ca write có phát sinh session/sequence hoặc hiệu ứng ngoài DB không chạy trên Phase 3 chỉ để kiểm quyền. Bảo toàn dữ liệu Phase 3 và MP-13 bằng snapshot/inspector.
3. **Ca từ chối.** Trên kết nối role giới hạn, kiểm đọc `schema_migrations` và `SELECT * FROM users` bị từ chối, cập nhật role/password app và status incidents bị từ chối, cột ngoài grant, DELETE, TRUNCATE, CREATE persistent table/schema, ALTER/DROP table, CREATE DATABASE/ROLE, direct sequence và `SET ROLE postgres` bị từ chối. Ưu tiên kiểm catalog; thử DDL/DML âm có thể thành công nếu grant sai nên chỉ thực hiện trên fixture cô lập với rollback thích hợp. Kiểm token và role API riêng, không kết luận SQL GRANT thay thế middleware.
4. **Rollback.** Giữ phiên DBA đã xác thực và bản cấu hình runtime cùng HBA trước thay đổi trong nơi được bảo vệ. Dừng pool/tiến trình do dự án sở hữu. Nếu chuyển đổi lỗi, khôi phục cấu hình runtime trước đó theo quyết định của người dùng và kiểm readiness; hiện trạng dùng superuser với mật khẩu dùng lại là rủi ro đã biết. DBA đặt `uav_app NOLOGIN` để ngăn kết nối mới, đóng các phiên do tác vụ sở hữu và xử lý ACL đã cấp theo danh sách đối chiếu. Kiểm kết nối quản trị trước khi khôi phục rule HBA riêng cho role. Chỉ thu hồi grant hoặc xóa role mới sau khi đã duyệt và xác minh không còn phụ thuộc. Không dùng DROP OWNED hoặc thay đổi quyền PUBLIC/owner của database khác.

### 7.6 So sánh phương án và phê duyệt còn thiếu

| | Tạo role `uav_app` | Rotate `postgres` |
|---|---|---|
| Lợi ích trực tiếp | Backend dùng mật khẩu riêng và mất quyền quản trị toàn instance khi cutover. | Thu hồi mật khẩu PostgreSQL đã từng dùng chung, áp dụng cả superuser. |
| Phụ thuộc | GRANT theo cột, HBA, local env Backend và tách profile quản trị/harness. | Đồng bộ Backend, experiment, pgAdmin và các consumer dùng superuser. |
| Rủi ro còn lại | Mật khẩu superuser cũ vẫn tồn tại và từng xuất hiện trong firmware. | Nếu Backend vẫn dùng `postgres`, runtime vẫn có quyền quá rộng. |
| Trạng thái | Thiết kế và đối chiếu catalog xong, chờ phê duyệt. | Người dùng chưa đồng ý rotate hoặc cập nhật pgAdmin cùng đợt. |

Cần phê duyệt riêng việc tạo/bật role và grant Phase 3, cấu hình HBA, cách nhập mật khẩu và cutover local env, và phạm vi fixture cho thử nghiệm có ghi. Giữ nguyên ACL EMQX hiện tại trong kế hoạch rotate MQTT riêng từng credential Backend rồi ESP32 với kiểm TLS, phân quyền topic và telemetry. Chỉ build artifact thay thế sau phê duyệt; firmware chứa credential thật giữ nội bộ. MQTT rotation hoặc việc chuyển Backend sang `uav_app` vẫn không thu hồi mật khẩu PostgreSQL cũ. Security Hardening A chưa PASS cho đến khi xử lý credential cũ của `postgres` trong một cửa sổ được duyệt và xác minh lại.

## 8. Triển khai role runtime đã được phê duyệt

Ngày 07/12/2026, giờ Việt Nam. **PostgreSQL runtime least privilege: PASS.** **PostgreSQL superuser credential rotation: NOT RUN, chưa được phê duyệt.** Kết quả rollout này thay cho trạng thái chờ triển khai ở mục 7. Multi-platform SIT vẫn **14/15 PASS**. MP-13 vẫn **FAIL và tạm hoãn**.

### Chuẩn bị và quyền hiệu lực

Xác nhận PostgreSQL 18.7 tại `127.0.0.1:5432`. Trước thay đổi có 36 database với tên, OID, owner khớp manifest cleanup, chưa có `uav_app`, và không có client nghiệp vụ đang mở. Tài khoản thực thi mở được đúng `pg_hba.conf` do PostgreSQL báo. Giữ phiên DBA trong lúc đổi HBA và kiểm thử. Sao lưu `pg_hba.conf`, cấu hình local của Backend và experiment vào `.local-backups/postgresql-role-security-20261207022724278/` trên D. Thư mục Git ignore và ACL hạn chế tài khoản được cấp quyền cùng SYSTEM. Đọc lại bản sao và xác minh SHA-256. Manifest cục bộ chứa tên database, OID, owner, run ID, mục đích và thời điểm tạo fixture. Chín archive cleanup cũ được kiểm lại checksum, và cặp backup trước migration 004 cũng còn khớp.

Role `uav_app` được tạo ở `NOLOGIN`, rồi mới bật `LOGIN` sau xác minh quyền và HBA. Role có `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT`, 0 membership. Ma trận mục 7.2–7.3 được so với quyền hiệu lực ở cả Phase 3 và fixture trước test. Mỗi DB có 16 bảng runtime và 116 cột đã xác minh SELECT/INSERT/UPDATE theo ma trận. CONNECT và USAGE đạt. Quyền CREATE trên schema public, quyền DELETE/TRUNCATE/REFERENCES/TRIGGER/MAINTAIN trên bảng, quyền trực tiếp trên sequence và quyền trên ledger đều không có. TEMPORARY tiếp tục được nhận từ PUBLIC. Các phép thử quyền lấy cả quyền gián tiếp qua catalog vào tài khoản; Phase 3 không có routine/view riêng công khai hoặc membership nâng quyền trong phạm vi đã audit. Owner và ACL PUBLIC được bảo toàn.

Lần xác minh quyền đầu tiên gặp lỗi cú pháp trong truy vấn kiểm tra. GRANT của lần đó được thu hồi trong khi role vẫn `NOLOGIN`. Sau khi sửa truy vấn và chuẩn hóa đối chiếu ACL mặc định, áp lại đúng ma trận trên **cùng một fixture**, không mở rộng quyền. Mật khẩu người dùng nhập dưới dạng SecureString DPAPI được đối chiếu trong bộ nhớ để bảo đảm khác PostgreSQL và cả hai cấu hình MQTT. Chỉ ghi verifier SCRAM cho role, không ghi giá trị hoặc verifier trong tài liệu hay đầu ra kiểm thử.

### HBA và trạng thái Backend

File HBA tại `C:/Program Files/PostgreSQL/18/data/pg_hba.conf` giữ nguyên các rule cũ cho `postgres` và client khác. Khối `uav_app` đứng trước các rule tổng quát. Trạng thái cuối còn đúng bốn rule như mẫu ở mục 7.1, gồm hai allow loopback SCRAM cho Phase 3 và hai reject. Catalog HBA không báo lỗi. Kết nối mới bằng `postgres` qua TCP đã xác thực thành công sau khi áp rule và sau khi bỏ ngoại lệ fixture. Không sửa profile pgAdmin4 và không kiểm thử qua GUI pgAdmin.

`apps/server/.env` ignored đã đổi duy nhất `PGUSER` và `PGPASSWORD`. Tiến trình Node mới nạp file qua cơ chế cấu hình Backend hiện có, xác minh kết nối tới `uav_delivery_phase3_test` bằng `uav_app`. Truy vấn Phase 3 chạy trong transaction **READ ONLY**. Kết nối IPv4 và IPv6 loopback đều đạt. File experiment, cấu hình MQTT, JWT và tài khoản ứng dụng giữ nguyên. Khi chạy migrator hoặc script DBA sau này cần dùng profile quản trị riêng. Backend Phase 3 không được khởi động trong đợt này vì entry point gọi recovery và scheduler. Bằng chứng startup/readiness dùng fixture.

### Kiểm thử fixture

Fixture duy nhất `uav_delivery_charging_isolated_role_security_20261207022724278`, OID **34627**, owner `postgres`, tạo 09:27:26 ngày 07/12/2026 giờ Việt Nam. Khởi tạo bằng migration/seed hiện có theo profile DBA, thêm tài khoản Auth tổng hợp riêng. Backend fixture chạy `MQTT_ENABLED=false`.

| Nhóm | Kết quả |
|---|---|
| Startup, readiness, REST, Auth và Socket.IO | Health xác nhận đúng fixture. PostgreSQL ghi nhận pool Backend dùng `uav_app`. ADMIN/OPERATOR login thành công, password sai và yêu cầu chưa xác thực bị từ chối, refresh đạt. OPERATOR bị từ chối ở thao tác commission của ADMIN. Socket không có token bị chặn, socket hợp lệ nhận sự kiện. Fleet trả đủ ba UAV. |
| Order và Mission | Tạo và đọc Order, phân công UAV-03, START/PAUSE/RESUME bằng Software Runtime đạt. Mission `mis-c99dbe88` hoàn tất giao hàng, có đúng một Delivery Confirmation thành công. |
| Station Charging, audit và identity | Phiên UAV-02 hoàn tất. Telemetry và audit được ghi qua Backend, ID được sinh tự động trong cả hai bảng identity dù role không có grant trực tiếp lên sequence. |
| Incident và consistency | Restart Backend khi Mission `mis-2b409947` đang bay tạo Incident `BACKEND_RESTART`. REST trả Incident và Execution chuyển `INTERRUPTED` theo thiết kế. Inspector trên fixture trả rỗng cho consistency, executions và charging. |
| Quyền ACL bị từ chối | SQLSTATE `42501` với DELETE, TRUNCATE, ALTER TABLE, CREATE TABLE thường, DROP TABLE, ghi migration ledger, gọi sequence trực tiếp, đọc sequence, SET ROLE postgres và UPDATE vai trò user ứng dụng. CREATE DATABASE và CREATE ROLE được kiểm bằng thuộc tính role, không thực thi. |
| PUBLIC TEMPORARY | CREATE TEMP TABLE từng bước đã được kiểm tra và rollback trong fixture. Không áp dụng kết luận cấm mọi CREATE. |
| HBA | Kết nối bằng `uav_app` tới `postgres`, `uav_delivery` và MP-13 bị HBA từ chối với SQLSTATE `28000`. Kết thúc test, kết nối tới fixture bị reject cả IPv4 và IPv6. |

Backend kiểm thử đã dừng, không còn kết nối fixture. Đã bỏ ngoại lệ HBA tạm thời và thu hồi GRANT trực tiếp của `uav_app` trên fixture. Fixture và bằng chứng được giữ, không DROP. Database hiện có **37**, gồm đủ 36 database ban đầu với cùng tên, OID và owner.

### Dữ liệu bảo vệ và phương án khôi phục

- Đã so sánh số dòng và dấu vân tay dữ liệu toàn bộ 17 bảng public cùng hai sequence ở Phase 3 và MP-13 trước/sau. Hai DB giữ dữ liệu và owner theo snapshot. Phase 3 chỉ còn ngoại lệ đã duyệt `ord-45773963`; tác vụ không ghi dữ liệu nghiệp vụ tại đó. Order `ord-793db211` của MP-13 vẫn `PENDING`, chưa liên kết Mission, dữ liệu tài khoản ADMIN giữ nguyên.
- Nếu cần quay lui, giữ DBA session, dừng pool thuộc tác vụ, khóa `uav_app` bằng NOLOGIN, khôi phục đúng HBA và env từ bản sao đã kiểm checksum, và thu hồi GRANT trực tiếp theo ma trận đã áp dụng. Mở kết nối DBA mới để xác minh đường khôi phục. Không cần đổi owner, xóa fixture hay đổi mật khẩu `postgres`.

## 9. Quyền catalog điểm giao Phase 3

Trong lượt triển khai danh mục năm điểm, Phase 3 được cấp duy nhất `GRANT SELECT (name) ON TABLE public.delivery_points TO uav_app;`. Hai snapshot quyền hiệu lực trên PostgreSQL kiểm lại **116 cột của 16 bảng runtime** trước và sau. Tổng số cột schema giữ 116. Số cột có ít nhất một quyền hiệu lực tăng từ **101 lên 102**, số cặp cột–quyền hiệu lực tăng từ **173 lên 174**. ACL trực tiếp tăng từ 92 lên 93 cột. Quyền mới không có grant option; không có INSERT, UPDATE hoặc DELETE điểm giao. Quyền vào database, schema, bảng, sequence, thuộc tính role, HBA và mọi cột khác giữ nguyên.

Kết nối mới `uav_app` READ ONLY xác minh truy vấn catalog thực tế và các truy vấn cũ. Route HTTP chạy riêng qua middleware JWT thật và phiên auth tổng hợp trong bộ nhớ, với query thật bằng `uav_app`. ADMIN/OPERATOR đạt 200, thiếu token 401, vai trò không hợp lệ 403. Backend đầy đủ chưa được chạy trên Phase 3 vì recovery và scheduler có thể ghi dữ liệu. PostgreSQL superuser credential rotation vẫn NOT RUN. [Backup và kết quả triển khai](multiple-delivery-points-test-results.md#kết-quả-triển-khai-phase-3-ngày-07122026)
- Profile local Backend đã bớt đặc quyền. Mật khẩu superuser cũ vẫn tồn tại và từng trùng MQTT. Việc rotate PostgreSQL superuser, rotate MQTT từng vai trò và phát hành firmware thay thế chưa thực hiện. Không dùng kết quả runtime để đánh dấu hoàn tất toàn bộ Security Hardening A.
