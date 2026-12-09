# Kiểm thử năm điểm giao hàng thiết lập trước

Ngày 07/12/2026. Nhánh `feature/phase3`, checkpoint nền `150a008`. [Thiết kế và mô hình năng lượng](../02-architecture/multiple-delivery-points.md)

## Danh mục và hợp đồng

| ID | Tên API | Latitude | Longitude | Khoảng cách từ Station-01 |
|---|---|---:|---:|---:|
| `point-a` | Point A | 21.0300 | 105.8600 | 625 m |
| `point-b` | Point B | 21.0307 | 105.8558 | 296 m |
| `point-c` | Point C | 21.0260 | 105.8550 | 290 m |
| `point-d` | Point D | 21.0290 | 105.8500 | 439 m |
| `point-e` | Point E | 21.0258 | 105.8495 | 573 m |

`GET /api/delivery-points` trả danh mục từ PostgreSQL theo ID, có các trường `id/name/latitude/longitude`. ADMIN và OPERATOR dùng Bearer token hiện có. `POST /api/orders` tiếp tục nhận `deliveryPointId` và `weightKg`; thiếu ID trả 400, ID không tồn tại trả 404. ID điểm trong Execution lấy từ Order, hình học tuyến lấy từ config đã lưu. Tọa độ Station-01 và bản ghi Point A giữ nguyên; API hiển thị tên cũ của A dưới dạng `Point A`.

## Script triển khai Phase 3

Chạy hai file sau từ root repository bằng profile DBA/migrator đã được cấu hình, cùng database `uav_delivery_phase3_test`. Hai script dừng nếu tên database sai. Script dữ liệu cũng kiểm tra tọa độ Station-01 và Point A trước khi ghi B–E.

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d uav_delivery_phase3_test -f database/scripts/update-phase3-delivery-points.sql
psql -h 127.0.0.1 -p 5432 -U postgres -d uav_delivery_phase3_test -f database/scripts/grant-phase3-delivery-point-name.sql
```

Quyền bổ sung duy nhất là `GRANT SELECT (name) ON TABLE public.delivery_points TO uav_app;`. Các cột ID và tọa độ đã đọc được. Seed `004_delivery_points.sql` cũng được đăng ký vào migrator cho DB mới và DB đã migrate. Script cập nhật riêng chỉ áp dụng SQL seed này; nếu chạy migrator sau đó, seed được kiểm lại và ghi checksum theo quy trình hiện có. Lượt triển khai thực tế gom phần SQL của hai script vào một transaction, xem mục triển khai bên dưới.

## Môi trường và kết quả đã xác nhận

Fixture duy nhất `uav_delivery_charging_isolated_points_20261207`, OID **35066**, owner `postgres`, Run ID `delivery-points-20261207`. Backend fixture dùng profile `postgres` được chọn rõ ràng để kiểm tra chức năng, test preload khóa vào đúng fixture và MQTT tắt. Tài khoản ứng dụng là tài khoản tổng hợp của test. Kết quả fixture không đại diện cho quyền `uav_app`. Manifest và bằng chứng giữ ở `.local-backups/delivery-points-20261207/`, Git ignore. Fixture được giữ lại.

| Hạng mục | Kết quả |
|---|---|
| Migration/seed | PASS. Migrator chạy lại xác minh checksum. Seed chạy trực tiếp hai lần vẫn đúng năm dòng. Va chạm ID với tên sai bị từ chối; transaction kiểm tra rollback, dữ liệu trở lại đúng bản gốc. Station-01 và Point A giữ nguyên. |
| PostgreSQL Phase 3 trước triển khai | PASS cho xác minh chỉ đọc. Truy vấn tên điểm bằng `uav_app` lúc đó bị từ chối với `42501`. |
| REST | PASS trên fixture với ADMIN/OPERATOR, từ chối thiếu/sai token, trả đúng năm dòng theo thứ tự, xử lý ID không tồn tại và ID thiếu. Cả năm Order lưu đúng điểm. Thử PATCH đích của Order đã phân công nhận 404. Phân công UAV-02 ở mức pin thấp bị từ chối. |
| Core | PASS A/B/C/D/E. Từng test xác nhận tọa độ, khoảng cách, preflight, từ chối pin thấp, bàn giao và về đúng trạm. Tổng unit Backend 101/101. Tải trọng giữ vai trò giới hạn preflight; công thức hiện hành không có hệ số tăng tiêu hao theo tải. |
| Software Runtime đồng thời | PASS. UAV-02 đến B (`mis-c0087c55`), UAV-03 đến C (`mis-114ed54f`). Khi UAV-02 PAUSE, vị trí của nó giữ nguyên và thời gian mô phỏng của UAV-03 tăng. RESUME đạt. Mỗi Mission có đúng một Delivery Confirmation thành công, về Station-01 với Execution COMPLETED. Config sau START giữ nguyên qua reload và sau hoàn thành. Hai UAV AVAILABLE; sạc UAV-02 sau Mission đạt 100%. |
| Web build | PASS TypeScript và production build, output riêng tại `.local-backups/delivery-points-20261207/web/`. |
| Chromium | PASS đăng nhập, đủ năm lựa chọn, tạo B/C, phân công UAV-02, thấy hai tuyến với hai đích khác nhau cùng lúc, reload và Socket.IO kết nối lại sau đăng nhập, Android viewport 390×844 không tràn ngang. Tile nền ngoài mạng bị chặn trong test; marker và polyline được xác minh ở entity Cesium. Bằng chứng `web-concurrent.png`, `web-mobile.png` và `integration-result.json`. |
| Hardware, Desktop và Android native | NOT RUN với chức năng này. Giữ firmware/MQTT/EXE/APK đã có. Không chạy Wokwi, MP-13 hoặc build native. |

Kiểm tra lúc chạy fixture giữ nguyên tên, OID và owner của **37 database ban đầu**, tổng 38 với fixture mới. Phase 3 lúc đó chỉ có Point A, giữ `ord-45773963` ASSIGNED và `mis-f9e5e66c` COMPLETED, 0 Mission chưa kết thúc, 0 Execution ACTIVE, 0 Incident OPEN. Fixture MP-13 giữ `ord-793db211` PENDING, không liên kết Mission.

Fixture mới kết thúc với 0 Mission chưa kết thúc, 0 Execution ACTIVE, 0 Incident OPEN và 0 phiên sạc CHARGING. Backend và Vite preview của phép thử đã đóng.

## File thuộc nhiệm vụ

- Dữ liệu và quyền: `database/seeds/004_delivery_points.sql`, `database/scripts/update-phase3-delivery-points.sql`, `database/scripts/grant-phase3-delivery-point-name.sql`, `apps/server/scripts/migrate.cjs`.
- Backend: `apps/server/src/{controllers,repositories,routes,services}/business.*.js`, `apps/server/src/simulation/software-runtime.js`. Test core: `apps/server/tests/delivery-points.test.cjs`.
- Shared Client: `apps/client/src/App.tsx`, `apps/client/src/mission/mission-client.ts`, `apps/client/src/mission/MissionMap.tsx`.
- Tài liệu: `README.md`, `docs/01-requirements/{SRS,use-cases,business-rules}.md`, `docs/02-architecture/multiple-delivery-points.md`, `docs/04-database-api/{api-contract,api-contract-reference}.md`, báo cáo này.

## Kết quả triển khai Phase 3 ngày 07/12/2026

| Hạng mục | Kết quả |
|---|---|
| Preflight | PostgreSQL 18.7 tại 127.0.0.1:5432, `uav_delivery_phase3_test`, OID 16670, owner `postgres`. Không có session khác vào DB đích, tiến trình Backend hay socket MQTT đang hoạt động. Catalog trước cập nhật chỉ có Point A. |
| Backup | Custom format tại `.local-backups/multiple-delivery-points-deployment-20261207-144110/uav_delivery_phase3_test.dump`, **92.565 byte**. SHA-256 `e542cd515fd47e929e6803bdf8afab04a9ff556e6c0361e1db936a5a702fb734`. `pg_dump` và `pg_restore --list` đạt; giải mã đọc hết archive bằng `pg_restore --file=NUL` đạt. Chưa restore vào database. Thư mục Git ignore và Windows ACL chỉ cấp cho tài khoản thực thi và SYSTEM. |
| Dữ liệu và quyền | Khóa bảng, đối chiếu snapshot sau backup, áp dụng SQL từ hai script đã duyệt trong cùng transaction. Chạy lại seed và GRANT trước COMMIT xác nhận idempotent. Sau commit, bảng danh mục có đúng năm điểm như trên. Quyền bổ sung duy nhất là SELECT cột `delivery_points.name` cho `uav_app`, không có grant option hoặc quyền ghi điểm. |
| Least privilege | Kết nối TCP mới xác nhận `current_user=uav_app`, đúng Phase 3, transaction READ ONLY. Truy vấn đúng của repository trả năm điểm. Các truy vấn đọc cũ vẫn trả 3 UAV, 26 Order, 24 Mission và 23 Execution. |
| HTTP endpoint tách riêng | PASS với chính route/controller/repository và middleware JWT của ứng dụng. HTTP loopback truy vấn Phase 3 bằng `uav_app` trong transaction READ ONLY. ADMIN/OPERATOR nhận 200, vai trò không hợp lệ 403, thiếu token 401. Session auth tổng hợp giữ trong bộ nhớ. |
| Backend đầy đủ với role runtime | BLOCKED cho kiểm thử live end-to-end. HBA chỉ cho `uav_app` vào Phase 3; startup đầy đủ có recovery và scheduler. Ca tối thiểu còn lại cần một fixture được phê duyệt cho role runtime với ma trận grant tương ứng, session test và MQTT tắt. Ca HTTP tách riêng ở trên và ca tích hợp DBA trước đó không thay thế luồng này. |
| Database Consistency | So SHA-256 toàn hàng của 16 bảng còn lại và vị trí 2 sequence trước/sau, đều khớp. Station-01 và Point A giữ nguyên. 0 Mission chưa kết thúc, 0 Execution ACTIVE, 0 Charging Session đang chạy, 0 Incident OPEN. Inspector thô chỉ ghi ngoại lệ `ord-45773963` đã duyệt. Fixture MP-13 và Order PENDING không đổi. |
| Regression nhẹ | Backend unit **101/101** gồm A–E; TypeScript typecheck PASS. Tái sử dụng kết quả tích hợp API, Chromium và Software Runtime của fixture. |

Số database trước/sau là **38/38**, tên, OID và owner khớp. Không tạo database mới. Phương án quay lui trước commit là ROLLBACK. Sau commit, nếu cần quay lui, đưa Web/Backend về bản trước, sao lưu lại và kiểm tra mọi tham chiếu trước khi chỉnh danh mục. Thu hồi duy nhất `REVOKE SELECT (name) ON TABLE public.delivery_points FROM uav_app` nếu được duyệt. Giữ các điểm đã được Order tham chiếu; mọi thao tác xóa hoặc restore cần phê duyệt riêng.

### Đề xuất Git checkpoint riêng

- **Hardening C** gồm `package.json` và `package-lock.json` của `apps/server`, `apps/client`, `experiments/database-api`, cùng `docs/07-testing/release-security-plan.md`.
- **Multiple delivery points** gồm các file chức năng ở mục trước, báo cáo này và phần cập nhật triển khai trong `docs/07-testing/security-hardening-postgresql.md`. Giữ ngoài hai checkpoint các thay đổi Auth, `experiments/architecture/phase2-audit.mjs`, file workspace, script dry-run của Final Regression và artifact/backup. Chưa tạo commit.

## Bổ sung sau Final Regression

Ca Backend đầy đủ với `uav_app` đã chạy trên fixture OID 35066, qua startup, Auth, REST và Socket.IO. Web tạo Order D, Desktop tạo Order E, Android phân công cả hai. Hai UAV phần mềm đến đúng điểm, mỗi Mission có một xác nhận, cùng về trạm và sạc hoạt động. Quyền/HBA tạm thời đã được thu hồi. Hardware Runtime với điểm mới vẫn chưa kiểm thử. Multi-platform SIT lịch sử giữ **14/15 PASS**, MP-13 **FAIL và tạm hoãn**. [Báo cáo Final Regression](final-regression-testing.md)
