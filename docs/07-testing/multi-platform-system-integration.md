# Nghiệm thu tích hợp Web, Desktop và Android

## Môi trường

Ngày 2026-12-02, nhánh `feature/phase3`, checkpoint `30d672a6947965bb50285c8de9e5d2e62dcb9935`. Web dùng React/Vite trong Chromium, Desktop dùng executable Electron 45.5.0, Mobile dùng APK Capacitor 9.0.0 trên Xiaomi 22127RK46C chạy Android 14. Điện thoại dùng ADB reverse cổng 3000. Backend kiểm thử nghe trên loopback cổng 3109, qua relay loopback cổng 3000. Các Client cùng nhận dữ liệu của tiến trình Backend này. Relay chỉ dùng để duy trì đầu reverse trong bài restart.

ASAR Desktop ban đầu chứa bundle khác Shared React Client của checkpoint. Đã đóng gói lại Desktop. Base APK trên điện thoại trùng SHA-256 với APK đã nghiệm thu nên giữ lại. Trước kiểm thử, ổ C còn 2,91 GiB, ổ D còn 231,37 GiB và RAM khả dụng 4,65 GiB.

Đã đối chiếu README, SRS, Business Rules, biên bản Phase 3, Station Charging, Hybrid, Desktop, Android và lịch sử kiểm thử. Các điều kiện trọng tâm là backend có thẩm quyền, ràng buộc giữ chỗ theo UAV/Order, idempotency, sạc tại trạm, và chính sách dừng an toàn khi Backend restart. Giữ ngưỡng telemetry STALE 8.000 ms.

## Database và phép đo

Database Mobile cũ nhất quán và được giữ nguyên. Phiên SIT cần hai role nhưng không có thông tin đăng nhập cho cả hai role trên fixture cũ. Hai database cô lập mới được chạy migration và bootstrap qua script repository. Không đổi mật khẩu hoặc reset database cũ.

- `uav_delivery_charging_isolated_mp_1796209470920` ghi lượt đầu. Order `ord-76b898c2` và Mission `mis-6f45f0f5` đã kiểm chứng luồng Web → Desktop → Android. Phép đo ban đầu đòi các snapshot PAUSED nhận tại các thời điểm polling khác nhau phải giống hệt. PAUSE giữ vị trí nhưng mô phỏng vẫn tiêu hao pin, kể cả trong cùng revision điều khiển. Công cụ đã gửi RETURN_HOME để kết thúc Mission lượt này. Lượt tiếp theo dùng các yêu cầu đọc đồng thời để có snapshot đối chiếu.
- `uav_delivery_charging_isolated_mp_1796209867755` ghi lượt đo có đối chiếu revision. MQTT tắt trong ca Software.
- `uav_delivery_charging_isolated_mp_1796210308878` là fixture Hardware riêng. Fixture Software giữ hai Incident restart làm bằng chứng và công cụ không giữ lại thông tin đăng nhập đã sinh sau khi đóng. Hardware dùng bootstrap sạch để xác minh bãi trạm cho UAV-01.

Độ trễ đồng bộ được tính từ trước thao tác UI tới lần Client nhận phản hồi GET thỏa trạng thái, gồm thời gian thao tác, xử lý và polling. Với EN_ROUTE và COMPLETED, số đo còn gồm thời gian mô phỏng. Đối chiếu các mẫu lấy cùng thời điểm để so pin, vị trí và revision.

## Ma trận nghiệm thu

MP-01 đến MP-12 chạy với một trang Web, một cửa sổ Desktop và một Android WebView thật hoạt động đồng thời.

| Ca | Kết quả | Bằng chứng |
|---|---|---|
| MP-01 | PASS | Ba phiên riêng. Web/Android OPERATOR, Desktop ADMIN. Thiếu token trả 401, OPERATOR commissioning trả 403, ADMIN nhận 201 cho fixture UAV-03. |
| MP-02 | PASS | Web tạo `ord-f67ae46e`. Web/Desktop/Android nhận PENDING sau 2.540/2.066/2.346 ms. |
| MP-03 | PASS | Desktop phân công UAV-02, tạo `mis-cb8e5710`. Ba Client nhận READY cùng ID sau 1.827/1.595/1.028 ms. |
| MP-04 | PASS | Android START. Web/Desktop/Android thấy EN_ROUTE sau 4.386/5.149/4.405 ms, gồm cất cánh. |
| MP-05 | PASS | Cùng mẫu PAUSED revision 4, cao độ 45 m, tốc độ 0, pin 98,73333%, tọa độ 21,02856916 / 105,85446741. Ba phản hồi từ chính các renderer khớp dữ liệu có thẩm quyền. |
| MP-06 | PASS | Cả ba dashboard hiển thị đúng Mission ID, revision 4, PAUSED, 45,0 m và 0,0 m/s. UI lấy mẫu pin 98,8–98,9% do polling không cùng thời điểm trong lúc hover. |
| MP-07 | PASS | Web PAUSE, Desktop RESUME. Độ trễ PAUSED của ba Client 181/949/289 ms, RESUME 1.014/759/138 ms. Lệnh dùng revision cũ trả 409 `REVISION_CONFLICT`. |
| MP-08 | PASS | Android bàn giao. Cả ba thấy COMPLETED/DELIVERED, UAV-02 AVAILABLE, một Delivery Confirmation. Khoảng 61,9–62,2 giây quan sát gồm chờ bàn giao và chặng về. |
| MP-09 | PASS | Web bắt đầu sạc, Desktop dừng. Cùng Session ID `4f6cf188-95ba-4299-8e7e-b07240884d72`, tiến độ quan sát 83,81%, trạng thái STOPPED. Đồng bộ bắt đầu trong 1.977–2.126 ms, dừng trong 1.164–1.555 ms. |
| MP-10 | PASS | START cùng ID replay HTTP 200, START mới với revision cũ nhận 409. Hai replay bàn giao trả kết quả cũ. Hai yêu cầu sạc cho một UAV có 201/409 `CHARGING_ACTIVE`. Nhóm race hai Order, hai UAV và sạc trả 409 `ORDER_BUSY`, hai phân công hợp lệ và 409 `DRONE_HAS_MISSION`. Phân công khi sạc trả 409 `DRONE_BUSY`. |
| MP-11 | PASS | Reload Web, đóng/mở lại Electron, đưa Android xuống nền rồi lên lại. Mission `mis-fe210205` tiến từ 15 đến 41 giây mô phỏng và giữ đúng một Execution. |
| MP-12 | PASS | Ba app báo mất kết nối, nút PAUSE bị khóa. Sau restart cùng DB, `mis-0ccd255f` và `mis-fe210205` chuyển INTERRUPTED với `BACKEND_RESTART`. Giao diện đọc đúng trạng thái, không phát lại command. |
| MP-13 | FAIL, tạm hoãn kiểm thử lại | Xác thực fixture đạt. Hardware readiness và dock từng đạt ở boot trước. Lượt mới nhất đạt chuẩn bị Web và Android, sau đó Wokwi Simulation API đóng WebSocket với mã 1006. Chưa hoàn thành Mission Hardware đa nền tảng. |
| MP-14 | PASS | Đã đo RAM từng nhóm tiến trình, CPU toàn host, Backend event-loop và Health API trong lượt Software. Hai lần reconnect được kiểm tra bằng socket của các app. Không đo được telemetry interval Hardware trong lượt này. |
| MP-15 | PASS | Inspect trên cả ba fixture không phát hiện sai lệch. Fixture Software giữ hai Mission INTERRUPTED và hai Incident OPEN `BACKEND_RESTART` có chủ đích. Không có Execution ACTIVE, sạc active hay xác nhận trùng. Phase 3 chỉ đọc và giữ ngoại lệ legacy. |

Phiên sạc dùng để chuẩn bị UAV-02 là `28b62464-3c1c-474f-b310-5c1708cf352f`. Phiên thắng cuộc đua ở MP-10 là `96c130b2-c204-4c9d-a499-d27346e7a099`. Backend giữ đúng một audit cho START, PAUSE, RESUME, bàn giao, bắt đầu và dừng phiên sạc chính.

## Hardware và giới hạn lượt đo

Trước khi mở Wokwi, CPU host đo được 82,2% và RAM còn 3.252 MiB. Đã đóng Chromium để chạy cặp Desktop + Android. Hai app kết nối cùng Backend có MQTT bật, giữ nguyên firmware và ngưỡng STALE. Phiên Wokwi khởi động qua MCP và kết thúc sau khi không đạt preflight. Công cụ chỉ lưu kết quả kiểm tra tổng hợp, chưa lưu trạng thái từng điều kiện hoặc Serial đủ để phân biệt nguyên nhân trong lượt đó.

Sau khi đóng Wokwi ở lượt Desktop + Android, kiểm tra chỉ đọc xác nhận broker firmware trùng broker bridge. Kết nối TLS của bridge nhận SUBACK QoS 0 cho telemetry và ACK trong namespace lab. Kết quả đó xác nhận đường subscribe, còn đường phát telemetry ESP32 và nguyên nhân preflight chưa được xác định ở lượt này. Fixture chưa có Mission Hardware.

### Chẩn đoán độc lập tiếp theo

Chạy một Backend và một phiên ESP32 Wokwi trên chính `uav_delivery_charging_isolated_mp_1796210308878`, với `MQTT_ENABLED=true` và namespace `uav-codex-lab`. Web và Electron đóng trong suốt lượt đo. Chương trình firmware và Backend thuộc checkpoint giữ nguyên; artifact có username và namespace thử nghiệm đúng, thời điểm build sau lần sửa sketch. Công cụ quan sát chỉ đọc từ Hardware Runtime thật.

| Điều kiện | Bằng chứng |
|---|---|
| Khởi động | Serial ghi MPU6050 READY, Wi-Fi CONNECTED, NTP SYNCED và MQTT CONNECTED / COMMAND SUBSCRIBED. Từ log NTP tới mẫu đầu Backend nhận là khoảng 22,9 giây thực. |
| Telemetry v2 | Backend nhận seq 1–3 của `uav-01`, cùng boot `c0f868af-2a5922aa`, nhận cách nhau 2.427 và 2.544 ms. Không có lý do reject được ghi. |
| Trạng thái thiết bị | ONLINE, broker ready, ADC 100%, IMU ready, IDLE, PWM `[0,0,0,0]`, cargo LOCKED, hardware owner rỗng. |
| Dock và năng lượng | Fixture không có audit dock hoặc lịch sử Mission UAV-01. Cần ADMIN xác minh dock với boot đang dùng. Ước tính chỉ đọc cho station-01 → point-a, tải 0,8 kg, cần 48,43% gồm dự phòng; pin lưu là 90%. Chưa gọi preflight START cho Mission thật. |
| Tài nguyên | Backend khoảng 74,4 MiB RSS, event-loop p95 khoảng 32,1 ms khi nhận mẫu. Mẫu host trong lúc khởi động ghi CPU 6,7%, RAM khả dụng 4.779 MiB. |

Thời điểm Backend báo MQTT sẵn sàng đến trước mẫu hợp lệ đầu khoảng 77,8 giây, gồm cả khởi động dịch vụ Wokwi. Sau khi MCP trả kết quả khởi động, mẫu đầu tới sau khoảng 34,9 giây. Log lượt độc lập xác nhận độ trễ nằm ở giai đoạn khởi động trước telemetry và chứng minh đường phát ESP32 hoạt động. Lượt Desktop + Android ban đầu thiếu log để quy timeout cho một thành phần cụ thể. Chưa có Mission nào START trong lượt chẩn đoán, nên chưa đánh giá STALE khi bay.

Thông tin đăng nhập ADMIN và OPERATOR của fixture chưa có trong phiên. Lượt A Web + Android và lượt B Desktop + Android chưa chạy trong lần chẩn đoán này. Backend và Wokwi do lượt thử mở đã đóng. Không tăng timeout, đổi MQTT ACL hoặc chỉnh firmware. Log chi tiết đã lọc ở `apps/client/test-results/mp13-independent.jsonl`, được Git bỏ qua.

### Khôi phục xác thực fixture và thử khởi động lại

Theo phê duyệt giới hạn, đã dùng đúng fixture `uav_delivery_charging_isolated_mp_1796210308878`. Script bootstrap hiện có giữ mật khẩu hợp lệ của tài khoản cũ, nên phần bảo trì dùng transaction tham số hóa sau khi kiểm tra `current_database()`. Chỉ hash của đúng một ADMIN hiện có được cập nhật bằng cơ chế hashing của ứng dụng. ID, email và role giữ nguyên. Không có phiên cũ còn hiệu lực phải thu hồi. Sau đó API đăng nhập trả HTTP 200 với role ADMIN và phiên kiểm tra đã được logout. Kiểm tra chỉ đọc trước/sau xác thực cho thấy bản ghi tài khoản Phase 3, số phiên và dữ liệu Order/Mission legacy trùng khớp.

Backend MQTT quan sát thấy bridge ready, UAV-01 OFFLINE, chưa có thời điểm nhận telemetry, không có lỗi reject hoặc hardware owner. Lượt thử dừng ở lời gọi khởi động Wokwi sau khoảng 52 giây, trước khi có xác nhận simulator đã chạy. Log hiện có không lưu chi tiết kết nối dịch vụ Wokwi để phân biệt độ trễ cấp phiên, lỗi đường truyền hoặc một lỗi startup khác. Đây là lỗi ở giai đoạn khởi động. Chưa có bằng chứng STALE khi bay. Không lặp phiên Wokwi khi chưa có chẩn đoán sâu hơn.

ADB nhận Xiaomi 22127RK46C và đã khôi phục `tcp:3000 → tcp:3000`; giữ APK hiện có. Trước lượt chạy ổ C còn 4,71 GiB, ổ D còn 231,37 GiB và RAM khoảng 3,44 GiB. Backend và tiến trình Wokwi đã đóng. Inspector báo không có Mission dang dở, Execution ACTIVE, Incident OPEN, charging active hoặc sai lệch trong fixture. Hai cặp Client, dock, START và bàn giao chưa chạy. Log `apps/client/test-results/mp13-acceptance.jsonl` được Git bỏ qua.

### Phân tích startup có log

Kiểm tra không chạy simulator xác nhận CLI 0.29.1, cấu hình MCP stdio đúng thư mục `synchronized-uav`, token có mặt và simulator không chạy. Danh sách MCP có 11 công cụ, không có công cụ đọc quota. CLI trực tiếp có tùy chọn scenario và log Serial; lượt này dùng MCP để điều khiển potentiometer và giữ một phiên xuyên suốt. Lint sơ đồ hoàn tất với một thông báo về loại ESP32 DevKit v1 chưa được tài liệu hóa. BIN/ELF có mặt tại đường dẫn trong `wokwi.toml` và có thời điểm build sau sketch ở checkpoint. Không build lại Android, Desktop hay ESP32.

DNS cho `wokwi.com` trả kết quả, HTTPS HTTP 200, TLS 1.3 có xác minh chứng chỉ và endpoint WebSocket của CLI trả HTTP 101 qua phép thử không xác thực. Không gửi token hoặc yêu cầu tạo phiên trong các phép thử mạng này.

Lượt có log khởi động một phiên. MCP hoàn thành initialize và list tools. CLI báo kết nối Simulation API sau khoảng 11 giây. Một số yêu cầu status không có phản hồi kịp trong lúc startup đang chờ. Lời gọi start trả kết quả sau khoảng **48,5 giây**, xác nhận simulator running/connected và mới tiến khoảng **33,3 ms mô phỏng**. Cửa sổ startup vẫn là 52 giây. Bằng chứng xác định startup phía MCP/Simulation API có độ trễ sát giới hạn, trước thời gian ESP32 boot. Log không tách riêng được thời gian upload và cấp phiên ở phía dịch vụ, nên nguyên nhân nội bộ của timeout cũ vẫn chưa được xác định. Ngưỡng STALE 8.000 ms áp dụng sau khi Backend có telemetry hợp lệ.

ESP32 ghi MPU6050 READY, Wi-Fi CONNECTED, NTP SYNCED và MQTT CONNECTED/COMMAND SUBSCRIBED. Backend nhận telemetry v2 đầu tiên sau **26,9 giây** kể từ khi xác nhận startup. Boot `e15e97dc-ed6844dd`, seq bắt đầu ở 1, ADC 100%, mode IDLE, IMU ready, khoang LOCKED, PWM `[0,0,0,0]`, hardware owner rỗng. Serial tiếp tục tới seq 15. API ADMIN đăng nhập thật và xác minh dock, ghi audit #2 cùng boot. RAM host còn 3.337 MiB trước Wokwi, Backend RSS khoảng 75,7 MiB và event-loop p95 31,9 ms tại mẫu ONLINE đầu.

Lượt Web + Android hết hạn ở giai đoạn chuẩn bị cặp, trước khi tạo Order. Nhãn giai đoạn của công cụ lần này còn bao quát cả mở app, đăng nhập và chuẩn bị UI, nên chưa xác định được lời gọi Client gây timeout. Đã chạy chẩn đoán riêng sau khi đóng simulator, với log theo từng Client. Web và WebView Android đều đăng nhập HTTP 200, kết nối Socket.IO và hiển thị Fleet trên cùng fixture. Kết quả này xác minh đường vào Client riêng, chưa tái hiện timeout trong ca có Hardware. Chưa thử Desktop + Android, phân công, START, bàn giao hoặc khoảng cách telemetry khi bay.

Đã đóng đúng tiến trình Wokwi và các dịch vụ thử nghiệm. Không dùng lượt khởi động thứ hai hoặc chạy CLI trực tiếp vì giới hạn một lượt. Inspector của fixture không thấy Mission, Execution ACTIVE, Incident OPEN, phiên sạc active hay sai lệch. Phase 3 chỉ đọc và giữ nguyên ngoại lệ legacy. Nhật ký đã lọc nằm trong `apps/client/test-results/mp13-startup-rca.jsonl` và `apps/client/test-results/mp13-client-diagnostic.jsonl`, được Git bỏ qua. Ma trận giữ 14/15 PASS, checkpoint nghiệm thu chờ chạy lại giai đoạn Client với log chi tiết.

### Lượt tối ưu chuẩn bị MP-13 ngày 2026-12-02

Log RCA cũ ghi Playwright `TimeoutError` ở bước chung chuẩn bị Web và Android. Harness cũ có nhãn tạo Order bị biến thành dấu hỏi. Log cũ thiếu mốc để xác định lời gọi chính xác đã hết hạn. Ở lượt chuẩn bị mới, tái hiện lỗi mã hóa ký tự khi ghi script qua PowerShell. Locator nút đăng nhập Web chờ hết 20.012 ms. Sau khi sửa cách mã hóa nhãn Việt, locator tìm được nút sau 12 ms. Lượt chuẩn bị đó dừng trước yêu cầu startup Wokwi.

Harness ghi giờ bắt đầu, kết thúc, công cụ, deadline, thời lượng và kết quả riêng cho từng thao tác. Playwright đặt thời hạn cho locator, điều hướng và HTTP response. ADB có thời hạn 9 giây cho mỗi lệnh, còn CDP tách phép kiểm tra WebView và lời gọi gắn trình duyệt. Toàn bộ bài thử dùng deadline riêng theo bước. RPC startup tăng từ 52 lên 65 giây do lượt RCA trước mất 48,5 giây và từng sát hạn. Cửa sổ readiness giữ 55 giây sau startup. Ngưỡng STALE 8.000 ms, heartbeat, ACK và Failsafe của sản phẩm giữ nguyên.

| Bước | Kết quả thực tế |
|---|---|
| Fixture và Backend | Health xác nhận đúng fixture sau 643 ms. Đăng nhập API ADMIN HTTP 200 sau 216 ms. MQTT bridge ready. |
| Web | Chromium khởi động 83 ms, điều hướng 2.548 ms, đăng nhập HTTP 200 trong 229 ms, Socket.IO kết nối trong 118 ms. Fleet REST trả đủ ba UAV. |
| Android thật | ADB nhận Xiaomi 22127RK46C và xác nhận reverse cổng 3000. App mở 624 ms, gắn CDP 42 ms, đăng nhập HTTP 200 trong 483 ms, Socket.IO kết nối trong 72 ms. Fleet REST trả đủ ba UAV, screenshot hợp lệ trong 212 ms. |
| Order và Desktop | Web tạo Order `ord-793db211` qua HTTP 201. Hai client cùng đọc Order `PENDING`. Đã chuẩn bị executable và Backend URL loopback của Desktop. Chưa mở Electron. |
| Wokwi MCP | Handshake và danh sách 11 tool đạt. Chỉ gọi `wokwi_start_simulation` một lần. Simulation API kết nối sau 768 ms, đóng WebSocket với mã 1006 sau 41.559 ms. CLI thoát mã 1 sau 41.795 ms. |
| Deadline startup và readiness | RPC hết hạn sau 65.009 ms do harness còn chờ phản hồi sau khi CLI thoát. Cả bước, gồm probe và đọc Serial sau lỗi, mất 72.687 ms. Simulator chưa xác nhận running. UAV-01 OFFLINE, bridge ready, hardware owner rỗng và chưa có telemetry. |
| Mission Hardware | Chưa tạo Mission, chưa phát lệnh điều khiển và chưa ghi dock audit mới. Lượt Web + Android và Desktop + Android chưa đạt điều kiện chạy. |

Trước Wokwi, máy còn 3.977 MiB RAM, ổ C còn 1.503 MiB và ổ D còn 236.916 MiB. Mức CPU trung bình từ lúc khởi động Windows là 9,2%. File tạm của harness đặt trên D. Khi đóng xong, máy còn 4.552 MiB RAM và ổ C còn khoảng 1.500 MiB. Không có mẫu hiệu năng Hardware trong lúc bay.

Sau lỗi, CLI riêng của lượt thử đã thoát. MCP của phiên Codex báo `running=false` và `connected=false`. Backend, relay, Vite, trình duyệt, app Android và ADB forward của lượt thử đã đóng. Inspector chỉ đọc trên fixture trả về 0 Mission dang dở, Execution ACTIVE, Incident OPEN, phiên sạc active và sai lệch. Order thử vẫn `PENDING`. Inspector Phase 3 chỉ còn ngoại lệ đã đối soát `ord-45773963`; kiểm tra trước và sau xác nhận tài khoản, số phiên và cặp Order/Mission legacy giữ nguyên.

Log theo bước tại `apps/client/test-results/mp13-optimized.jsonl`, lỗi chuẩn bị tại `apps/client/test-results/mp13-optimized-prep-encoding.jsonl`. Log và screenshot đều được Git bỏ qua. Sau lượt thử, harness được chỉnh để kết thúc ngay khi tiến trình MCP thoát. Phép thử offline với tiến trình giả lập xác nhận RPC startup bị từ chối ngay, gọi startup đúng một lần. Ma trận giữ 14/15 PASS.

## Mẫu hiệu năng

RAM Windows, Backend, Electron và Chromium tính bằng MiB. Android đo PSS riêng trên điện thoại. CPU là mẫu toàn host, gồm tác vụ khác. Độ trễ API là mẫu `GET /health` qua relay, không đại diện cho percentile của mọi endpoint.

| Mốc | RAM host dùng / còn | CPU host | Backend RSS | Electron | Chromium | Android PSS | Event-loop p95 | Health |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Ba app vừa xác thực | 12.544 / 3.683 | 74,0% | 65,4 | 823,1 | 544,5 | 176,3 | 33,24 ms | 24,4 ms |
| Cả ba quan sát Mission Software | 12.665 / 3.563 | 52,5% | 72,7 | 791,3 | 610,3 | 181,2 | 32,19 ms | 3,3 ms |

Sau khi dừng các tiến trình sở hữu trong lượt thử, host còn khoảng 4,84 GiB RAM, ổ C còn 2,88 GiB và ổ D còn 231,37 GiB. Không còn listener kiểm thử trên 3000, 3109 hoặc 5173. Không gỡ APK hoặc xóa database.

## Hồi quy

39 test Client/Backend và ba test PostgreSQL có rollback đạt. Playwright chạy trực tiếp trên Chromium, Electron đóng gói và WebView Android qua ADB. Bản Desktop build lại khớp index và hai asset JS/CSS đã kiểm tra trong ASAR. Năm mục web trong APK khớp bundle đã nghiệm thu. Không sửa mã sản phẩm.

## Chuẩn bị dọn dẹp và đóng gói cuối

1. Với lượt MP-13 tiếp theo được duyệt, đối chiếu lỗi WebSocket 1006 với log dịch vụ Wokwi tại thời điểm ghi nhận và giữ các client sẵn sàng trước yêu cầu startup. Khi có telemetry v2 từ boot mới, xác minh dock rồi chạy hai cặp client qua cùng Mission. Dùng Order `ord-793db211` nếu nó vẫn `PENDING` và hợp lệ.
2. Lập danh sách database, owner, mục đích và bằng chứng cần giữ. Chuẩn bị backup có kiểm chứng và danh sách dọn dẹp để duyệt. Giữ riêng hai Incident restart cùng dữ liệu đối soát legacy Phase 3.
3. Lập danh sách artifact theo từng bản Web, Desktop và Android, kèm checksum, cấu hình Backend được hỗ trợ và hướng dẫn khởi động. Chuẩn bị bản cài Windows và quy trình ký khi được duyệt.
4. Chuẩn bị điểm cuối HTTPS và quy trình quản lý khóa ký Android ngoài Git. Kiểm tra dữ liệu bí mật, Vite dev URL và artifact trước khi tạo bản release.

Checkpoint tài liệu ghi nhận 14/15 ca PASS và MP-13 tạm hoãn. Fixture Hardware và Order `ord-793db211` được giữ cho lần kiểm thử tiếp theo.

### Đối chiếu sau Final Hardware Retest

Ma trận lịch sử **14/15 PASS** giữ nguyên. MP-13 retest **PASS** trên fixture OID 35066 với Mission `mis-3e3fa645`. Web START, Desktop mở/khóa khoang, Android thật xác nhận bàn giao, và cả ba nhận cùng trạng thái hoàn thành với đúng một Delivery Confirmation. Tổng hợp hai lượt, 15/15 mục tiêu tích hợp đã có bằng chứng PASS. Ca HW-05 hoàn tất sạc vẫn FAIL trong biên bản riêng. [Final Hardware Testing](final-hardware-testing-results.md#rà-soát-nghiệm-thu)
