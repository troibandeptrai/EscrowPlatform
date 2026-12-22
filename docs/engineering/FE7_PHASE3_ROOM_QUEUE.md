# FE-7 đợt 3 · Phòng chờ thanh toán · 22/12/2026

Trong phiên thử FE-7K, vào Admin → Phòng chờ thanh toán. Tìm theo mã định danh hoặc tiêu đề, lọc theo loại và mở thẻ để xem vai trò, giá trị phòng và thông tin hư cấu. Các ví dụ cố định chỉ có trong báo cáo ngoài phiên thử.

- Hoàn tất có đồng thuận hiển thị trạng thái chờ cho người bán.
- Hủy có đồng thuận hiển thị trạng thái chờ cho người mua. Hủy trước khi thanh toán không có kết quả mẫu.
- Dấu tích chỉ ghi vào bộ nhớ của trình chạy. Trang chi tiết của bên nhận kiểm tra lại sau mỗi ba giây. Kết quả phòng và lịch sử không thay đổi.
- Khi dừng trình chạy, dấu tích mất. Không có dữ liệu tài khoản thật, lệnh chi, xác minh ngân hàng hay migration mới.

Chạy node apps/api/scripts/test-fe5.cjs --main-web --fe7k để kiểm tra quyền và thao tác lặp. Chạy node apps/api/scripts/test-fe5.cjs --main-web --demo để kiểm tra giao diện ba vai trò với PostgreSQL tạm.

## Hoàn thiện giao diện và quyền quan sát ngày 22/12/2026

- Trong phòng, màu lấy theo vai trò hiện tại. Người bán dùng đỏ rượu vang #A33146 và nền hồng nhạt. Người mua giữ màu xanh hiện có. Vai trò được ghi bằng chữ. Trang quản trị có bảng màu riêng.
- Danh sách phòng tìm theo nhiều từ không cần đúng thứ tự, bỏ dấu tiếng Việt và lọc trạng thái. Mỗi trang có 10 phòng. Danh sách chờ có 6 thẻ mỗi trang, ưu tiên thẻ chưa xử lý. Đổi bộ lọc đưa về trang đầu.
- Khi mất kết nối, ẩn dữ liệu phòng. Không hiển thị số 0 trong lúc chưa nhận được danh sách chờ. Có thể thử lại. Tiêu đề quan sát dùng phản hồi READ mới nhất. Rời phòng tải lại danh sách.
- Đã đọc các bước kiểm tra trong disputes.service.ts. Admin có thể quan sát phòng không cần lời mời, trừ phòng mình từng tham gia. Phiên bị thu hồi hoặc hết hạn không được tiếp tục đọc. Người quan sát không gửi tin nhắn hoặc quyết định kết quả. Ghi chú nội bộ vẫn thuộc luồng riêng.
- Trình chạy kiểm thử dùng dữ liệu hư cấu. Dấu tích không xác nhận giao dịch ngân hàng. Không có thay đổi schema hay cấp quyền mới.

### Kết quả hồi quy Linux

- Build Next.js API mode, TypeScript, kiểm tra cấu trúc 74 tệp, lint các thư mục giao diện liên quan và kiểm thử FE-4G đạt.
- Chromium ở 1280 và 375 px kiểm tra 23 phòng mẫu, sáu báo cáo, phân trang, tìm từ đảo thứ tự, lỗi 503, dữ liệu rỗng, tải lại, quyền người dùng và quan sát. Đạt.
- PostgreSQL 18 tạm và Nest kiểm tra FE-7K, bao gồm đánh dấu lặp, sai quyền và mã phòng không tồn tại. Đạt.
- Web ba phiên xác nhận màu theo vai trò, chờ xử lý cho đúng bên, lịch sử, chat, thẻ mẫu và quan sát trên mobile. Đã kiểm tra trên Linux với PostgreSQL cục bộ thay cho Docker. Chưa chạy PowerShell trên Windows.
- FE6E và FE6A đạt, gồm quyền chỉ quan sát, ghi chú, nhật ký xem số mẫu, ngắt kết nối, vào lại và rút tranh chấp.
