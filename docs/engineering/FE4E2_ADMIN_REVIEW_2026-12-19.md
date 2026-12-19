# FE-4E.2 — Xem xét tranh chấp và báo cáo phiên mẫu

Bốn file đầu vào được đối chiếu với main tại bd332a0. Đây là bản mở rộng
giao diện tĩnh /admin-demo/index.html. Dữ liệu của hai phòng là giả lập.

## Quy tắc
- Tìm theo mã phòng, mã hồ sơ hoặc nội dung. Có thể kết hợp ưu tiên và tiến độ.
- Vào lần đầu chuyển từ Chưa xem sang Đang xem xét. Đánh dấu đã xem xét chỉ
  thay đổi tiến độ đọc của Admin. Mở lại phòng giữ nguyên tiến độ.
- Mỗi ghi chú mẫu chỉ xuất hiện một lần trong một phòng. Báo cáo hiển thị số
  lượng ghi chú và thống kê sự kiện mẫu. Bản in ẩn điều hướng và nút thao tác.
- Thoát phiên hoặc tải lại xóa toàn bộ tiến độ và ghi chú. Không có API hay
  quyền can thiệp vào quyết định của hai bên.

## Xác minh
Kiểm thử Chromium trên Linux ở 1280px và 390px đã qua. Bộ test kiểm tra cả
kết hợp bộ lọc, trạng thái trống, lịch sử, số liệu tổng hợp, ẩn nội dung ghi
chú, đặt lại phiên, gọi hàm in và CSS khi in. Chưa kiểm tra hộp thoại in hoặc
file PDF trên Windows. Chạy lại bằng Python Playwright với Chromium đã cài.

FE-4E.2 còn thiếu backend, database, snapshot và xác thực thực tế. Không có
migration, thay đổi quyền, ghi nhận IP, xử lý tiền, commit hay push tự động.
