# FE-5 đợt 1 · Trao đổi trong phòng API

Nhánh `feat/fe5-room-chat` dựa trên FE-4G `21967ea`. Phạm vi A–D gồm tin nhắn văn bản, đồng bộ, thông báo hệ thống và trạng thái đọc. Không thêm quyền quản trị, xử lý tranh chấp, bàn giao hay kiểm hàng.

## Kiểm thử biệt lập

Mở Docker Desktop ở chế độ Linux containers. Cần Node hỗ trợ dự án, pnpm, Python Playwright và Chromium. Từ thư mục gốc chạy

```powershell
pnpm install --frozen-lockfile
pnpm api:build
node apps/api/scripts/test-fe5.cjs --demo
```

Bỏ `--demo` nếu chỉ chạy tự động. Bộ chạy dùng PostgreSQL 18 tạm trên cổng loopback do Docker cấp. Nó tạo database tên ngẫu nhiên, chạy migration 0001–0009, 0011, 0012 và 0020 cho dữ liệu giả, sau đó đóng ứng dụng và xóa database tạm. Không dùng DATABASE_URL của dự án. Hai cửa sổ demo dùng hai ngữ cảnh Chromium độc lập với cookie phiên tạm. Đóng cả hai để kết thúc. Nếu dừng cưỡng bức, kiểm tra container có tiền tố fe5- trước khi chạy lại.

Thử gửi từ Buyer, giữ cửa sổ Seller ở nền, sau đó đưa Seller lên trước và cuộn xuống cuối. Kiểm tra trạng thái đã nhận và đã đọc. Thử Shift + Enter, tải lại, gửi khi mất mạng rồi gửi lại. Thông báo trình duyệt cần cấp quyền riêng trong tab phòng. Email chỉ là bản xem trước theo phòng sau khi bật, không lưu địa chỉ hoặc gửi thư. Không có SMS.

## Thiết kế và giới hạn

- Migration 0020 được bộ chạy migration của API phát hiện theo tên file. Apply-FE5 không chạy migration trên cơ sở dữ liệu có sẵn. Chỉ sử dụng phòng API trên DB thử nghiệm đã có 0020. Cấu hình NEXT_PUBLIC_APP_MODE=api, NEXT_PUBLIC_API_BASE_URL trỏ tới /api/v1 của API và FRONTEND_ORIGIN ở API chứa chính xác origin của web. Proxy cùng nguồn cần chuyển tiếp WebSocket Upgrade.
- GET rooms/:roomId/timeline trả tối đa 50 dòng, mặc định mới nhất, nhận một trong hai con trỏ before hoặc after. POST messages nhận clientId UUID và text tối đa 1.000 đơn vị UTF-16. Một người trong cùng phòng được gửi tối đa 10 tin mới mỗi 10 giây. Khóa phòng trước khi cấp số thứ tự. Gửi lại cùng mã và nội dung trả về số cũ, đổi nội dung trả 409. Không lưu nháp sau khi đóng tab.
- Bot do trigger tạo khi tạo phòng, thêm thành viên, chấp nhận điều khoản hoặc đổi trạng thái. Lịch sử cũ chỉ khôi phục sự kiện có mốc thời gian. Cấm UPDATE, DELETE và TRUNCATE trên lịch sử. Nội dung chat là văn bản lưu trong PostgreSQL, không có mã hóa đầu cuối. Không nhập thông tin nhạy cảm.
- POST receipts lưu mốc đã nhận và đã đọc tăng dần. Đã nhận khi tải thành công. Đã đọc khi tab có tiêu điểm, cuối lịch sử nằm trong vùng nhìn thấy. Đây là mốc giao diện. Không chứng minh người nhận đã đọc từng chữ.
- WebSocket /api/v1/rooms/:roomId/live chỉ báo có thay đổi. Cần đúng origin, cookie còn hiệu lực và thành viên USER đang hoạt động. Nội dung luôn qua API. Kiểm tra lại phiên mỗi 15 giây. Trạng thái trực tuyến và thông báo tức thời trong một tiến trình. Tải bù qua HTTP sau kết nối lại và mỗi 5 giây, kể cả sự kiện Bot do DB tạo. Chưa có đồng bộ hiện diện giữa nhiều máy chủ.
- Admin và người ngoài phòng không có quyền dùng kênh chat này. FE-5E/F và nghiệm thu toàn hệ thống nằm ngoài đợt này.

## Kết quả Linux ngày 20/12/2026

Typecheck web/API, biên dịch API, kiểm tra cấu trúc, kiểm tra bảo vệ dữ liệu đều đạt. ESLint không có lỗi, còn hai cảnh báo biến chưa dùng trong dashboard.js và finance-view.js của FE-4.

NestJS trên PostgreSQL 18.7 tạm đã qua kiểm tra quyền, lịch sử cũ và mới, phân trang, chống giả mạo Bot, 8 yêu cầu trùng, giới hạn gửi, lịch sử bất biến, phiên bị thu hồi, phòng đã đóng và tùy chọn email mẫu. Chromium 1280/375 px chạy component RoomChat thật với Nest qua HTTP/WS, xác nhận nhiều tab, trạng thái đọc, văn bản thuần, mất kết nối, mất phản hồi, thử lại và tải lại. Linux dùng PostgreSQL cục bộ thay cho bước cấp container Docker. Chưa chạy bản dựng Next.js toàn trang, Windows, demo có cửa sổ hoặc kiểm tra gửi thông báo của hệ điều hành.
