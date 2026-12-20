# FE‑5J · Kết quả phòng và bàn giao FE‑5

Ngày 20/12/2026 · Nhánh `feat/fe5j-room-closeout` · Kế thừa FE‑5I `1cd5702`

## Bằng chứng Windows của FE‑5I

Hai ảnh người kiểm thử cung cấp cho thấy phòng mẫu đã hoàn tất, mã đã thu hồi, bốn bước đã xong và danh sách sự kiện theo thứ tự mới nhất trước. Phần chi tiết còn hiển thị mã định danh dài, hạn thiết lập và nhiều thông báo hoàn tất. Các ảnh này ghi nhận bản trước khi sửa, không xác nhận kết quả FE‑5J trên Windows.

## Thay đổi

- Tóm tắt kết quả chỉ hiện một lần, vẫn giữ sự kiện hoàn tất trong nhật ký. Ẩn mã định danh trong nội dung phòng và đường dẫn điều hướng hiển thị. Địa chỉ trang và API vẫn dùng định danh để định tuyến.
- Chỉ hiện hạn thiết lập khi chờ thành viên, điều khoản hoặc thanh toán. Chuẩn hóa các nhãn tiếng Việt trong phòng, danh sách phòng và quan sát.
- Phản hồi chi tiết phòng có trường `completedAt`. Máy chủ lấy thời điểm ghi sự kiện trạng thái COMPLETED mới nhất theo thứ tự trong phòng. Không dùng giờ máy khách hoặc giờ thu hồi mã. Không có sự kiện phù hợp thì trả null và giao diện báo chưa có dữ liệu.
- Tổng thời gian tính từ lúc tạo phòng đến lúc hoàn tất, gồm thời gian chờ và tranh chấp. Hiển thị giờ Việt Nam. Không có migration mới.
- Giữ kiểm tra quyền thành viên, đặt phản hồi chi tiết ở chế độ riêng tư và không lưu vào bộ nhớ đệm. Chỉ ẩn định danh trên giao diện không thay thế kiểm tra quyền.

## Kiểm thử

Đã chạy trên Linux với PostgreSQL 18.7 tạm thời, NestJS và Chromium ở 1280 và 375 px. Đạt kiểm tra cấu trúc, TypeScript web và API, build API, kiểm thử bảo mật, chính sách FE‑4E.1 và bộ hồi quy FE‑5. ESLint không có lỗi, còn hai cảnh báo biến chưa dùng ở admin-demo.

Các ca mới kiểm tra hai thành viên nhận cùng thời điểm sau tải lại, dữ liệu khớp với sự kiện trong cơ sở dữ liệu, người ngoài phòng không nhận thời điểm, không hiển thị UUID hoặc hạn thiết lập ở phòng hoàn tất, thời lượng dưới một giây và nhiều ngày, dữ liệu thiếu hoặc không hợp lệ.

Chưa chạy PowerShell Windows hoặc build Next.js đầy đủ tại phiên này. Rà soát bảo mật giới hạn ở phân quyền, dữ liệu hiển thị, bộ nhớ đệm và các bộ kiểm thử hiện có. Việc kết thúc phòng mẫu không tạo giao dịch tiền thật.

## Chạy lại

Với Docker Desktop, Node, pnpm và Python Playwright có Chromium, chạy `pnpm api:build` rồi `node apps/api/scripts/test-fe5.cjs --demo`. Kiểm tra thẻ kết quả ở cả hai cửa sổ sau khi đóng phòng. Tải lại, so sánh thời điểm và mở Thông tin chi tiết. Đóng cả ba cửa sổ để kết thúc.
