# FE-9.1 · Xác thực quản trị và phiên

Bản nền f2ad6e3. Web chính dùng /admin và /admin/disputes. Không thêm trang mẫu hoặc quyền tự nâng cấp tài khoản. Không thay đổi nghiệp vụ giao dịch.

## Mô hình quyền

Cần phiên trình duyệt còn hạn đã được cấp ADMIN qua quy trình quản trị hiện có. /admin yêu cầu thêm mật khẩu và TOTP. Không có tài khoản hoặc mật khẩu mặc định. Phiên USER không được nâng cấp qua endpoint này.

| Vai trò | Quyền |
|---|---|
| OBSERVER | Danh mục và quan sát phòng theo điều kiện của dịch vụ. Không xem số, đọc hoặc ghi ghi chú nội bộ |
| REVIEWER | Thêm quyền xem số và ghi chú có kiểm tra theo phòng |
| SECURITY | Như REVIEWER và xem 30 sự kiện xác thực gần nhất của tất cả Admin |

Mỗi vai trò chỉ liệt kê và thu hồi phiên quản trị của chính mình. Hai vai trò đầu chỉ xem nhật ký xác thực của mình. Không vai trò nào được gửi chat thay thành viên hay quyết định giao dịch. Security / SOC hiển thị các phiên và sự kiện xác thực. Theo dõi IP, thiết bị và cảnh báo thuộc đợt sau.

## Cấu hình và giới hạn

- Migration 0024_admin_security.sql bổ sung trạng thái kiểm tra, quyền theo phiên và nhật ký chống sửa qua UPDATE, DELETE và TRUNCATE. Trigger không bảo vệ trước chủ sở hữu có quyền thay đổi schema. Chưa áp dụng trên DB gốc.
- NGUOITRUNGGIAN_ADMIN_SECURITY chỉ ở tiến trình API, dạng JSON ánh xạ UUID principal đã có quyền ADMIN tới đối tượng gồm role, salt (16 byte hex chữ thường), hash (32 byte hex chữ thường từ scrypt mật khẩu UTF-8, N=131072, r=8, p=1), secret (20 byte ngẫu nhiên Base32 chữ hoa không có padding, riêng từng tài khoản). Dùng kho bí mật nội bộ. Không commit, đưa vào NEXT_PUBLIC, gửi qua chat hoặc ghi log. Thiếu cấu hình thì từ chối quyền. FRONTEND_ORIGIN phải chứa chính xác origin của web.
- Cấp phát bí mật ngoài ứng dụng. Chưa có tự đăng ký, đặt lại MFA hay khôi phục khi mất thiết bị. TOTP SHA-1, 6 số, 30 giây, cho phép lệch một bước. Mỗi bước thành công chỉ dùng một lần theo principal. Năm lần sai liên tiếp khóa xác thực 15 phút. Token trình duyệt đổi sau khi xác thực. Quyền có hiệu lực tối đa 30 phút và không vượt hạn phiên gốc. Đổi cấu hình làm mất hiệu lực quyền cũ. Màn hình đồng bộ mỗi 20 giây và khi lấy lại tiêu điểm. API kiểm tra quyền mỗi yêu cầu.
- Đăng xuất trong bảng phiên thu hồi phiên hiện tại. Nhật ký ghi loại sự kiện và thời điểm, không ghi mật khẩu, mã hoặc token. Không áp dụng vào bản sao lưu FE-8.3.

## Kiểm tra trước khi chốt

Chạy ở gốc repo. Không chạy migration trên nguồn để kiểm thử. test-fe5 tự tạo PostgreSQL tạm, sinh thông tin xác thực trong tiến trình và thực hiện xác thực trước khi mở cửa sổ. Không có cờ bỏ qua MFA trên máy chủ. Cửa sổ manual tồn tại tối đa 50 phút nhưng quyền Admin chỉ 30 phút. Khởi động lại phiên kiểm thử khi hết hạn.

1. pnpm check
2. node apps/api/scripts/test-fe91.cjs
3. node scripts/Verify-FE84.cjs --built
4. node apps/api/scripts/test-fe5.cjs --main-web
5. Chạy next start cổng 3088 rồi python scripts/Verify-FE8-Web.py 3088 để kiểm tra giao diện xác thực với API giả lập.

Kiểm tra ngoại tuyến dùng DB giả cho guard. Chỉ ghi nhận tích hợp DB và giao diện sau khi có kết quả chạy thực tế. Chưa xác nhận dùng cho vận hành thật.
