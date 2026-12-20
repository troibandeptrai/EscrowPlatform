# FE-5E và FE-5F · Tranh chấp và quản trị viên quan sát

Nhánh `feat/fe5-dispute-observer` kế thừa đợt chat tại `8b2bd01`. Bản thử nghiệm dùng phiên NestJS, PostgreSQL và ba ngữ cảnh Chromium độc lập. Trong chế độ API, màn hình chính của người có quyền ADMIN hiển thị danh sách lời mời. Trang quan sát bản mock vẫn hoạt động riêng.

## Luồng một khung chat

- Cả hai thành viên phải đang hoạt động. Một bên nêu lý do để mở tranh chấp. Trạng thái trước đó có thể là TERMS_PENDING, WAITING_FOR_PAYMENT, PAYMENT_DETECTED hoặc AWAITING_RESOLUTION. Phòng đã đóng không nhận tranh chấp mới.
- Khi mở tranh chấp, người dùng chỉ nhập lý do. Hệ thống gửi lời mời quản trị viên cùng lúc mở vụ việc. Các phòng cũ chưa mời vẫn có thể gửi lời mời riêng.
- Người mua và người bán chỉ dùng lịch sử chat chung. Admin đọc cùng lịch sử đó, thông tin phòng, lý do và điều khoản. Các thao tác PROPOSE, ACCEPT, DECLINE của tranh chấp đã ngừng hoạt động. Nhật ký cũ được bảo toàn.
- Chỉ thành viên đã mở tranh chấp mới được rút yêu cầu. Sau khi rút, hệ thống kết thúc quan sát, khôi phục trạng thái phòng trước đó và giữ nguyên lịch sử chat. Không gia hạn thời hạn phòng. Các thao tác hoàn tất và hoàn tiền vẫn tạm dừng khi đang tranh chấp.
- Chỉ phiên ADMIN đang hoạt động và không phải thành viên phòng mới có thể tham gia. Lời mời gắn với một vụ tranh chấp. Rời phòng không thu hồi lời mời. Đóng tranh chấp thu hồi quyền xem vụ đó, kể cả khi phòng có vụ mới.
- Admin xem lịch sử chat, điều khoản và sự kiện. Admin không gửi tin, sửa điều khoản hay phản hồi thay thành viên. Ghi chú nội bộ chỉ xuất hiện trong chế độ quan sát của quản trị viên được mời, có thể xem lại khi vào lại cùng vụ.
- Số điện thoại ẩn mặc định. Thao tác xem từng bên ghi sự kiện theo vai trò, không ghi số vào sự kiện. Số tự ẩn sau 15 giây hoặc khi mất tiêu điểm. Nội dung do người dùng nhập trong chat hoặc ghi chú không tự che số. Dùng dữ liệu giả khi thử.
- Dữ liệu màn hình thành viên làm mới khoảng 2,5 giây, Admin khoảng 3 giây. Phiên quan sát hết hạn sau 45 giây nếu không đọc lại. Việc dọn phiên và ghi sự kiện hết hạn diễn ra khi có truy cập tiếp theo. Chọn Rời phòng để thoát ngay.

## Kiểm thử

Mở Docker Desktop với Linux containers, dùng pnpm, Node, Python Playwright và Chromium như đợt 1. Chạy từ gốc dự án sau khi cài phụ thuộc.

```powershell
pnpm api:build
node apps/api/scripts/test-fe5.cjs --demo
```

Bộ chạy tạo container PostgreSQL 18 với cổng tạm trên loopback. Chạy migration 0001–0009, 0011, 0012, 0020, 0021 và 0022 trên database riêng, dùng tài khoản và số mẫu. Bỏ cờ --demo nếu chỉ muốn kiểm thử tự động. Script không cập nhật DB đang dùng. Để sử dụng phần API này trên môi trường thử nghiệm riêng, schema phải có cả 0020, 0021 và 0022.

Kịch bản thủ công

1. Trong cửa sổ người mua, mở tranh chấp và nêu lý do. Kiểm tra lời mời tự xuất hiện cho Admin.
2. Người bán gửi tin trong chat chung. Admin vào quan sát, đối chiếu chat, xem từng số và thử lưu ghi chú. Kiểm tra hai bên không thấy ghi chú. Rời phòng và vào lại.
3. Kiểm tra chỉ người mua có nút rút yêu cầu. Người mua rút yêu cầu, kiểm tra Admin mất quyền quan sát và hai bên vẫn xem được chat.
4. Đóng ba cửa sổ để kết thúc. Demo tối đa 30 phút.

Linux đã qua typecheck, build API, kiểm tra cấu trúc, kiểm tra bảo vệ dữ liệu và chính sách đề xuất. ESLint không có lỗi, còn hai cảnh báo cũ ở FE-4. Kiểm tra PostgreSQL 18.7 tạm và Nest bao gồm mở đồng thời, vai trò, lời mời, ghi chú, lịch sử bất biến, xem số, hết hạn, chỉ người mở được rút yêu cầu, rút đồng thời và từ chối thao tác trên vụ cũ. Chromium kiểm tra các component với API trên 1280, 1100 và 375 px. Chưa kiểm tra toàn bộ trang Next.js, DB vận hành hay bản Windows đợt 2. Trên Linux dùng PostgreSQL cục bộ thay cho bước khởi tạo Docker.
