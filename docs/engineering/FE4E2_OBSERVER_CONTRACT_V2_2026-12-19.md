# FE-4E.2 · Quy tắc Admin Observer cục bộ v2

Bổ sung cho đặc tả giao diện tĩnh ngày 19/12/2026. Bản này áp dụng cho apps/api/scripts/observer-demo/live. Dashboard tĩnh vẫn có báo cáo riêng và tình huống nhận diện mô phỏng. Không dùng hai giao diện làm bằng chứng xác thực quản trị viên thật.

## Nguồn dữ liệu và quyền

- Hai phòng cố định. Mỗi phiên có một kết nối PostgreSQL và các bảng tạm riêng. Nội dung phòng lấy từ rooms.json. API chỉ trả các trường chi tiết đã chọn. Người quan sát không chiếm vị trí của hai bên, không gửi tin, sửa điều khoản hoặc quyết định kết quả.
- Mã truy cập cục bộ dùng lại được trong thời gian chạy server. POST /api/session cấp mã phiên riêng. Chỉ mã phiên mới dùng được cho dữ liệu. Tối đa 8 phiên, gồm cả phiên đang khởi tạo. Thời hạn tuyệt đối 15 phút, không gia hạn khi đọc. DELETE /api/session thu hồi quyền và đóng kết nối. Khi tải lại, trang yêu cầu đóng phiên cũ. Nếu yêu cầu không tới máy chủ, phiên cũ tự hết hạn.
- GET /api/rooms trả danh sách và tiến độ. GET /api/rooms/{id} chỉ đọc chi tiết. Giao diện gửi OPEN trước khi đọc chi tiết. GET /api/history chỉ đọc lịch sử của phiên. Các đường dẫn hành động bên dưới nối vào đường dẫn chi tiết.

| Hành động | Điều kiện | Kết quả |
|---|---|---|
| POST OPEN | Phòng mẫu tồn tại | UNSEEN sang IN_REVIEW. Mở lại giữ nguyên tiến độ |
| POST REVIEWED | Đã mở trong phiên | REVIEWED chỉ ghi một lần |
| POST NOTE1 đến NOTE3 | Đã mở trong phiên | Mỗi mẫu tối đa một lần mỗi phòng, giữ nguyên tiến độ |
| GET Buyer hoặc Seller | Đã mở trong phiên | Trả số hư cấu của đúng vai trò. Không ghi vào lịch sử phòng |

Số mẫu mặc định được che. Hai nút hoạt động độc lập, tự che sau 15 giây. Ẩn khi in, chuyển tab, rời phòng, dựng lại chi tiết hoặc kết thúc phiên. Hành động đã xem xét không giải quyết tranh chấp.

## Bản chụp và lỗi

D01 có mã SAMPLE-A thuộc DEMO-003 phiên bản 1. D02 độc lập. MATCHED chỉ dùng khi khớp toàn bộ mẫu. NO_RECORD chỉ dùng cho D02 không có hồ sơ. Nếu kiểm tra thất bại, UNVERIFIED không kèm dữ liệu bản chụp. Sai mã phòng trong phản hồi thì ẩn chi tiết. Đây là đối chiếu mẫu cố định trong bài thử.

| HTTP | Ý nghĩa |
|---|---|
| 401, 403 | Phiên không hợp lệ hoặc mã truy cập, nguồn yêu cầu bị từ chối |
| 404, 405 | Đường dẫn không có hoặc phương thức bị chặn |
| 409 | Chưa mở phòng mà đã ghi chú, đánh dấu hay xem liên hệ |
| 429 | Đã đủ phiên |
| 503 | Không thể phục vụ yêu cầu dữ liệu |

Ghi nhận thời gian, nhóm thao tác, phòng mẫu và mã HTTP trên console. Bộ đệm giữ tối đa 128 mục. Không lưu mã truy cập, mã phiên hoặc số điện thoại trong các mục này. Nhật ký console có thể tồn tại sau khi thoát. Đây không phải nhật ký kiểm toán lâu dài.

## Giới hạn

Không dùng thông tin thật. Không tích hợp NestJS, tài khoản thật, ACL vận hành, dịch vụ thanh toán hay migration chính. Bảng tạm do vai trò thử nghiệm sở hữu. Kiểm thử trigger không chứng minh khả năng chống thay đổi của chủ bảng. Phạm vi FE-4E.2 tổng thể vẫn mở.
