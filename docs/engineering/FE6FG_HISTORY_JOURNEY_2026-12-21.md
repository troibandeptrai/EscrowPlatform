# FE-6F và FE-6G · Lịch sử phòng và kiểm thử trên web chính

Ngày 21/12/2026 · Nhánh `feat/fe6fg-room-history` · Kế thừa FE-6E tại `72bc77a`.

## FE-6F · Xem lại phòng

Trên trang chủ ở chế độ API, chọn **Phòng giao dịch → Lịch sử phòng**. Có thể tìm theo tên, lọc kết quả và vai trò của mình, sau đó chọn **Đặt lại** để xem toàn bộ lịch sử trong phạm vi được phép. Bộ lọc vai trò chỉ dành cho thành viên.

- Phòng hoàn tất, đã hủy và hết hạn được xếp theo thời điểm kết thúc mới nhất. Phòng thiếu mốc kết thúc nằm cuối danh sách.
- API danh sách và chi tiết trả về `endedAt` từ sự kiện STATUS của chính phòng, khớp trạng thái hiện tại và từ lúc tạo phòng trở đi. Nếu thiếu sự kiện, giao diện báo thiếu dữ liệu. Trường `completedAt` chỉ dành cho COMPLETED.
- Khi mở lại, thành viên xem kết quả, vai trò, thời lượng nếu có, điều khoản và lịch sử. Tab Hoạt động chỉ hiện sự kiện hệ thống. Phòng đã đóng không có ô gửi tin, nút mở tranh chấp hay biểu mẫu sửa ngân hàng.

## FE-6G · Kiểm thử hai phiên độc lập

Chạy `node apps/api/scripts/test-fe5.cjs` rồi `node apps/api/scripts/test-fe5.cjs --main-web` từ thư mục gốc sau khi build API. Cần Docker Linux, Python Playwright và Chromium. Thêm `--demo` vào lệnh thứ hai để giữ ba cửa sổ mẫu tối đa 30 phút.

1. Người mua tạo phòng mới. Người bán tham gia bằng mã một lần. Kiểm tra chat bị khóa trước khi có xác nhận thanh toán.
2. Tiến trình kiểm thử xác nhận dữ liệu mẫu trong PostgreSQL tạm sau khi cả hai chấp nhận điều khoản. Không có API công khai để kích hoạt bước này.
3. Hai bên dùng một khung chat. Người bán mở tranh chấp. Người mua không có nút rút. Người bán rút, người mua đề nghị hoàn tất và người bán đồng ý.
4. Hai phiên lọc lịch sử, mở lại phòng và tải lại trang. So sánh mốc kết thúc giữa danh sách, chi tiết và hai bên. Kiểm tra tin nhắn cũ, sự kiện và quyền chỉ đọc.
5. Kiểm tra riêng hai phòng mẫu đã hủy và hết hạn. Chạy tiếp các bài hồi quy chat và quản trị viên quan sát.

Trong bản demo thủ công, dùng phòng LP-TEST3 đã được xác nhận mô phỏng để thử hoàn tất từ hai cửa sổ thành viên. Phòng tự tạo không tự nhận thanh toán. Dữ liệu thuộc cơ sở dữ liệu tạm và mất khi dừng. Không thay đổi migration, không kết nối dịch vụ thanh toán.

## Kết quả trên Linux

- Đạt kiểm tra cấu trúc, TypeScript web và API, build API và Next.js production bằng webpack. ESLint có hai cảnh báo biến chưa dùng trong admin-demo.
- Đạt kiểm tra bảo mật hiện có, chính sách đề xuất và điều kiện mở khóa FE-6A.1.
- Đạt hồi quy FE-5 và FE-6A–G với PostgreSQL tạm và Chromium headless, gồm hai khung nhìn 1280 và 375 px. Chưa chạy PowerShell trên Windows.
