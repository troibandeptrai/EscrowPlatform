# FE‑5G · Kiểm thử phòng và tranh chấp

Ngày 20/12/2026 · Bản nền af56d4b · Nhánh feat/fe5g-room-verification

## Phạm vi

- Phòng API và cửa sổ thử nghiệm dùng chung RoomActivity. Vai trò người mua hoặc người bán lấy từ thành viên hiện tại do API trả về.
- Ba mục Trao đổi, Điều khoản và Thanh toán dùng chung trạng thái phòng. Giữ bản nháp khi đổi mục. Khi ẩn chat, tin mới có thể được nhận nhưng chưa đánh dấu đã đọc.
- Một luồng chat cho hai bên. Khi mở tranh chấp, người dùng nhập lý do. Chỉ người mở được rút. Quản trị viên quan sát theo phiên, không nhắn vào phòng hoặc quyết định thay hai bên.
- Khi lần tải chi tiết phòng nhận 401, 403 hoặc 404, giao diện bỏ dữ liệu phòng đã tải. Lỗi mạng tạm thời giữ nguyên nội dung hiện có. Phòng đang hiển thị kiểm tra định kỳ mỗi 5 giây và khi quay lại trang.
- POST cho tin nhắn, xác nhận đọc, email mẫu, tranh chấp và quan sát kiểm tra Origin theo FRONTEND_ORIGIN. Đặt đúng danh sách nguồn giao diện, gồm giao thức và cổng, phân cách bằng dấu phẩy, không thêm dấu gạch chéo cuối. Client không gửi Origin và Sec-Fetch-Site vẫn phải qua kiểm tra phiên và quyền.

## Chạy lại

Từ thư mục gốc, chạy `pnpm api:build` rồi `node apps/api/scripts/test-fe5.cjs --demo` với Docker Desktop, Python Playwright và Chromium. Bỏ `--demo` để kết thúc sau kiểm thử. Script dùng PostgreSQL 18 tạm thời với cổng động. Không cần DATABASE_URL của dự án.

1. Người mua nhập bản nháp, xem điều khoản rồi quay lại. Kiểm tra bản nháp còn nguyên.
2. Mở tranh chấp, nhập lý do. Người bán vẫn dùng chat cũ và không có nút rút yêu cầu.
3. Quản trị viên tham gia quan sát, đọc lịch sử. Kiểm tra ghi chú nội bộ không xuất hiện trong chat.
4. Người mở rút yêu cầu. Kiểm tra phiên quan sát kết thúc và trạng thái phòng trước tranh chấp được khôi phục.

## Giới hạn

Bộ thử sử dụng dữ liệu giả lập, NestJS, PostgreSQL và các thành phần React được đóng gói riêng. Đây không phải kiểm thử toàn bộ trang Next.js hoặc kiểm định môi trường vận hành. Mục Thanh toán chỉ hiển thị trạng thái phòng. Không sinh QR, không xác nhận thu tiền, không giải ngân. Rút tranh chấp không đồng nghĩa hoàn thành giao dịch.

## Kết quả trên Linux

Đã qua kiểm tra cấu trúc, TypeScript web và API, build API, kiểm thử bảo mật, chính sách FE‑4E.1 và bộ FE‑5 với PostgreSQL 18.7 tạm thời, Chromium 158 ở 1280 và 375 px. ESLint không có lỗi, còn hai cảnh báo biến chưa dùng trong admin-demo. Chưa chạy PowerShell Windows hoặc build toàn bộ Next.js trong đợt này.
