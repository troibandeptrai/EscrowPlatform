# FE-7K · Đề nghị hủy và hồ sơ mẫu theo phòng

Nhánh `feat/fe7k-room-preview` kế thừa FE-7 đợt 2 tại `f0dad50`. Mọi thay đổi về kết quả chỉ chạy với web thử nghiệm FE-6 và PostgreSQL tạm. Không chạy migration trên cơ sở dữ liệu hiện hữu. Không có lệnh chuyển tiền hoặc hoàn tiền.

## Kiểm tra bằng ba cửa sổ

1. Chạy trình thử với `node apps/api/scripts/test-fe5.cjs --main-web --demo`. Sau khi kiểm thử tự động xong, dùng phòng LP-TEST3. Các phòng dựng sẵn LP-TEST2 và LP-TEST3 gán sẵn hồ sơ Demo cho người mua và Demo B cho người bán.
2. Từ người mua hoặc người bán chọn **Yêu cầu hủy giao dịch**. Bên gửi đã đồng ý và chỉ được rút. Bên còn lại chọn từ chối hoặc đồng ý. Rút và từ chối đều cho phép đề nghị lại. Tranh chấp vô hiệu hóa đề nghị cũ.
3. Trong cửa sổ quản trị mở **Hồ sơ**. Đối chiếu mã định danh phòng. Hủy có đồng thuận tạo kết quả mẫu của người mua. Hoàn tất có đồng thuận tạo kết quả mẫu của người bán. Hủy trước khi bắt đầu không tạo hồ sơ này. Sáu hồ sơ minh họa cố định được trình bày riêng.
4. Khởi chạy lại để thử kết quả còn lại. Phòng đã đóng giữ lịch sử và không nhận thêm quyết định. Dữ liệu thử bị xóa khi kết thúc trình chạy.

## Tạo và tham gia

Trong phiên thử, chọn một trong hai hồ sơ hư cấu tại bước nhập thông tin của mỗi bên. Không nhập thông tin ngân hàng thật. Bài kiểm thử tạo phòng mới, chọn hồ sơ, xác nhận mẫu bằng trình chạy và kiểm tra kết quả. Với phòng tạo thủ công, trạng thái chờ thanh toán vẫn giữ nguyên cho đến khi có xác nhận. Không có nút tự xác nhận trên web.

## Phạm vi kiểm thử

- `node apps/api/scripts/test-fe5.cjs --main-web --fe7k` chạy kiểm tra API riêng với cơ sở dữ liệu tạm. Kiểm tra cả hai vai trò, giới hạn quyền, thao tác trùng, phản hồi cũ và số lượng hồ sơ.
- `node apps/api/scripts/test-fe5.cjs --main-web` kiểm tra giao diện và kết quả hai loại hồ sơ trong cùng phiên. Chỉ Admin hợp lệ, chưa từng tham gia phòng, xem được kết quả mẫu. Mục này tự tải lại mỗi ba giây khi đang hiển thị.
- Dùng mã hồ sơ mẫu cố định để hiển thị nhãn. API thử nghiệm không trả về dữ liệu tài khoản đã lưu. Hai trạng thái COMPLETED và CANCELLED chỉ thể hiện kết quả phòng.

## Kiểm tra ngày 22/12/2026

Trên Linux, kiểm thử PostgreSQL 18 và Chromium đã xác nhận hai bên có thể gửi yêu cầu, từ chối, rút và đồng ý hủy. Kiểm tra trùng phản hồi, phòng đã đóng, quyền Admin và hồ sơ theo kết quả đều đạt. Bài kiểm thử dùng tiêu đề chính xác “Đã hủy” để phân biệt với tiêu đề thẻ thanh toán. TypeScript web, lint các tệp giao diện đã sửa, kiểm tra cấu trúc, bảo mật, FE-4G và hồi quy FE-5 đều đạt. Chưa xác minh Windows.
