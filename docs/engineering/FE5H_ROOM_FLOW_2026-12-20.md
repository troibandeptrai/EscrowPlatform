# FE‑5H · Trạng thái và xác nhận kết thúc phòng mẫu

Ngày 20/12/2026 · Nền FE‑5G 9c95a5f

## Nguyên nhân

Bộ tạo phòng đã gán thời điểm đồng ý cho cả hai thành viên rồi ghi TERMS_PENDING. Bộ thử phân trang còn đổi trạng thái 52 lần để tạo lịch sử. FE‑5H kiểm tra đủ hai thành viên đang hoạt động đã đồng ý trước khi ghi WAITING_FOR_PAYMENT và dùng các mốc thử riêng để phân trang. Lịch sử phòng cũ không bị viết lại.

## Dùng thử

Từ thư mục gốc chạy `pnpm api:build` rồi `node apps/api/scripts/test-fe5.cjs --demo`. Docker dùng cổng động trên loopback. Ba cửa sổ Playwright dùng ba phiên riêng biệt. Đóng cả ba để dừng.

1. Kiểm tra phòng LP-TEST3 hiển thị 2/2 và Chờ thanh toán. Mở mục Thanh toán bên người mua, chọn Mô phỏng đã thanh toán.
2. Một trong hai bên chọn Đề nghị hoàn tất. Người gửi đã đồng ý và có thể rút đề nghị. Bên kia có thể từ chối hoặc đồng ý.
3. Thử mở tranh chấp khi đang chờ phản hồi. Admin chỉ quan sát. Chỉ người mở rút được tranh chấp. Trạng thái phòng trở lại bước trước. Đề nghị trước tranh chấp hết hiệu lực để tránh xác nhận ngoài ý muốn.
4. Gửi đề nghị mới, bên kia đồng ý. Kiểm tra tin hệ thống, lịch sử chỉ đọc và trạng thái khi tải lại. Cập nhật giao diện có thể mất khoảng 5 giây.

## Ranh giới

Giao diện phòng API dùng chung thanh trạng thái và số bên đã đồng ý. Điều khiển chuyển kịch bản và kết thúc phòng mẫu chỉ được gắn trong bộ chạy FE‑5. Tuyến thử chỉ phục vụ các phòng đã đăng ký trong PostgreSQL tạm thời. Khóa phòng và phiên bản theo sự kiện giúp loại bỏ phản hồi cũ hoặc thao tác lặp. Không tạo QR, ghi nhận tiền thật, gọi nhà cung cấp, ghi sổ hoặc giải ngân. Không có migration mới cho ứng dụng.

## Kết quả

Linux, PostgreSQL 18.7 và Chromium 158 · Đạt kiểm thử FE‑5 API, SQL, WebSocket, ba phiên trình duyệt, từ chối và đề nghị lại, hai yêu cầu đồng thời chỉ ghi một sự kiện hoàn tất, rút tranh chấp, tải lại và đóng phòng. Đạt kiểm tra cấu trúc, TypeScript web và API, build API, bảo mật và chính sách FE‑4E.1. ESLint còn hai cảnh báo cũ trong admin-demo. Chưa chạy PowerShell Windows hoặc build Next.js đầy đủ.

## Kiểm thử thủ công trên Windows · 20/12/2026

Hai ảnh do người kiểm thử cung cấp ghi lại phòng mẫu LP-TEST3, giá trị 1 ₫, từ 20 giờ 04 đến 20 giờ 12. Các mốc dưới đây là những gì quan sát được trên giao diện.

| Bước | Kết quả quan sát |
| --- | --- |
| Vào phòng | Hai bên đã đồng ý điều khoản. Lịch sử chuyển sang Chờ thanh toán. |
| Xác nhận mẫu | Hệ thống ghi nhận thanh toán mô phỏng, tiếp đến là đề nghị hoàn tất của người bán. |
| Mở tranh chấp | Người mua mở tranh chấp. Admin vào chế độ chỉ quan sát, thấy lý do, thông tin phòng, điều khoản và lịch sử chung. |
| Rút tranh chấp | Lịch sử ghi nhận Admin rời phòng, người mở rút yêu cầu và phòng trở lại Chờ hai bên thống nhất. |
| Kết thúc | Người mua gửi đề nghị mới, người bán đồng ý và hệ thống ghi Đã hoàn tất. |

Đã xác nhận luồng trên qua ảnh. Ảnh không xác nhận toàn bộ bộ kiểm thử tự động trên Windows, quyền đọc dữ liệu ở máy chủ hoặc thao tác tiền thật. Không lưu mã phiên, số điện thoại hoặc ảnh chụp vào Git.

## Bàn giao FE‑5 đến FE‑5H

| Commit | Phạm vi |
| --- | --- |
| `8b2bd01` | Chat thành viên, WebSocket, thông báo hệ thống và trạng thái đọc |
| `11cbc97` | Tranh chấp và phiên quan sát theo lời mời |
| `af56d4b` | Một khung chat chung, chỉ người mở được rút tranh chấp |
| `9c95a5f` | Các tab phòng, bảo vệ phiên và kiểm thử ba vai trò |
| `6722e77` | Đồng bộ trạng thái mẫu, xử lý xác nhận đồng thời và kiểm thử kết thúc phòng |

Bước dự kiến tiếp theo là FE‑5I. Ưu tiên đồng bộ trải nghiệm phòng và màn hình kết thúc, sau đó chạy lại kiểm thử hồi quy. Các thao tác chuyển kịch bản vẫn chỉ thuộc bộ chạy demo.
