# FE-7 đợt 3 · Phòng chờ thanh toán · 22/12/2026

Trong phiên thử FE-7K, vào Admin → Phòng chờ thanh toán. Tìm theo mã định danh hoặc tiêu đề, lọc theo loại và mở thẻ để xem vai trò, giá trị phòng và thông tin hư cấu. Các ví dụ cố định chỉ có trong báo cáo ngoài phiên thử.

- Hoàn tất có đồng thuận hiển thị trạng thái chờ cho người bán.
- Hủy có đồng thuận hiển thị trạng thái chờ cho người mua. Hủy trước khi thanh toán không có kết quả mẫu.
- Dấu tích chỉ ghi vào bộ nhớ của trình chạy. Trang chi tiết của bên nhận kiểm tra lại sau mỗi ba giây. Kết quả phòng và lịch sử không thay đổi.
- Khi dừng trình chạy, dấu tích mất. Không có dữ liệu tài khoản thật, lệnh chi, xác minh ngân hàng hay migration mới.

Chạy node apps/api/scripts/test-fe5.cjs --main-web --fe7k để kiểm tra quyền và thao tác lặp. Chạy node apps/api/scripts/test-fe5.cjs --main-web --demo để kiểm tra giao diện ba vai trò với PostgreSQL tạm.
