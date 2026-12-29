# Rà soát mã nguồn và repository UAV Delivery System

Ngày 07/12/2026, giờ Việt Nam. Snapshot trước khi tạo báo cáo trên nhánh `feature/phase3`, HEAD `a010c8cf3f2c77c2f6508388cb561104aa0797ea`, đi trước ref cục bộ `origin/feature/phase3` 7 commit. Multi-platform SIT giữ **14/15 PASS**. MP-13 **FAIL, tạm hoãn**. Database Cleanup đã bàn giao 36 database và chín archive đã kiểm tra khả năng đọc, chưa có lần restore đầy đủ. [Multi-platform SIT](multi-platform-system-integration.md) · [Biên bản database cleanup](database-cleanup.md)

## 1. Git và phạm vi đo

- Đếm **24.090 file thường, 4.194 thư mục** trong workspace trước báo cáo. Tổng kích thước file **1.355.818.206 byte (1,26 GiB)**, gồm 417.137 byte và 10 file trong thư mục backup ACL đo riêng. Đếm thư mục không gồm gốc. Đây là kích thước nội dung file, có cả dependency, artifact và `.git`. Tổng không suy ra trực tiếp dung lượng cấp phát NTFS.
- Git theo dõi **351 file**, tổng **2.985.441 byte** theo nội dung working tree. Có **1 file chưa theo dõi** và **22.704 file ignored** do Git liệt kê ở phiên thường. Thư mục backup ACL gồm 10 file được ignore theo đường dẫn, đo từ phiên có ACL phù hợp. `.git` chiếm **2.627.273 byte**, có 975 loose objects, 0 pack và 0 garbage theo `git count-objects -vH`.
- Ba file tracked có sửa đang là `apps/client/tsconfig.tsbuildinfo`, `apps/server/src/routes/auth.routes.js`, `experiments/architecture/phase2-audit.mjs`. File chưa theo dõi là `experiments/architecture/uav-delivery-simulation-main.code-workspace`. Index trống. `git diff --check` đạt, Git chỉ cảnh báo chuyển LF sang CRLF ở hai file đang sửa. Báo cáo là file duy nhất được tạo trong lượt này.
- `.gitignore` root hiện rỗng. App áp dụng rule riêng cho `.env`, dependency, Web build, build Android và firmware. `.local-backups/` hiện được bảo vệ bằng `.git/info/exclude` cục bộ. Clone khác không nhận rule này. Cần đưa rule backup vào root ignore trong thay đổi được duyệt trước khi chia sẻ workspace.
- Ba file tracked lớn nhất là `docs/06-diagrams/04-activity.png` (869.997 byte), `06-uav-state-machine.png` (231.057 byte) và `03-use-cases.png` (205.673 byte). Đây là ảnh xuất tài liệu. Gradle wrapper JAR (48.749 byte) là thành phần bootstrap Android. Cache tracked xác nhận được là `apps/client/tsconfig.tsbuildinfo` (385 byte). Không thấy BIN, ELF, APK, EXE, DB dump, cây dependency hay Playwright report trong index.

## 2. Cấu trúc thực tế và phân loại

| Thành phần | Vai trò hiện tại | Nhóm |
|---|---|---|
| `apps/server` | Backend Node/Express, Auth, REST/Socket.IO, PostgreSQL, runtime, công cụ vận hành và test | A · KEEP |
| `apps/client` | React/Vite/Cesium dùng chung cho Web và hai wrapper, kèm unit/E2E | A · KEEP |
| `apps/desktop`, `apps/mobile` | Electron và Capacitor, cấu hình và nguồn native, script xuất bản, test platform | A · KEEP |
| `packages/simulation-core` | Engine, điều hướng, pin, state machine, test và demo | A · KEEP |
| `database/migrations`, `database/seeds` | Nguồn dữ liệu có thứ tự và checksum do migrator kiểm | A · KEEP |
| `contracts/` | JSON Schema v2 dùng đối chiếu firmware và hardware runtime | A · KEEP |
| `contacts/` | JSON Schema và ví dụ v1. Tên thư mục dễ nhầm với `contracts/` | B · KEEP FOR EVIDENCE |
| `experiments/embedded-wokwi/synchronized-uav/` | Firmware UAV-01 đang dùng cho mô phỏng | A · KEEP |
| `experiments/architecture/`, `cesium-sandcastle/`, `database-api/`, `flight-controller/`, `mqtt-spike/` | Audit Phase 1/2, spike Cesium, mẫu REST/socket, thử vật lý bay, probe MQTT có CLI riêng | B · KEEP FOR EVIDENCE |
| `experiments/embedded-wokwi/day4-uav/`, `experiments/embedded-wokwi/mqtt-spike/` | Prototype firmware trước schema v2, có sơ đồ, README và cấu hình mẫu riêng | B · KEEP FOR EVIDENCE |
| `docs/` | Yêu cầu, thiết kế, ảnh, chuẩn API, bằng chứng và runbook các phase | B · KEEP FOR EVIDENCE |
| `.local-backups/`, log SIT và phiên chẩn đoán MP-13 | Backup phục hồi, trace, harness và bằng chứng kiểm thử | B · KEEP FOR EVIDENCE |
| `node_modules/`, build thường, build native, profiler output | Dependency/build có thể tái tạo. Có biến thể đã nghiệm thu cần giữ đến khi có bản thay thế | E · NEED REVIEW, trừ các mục C cụ thể |

Root có README và Git ignore, không có npm workspace/root package, cũng không có cây `scripts/` hoặc `tests/` chung. Script được đặt dưới Backend, các wrapper hoặc package core. Báo cáo đề xuất tiếp tục mô hình bốn app và một package hiện tại. Tài liệu bàn giao nên chỉ rõ nơi đặt test, firmware chính thức và bằng chứng trước khi cân nhắc đưa prototype vào khu vực lưu trữ riêng. Giữ đường dẫn phần cứng và migration ổn định đến khi kiểm tra hết tham chiếu.

## 3. Dung lượng theo nhóm hoạt động

Các dòng dưới đây là nhóm không chồng nhau. Cột kích thước dùng byte. Kích thước riêng EXE, APK và firmware là tập con, dùng nhận diện bản demo.

| Nhóm vật lý | Byte | Nhận định |
|---|---:|---|
| Tất cả cây `node_modules` của 7 package | 789.458.301 | Dùng để build/chạy local. Desktop 424.885.866, Client 270.156.991 |
| `apps/desktop/out` | 386.053.968 | Bản đóng gói đã nghiệm thu. EXE 250.417.664 và ASAR 11.445.705 byte |
| `apps/mobile/android/app/build` và `android/build` | 42.956.345 | APK debug đã nghiệm thu 10.437.582 byte, nằm dưới `app/build/outputs/apk/debug/` |
| `apps/mobile/android/.gradle` | 1.790.481 | Cache riêng của project |
| `apps/mobile/www` | 11.359.933 | Web build đầu vào cho Capacitor sync |
| `apps/mobile/android/app/src/main/assets/public` | 11.359.933 | Bản sao generated ở vị trí khác trên ổ đĩa, 349 file |
| `experiments/embedded-wokwi/synchronized-uav/.pio` | 50.897.853 | Tool output, BIN 976.320 và ELF 15.254.020 byte. Artifact có credential |
| `apps/client/dist`, `packages/simulation-core/dist` | 13.453.169 | Output Web và core. Backend tải core đã build lúc khởi động |
| `apps/client/test-results` | 30.189.802 | Gồm build đo đạc, cache và bằng chứng. Chỉ các đường dẫn liệt kê nhóm C được đề xuất dọn |
| `apps/client/playwright-report` | 521.718 | Báo cáo HTML, giữ làm bằng chứng cho tới khi chốt gói tài liệu |
| `.local-backups` | 505.882 | Gồm backup mã nguồn, backup trước migration và archive của cleanup DB. Bảo toàn toàn bộ |
| `.git` | 2.627.273 | Kho đối tượng, refs và metadata |

Workspace, các build và ứng viên dọn trên **ổ D**. Không quét cây Android SDK, Gradle user home hay PlatformIO user home ngoài repo.

## 4. Backend

- [Entry point](../../apps/server/src/server.js) khởi động trên loopback, kiểm tra tên DB, nạp động `simulation-core/dist/src/index.js`, gắn Auth trước quyền mặc định của `/api`, bảo vệ Socket.IO, gắn hardware transport nếu bật MQTT rồi phục hồi runtime trước khi chạy scheduler. `server.listen` được gọi trước recovery để giữ cổng và tránh hai MQTT bridge. Trong cửa sổ đó tiến trình có thể nghe cổng trước khi `/health` được đăng ký. Harness nên đợi health thành công thay vì chỉ kiểm tra port. Đề xuất kiểm thử readiness và shutdown có kiểm soát trước khi thay đổi vòng đời.
- Auth dùng controller/service/repository, scrypt, kiểm chữ ký JWT theo thuật toán/issuer/audience và middleware role. [Auth route hiện tại](../../apps/server/src/routes/auth.routes.js) đang có diff chưa commit về giới hạn đăng nhập và `Cache-Control`. Giới hạn hiện dùng bể quota chung của tiến trình, nên tải từ một client có thể ảnh hưởng đăng nhập client khác. Cần duyệt diff riêng, chạy auth/role/session/reconnect và kiểm thử hồi quy login đồng thời trước khi tích hợp. Kết quả SIT ghi ở checkpoint trước diff này.
- [Unified runtime](../../apps/server/src/simulation/unified-runtime.js) giữ shared execution API, Software scheduler/registry cho UAV-02/03 và vận hành UAV-01 qua [MQTT hardware bridge](../../apps/server/src/simulation/hardware-mqtt.js). [Hardware adapter](../../apps/server/src/simulation/hardware-device.js) giữ xác nhận thiết bị, owner, chế độ an toàn và tín hiệu telemetry stale. [Charging service](../../apps/server/src/services/charging.service.js) phân biệt pin tính theo scheduler và ADC, có dock recovery và commissioning. Giữ các guard, state machine, ngưỡng an toàn và các repository có giao dịch.
- Route `POST /api/missions/:id/:action` trong unified runtime đăng ký trước route cùng mẫu của business routes và trả hợp đồng chuyển sang Execution API. Handler business cũ ở entry point hiện tại bị route trước che. Trước khi thu gọn cần xác minh controller/service call từ test hoặc executable khác và giữ phản hồi 409 đã công bố. Endpoint admin telemetry demo cũng cần vai trò/nhãn demo trong bàn giao.
- `mqtt-bridge.js` đời trước không được entry point chính nạp và được tài liệu hardware ghi rõ là tham khảo. `flight-sync.js` và `device-state.js` có test unit, nên giữ nhóm evidence/reference trước khi quyết định archive. `socket-listener.js` có entry `npm run listen`; hiện script không truyền xác thực cho Socket.IO đã bảo vệ. Cần xác định CLI còn được dùng để chẩn đoán hay nên sửa/retire, rồi mới xem xét chuyển dependency liên quan.
- `MISSION_START_DIAGNOSTICS=1` bật trace bằng opt-in. Duy trì log lỗi/recovery và xem lại nội dung log định danh demo với bản release. Không thấy TODO/FIXME nổi bật trong các đường khởi động đã rà. Đã đọc migrator, `inspect-db.cjs`, preload charging và test theo package script. Migration 001–004 đều thuộc chuỗi áp dụng, giữ nguyên cùng checksum.

## 5. Shared React Client

- `main.tsx` dùng `App.tsx`, auth gate/hook/session, `mission-client.ts`, `MissionMap.tsx`, Cesium CSS và các stylesheet được import tĩnh. Client quản lý REST/Socket.IO, polling, auth refresh và đồng bộ foreground. Adapter bridge của Desktop/Mobile đưa backend origin vào shared client. Các wrapper cùng nạp Vite từ workspace Client, có import động trong tooling.
- Hai lượt `tsc --noEmit --incremental false` cho Client và core đạt. Lượt Client thêm `--noUnusedLocals --noUnusedParameters` cũng đạt. Các cờ này kiểm khai báo nội bộ, còn component export mồ côi cần đối chiếu entry. Không chạy build.
- Cụm Phase 2 gồm `src/map/CesiumMap.tsx`, `src/device/DevicePanel.tsx`, `src/device/useSyncedFlight.ts`, `src/device/device-panel.css`, `src/data/flightConfigs.ts` và `src/data/demo.ts` chưa thấy đường import từ entry hiện hành, wrapper hoặc test UI hiện tại. Một phần có tham chiếu trong tài liệu Phase 2, `phase2-audit.mjs` đang sửa và demo core. Đề xuất nhóm E để xác nhận vai trò bằng chứng, thay vì đưa vào danh sách xóa. `styles.css` và `styles-day3.css` đều còn import, giữ dù tên phản ánh mốc cũ.
- `App.tsx` vừa điều phối trạng thái UI vừa quản lý data refresh và action. Có thể tách từng phần nhỏ khi cần, giữ bộ điều phối refresh hiện tại để tránh tải chồng, request cũ hoặc role bypass. Rà static assets không phát hiện thư mục public tracked độc lập. Cesium asset thực tế đến từ build plugin. Không gắn nhãn asset/CSS dư chỉ bằng tìm chuỗi selector.

## 6. Windows Desktop

[Main](../../apps/desktop/main.cjs) phục vụ bundle qua protocol ứng dụng, áp CSP và chặn popup/điều hướng. BrowserWindow đặt sandbox, context isolation, webSecurity và tắt nodeIntegration. Preload đưa backend origin giới hạn qua context bridge. Config chấp nhận HTTPS hoặc HTTP loopback. [Tooling](../../apps/desktop/tooling.mjs) dùng Electron Packager và fuses. Giữ main, preload, config, package/lock và smoke test. Không tìm thấy tác vụ tạo installer hiện hành trong package scripts. Bản Windows portable cùng ASAR được giữ để demo đến khi có bản thay thế kiểm chứng tương đương. Không mở Electron trong audit. [Tài liệu Windows](../02-architecture/windows-desktop.md)

## 7. Android Mobile

Giữ `capacitor.config.json`, tooling, native bridge, native source và Gradle wrapper. App ID `vn.uavdelivery.system`, version `0.1.0`, min SDK 26, target/compile 37, Gradle Wrapper 9.8.2, AGP 9.4.1 và Capacitor core/android 9.0.0. Debug network config chỉ mở cleartext với endpoint loopback được cấu hình. Release dùng network config chặn cleartext và tooling yêu cầu HTTPS. Bridge xử lý app foreground và nút Back. `local.properties` là cấu hình SDK cục bộ, đã ignore. Giữ APK debug đã nghiệm thu. Bản release và quy trình ký chưa có bằng chứng trên thiết bị thật trong audit này. Không mở Android Studio, emulator, chạy ADB hoặc build lại. [Tài liệu Android](../02-architecture/android-mobile.md)

## 8. Firmware và prototype

Giữ trọn `experiments/embedded-wokwi/synchronized-uav/`, nhất là `sketch.ino`, `diagram.json`, `libraries.txt`, `platformio.ini`, `wokwi.toml` và `mqtt_config.example.h`. PlatformIO pin `espressif32@7.1.3`, board `esp32doit-devkit-v1`, Arduino framework và sáu thư viện cụ thể. Wokwi TOML trỏ đúng BIN/ELF có trong `.pio`. Các prototype ESP32, Flight Controller, Architecture, MQTT Spike có entry riêng hoặc được biên bản tham chiếu, phân loại B. `mqtt_config.h` chính thức, `.pio` và artifact đều ignored. Các thay đổi về cấu hình bàn giao hoặc profile MQTT phải tách khỏi hành vi telemetry/ACK/heartbeat/STALE/Failsafe đang có. [Hardware runtime](../04-database-api/hardware-runtime.md)

## 9. Dependencies và advisory

Đã đọc **7 cặp package.json/package-lock.json**. Lockfile v3, root dependency/devDependency khớp khai báo cả bảy. Node local 24.16.0, npm 11.13.0.

| Package | Runtime trực tiếp | Build/test trực tiếp |
|---|---|---|
| Server | dotenv, express, jsonwebtoken, mqtt, pg, socket.io, socket.io-client | socket.io-client còn được CLI/test dùng |
| Client | cesium, react, react-dom, socket.io-client | Vite, React plugin, Cesium plugin, TS/types và Playwright |
| Desktop | Electron là runtime đóng gói | Electron, Packager, fuses, Playwright trong devDependencies |
| Mobile | Capacitor core, android và app plugin | Capacitor CLI, Vite nạp từ Client |
| simulation-core | Engine dùng chung, không có npm runtime dependency | TS và types Node |
| database-api | dotenv, express, mqtt, pg, socket.io, socket.io-client | Có listener/test riêng |
| mqtt-spike | dotenv, mqtt | CLI thử broker |

Chưa đủ căn cứ đề xuất **gỡ** package trực tiếp. Bản sao `socket.io-client` giữa Client/Server/experiment ứng với các entry khác nhau. Playwright nằm ở cả Client và Desktop do E2E riêng. `@capacitor/core` là contract của plugin/native build dù không xuất hiện ở mọi module. Có thể đánh giá chuyển `socket.io-client` của Server sang devDependency sau khi quyết định cách phát hành `npm run listen`. Không đổi lockfile hoặc cài package.

| Kiểm tra registry | Kết quả |
|---|---|
| Server | 5 mục High qua chuỗi Engine.IO/Socket.IO/`ws` |
| Client | 3 mục High qua Socket.IO client/`ws` |
| Experiment database-api | 5 mục High cùng họ advisory |
| Desktop, Mobile, simulation-core, mqtt-spike | npm audit trả 0 mục trong bốn lockfile riêng |

Đếm theo package bị npm đánh dấu, các mục có thể cùng một advisory. Cần ưu tiên xử lý `engine.io` dưới 6.6.13 và `ws` 8.x dưới 8.23.0 theo advisory do registry báo. Đánh giá chuỗi phụ thuộc đã resolve của Server, Client và experiment trước khi đổi phiên bản. Desktop/Mobile dùng shared renderer, nên kết quả riêng của lockfile wrapper chưa bao phủ code được bundle từ Client. [Engine.IO GHSA-c8pq-854x-25q2](https://github.com/advisories/GHSA-c8pq-854x-25q2) · [ws GHSA-37g9-w4hg-h9qr](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)

Đối chiếu `npm outdated` cả bảy package cho thấy các ví dụ có phiên bản mới hơn gồm Electron 45.5.0 → 45.6.1, Capacitor core/android/CLI 9.0.0 → 9.1.0, Playwright 1.65.1 → 1.65.2, Cesium 1.147.0 → 1.148.1 và MQTT 5.16.1 → 5.17.0. Các bản major của Vite, TypeScript và dotenv cần đánh giá tương thích riêng; ưu tiên sửa advisory và giữ baseline đã nghiệm thu cho các phần còn lại.

## 10. Secrets và bảo mật

| Đường dẫn hoặc nhóm | Trạng thái | Rủi ro và xử lý đề xuất |
|---|---|---|
| `experiments/embedded-wokwi/synchronized-uav/.pio/build/esp32doit-devkit-v1/firmware.bin` và `firmware.elf` | Ignored | Cao trước khi chia sẻ. Chuỗi trong cả hai khớp mật khẩu MQTT cục bộ. So sánh riêng xác nhận giá trị đó trùng với `PGPASSWORD` của Backend và database-api experiment, và mật khẩu MQTT spike. Phạm vi dùng chung lớn hơn tài khoản MQTT thử nghiệm. Sau khi được duyệt, tách và rotate các credential trùng, đánh giá những bản firmware đã được gửi trước đây, build artifact bằng tài khoản riêng rồi xác minh lại trước phát hành. |
| `apps/server/.env`, `experiments/database-api/.env`, `experiments/mqtt-spike/.env`, `experiments/embedded-wokwi/synchronized-uav/mqtt_config.h` | Ignored | Chứa cấu hình thật. Giữ ngoài Git và gói đóng gói. Kiểm tra .env có hậu tố ngoài hai rule experiment hiện hẹp. |
| `.local-backups/` | Ignored qua rule cục bộ | Cao nếu chia sẻ workspace. Backup DB có dữ liệu tài khoản. Giữ ACL, kiểm tra nội dung stage và đề xuất thêm rule root. |
| `apps/desktop/out/.../resources/app.asar`, APK debug | Ignored | Không thấy giá trị secret cục bộ đã đối chiếu trong ASAR hoặc 360 entry asset/Dex đã đọc trong APK. Đây là phép dò giá trị và phạm vi cụ thể. |
| `apps/client/test-results/`, `apps/client/playwright-report/` | Ignored | 33 file log/report/harness dạng text tại hai thư mục gốc được dò marker và giá trị đã biết, không thấy khớp. Trace, storage state và file screenshot vẫn cần rà trước khi chia sẻ. |

Đã quét **321 file text tracked hiện hành** và **429 blob text lịch sử** truy cập được từ local refs. Dùng marker token/private key, literal cấu hình và giá trị cục bộ đã biết trong bộ nhớ. Không ghi nhận phép khớp trong tập đã quét. Phạm vi không gồm blob ngoài refs, token đã đổi không còn trong dữ liệu so sánh, file nhị phân lịch sử hoặc secrets chưa gặp. Kết quả không thay cho kiểm tra gói release. Không rotate credential, rewrite lịch sử hoặc chỉnh ACL từ audit.

## 11. Tài liệu và bằng chứng

- Đã rà 85 file dưới `docs/`, bao gồm SRS, UC, business rules, traceability, activity/state machine, kiến trúc, ERD, REST/Socket, Embedded, Desktop, Android và kết quả kiểm thử. 40 link tương đối theo cú pháp Markdown inline trong các file tracked được kiểm tra đường dẫn, không phát hiện đích file thiếu trong nhóm đó. Chưa xác minh mọi anchor, URL ngoài hay file được nhắc trong code block.
- `monorepo-structure.md` là đề xuất cũ, có `shared-types`, `api-client`, `shared-utils` và cây Backend chưa tồn tại dưới các đường dẫn mô tả. Cần bổ sung sơ đồ as-built bên cạnh ghi chú lịch sử.
- README khởi động Phase 3 giả định DB đã cấu hình và core đã build. Runbook cho máy mới nên nói rõ Node/npm, bước cài từng lockfile, bước build core trước khi Backend start, migration/seed chỉ theo đích thử được duyệt, Java/SDK/Gradle và quy trình chạy Software Runtime khi không có Wokwi. Hướng dẫn Desktop/Android đã có các chi tiết riêng. Cần một checklist release ngắn tập trung và bảng phiên bản thực tế.
- `docs/04-database-api/schema.sql` và `seed.sql` là tài liệu/reference giai đoạn đầu. Bản bàn giao cần chỉ rõ dùng `database/migrations` và `database/seeds` qua migrator. Comment firmware về schema Day 1 và tên thư mục v1 `contacts/` dễ bị nhầm với `contracts/` v2. Cần chú giải version/path trong docs, giữ schema lịch sử.
- Phase 3 SIT có ngoại lệ legacy đã duyệt. Chứng cứ Hybrid một lượt ba UAV và SIT đa nền tảng 14/15 là hai phạm vi test khác nhau. MP-13 vẫn chưa hoàn thành Mission Hardware đa nền tảng. Backup cleanup được kiểm tra khả năng đọc, chưa có restore test. Giữ các giới hạn này khi viết báo cáo đồ án.
- Hồ sơ đóng gói nên có manifest artifact, checksum, commit, môi trường test, nguồn Cesium/map, license/thông báo bên thứ ba, quy trình ký Windows/Android và kích hoạt profile demo. Các mục này chưa có một tài liệu release thống nhất.

## 12. Vòng đời database kiểm thử

- `apps/desktop/tests/smoke.mjs` tạo `uav_delivery_charging_isolated_desktop_` + timestamp mỗi lượt. `apps/mobile/tests/viewport.mjs` tạo `uav_delivery_charging_isolated_mobile_` + timestamp mặc định, có tùy chọn dùng lại DB cho ca auth-only. Cả hai đóng tiến trình và kết nối trong cleanup, giữ database khi PASS hoặc FAIL. Điều này giải thích tích tụ fixture dù test đã dừng.
- Backend charging/hardware/Hybrid DB test và E2E dùng `STATION_CHARGING_TEST_DATABASE` qua fixture preload. Một số test ghi trạng thái lâu bền để kiểm concurrency/restart; fixture cần được cấp trước. `mp-sit-run.cjs` và `mp-sit-hardware-run.cjs` dưới test-results cục bộ tạo fixture SIT. Harness MP-13 hiện hành dùng lại đúng fixture được bảo vệ.
- Đề xuất manifest fixture có run ID, tên đầy đủ, cluster, owner, OID, commit, test, thời gian, kết quả và cờ giữ bằng chứng. Cấp quyền tạo/xóa riêng cho runner cô lập khi được duyệt. Dry-run kiểm chính xác danh sách do runner tạo, quyền sở hữu và kết nối hiện hành. Cho phép thu gom fixture ngắn hạn của chính lượt PASS sau khi xuất báo cáo. Giữ fixture FAIL đáng phân tích và fixture SIT/demo theo allowlist bảo vệ. Bảo toàn ba DB dự án đã chỉ định và toàn bộ 36 DB còn lại. Số lượng 36 lấy từ biên bản cleanup đã nghiệm thu; lượt audit này không thao tác PostgreSQL.

## 13. C · DELETE CANDIDATE

Các mục này mới là đề xuất. Tổng dung lượng nội dung **29.027.915 byte (27,68 MiB)** trên ổ **D**, tính theo các đường dẫn rời nhau.

| Đường dẫn chính xác | Byte | Git | Căn cứ, tái tạo và rủi ro | Hồi quy sau khi được duyệt |
|---|---:|---|---|---|
| `apps/client/tsconfig.tsbuildinfo` | 385 | Tracked, modified | Generated incremental metadata của TypeScript. Entry không nạp làm dữ liệu ứng dụng. Tái sinh với build. Phải bảo toàn diff hiện tại đến khi duyệt bỏ track và thêm ignore đồng thời. | Client typecheck và build Web sạch |
| `apps/client/test-results/mp13-temp/node-compile-cache/` | 2.190.720 | Ignored | Chỉ cache compile Node trong TEMP của harness MP-13. Harness trỏ thư mục TEMP cha và tự tạo cache. Giữ script, log và bằng chứng trong thư mục cha. | Kiểm tra tạo TEMP/cache bằng phép chạy offline nhỏ |
| `apps/client/test-results/hybrid-dist/` | 13.418.405 | Ignored | Vite output của lượt Hybrid cũ, được báo cáo ghi nhận như đường build thay thế. Không thấy app/tool hiện hành trỏ tới đường dẫn này. Giữ số đo, log, screenshot và bundle demo đã nghiệm thu. Tái sinh từ lockfile và cấu hình Vite tương ứng. | Build vào output chuẩn và Chromium smoke |
| `apps/client/test-results/telemetry-dist/` | 13.418.405 | Ignored | Output Web đo telemetry, tách riêng khỏi log và ảnh. Không thấy runtime config trỏ vào thư mục này. Có thể tái sinh bằng build Vite. Trước khi dọn xác nhận không còn preview dựa trên output này. | Build Web và smoke với Software Runtime |

Không tính phần ASAR, EXE, APK, staged Android assets, firmware artifact, module cài sẵn hoặc tất cả `test-results` vào dung lượng thu hồi đề xuất.

## 14. D · REFACTOR CANDIDATE và E · NEED REVIEW

| Nhóm | File/phạm vi | Ưu tiên | Đề xuất, lợi ích, rủi ro và kiểm thử |
|---|---|---|---|
| D | `.gitignore`, cấu hình demo firmware/MQTT, quy trình phát hành | P0 | Rule dùng chung cho backup và artifact. Tách vòng đời credential đã trùng để giảm phạm vi lộ. Kiểm tra Git ignore, scan binary và ACL; đổi credential có thể làm gián đoạn simulator/Backend nếu không cập nhật profile đồng bộ. |
| D | Các lockfile Server, Client, database-api | P1 | Xử lý advisory Engine.IO/`ws` bằng thay đổi phiên bản tối thiểu và kiểm tra lại lock. Có rủi ro tương thích handshake và reconnect. Chạy REST/Socket auth, reload, Web smoke và wrapper smoke. |
| D | `apps/server/src/server.js`, `simulation/unified-runtime.js`, `routes/business.routes.js` | P2 | Làm rõ readiness/shutdown và route chuyển tiếp legacy. Giảm xử lý trùng và race khi khởi động. Cần test recovery, 409 legacy và bảo toàn scheduler/state. |
| D | `apps/client/src/App.tsx` và auth/platform adapter | P3 | Đưa polling hoặc action selection vào một hook nếu cần sửa lỗi cụ thể. Tách nhỏ để bảo toàn lifecycle và tránh tăng request. Test visibility, reconnect, token refresh, Web/Android/Desktop. |
| D | `apps/desktop/tests/smoke.mjs`, `apps/mobile/tests/viewport.mjs`, preload DB | P2 | Ghi manifest và dry-run fixture cleanup. Có rủi ro nhận diện nhầm database, bắt buộc có allowlist bảo vệ và fixture ownership. |
| E | Nhóm component/demo Phase 2 và `apps/server/src/mqtt-bridge.js` | Sau chốt demo | Chưa thấy entry chính nạp. Có tài liệu, test helper hoặc audit tham chiếu. Xác định nhu cầu lưu bằng chứng trước khi archive. |
| E | `apps/server/src/routes/auth.routes.js` | Trước checkpoint mã | Diff auth đang làm dở cần duyệt riêng. Giữ nguyên working tree và chạy bộ auth khi được duyệt. |
| E | `experiments/architecture/phase2-audit.mjs` và `experiments/architecture/uav-delivery-simulation-main.code-workspace` | Sau chốt audit | Script có diff lớn và tham chiếu prototype, workspace chưa tracked là cấu hình IDE cục bộ. Xác nhận nhu cầu giữ team preset trước khi commit, ignore hoặc loại khỏi working tree. |
| E | EXE, APK, BIN/ELF, ASAR, các report và cache nặng còn lại | Trước đóng gói | Giữ bản demo và bằng chứng tới khi có manifest, checksum, xác minh artifact thay thế và ranh giới credential rõ. |

## 15. Kế hoạch hồi quy và đóng gói cuối

1. Phê duyệt riêng việc tách credential, update bảo mật và nhóm C. Mọi cập nhật dependency có diff lockfile riêng và audit lại. Giữ snapshot demo hiện tại.
2. Chạy typecheck và build sạch từ lockfile, rồi bộ core/unit, auth, API/Socket.IO, software runtime/charging và database tests trên fixture được cấp đúng mục đích. Thử Web Chromium và kiểm tra readiness/reconnect trước khi tạo artifact.
3. Kiểm tra Desktop CSP, preload, fuses và backend origin, rồi smoke EXE/ASAR sẽ phát hành. Kiểm tra Android cấu hình debug/release, manifest, signed package, ADB reverse hoặc HTTPS đã duyệt và smoke trên điện thoại thật. Ghi phiên bản toolchain và checksum. Chỉ mở ca MP-13 riêng khi người dùng duyệt và có điều kiện Wokwi phù hợp, giữ nhãn FAIL hiện tại cho tới khi có bằng chứng mới.
4. Tập hợp README cài máy mới, sơ đồ as-built, SRS/ERD/API, hướng dẫn demo Software Runtime khi MP-13 tạm hoãn và biên bản nghiệm thu. Chỉ đưa artifact cần bàn giao vào gói release, quét lại dữ liệu nhạy cảm và lưu manifest/checksum. Bảo toàn backup, log nghiệm thu và commit lịch sử.
