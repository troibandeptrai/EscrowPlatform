# FE-4E.2 — PostgreSQL cho Admin Observer mô phỏng

Trong apps/api/scripts/observer-demo, schema.sql tạo bảng tạm observer_rooms,
observer_events và view observer_summary. verify.sql kiểm tra quy tắc.
verify.ps1 chạy cả hai trong một giao dịch rồi rollback trên Docker PostgreSQL 18
riêng, không công bố cổng. Không đọc DATABASE_URL, không đăng ký migration.

Chỉ có hai phòng mẫu. Mở phòng một lần, đánh dấu sau khi mở, ghi chú theo
mẫu 1–3 tương ứng thứ tự giao diện ngày 19/12. Chống lặp theo phòng, hành động
và mẫu ghi chú. Ghi chú sau khi xem xét không đổi tiến độ. Không lưu SĐT,
nội dung trao đổi, dữ liệu tài khoản, IP hoặc nội dung ghi chú tự do.

Một kết nối riêng đại diện một phiên thử. Bảng tạm không tự biến mất khi
trả kết nối về pool. Không dùng chung pool cho bài thử này. Các trigger
chặn sửa/xóa lịch sử trong thử nghiệm, không phải phân quyền production.

Kiểm tra PostgreSQL 18.7 Linux đã qua, gồm trạng thái, ràng buộc, cách ly
hai kết nối và rollback. Chưa chạy PowerShell/Docker Windows. Script Windows
chạy các kiểm tra trong verify.sql trên một kết nối. Kiểm tra hai kết nối
được chạy riêng trên Linux. UI hiện vẫn dùng Map trong bộ nhớ trình duyệt.
Chưa có API, ACL runtime, cơ sở dữ liệu nghiệp vụ hoặc thay đổi FE-4E.3.
