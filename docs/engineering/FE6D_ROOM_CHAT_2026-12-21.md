# FE-6D · Chat và thông báo trong phòng

Tiếp nối FE-6C tại `351ebb7` trên nhánh `feat/fe6d-room-chat`.

## Hành vi trên web chính

- Dùng cùng một cuộc trao đổi xuyên suốt quá trình tranh chấp. Giữ kiểm tra quyền phía máy chủ và các điều kiện FE-6A.1. Không thêm kênh nhắn tin cho Admin.
- Số tin chưa đọc xuất hiện trên tiêu đề thẻ và trong phòng. Chuyển về cuối cuộc trò chuyện bằng nút khi đang đọc tin cũ. Biên nhận đã đọc vẫn phụ thuộc vào tiêu điểm, khả năng nhìn thấy và vị trí cuộn.
- Người dùng chủ động bật thông báo cho lần mở phòng hiện tại. Thông báo chỉ xuất hiện khi thẻ bị ẩn, không kèm nội dung, tên hay mã phòng. Tắt thông báo hoặc quay lại thẻ sẽ đóng thông báo đang hiển thị. Không có push nền khi đóng web.
- Khi trình duyệt báo ngoại tuyến, vẫn có thể soạn thảo. Bản nháp chỉ nằm trong bộ nhớ trang. Tải lại hoặc rời phòng sẽ mất bản nháp. Khi kết nối lại, tải tin mới và chờ người dùng tự nhấn Gửi.
- Nếu mất phản hồi, nút Thử gửi lại dùng cùng clientId với lần trước cho cùng nội dung trong phiên. Không lưu hàng đợi xuống máy. Khi đã tải lại trang cần kiểm tra lịch sử trước khi gửi lại.
- Không thay đổi schema, dịch vụ thanh toán, gửi email hay SMS.

## Kiểm thử lại trên Windows

Chạy gói với -Demo. Trong phòng LP-TEST3, mở Điều khoản ở phía người bán rồi gửi tin từ phía người mua. Kiểm tra số tin chưa đọc và quay lại Trao đổi. Để thử thông báo thật của trình duyệt, bật thông báo rồi chuyển sang thẻ khác trong cùng cửa sổ trước khi bên kia gửi. Hệ điều hành có thể chặn hiển thị thông báo.

Bài kiểm thử FE-6D dùng đối tượng Notification giả để kiểm tra quyền và nội dung. Không yêu cầu quyền thông báo của máy chạy kiểm thử.

## Kết quả kiểm tra 21/12/2026

- Đạt trên Linux với PostgreSQL tạm và Chromium headless. Lượt chạy web chính đi từ FE-6B, FE-6C tới FE-6D, sau đó kiểm tra chat, quyền Admin, quan sát và rút tranh chấp.
- Đã kiểm tra bản nháp đang soạn khi mất mạng, sửa nháp khi ngoại tuyến, không tự gửi, quyền thông báo bị chặn và được cấp, nội dung thông báo chung, số tin chưa đọc, biên nhận và thử gửi lại sau khi mất phản hồi. Đã tăng thời gian tối đa của bộ kiểm thử web tự động từ 5 lên 8 phút.
- Đạt hồi quy FE-5, kiểm tra quyền FE-6A.1, cấu trúc, TypeScript web/API, build API, bảo mật API và chính sách đề nghị. ESLint còn hai cảnh báo cũ trong admin-demo.
- Chưa kiểm tra PowerShell, Docker Desktop, thông báo hệ điều hành trên Windows hoặc bản build production web.
