# FE-6H · Admin quan sát phòng giao dịch

Ngày 21/12/2026. Nhánh `feat/fe6h-global-observer` kế thừa FE-6F/G tại `18e4928`.

## Phạm vi

Trên web chính ở chế độ API, tài khoản ADMIN mở **Quan sát phòng giao dịch**. Mục **Tranh chấp ưu tiên** hiển thị các phòng đang tranh chấp, kể cả khi chưa có lời mời. Mục **Tất cả phòng** bao gồm phòng đang thiết lập, chờ thanh toán, đang xử lý, tranh chấp, đã hoàn tất, hủy hoặc hết hạn. Tìm theo tên, mã còn hiệu lực hoặc định danh. Chọn **Vào quan sát** để mở nội dung. Thẻ phòng của Admin trên trang chủ dẫn đến danh sách đã lọc theo định danh.

Người quan sát không chiếm chỗ thành viên, không gửi tin, thay điều khoản, mở hay rút tranh chấp hoặc quyết định kết quả. Quy tắc chống xung đột vai trò vẫn loại phòng mà chính tài khoản quản trị đã có bản ghi người mua hoặc người bán. Việc mở tranh chấp vẫn thuộc thành viên và chỉ người mở được rút.

## API và dữ liệu

- Migration 0023 sau 0022 tạo bảng phiên quan sát phòng và bảng sự kiện chỉ thêm mới. Bài kiểm thử tự áp dụng trong PostgreSQL tạm. Cần triển khai migration trước khi dùng API mới trên cơ sở dữ liệu lâu dài.
- GET `/api/v1/observer/disputes/all` trả danh sách tối thiểu cho ADMIN. Endpoint danh sách lời mời cũ tiếp tục hoạt động. Mã đã thu hồi không được hiển thị trong danh sách mới.
- POST `/api/v1/observer/disputes/:roomId` dùng mã hồ sơ nếu có tranh chấp đang mở, dùng định danh UUID của phòng ở các trường hợp còn lại. Máy chủ kiểm tra phiên, quyền hiện tại, phòng và ngữ cảnh trước khi đọc. Phiên quan sát gắn với phiên đăng nhập, hết hạn sau 45 giây nếu không được làm mới.
- JOIN ghi OBSERVER_JOIN vào admin_audit_logs. Sự kiện quan sát thông thường lưu tại room_observer_events. Khi tranh chấp được mở, phiên quan sát thông thường kết thúc và quản trị viên vào lại theo hồ sơ. Ghi chú trong tranh chấp nằm riêng theo hồ sơ. Chỉ luồng tranh chấp ghi thông báo tham gia và rời phòng vào lịch sử chung.
- READ tự làm mới mỗi 3 giây khi trang hiện. Nhật ký ghi lượt vào, mở lại, tải trang lịch sử cũ, ghi chú, xem số, rời và dọn phiên hết hạn. Không tạo sự kiện cho mỗi lần tự làm mới. Hết hạn được dọn khi truy cập tiếp theo.
- Số điện thoại chỉ tải theo yêu cầu riêng. Nhật ký tự động lưu vai trò được xem, không chép số. Giao diện ẩn số sau 15 giây hoặc khi mất tiêu điểm. Không nhập dữ liệu cá nhân vào ghi chú tự do.

## Kiểm thử lại

Sau build API, chạy `node apps/api/scripts/test-fe5.cjs` và `node apps/api/scripts/test-fe5.cjs --main-web --demo`. Dùng Docker Linux, Python Playwright và Chromium. Ba cửa sổ dùng dữ liệu mô phỏng. Đóng cả ba để dừng.

1. Trong cửa sổ Admin, chọn Tất cả phòng, tìm LP-TEST3, vào trước khi có tranh chấp. Kiểm tra lịch sử, điều khoản, trạng thái, ghi chú và chức năng ẩn số.
2. Rời phòng và thử một phòng đã hoàn tất. Kiểm tra chế độ chỉ đọc và mã đã thu hồi.
3. Từ cửa sổ thành viên mở tranh chấp. Kiểm tra danh sách ưu tiên, quyền quan sát và thao tác rút của người mở.
4. Xác nhận cửa sổ thành viên không có liên kết quản trị. Kiểm tra danh sách và chi tiết từ phiên không được cấp quyền trong bộ test API.

Danh sách hiện tải toàn bộ dữ liệu tóm tắt và lọc phía trình duyệt. Cần kiểm thử tải và phân trang phía máy chủ trước khi vận hành với số lượng phòng lớn. Gói này không sửa cơ chế đăng nhập Admin, không cấp quyền mới cho tài khoản và không thực hiện giao dịch thật.

## Kết quả kiểm tra ngày 21/12/2026

Linux, PostgreSQL tạm và Chromium headless. Đạt kiểm tra cấu trúc, TypeScript web, build API, Next.js production bằng webpack, kiểm tra bảo mật hiện có và hồi quy FE-5, FE-6A đến FE-6H. ESLint còn hai cảnh báo biến chưa dùng trong admin-demo. Kiểm tra API bổ sung xác nhận phiên thứ hai không được dùng quyền quan sát của phiên thứ nhất. Đã kiểm tra giao diện danh sách và truy cập phòng đang hoạt động, phòng đã kết thúc ở chiều rộng 375 px. Chưa chạy trên Windows.
