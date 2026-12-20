# FE-6A · Kiểm thử phòng trên web chính · 20/12/2026

Nhánh `feat/fe6a-main-web` tiếp nối FE-5J tại `56fe33b`.

## Phạm vi tích hợp

| Màn hình | Web chính ở chế độ API | Giới hạn của lượt kiểm thử |
| --- | --- | --- |
| Trang chủ `/` | Danh sách phòng theo phiên. Admin có liên kết Quan sát tranh chấp. | Hai thành viên đã được tạo và đồng ý điều khoản bằng dữ liệu mẫu. |
| `/room/[roomId]` | Dùng lại RoomOverview, RoomActivity, RoomChat và DisputePanel của FE-5. | Kiểm tra chat chung, điều khoản, hoạt động và tranh chấp. |
| `/admin/disputes` | ObserverDesk nhận danh sách mời từ API. Thành viên thường bị từ chối kể cả khi nhập URL trực tiếp. | Admin xem lịch sử, không gửi tin nhắn hay quyết định kết quả. Chỉ người mở rút được yêu cầu. |
| Tạo phòng và tham gia | Giữ nguyên các trang hiện có. | Cần kiểm thử riêng từ hai phiên mới, không tạo sẵn phòng. |
| Các công cụ quản trị FE-4 và luồng mẫu FE-5H | Giữ riêng các trang mẫu và công cụ kiểm thử. | Chưa hợp nhất bảng điều khiển quản trị. Không có QR thật hoặc chuyển tiền. |

## Chạy lại trên máy phát triển

Dừng phiên Next dev cũ trong cùng thư mục. Cần Docker Linux, Python có Playwright và Chromium, Node và pnpm. Sau khi cài phụ thuộc và chạy `pnpm api:build`, chạy từ thư mục gốc.

```sh
node apps/api/scripts/test-fe5.cjs
node apps/api/scripts/test-fe5.cjs --main-web --demo
```

Lệnh đầu chạy hồi quy độc lập. Lệnh sau dùng Next dev và Nest trên hai cổng loopback tự cấp. Bỏ `--demo` để tự đóng sau khi kiểm tra. Khi giữ cửa sổ mở, chờ dòng PASS rồi thử mở lại tranh chấp, quan sát và rút yêu cầu. Đóng ba cửa sổ để dừng hoặc chờ tối đa 30 phút sau kiểm thử.

## Cách ly dữ liệu

- Tạo PostgreSQL tạm, dùng dữ liệu tổng hợp và ba ngữ cảnh trình duyệt riêng. Không dùng số điện thoại hoặc dữ liệu cá nhân thật.
- Nest chỉ cho phép origin của web kiểm thử trong lượt này. Phiên được nạp qua stdin và cookie HttpOnly. Không đưa mã phiên vào URL.
- Không đăng ký /chat-test hoặc bộ điều khiển chuyển trạng thái mẫu FE-5H trong lượt Next. Cờ NEXT_PUBLIC_ROOM_PREVIEW chỉ thay đổi hiển thị ở chế độ phát triển, không cấp quyền.
- Chỉ nạp các migration phục vụ bộ thử FE-5. Ẩn bảng ngân hàng và xử lý kết quả trong lượt Next thử nghiệm. Không thay đổi chế độ mặc định của web hay cấu hình triển khai.
- Bước tiếp theo là kiểm thử từ tạo phòng, nhập mã đến vào cùng phòng trên web chính. Cần kiểm tra riêng việc vận hành với phân quyền cơ sở dữ liệu thực tế.

## Kết quả ngày 20/12

- Linux, PostgreSQL tạm và Chromium headless. Đã qua kiểm thử Next.js ở 1280 và 375 px, Admin ở 1100 px, API danh sách trả 403 cho người mua, trao đổi và rút tranh chấp. Tab Hoạt động loại tin nhắn thường.
- Đã qua hồi quy FE-5, kiểm tra cấu trúc, TypeScript web/API, build API, test bảo mật API và chính sách xử lý đề xuất. ESLint còn hai cảnh báo biến chưa dùng ở admin-demo.
- Chưa chạy PowerShell trên Windows, Docker Desktop hoặc bản build web production trong lượt này.
