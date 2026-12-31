# FE-4E.2 — Quan sát phòng mẫu

Chạy apps/api/scripts/observer-demo/live/start.ps1 bằng Windows PowerShell với Docker Desktop (Linux containers), Node 20.9+ và các dependency của apps/api. Thêm -VerifyOnly để kiểm tra HTTP rồi thoát. PostgreSQL 18 chạy trong container riêng ở cổng loopback do Docker chọn. Dừng với Ctrl+C. Nếu tắt cưỡng bức, kiểm tra container nguoitrunggian-obs- còn chạy trước khi mở lại.

Mở địa chỉ Open trong terminal, nhập mã Demo access code. Mã dùng lại được trong vòng đời tiến trình. Không chia sẻ mã. Tối đa 8 phiên, 15 phút mỗi phiên. Khi thoát, API đóng kết nối riêng và PostgreSQL bỏ bảng tạm. Nếu trình duyệt mất kết nối, máy chủ thu hồi phiên theo thời hạn. Nhật ký console gồm thời điểm, loại thao tác, mã phòng mẫu và mã HTTP. Bộ nhớ máy chủ giữ tối đa 128 lượt gần nhất đến khi dừng. Không ghi IP, mã phiên hoặc số điện thoại vào nhật ký ứng dụng.

GET /api/rooms và /api/rooms/ROOM-D01 trả danh sách và chi tiết. GET /api/history trả lịch sử riêng. GET thêm /Buyer hoặc /Seller sau mã phòng trả số giả khi đã mở phòng. POST thêm /OPEN, /REVIEWED hoặc /NOTE1 đến /NOTE3 chỉ thêm sự kiện nội bộ. POST /api/session mở phiên, DELETE /api/session kết thúc phiên. Sử dụng Bearer riêng cho phiên. Không cho sửa phòng, chat hoặc thay đổi kết quả.

Phạm vi thử nghiệm cục bộ với hai phòng cố định từ rooms.json. Vai trò observer_demo sở hữu bảng tạm riêng, giới hạn chỉ đọc phòng do API thực thi. Không xác minh ACL production, phân quyền tài khoản thật hay 2FA. Không dùng DATABASE_URL, migration, NestJS, dữ liệu thật hoặc thao tác tiền. Không thay đổi dashboard tĩnh.

Đã kiểm thử PostgreSQL 18.7, Node và Chromium trên Linux ở chiều rộng 375 và 1300 px. Chưa chạy trình khởi động PowerShell/Docker trên Windows.
