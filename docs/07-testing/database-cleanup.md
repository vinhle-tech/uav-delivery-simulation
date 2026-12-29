# Biên bản kiểm tra trước cleanup PostgreSQL

Ngày 07/12/2026, giờ Việt Nam. **Đợt cleanup dừng ở bước kiểm tra trước khi sao lưu.** Yêu cầu phê duyệt quy định dừng và báo cáo khi có sai lệch so với audit. Danh sách 45 database khớp, nhưng số byte đo bằng `pg_database_size` chênh so với báo cáo ở 43 database, gồm cả chín fixture được phép xóa. [Báo cáo audit gốc](database-audit.md)

## Kiểm tra môi trường và sai lệch

- Kết nối quản trị đúng `127.0.0.1:5432`, PostgreSQL 18.7, chỉ dùng transaction đọc. Tài khoản kết nối có quyền superuser. `data_directory` là `C:/Program Files/PostgreSQL/18/data`. Không có tablespace ngoài.
- Hai lần đọc danh mục cùng ghi nhận 45 database, không có tên mới hoặc mất tên. OID và owner khớp giữa hai lần đọc. Tất cả database có owner `postgres`. Nhóm A có 6, B có 16, C có 9 và D có 14.
- Không có kết nối PostgreSQL client khác ngoài phiên kiểm tra, prepared transaction hoặc logical replication slot ở các lần lấy mẫu. Trên các cổng dịch vụ được kiểm tra chỉ thấy cổng PostgreSQL 5432. Tiến trình Node liên quan là Playwright MCP nền, không trùng mẫu Backend hoặc test harness của dự án.
- `pg_dump` và `pg_restore` đều báo phiên bản 18.7. Thư mục `.local-backups` nằm trên ổ D và được Git bỏ qua. Archive `phase3-before-004.dump` cùng `before-evidence.json` vẫn có mặt, và SHA-256 khớp giá trị đã ghi trong audit.
- Đã đối chiếu tên đầy đủ của chín đích với mục C của audit và rà tham chiếu trong mã, cấu hình, test harness và báo cáo. Chỉ tìm thấy đúng các tên này trong báo cáo audit. Cả chín đều có một Order seed `ord-001`, một tài khoản ADMIN thử nghiệm, hai audit `SOFTWARE_DOCK_INITIALIZED` và bốn migration. Bảng Mission, Execution, Incident, Charging Session, Delivery Confirmation, Telemetry và Mission Command đều rỗng.

Ở mỗi database có chênh lệch, dung lượng tăng đúng **160.944 byte**. Kiểm tra `pg_stat_file` theo OID cho thấy tệp `base/<oid>/pg_internal.init` có đúng kích thước này ở cả 43 database. Kết quả phù hợp với cách PostgreSQL lưu cache mô tả quan hệ, và kiểm tra dữ liệu nhóm C không phát hiện nghiệp vụ mới. Audit cũ không lưu snapshot theo tệp nên không xác định được trực tiếp thời điểm cache xuất hiện. [Mã nguồn cache quan hệ PostgreSQL](https://doxygen.postgresql.org/relcache_8c_source.html)

## Phạm vi phê duyệt và kết quả từng database

| Database | OID | Dung lượng hiện tại (byte) | Kiểm tra dữ liệu | Backup | DROP |
|---|---:|---:|---|---|---|
| `uav_delivery_charging_isolated_desktop_1796188448333` | 27244 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188523795` | 27677 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188596698` | 28110 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188652130` | 28543 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188711634` | 28976 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188761467` | 29409 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188810170` | 29842 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796188834814` | 30275 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |
| `uav_delivery_charging_isolated_desktop_1796189053395` | 31141 | 9.344.703 | PASS | Chưa tạo | Chưa thực hiện |

Các tên trên là toàn bộ allowlist phê duyệt. Có **0/9 backup mới**, **0/9 archive và checksum mới** và **0/9 DROP**. Thư mục backup mới và manifest chưa được tạo. Cả chín database vẫn còn. Không thực hiện restore test.

## Dung lượng

| Phép đo | Audit gốc (byte) | Kiểm tra trước cleanup (byte) | Đọc xác nhận (byte) |
|---|---:|---:|---:|
| Tổng 45 database | 418.836.819 | 425.757.411 | 425.757.411 |
| Chín database trong allowlist | 82.653.831 | 84.102.327 | 84.102.327 |

| Ổ | Trống lúc kiểm tra đầu (byte) | Trống lúc kiểm tra cuối (byte) | Chênh lệch quan sát (byte) |
|---|---:|---:|---:|
| C | 6.391.873.536 | 9.503.219.712 | 3.111.346.176 |
| D | 248.434.208.768 | 248.434.208.768 | 0 |

Dung lượng PostgreSQL đã thu hồi và dung lượng backup mới đều bằng **0 byte**. Chênh lệch ổ C là thay đổi dung lượng trống quan sát trong lúc lấy mẫu, khi chưa có thao tác cleanup.

## Database cần bảo toàn

| Đích kiểm tra | UAV | Order | Mission dang dở | Execution ACTIVE | Incident OPEN | Phiên sạc active | Consistency |
|---|---:|---:|---:|---:|---:|---:|---|
| Phase 3 | 3 | 26 | 0 | 0 | 0 | 0 | Chỉ còn cảnh báo legacy đã phê duyệt với `ord-45773963`. |
| Fixture MP-13 | 3 | 2 | 0 | 0 | 0 | 0 | Inspector trả rỗng. |

Phase 3 vẫn có Order `ord-45773963` ở `ASSIGNED`, Mission `mis-f9e5e66c` ở `COMPLETED`, 0 Delivery Confirmation và mỗi audit legacy có đúng một bản ghi. Fixture MP-13 giữ Order `ord-793db211` ở `PENDING`, 0 Mission liên kết và một tài khoản có vai trò ADMIN. Chưa kiểm tra lại mật khẩu hay gọi API đăng nhập của tài khoản đó. Các truy vấn trên hai database đều ở chế độ chỉ đọc.

## Điều kiện tiếp tục

Cần xác nhận dùng số đo mới **84.102.327 byte** làm mốc cho đúng chín tên đã duyệt, có tính phần cache nội bộ. Khi chạy lại, kiểm tra lại danh sách, OID, owner, kết nối và dữ liệu từng fixture. Trước khi DROP, phải hoàn tất cả chín custom archive trên D với quyền truy cập hạn chế, xác minh TOC, đọc hết archive và ghi checksum vào manifest. Việc đọc hết archive chỉ kiểm tra tính đọc được. Kiểm thử khôi phục đầy đủ là một phép kiểm tra riêng. Với các lượt test sau này, nên ghi manifest theo run ID để nối fixture với ca nghiệm thu và chỉ đưa fixture tái tạo được vào danh sách dọn.

Nhánh là `feature/phase3`, checkpoint SIT vẫn là `763a82ce441e7782e9c0a6380d90fb72c9783952`. Chưa tạo commit cleanup vì đợt xóa chưa diễn ra.

## Snapshot metadata của 45 database

OID, owner và dung lượng hiện tại được kiểm tra qua hai lần đọc danh mục trên cùng instance. Cột nhóm giữ nguyên phân loại audit.

| Database | Nhóm | OID | Owner | Audit (byte) | Trước cleanup (byte) |
|---|---|---:|---|---:|---:|
| `postgres` | A | 5 | postgres | 8.279.743 | 8.279.743 |
| `template0` | A | 4 | postgres | 8.118.799 | 8.118.799 |
| `template1` | A | 1 | postgres | 8.208.911 | 8.369.855 |
| `uav_delivery` | A | 16389 | postgres | 8.921.615 | 9.082.559 |
| `uav_delivery_charging_isolated_20261201` | D | 17126 | postgres | 9.216.527 | 9.377.471 |
| `uav_delivery_charging_isolated_20261201_b` | D | 17560 | postgres | 9.216.527 | 9.377.471 |
| `uav_delivery_charging_isolated_20261201_c` | B | 18425 | postgres | 9.429.519 | 9.590.463 |
| `uav_delivery_charging_isolated_acceptance_20261201` | B | 21570 | postgres | 9.224.719 | 9.385.663 |
| `uav_delivery_charging_isolated_desktop_1796188448333` | C | 27244 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188523795` | C | 27677 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188596698` | C | 28110 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188652130` | C | 28543 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188711634` | C | 28976 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188761467` | C | 29409 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188810170` | C | 29842 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188834814` | C | 30275 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796188950367` | D | 30708 | postgres | 9.216.527 | 9.377.471 |
| `uav_delivery_charging_isolated_desktop_1796189053395` | C | 31141 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_desktop_1796189135034` | D | 31574 | postgres | 9.675.279 | 9.836.223 |
| `uav_delivery_charging_isolated_desktop_1796189373845` | B | 32007 | postgres | 9.683.471 | 9.844.415 |
| `uav_delivery_charging_isolated_desktop_1796189500050` | B | 32440 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_disconnect_20261201` | B | 19812 | postgres | 9.216.527 | 9.377.471 |
| `uav_delivery_charging_isolated_hardware_20261201` | B | 19383 | postgres | 9.462.287 | 9.623.231 |
| `uav_delivery_charging_isolated_hybrid_chghw_20261201` | D | 24192 | postgres | 9.224.719 | 9.385.663 |
| `uav_delivery_charging_isolated_hybrid_chgsoft_20261201` | D | 24191 | postgres | 9.339.407 | 9.500.351 |
| `uav_delivery_charging_isolated_hybrid_live_20261201` | B | 22433 | postgres | 9.871.887 | 10.032.831 |
| `uav_delivery_charging_isolated_hybrid_loss_20261201` | B | 25057 | postgres | 9.699.855 | 9.860.799 |
| `uav_delivery_charging_isolated_hybrid_reg_20261201` | D | 22870 | postgres | 9.347.599 | 9.508.543 |
| `uav_delivery_charging_isolated_hybrid_regfinal_20261201` | B | 23758 | postgres | 9.355.791 | 9.516.735 |
| `uav_delivery_charging_isolated_hybrid_retry_20261201` | B | 23325 | postgres | 9.781.775 | 9.942.719 |
| `uav_delivery_charging_isolated_hybrid_soft_20261201` | B | 22004 | postgres | 9.617.935 | 9.778.879 |
| `uav_delivery_charging_isolated_mobile_1796190635486` | B | 32873 | postgres | 9.863.695 | 10.024.639 |
| `uav_delivery_charging_isolated_mp_1796209470920` | B | 33306 | postgres | 9.413.135 | 9.574.079 |
| `uav_delivery_charging_isolated_mp_1796209867755` | B | 33761 | postgres | 9.626.127 | 9.787.071 |
| `uav_delivery_charging_isolated_mp_1796210308878` | A | 34194 | postgres | 9.183.759 | 9.344.703 |
| `uav_delivery_charging_isolated_reghw_20261201` | D | 20250 | postgres | 9.175.567 | 9.336.511 |
| `uav_delivery_charging_isolated_reghw_verify_20261201` | D | 21111 | postgres | 9.175.567 | 9.336.511 |
| `uav_delivery_charging_isolated_regsoft_20261201` | D | 20249 | postgres | 9.380.367 | 9.541.311 |
| `uav_delivery_charging_isolated_telemetry_20261202` | B | 25490 | postgres | 9.937.423 | 10.098.367 |
| `uav_delivery_charging_isolated_telemetry_reg_hw_20261202` | D | 25930 | postgres | 9.224.719 | 9.385.663 |
| `uav_delivery_charging_isolated_telemetry_reg_hybrid_20261202` | D | 25947 | postgres | 9.355.791 | 9.516.735 |
| `uav_delivery_charging_isolated_telemetry_reg_sw_20261202` | D | 25923 | postgres | 9.339.407 | 9.500.351 |
| `uav_delivery_charging_isolated_upgrade_20261201` | B | 17127 | postgres | 9.601.551 | 9.762.495 |
| `uav_delivery_charging_isolated_verify_20261201` | D | 18902 | postgres | 9.339.407 | 9.500.351 |
| `uav_delivery_phase3_test` | A | 16670 | postgres | 10.273.295 | 10.434.239 |

## Kết quả sau khi mốc mới được phê duyệt

Ngày 07/12/2026, 08:31–08:32 giờ Việt Nam. **Cleanup PASS.** Người dùng chấp nhận mốc **84.102.327 byte** cho đúng chín tên trong allowlist. Mức tăng **1.448.496 byte** so với audit gốc khớp tổng kích thước cache `pg_internal.init` đã đối chiếu. Lượt thực thi đo lại đúng mốc mới. Các mục phía trên ghi trạng thái lần kiểm tra đã dừng để xin xác nhận.

### Kiểm tra phạm vi và backup

PostgreSQL 18.7 tại `127.0.0.1:5432` có đủ 45 database trước đợt chạy. Tên, OID và owner khớp snapshot trước. Cả chín fixture khớp Order seed, tài khoản thử và audit khởi tạo. Các bảng Mission, Execution, Incident, sạc, xác nhận giao hàng, telemetry, waypoint và lệnh Mission đều rỗng. Kiểm tra trước khi DROP xác nhận không có client khác, prepared transaction, logical slot hoặc subscription liên quan. Rà tham chiếu tên đầy đủ chỉ tìm thấy hai tài liệu audit và cleanup.

Thư mục `.local-backups/database-cleanup-20261207-083142/` nằm trên ổ D và được Git bỏ qua. ACL của thư mục chỉ cấp quyền cho tài khoản Windows chạy backup và SYSTEM. `backup-manifest.json` ghi tên file, OID, owner, dung lượng nguồn, thời gian, phiên bản công cụ, kết quả kiểm tra và SHA-256. Chín custom archive đầy đủ schema và dữ liệu chiếm **384.516 byte**. Manifest chiếm **32.621 byte**. Hai tệp backup Phase 3 cũ giữ nguyên SHA-256.

| Database | OID | Archive (byte) | SHA-256 | Kiểm tra archive | DROP |
|---|---:|---:|---|---|---|
| `uav_delivery_charging_isolated_desktop_1796188448333` | 27244 | 42.693 | `3c1841cff14770c47917c48844787b9c0b2011e07d061008cee43b279feb176e` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188523795` | 27677 | 42.691 | `e887da7c7839555822cb1e1800d0f2222bf868e2d0340e4606703ccff0a2cf7b` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188596698` | 28110 | 42.767 | `435f6f0b72c9b0582ba69b85e83f42c172dc4aeb11595824075417322945f9fb` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188652130` | 28543 | 42.768 | `6cb1e4508fa0692fe9ad8a089ad638f11e10c95629b799c15e8c067811c15b42` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188711634` | 28976 | 42.688 | `7c2cf93fa8de5e8500859fa7f6b89d9479e207bdc56d0bbe60872a679daf45d4` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188761467` | 29409 | 42.686 | `6d09890770250724fd88ac288126ebd6e6f2351f09fad268cf87efdcffb7c825` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188810170` | 29842 | 42.768 | `11e0fd828809e735fdd29dd36eee39ed4a75c1b92b5bc49c8282c95236af894f` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796188834814` | 30275 | 42.766 | `5a8dae996214be47e885f779fa3cb9f62ae70e21ff0366584c17471ecf6517b1` | PASS | PASS |
| `uav_delivery_charging_isolated_desktop_1796189053395` | 31141 | 42.689 | `228268e7938fb4a34c06e3dd6947fb11224da562e4611da5d311bed20b4f99b9` | PASS | PASS |

Cả chín lệnh `pg_dump` 18.7 thoát mã 0. `pg_restore` 18.7 liệt kê TOC, đối chiếu mục schema và dữ liệu cho đủ 17 bảng public trên mỗi database rồi đọc hết archive ra NUL. Tất cả checksum được tính lại và khớp trước khi thực hiện DROP. Việc này xác minh archive đọc được. Chưa thực hiện khôi phục database đầy đủ.

### Kết quả DROP và kiểm tra sau cleanup

Đã DROP **9/9** theo đúng thứ tự allowlist. Từng lệnh dùng tên đầy đủ được quote và chạy từ kết nối quản trị vào `postgres`. Ngay trước mỗi lệnh đã kiểm tra tên, OID, owner, dung lượng, checksum, kết nối và dấu vân tay từng bảng public so với thời điểm sao lưu. Ngay sau lệnh đã xác nhận tên và OID biến mất khỏi danh mục.

Còn **36 database**, gồm toàn bộ danh sách A, B và D trong snapshot phía trên. Cả 36 khớp metadata định danh và dung lượng trước cleanup. PostgreSQL vẫn trả lời truy vấn sau khi hoàn tất. Backup cũ và dữ liệu Phase 3, fixture MP-13 được đối chiếu trước và sau. Số hàng và dấu vân tay của cả 17 bảng public trên mỗi database bảo vệ đều khớp, bao gồm bảng users và auth_sessions. Không ghi thông tin xác thực vào tài liệu.

- **Phase 3** vẫn chỉ có cảnh báo đã duyệt cho `ord-45773963`. Order `ASSIGNED`, Mission `COMPLETED`, 0 Delivery Confirmation và đủ hai audit legacy.
- **Fixture MP-13** vẫn có `ord-793db211` ở `PENDING`, chưa liên kết Mission, giữ nguyên tài khoản ADMIN và dữ liệu phiên xác thực. Inspector không báo sai lệch.
- Inspector chạy ở chế độ chỉ đọc. Cả hai database có 0 Mission dang dở, 0 Execution ACTIVE, 0 Incident OPEN và 0 phiên sạc active.

| Chỉ số | Trước (byte) | Sau (byte) | Chênh lệch (byte) |
|---|---:|---:|---:|
| Tổng dung lượng PostgreSQL | 425.757.411 | 341.655.084 | −84.102.327 |
| Dung lượng trống ổ C | 9.074.503.680 | 9.158.795.264 | +84.291.584 |
| Dung lượng trống ổ D | 248.434.147.328 | 248.433.709.056 | −438.272 |

Chênh lệch dung lượng trống là số đo của hệ điều hành, chịu ảnh hưởng của cấp phát file và hoạt động khác trên từng ổ. Dung lượng PostgreSQL giảm **84.102.327 byte** trên data directory ở C. Archive và manifest mới làm tăng dung lượng sử dụng trên D.
