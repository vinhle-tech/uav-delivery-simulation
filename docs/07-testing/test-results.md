# TEST EXECUTION REPORT — NGÀY 9

Kết quả phía dưới là biểu mẫu lịch sử. Hồi quy hiện hành dùng phiên bản năm điểm giao hàng, fixture OID 35066 và role `uav_app`. [Ma trận Final Regression và bằng chứng](final-regression-testing.md)

> **Chưa chạy trên máy của nhóm.** Điền sau mỗi lần thực thi. Không đổi PASS`thành`PASS` nếu chưa thực tế kiểm tra.

- Ngày test: \_**\_ / \_\_** / 2026
- Người test: ****\_\_****
- Máy/OS: ****\_\_****
- Node version: ****\_\_****
- PostgreSQL version: ****\_\_****
- Browser version: ****\_\_****
- Commit Git: ****\_\_****
- Test DB: `uav_delivery` / DB thử nghiệm khác: ****\_\_****

## 1. Test Summary

| Nhóm       | Tổng TC |  PASS |  FAIL | NOT RUN | BLOCKED | NOT IMPLEMENTED |
| ---------- | ------: | ----: | ----: | ------: | ------: | --------------: |
| DB         |       4 |     0 |     0 |       4 |       0 |               0 |
| REST API   |      12 |     0 |     0 |      12 |       0 |               0 |
| Socket.IO  |       3 |     0 |     0 |       3 |       0 |               0 |
| Virtual FC |       9 |     0 |     0 |       9 |       0 |               0 |
| CesiumJS   |       6 |     0 |     0 |       6 |       0 |               0 |
| UI/UX      |       4 |     0 |     0 |       4 |       0 |               0 |
| **Tổng**   |  **38** | **0** | **0** |  **38** |   **0** |           **0** |

## 2. Lượt chạy thực tế

| Run ID  | Giờ chạy | TC ID        | Kết quả | Actual Result | Bằng chứng | Người chạy |
| ------- | -------- | ------------ | ------- | ------------- | ---------- | ---------- |
| RUN-001 |          | TC-FC-01…09  | PASS    |               |            |            |
| RUN-002 |          | TC-API-01…09 | PASS    |               |            |            |
| RUN-003 |          | TC-RT-01…03  | PASS    |               |            |            |
| RUN-004 |          | TC-3D-01…06  | PASS    |               |            |            |
| RUN-005 |          | TC-UI-01…04  | PASS    |               |            |            |

**Gợi ý:** với script báo kết quả có nhiều test nhỏ, ghi nhóm hoặc từng TC theo độ chi tiết yêu cầu của giảng viên.

### Hybrid Simulation ngày 2026-12-02

| Ca thử | Kết quả | Bằng chứng |
|---|---|---|
| TC-HYB-03, ba UAV giao hàng cùng lượt | PASS trên DB cô lập | Ba Mission COMPLETED, ba Order DELIVERED, mỗi Order một xác nhận. Ba UAV đã về trạm và hardware owner được giải phóng. |
| TC-HYB-05, telemetry khi PWM hoạt động | PASS trên DB cô lập | 55 mẫu cùng boot; khoảng nhận liên tiếp khi PWM bật 1.178–3.191 ms, dưới ngưỡng 8.000 ms trong lượt đo. |
| TC-HYB-06, pin thấp sau lượt giao | PASS trên DB cô lập | ADC 24%, SAFE_STOP, bốn PWM bằng 0, Execution INTERRUPTED với BATTERY_LOW. |
| Commissioning UAV-03 trên Phase 3 và xác minh sau ghi | PASS | API ADMIN ghi audit #291, replay không ghi trùng. UAV-03 AVAILABLE tại station-01, pin 85%. Fleet, Web, sạc và preflight đạt. Kiểm tra nhất quán chỉ còn ngoại lệ Order legacy đã duyệt. |

Biên bản chi tiết có Mission ID, phạm vi database, hồi quy, thời lượng và giới hạn Wokwi. [Biên bản Hybrid và số liệu TELEMETRY_STALE](../03-simulation/hybrid-uav03-plan.md#điều-tra-telemetry_stale-ngày-2026-12-02).

### Android Mobile ngày 2026-12-02

| Môi trường | Kết quả thực tế |
|---|---|
| Chromium viewport | PASS ở 390×844 và 844×390. Đây là kiểm tra responsive trên máy tính. |
| APK debug build | PASS. Capacitor 9.0.0 và Gradle 9.8.2 tạo APK Windows bằng Android SDK 37.0, có React/Cesium, minSdk 26 và targetSdk 37. |
| Xiaomi 22127RK46C, Android 14 | PASS cho đăng nhập, Fleet, REST/Socket.IO, WebGL2, sạc, lifecycle, reconnect, hai lượt giao hàng và RETURN_HOME riêng. Portrait, landscape, Back hệ thống và IME đạt. Người dùng xác nhận trực tiếp nhìn thấy bản đồ, kéo và thu phóng được trên điện thoại. |

Các phép thử Android dùng lại database Mobile cô lập và giữ MQTT tắt. [Biên bản Android và số đo](../02-architecture/android-mobile.md#điện-thoại-android-thật-ngày-2026-12-02).

### Multi-platform SIT ngày 2026-12-02

| Ca | Kết quả ghi nhận |
|---|---|
| MP-01–MP-12 | PASS trên Web, Desktop đóng gói và Android thật đồng thời. Software Mission `mis-cb8e5710` giao thành công với một xác nhận. Lock, replay, charging và restart đạt. |
| MP-13 | FAIL, tạm hoãn kiểm thử lại. Xác thực fixture đạt, Hardware readiness và dock từng đạt ở boot của lượt trước. Web và Android cùng thấy Order `ord-793db211` ở `PENDING`. Trong lượt mới nhất, Wokwi Simulation API đóng WebSocket với mã 1006 sau 41,6 giây. RPC hết hạn sau 65,0 giây. UAV-01 OFFLINE, chưa có telemetry hoặc Mission. Hai lượt kiểm thử Hardware theo cặp chưa chạy. |
| MP-14–MP-15 | PASS trong phạm vi đã đo. Hai Incident `BACKEND_RESTART` được giữ có chủ đích trong fixture. Inspect không báo sai lệch mới. |

[Biên bản và số liệu từng ca](multi-platform-system-integration.md).

## 3. Ví dụ cách ghi (đừng đánh PASS theo ví dụ)

| TC ID     | Expected                 | Actual (người kiểm thử tự điền)    | Status |
| --------- | ------------------------ | ---------------------------------- | ------ |
| TC-API-04 | 400 INVALID_INPUT        | HTTP **_, error.code = _**         | PASS   |
| TC-FC-05  | Pause đứng yên, pin giảm | x1=**_, x2=_**, pin1=**_, pin2=_** | PASS   |
| TC-3D-03  | Pause → Resume đúng      | Tọa độ trước/sau pause: \_\_\_     | PASS   |

## 4. Bug Log

| Bug ID  | TC ID | Severity | Actual | Expected | Status | Owner |
| ------- | ----- | -------- | ------ | -------- | ------ | ----- |
| BUG-001 |       |          |        |          | OPEN   |       |

## 5. Minh chứng cần lưu

```text
docs/07-testing/evidence/
  vfc-test-output.png
  api-smoke-output.png
  socket-hello-output.png
  cesium-en-route.png
  cesium-paused.png
```

## 6. Nhận xét & quyết định

- Chức năng hoạt động: _điền sau kiểm thử_
- Các vấn đề/risks: _điền sau kiểm thử_
- Chưa triển khai: Auth, Backend↔Flight Controller, API giao hàng chính thức, Mobile Prototype link (nếu vẫn thiếu).
- Quyết định: [ ] Chấp nhận tiếp tục Ngày 10 [ ] Cần sửa Blocker trước.
- Người review chéo: ********\_\_\_\_********
