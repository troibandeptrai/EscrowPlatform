# FE-6B · Tạo và tham gia phòng trên web chính

Ngày 21/12/2026. Nhánh `feat/fe6b-room-entry` tiếp nối FE-6A.1 tại `3b4f925`.

## Luồng người dùng

1. Từ trang chủ, chọn **Tạo giao dịch**, chọn vai trò và nhập giá trị mẫu.
2. Nhập tên hiển thị, mô tả và điều khoản. Người tạo xác nhận trước khi công bố. Sửa điều khoản hoặc quay về bước chọn vai trò sẽ yêu cầu xác nhận lại trên giao diện.
3. Sao chép mã trong phòng. Nếu trình duyệt chặn quyền sao chép, chọn mã và sao chép thủ công.
4. Phiên khác chọn **Tham gia bằng mã**, nhập đúng chữ hoa và chữ thường, đọc điều kiện và xác nhận. Máy chủ xác định vai trò còn trống.
5. Xem trước không giữ chỗ. Nếu mã không còn khả dụng khi gửi, giao diện xóa bản xem trước và thông tin đã nhập để nhận mã mới.
6. Khi đủ hai người, cả hai thấy mã đã dùng. Chat và mở tranh chấp vẫn khóa trong khi chờ xác nhận thanh toán. Từ trang chủ có thể mở lại phòng bằng phiên đã tham gia.

## Phạm vi

- Dùng lại API tạo phòng, xem trước và nhận chỗ hiện có. Việc tạo thành công vẫn là sự kiện máy chủ ghi nhận đồng ý của người tạo. Ô xác nhận mới là kiểm tra ở giao diện. Không thay đổi hợp đồng API hay tạo migration mới.
- Chế độ kiểm thử Next dùng PostgreSQL tạm, migration 0017 hiện có, khóa dùng một lần và một mục danh mục hư cấu DEMO trong tiến trình Nest kiểm thử. Chỉ nhập tên giả. Không gọi dịch vụ danh mục bên ngoài trong bài kiểm thử.
- Chạy `node apps/api/scripts/test-fe5.cjs --main-web --demo` sau khi cài phụ thuộc, build API và chuẩn bị Docker Linux cùng Python Playwright Chromium. Bỏ `--demo` để đóng tự động.
- Trong phiên thử thủ công, hai người dùng quay lại trang chủ sau kiểm thử. Có thể tạo thêm phòng và nhập mã qua cửa sổ còn lại. Admin dùng màn hình quan sát riêng. Giới hạn số lần nhập mã vẫn hoạt động.

## Kết quả kiểm thử ngày 21/12

- Đạt trên Linux với PostgreSQL tạm và Chromium headless. Đã thử cả người mua và người bán tạo phòng từ phiên mới ở 1280 px, người nhận ở 375 px và phiên thứ ba ở 900 px.
- Đạt các kiểm tra đổi điều khoản làm mất xác nhận cũ, sao chép mã, chặn tự tham gia, xem trước không lộ số điện thoại hay tài khoản, từ chối đọc chi tiết trước khi tham gia, mã dùng một lần và vô hiệu hóa bản xem trước cũ. Hai yêu cầu tham gia gửi lần lượt sau khi cả hai đã xem trước.
- Đạt kiểm tra đồng bộ trạng thái hai thành viên, mở lại phòng từ trang chủ, khóa chat và tranh chấp trước xác nhận. Hồi quy FE-5, FE-6A, FE-6A.1, cấu trúc web, TypeScript web/API, build API, chính sách đề xuất và kiểm tra bảo mật API đều đạt.
- ESLint còn hai cảnh báo cũ ở admin-demo. Chưa chạy PowerShell, Docker Desktop trên Windows, bản production hay kiểm thử với thông tin thật.
