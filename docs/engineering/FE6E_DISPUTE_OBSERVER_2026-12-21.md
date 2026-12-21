# FE-6E · Tranh chấp và quản trị viên quan sát

Nhánh `feat/fe6e-dispute-observer` tiếp nối FE-6D tại `4bec3c1`.

## Trong phòng

- Sau khi đủ điều kiện tương tác, người mua hoặc người bán chọn Mở tranh chấp. Thông tin phòng và điều khoản mở sẵn để đối chiếu. Chỉ nhập một lý do, tối đa 600 ký tự. Không gửi được lý do chỉ có khoảng trắng.
- Khi mở, hệ thống ghi lời mời quản trị viên. Hai người tiếp tục sử dụng khung chat hiện có. Không có luồng thỏa thuận riêng.
- Ẩn đề nghị kết thúc trong lúc nhập lý do, chờ xử lý hoặc khi không xác nhận được trạng thái tranh chấp. Hủy biểu mẫu không tạo vụ việc. Chỉ người mở mới rút được yêu cầu. Sau khi rút, cả hai đợi máy chủ xác nhận trạng thái trước khi đề nghị lại.

## Quản trị viên

- Tìm kiếm trong danh sách được mời, xóa bộ lọc hoặc tải lại danh sách. Quản trị viên không chiếm vai trò thành viên. Không có nút gửi tin, sửa điều khoản, rút tranh chấp hay quyết định kết quả.
- Lịch sử hiển thị theo thứ tự thời gian. Nếu có khoảng trống lớn hơn một trang, tải lại từ trang mới nhất rồi xem các trang trước. Nút Về cuối lịch sử đưa về sự kiện mới nhất đang tải trên màn hình.
- Nhật ký nội bộ chỉ nêu vai trò được xem số và thời gian, không đưa số vào nhật ký. Dữ liệu thử dùng số giả. Số tự ẩn sau 15 giây hoặc khi cửa sổ mất tiêu điểm. Không hiển thị lại kết quả xem số đến muộn sau khi mất tiêu điểm.
- Khi tab bị ẩn, trình duyệt báo mất mạng hoặc không đọc được chi tiết, giao diện gỡ thông tin khỏi màn hình. Khi quay lại phải đọc được dữ liệu từ máy chủ. Thao tác bị từ chối do mất quyền đưa quản trị viên về danh sách. Phiên quan sát có thời hạn 45 giây, được gia hạn khi đọc thành công. Các lần đọc định kỳ cách nhau 3 giây khi thẻ đang hiển thị.
- Dùng lại bảng sự kiện và phân quyền hiện có. Không cần migration mới.

## Kiểm tra trên Windows

Chạy Apply-FE6E.ps1 với -Demo trong môi trường Docker Linux, Python Playwright và Chromium. Chờ dòng thông báo mở ba phiên mẫu trước khi thao tác.

1. Trong LP-TEST3, một bên mở tranh chấp và nhập lý do mẫu. Xem lại điều khoản, xác nhận mở và thử chat.
2. Ở phiên còn lại, kiểm tra không có nút rút yêu cầu hoặc đề nghị hoàn tất.
3. Trong cửa sổ Admin, tìm LP-TEST3, vào quan sát, xem số mẫu và mở nhật ký. Thử lưu ghi chú nội bộ, chuyển thẻ, rời phòng rồi vào lại.
4. Người mở rút yêu cầu. Kiểm tra Admin mất quyền xem, hai bên vẫn dùng cùng lịch sử và có thể gửi đề nghị mới.

## Kết quả ngày 21/12/2026

- Đạt trên Linux, Chromium headless và PostgreSQL tạm. Kiểm tra tìm kiếm, giao diện 375 px, ẩn số khi mất tiêu điểm, nhật ký, ghi chú riêng, chat chung, mất mạng, vào lại và kết thúc phiên khi người mở rút yêu cầu.
- Đạt hồi quy FE-5 và FE-6A đến FE-6D, kiểm tra quyền, build API, TypeScript web/API, kiểm tra bảo mật và cấu trúc. ESLint còn hai cảnh báo cũ trong admin-demo. Đã sửa và kiểm tra riêng cảnh báo ở ObserverDesk.
- Dùng dữ liệu giả. Chưa chạy PowerShell, Docker Desktop trên Windows hay build production web.
