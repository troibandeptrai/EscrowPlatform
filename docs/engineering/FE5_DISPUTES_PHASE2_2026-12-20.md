# FE-5E và FE-5F · Tranh chấp và quản trị viên quan sát

Nhánh `feat/fe5-dispute-observer` kế thừa đợt chat tại `8b2bd01`. Bản thử nghiệm dùng phiên NestJS, PostgreSQL và ba ngữ cảnh Chromium độc lập. Trong chế độ API, màn hình chính của người có quyền ADMIN hiển thị danh sách lời mời. Trang quan sát bản mock vẫn hoạt động riêng.

## Quy ước triển khai cần xác nhận khi thử

- Cả hai thành viên phải đang hoạt động. Một bên nêu lý do để mở tranh chấp. Trạng thái trước đó có thể là TERMS_PENDING, WAITING_FOR_PAYMENT, PAYMENT_DETECTED hoặc AWAITING_RESOLUTION. Phòng đã đóng không nhận tranh chấp mới.
- Khi phòng ở trạng thái DISPUTED, hai bên vẫn trao đổi. API đề xuất hoàn tất và hoàn tiền tạm dừng. Mỗi thời điểm chỉ có một đề xuất thỏa thuận văn bản. Người đưa đề xuất mặc nhiên đồng ý. Người kia có thể từ chối để tiếp tục trao đổi hoặc đồng ý để đóng tranh chấp và khôi phục trạng thái trước đó. Không tự thực hiện nội dung thỏa thuận. Các thời hạn của phòng không được gia hạn tự động.
- Một bên có thể mời nhóm quản trị. Chỉ phiên ADMIN đang hoạt động và không phải thành viên phòng mới có thể tham gia. Lời mời gắn với một vụ tranh chấp. Rời phòng không thu hồi lời mời. Đóng tranh chấp thu hồi quyền xem vụ đó, kể cả khi phòng có vụ mới.
- Admin xem lịch sử chat, điều khoản và sự kiện. Admin không gửi tin, sửa điều khoản hay phản hồi thay thành viên. Ghi chú nội bộ chỉ xuất hiện trong chế độ quan sát của quản trị viên được mời, có thể xem lại khi vào lại cùng vụ.
- Số điện thoại ẩn mặc định. Thao tác xem từng bên ghi sự kiện theo vai trò, không ghi số vào sự kiện. Số tự ẩn sau 15 giây hoặc khi mất tiêu điểm. Nội dung do người dùng nhập trong chat hoặc ghi chú không tự che số. Dùng dữ liệu giả khi thử.
- Dữ liệu màn hình thành viên làm mới khoảng 2,5 giây, Admin khoảng 3 giây. Phiên quan sát hết hạn sau 45 giây nếu không đọc lại. Việc dọn phiên và ghi sự kiện hết hạn diễn ra khi có truy cập tiếp theo. Chọn Rời phòng để thoát ngay.

## Kiểm thử

Mở Docker Desktop với Linux containers, dùng pnpm, Node, Python Playwright và Chromium như đợt 1. Chạy từ gốc dự án sau khi cài phụ thuộc.

```powershell
pnpm api:build
node apps/api/scripts/test-fe5.cjs --demo
```

Bộ chạy tạo container PostgreSQL 18 với cổng tạm trên loopback. Chạy migration 0001–0009, 0011, 0012, 0020 và 0021 trên database riêng, dùng tài khoản và số mẫu. Bỏ cờ --demo nếu chỉ muốn kiểm thử tự động. Script không cập nhật DB đang dùng. Để sử dụng phần API này trên môi trường thử nghiệm riêng, schema phải có cả 0020 và 0021.

Kịch bản thủ công

1. Trong cửa sổ người mua, mở tranh chấp và nêu lý do. Kiểm tra Admin chưa thấy phòng.
2. Người bán mời Admin. Admin vào quan sát, đối chiếu chat, xem từng số và thử lưu ghi chú. Kiểm tra hai bên không thấy ghi chú. Rời phòng và vào lại.
3. Người mua gửi thỏa thuận, người bán từ chối rồi đề xuất nội dung khác. Người mua đồng ý. Kiểm tra Admin mất quyền xem và hai bên thấy kết quả.
4. Đóng ba cửa sổ để kết thúc. Demo tối đa 30 phút.

Linux đã qua typecheck, build API, kiểm tra cấu trúc, kiểm tra bảo vệ dữ liệu và chính sách đề xuất. ESLint không có lỗi, còn hai cảnh báo cũ ở FE-4. Kiểm tra PostgreSQL 18.7 tạm và Nest bao gồm mở đồng thời, vai trò, lời mời, ghi chú, lịch sử bất biến, xem số, hết hạn, từ chối tự duyệt và từ chối phản hồi cũ. Chromium kiểm tra các component với API trên 1280, 1100 và 375 px. Chưa kiểm tra toàn bộ trang Next.js, DB vận hành hay bản Windows đợt 2. Trên Linux dùng PostgreSQL cục bộ thay cho bước khởi tạo Docker.
