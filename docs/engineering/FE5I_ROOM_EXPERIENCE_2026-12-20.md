# FE‑5I · Trải nghiệm phòng giao dịch

Ngày 20/12/2026 · Nhánh `feat/fe5i-room-experience` · Kế thừa FE‑5H

## Thay đổi

- Phòng API và phòng thử dùng chung thẻ tổng quan, vai trò, thời gian và tiến trình. Trên màn hình hẹp của bản thử, phần trao đổi nằm trước tổng quan.
- Tiến trình gồm tham gia, điều khoản, thanh toán và xác nhận kết quả. Trong tranh chấp, giao diện ngừng đánh dấu bước hiện hành. Rút tranh chấp đưa phòng về trạng thái trước đó theo FE‑5H.
- Mục Thanh toán hiển thị giá trị giao dịch và thông báo theo vai trò. Nút chuyển kịch bản chỉ tồn tại trong bản thử của người mua.
- Khi rời tab Trao đổi, phòng giữ bản nháp và báo số tin chưa đọc. Mở Hoạt động không xác nhận đã đọc tin nhắn.
- Mục Hoạt động dùng chung nguồn lịch sử đã phân quyền. Chỉ hiện sự kiện hệ thống, mới nhất trước. Có thể tải các trang cũ, kể cả khi trang hiện tại chỉ có tin nhắn.
- Phòng đã kết thúc có thẻ kết quả, nút xem lịch sử và chế độ chỉ đọc. Phân biệt hoàn tất, hết hạn và hủy. Mã đã thu hồi không còn hiển thị như mã mời.

## Kiểm thử lại trên Windows

Bật Docker Desktop với Linux containers. Dùng Node, pnpm và Python Playwright có Chromium như FE‑5H. Từ thư mục gốc chạy `pnpm api:build` rồi `node apps/api/scripts/test-fe5.cjs --demo`.

1. So sánh tổng quan người mua và người bán. Kiểm tra 2/2 và bước Chờ thanh toán.
2. Người bán mở Hoạt động. Người mua gửi tin. Kiểm tra thông báo đến và tin chưa bị đánh dấu đã đọc.
3. Người mua mở Thanh toán, chuyển kịch bản mẫu. Thử đề nghị hoàn tất, mở tranh chấp và cho Admin quan sát.
4. Người mở rút tranh chấp. Hai bên gửi đề nghị mới và đồng ý. Tải lại trang, mở lịch sử và kiểm tra không còn ô gửi tin.

## Phạm vi

Không có migration mới. Không thêm thao tác tiền thật, mã QR hay tích hợp ngân hàng. Bộ kiểm thử trình duyệt chạy các thành phần React với API NestJS và cơ sở dữ liệu tạm, không thay thế kiểm thử toàn bộ ứng dụng Next.js. Ảnh kiểm thử thủ công FE‑5H không được dùng làm bằng chứng FE‑5I.

## Kết quả trên Linux

Đạt kiểm tra cấu trúc, TypeScript web và API, build API, bảo mật, chính sách FE‑4E.1 và bộ FE‑5 với PostgreSQL 18.7 cùng Chromium ở 1280 và 375 px. Lần đầu phát hiện thông báo tạm dừng trùng trong tab Thanh toán. Đã sửa và chạy lại thành công, gồm phân trang hoạt động, thông báo chưa đọc và kết quả phòng sau tải lại. ESLint còn hai cảnh báo cũ trong admin-demo. Chưa chạy PowerShell Windows hoặc build Next.js đầy đủ.
