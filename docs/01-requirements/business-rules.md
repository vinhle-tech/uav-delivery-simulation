# Business Rules — quy tắc nghiệp vụ

| Mã    | Quy tắc                                                                | Kết quả khi không thỏa    |
| ----- | ---------------------------------------------------------------------- | ------------------------- |
| BR-01 | Khối lượng kiện hàng <= sức tải tối đa của drone                       | Từ chối phân công         |
| BR-02 | UAV phải sẵn sàng, không đang sạc/bảo trì/bay                          | Từ chối phân công         |
| BR-03 | Một UAV có tối đa một mission đang hoạt động                           | HTTP 409 Conflict         |
| BR-04 | Pin dự tính đủ cho cả đi, về, cất/hạ cánh, thời gian chờ và dự phòng   | Không cho Start           |
| BR-05 | Tọa độ giao nằm trong bán kính được cấu hình                           | Từ chối mission           |
| BR-06 | Tuyến waypoint không đi xuyên vùng cấm mô phỏng                        | Yêu cầu điều chỉnh tuyến  |
| BR-07 | UAV đến nơi != đơn hàng đã được bàn giao                               | Chờ xác nhận hoặc timeout |
| BR-08 | Giao hàng thành công != UAV đã về trạm                                 | Hai trạng thái riêng      |
| BR-09 | Lệnh Start/Pause/Resume/Return/Abort phải kiểm tra trạng thái hiện tại | Từ chối lệnh không hợp lệ |
| BR-10 | Client đóng không làm dừng simulation trên server                      | Simulation vẫn chạy       |
| BR-11 | Sạc chỉ khi UAV được hỗ trợ, đã xác minh đỗ tại trạm, AVAILABLE và không giữ Mission, Execution ACTIVE hay Incident OPEN | Từ chối sạc |
| BR-12 | Một UAV có tối đa một phiên sạc. Khi CHARGING, khóa phân công và START. | Trả xung đột và giữ trạng thái nhất quán |
| BR-13 | Pin sạc theo nguồn có thẩm quyền, tối đa bằng mục tiêu ≤100%. Dừng và hoàn tất có audit. | Chốt pin duy nhất trong phiên; preflight vẫn áp dụng |
| BR-14 | Thu hồi UAV mô phỏng chỉ do Admin thực hiện sau khi Mission gần nhất đã được recovery, không còn Mission giữ chỗ, Execution ACTIVE, hoặc Incident OPEN | Lưu vị trí đặt lại ở trạm và audit riêng; bảo toàn pin và checkpoint lịch sử |
| BR-15 | UAV-01 chỉ tăng mức sạc từ ADC v2 an toàn, cùng boot, seq mới và có bằng chứng về trạm | STALE, mất broker, reboot hoặc interlock chuyển phiên INTERRUPTED; UAV ở EMERGENCY để xác minh lại |
| BR-16 | Admin xác nhận vị trí trạm trước khi đưa UAV-03 từ MAINTENANCE vào Software Runtime | Ghi audit, giữ pin và lịch sử. UAV chưa được kích hoạt bị từ chối phân công. |
| BR-17 | Backend đánh giá độ mới của telemetry hợp lệ UAV-01 theo thời gian thực, với ngưỡng STALE 8.000 ms | Giữ kiểm tra boot và seq. Mẫu cũ hoặc trùng không gia hạn trạng thái ONLINE. Khi mất interlock, thực hiện Failsafe phần cứng. |
| BR-18 | Mỗi Order chọn đúng một điểm có trong danh mục Point A–E của Station-01. Điểm giao được cố định khi tạo Order. | Từ chối điểm thiếu hoặc không hợp lệ; giữ điểm giao của đơn khi phân công. |
| BR-19 | Mỗi Mission mang một Order, lưu tuyến khi START và quay về Station-01. Các UAV chạy độc lập theo Mission. | Giữ cấu hình tuyến của execution khi reload hoặc xem lịch sử. Mỗi Mission chỉ có một Delivery Confirmation. |

## Việc nhóm phải tự chốt

## Các giả định nghiệp vụ được chốt cho MVP

### 1. Chính sách pin

- Pin dự phòng mục tiêu khi hoàn thành: 30%.
- Ngưỡng cảnh báo pin yếu: 20%.
- Ngưỡng pin nguy cấp: 10%.
- Mức pin cần thiết để cất cánh phải được tính
  dựa trên toàn bộ Mission và pin dự phòng.
- Khi pin yếu trong khi bay, Safety Manager
  phải đánh giá phương án phù hợp.

Các giá trị trên là giả định mô phỏng, có thể
được điều chỉnh sau khi kiểm thử mô hình năng lượng.

### 2. Điểm hạ cánh không an toàn

Nếu không thể hạ cánh tại điểm giao:

- Không tự động xác nhận giao hàng.
- Đánh giá khả năng chờ, quay về hoặc hạ cánh dự phòng.
- Chỉ thực hiện phương án có đủ điều kiện an toàn.
- Ghi nhận sự cố và kết quả nhiệm vụ.

### 3. Return Home, Abort và Emergency

Return Home:
Yêu cầu UAV trở về trạm khi đường về khả thi.

Abort:
Hủy mục tiêu giao hàng hiện tại và chuyển sang
quy trình kết thúc nhiệm vụ có kiểm soát.

Emergency:
Kích hoạt xử lý tình huống nguy cấp, có thể là
hạ cánh an toàn hoặc kết thúc khẩn cấp trong mô phỏng.

Không đồng nhất Emergency với tắt động cơ ngay trên không.

### 4. Thời gian chờ giao hàng

- Thời gian chờ xác nhận: 60 giây mô phỏng.
- Nếu nhận được xác nhận hợp lệ:
  Order chuyển sang DELIVERED.
- Nếu hết thời gian mà không có xác nhận:
  Order chuyển sang DELIVERY_FAILED.
- UAV được yêu cầu quay về nếu điều kiện an toàn cho phép.

Thời gian 60 giây phục vụ demo và kiểm thử,
không đại diện cho quy trình ngoài thực tế.
