# FE-4E.3 · Xử lý hồ sơ tài liệu mô phỏng

Mốc đối chiếu FE-4E.2 trên GitHub là 9a74d6b. Bài thử độc lập ở apps/api/scripts/fe4e3-demo. Không nhập dữ liệu người dùng, không dùng DATABASE_URL, không tạo lệnh tài chính hoặc gọi nhà cung cấp. Chưa tích hợp hàng đợi nghiệp vụ FE-4E.2, NestJS, xác thực thật hay ACL vận hành. Không thay đổi quyền trong phòng tranh chấp.

## Chạy trên Windows

Cần Docker Desktop với Linux containers, Node 20.9+ và pg đã cài trong apps/api. Từ gốc repo, chạy lệnh sau.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\api\scripts\fe4e3-demo\start.ps1 -RunBrowser
```

- Thêm -VerifyOnly để dừng khi kiểm tra xong. Bỏ -RunBrowser nếu chưa cài Python Playwright và Chromium. CHROMIUM_PATH có thể trỏ tới Chromium cục bộ.
- Dùng ba tab riêng, nhập lần lượt mã A, B và Observer do PowerShell hiển thị. Không chia sẻ mã. Cả ba mã chỉ phục vụ thử vai trò, người có quyền đọc terminal có thể dùng mọi vai trò.
- Mở HS-01 ở A và B, nhận ở A rồi thử nhận ở B. B phải tải lại. A bắt đầu xử lý và ghi kết quả. Observer chỉ xem được trạng thái và lịch sử sau khi tải lại.
- HS-02 và HS-03 chuyển xem xét thủ công khi ghi kết quả. Không có chức năng xử lý tiếp trong bài thử.
- Ctrl+C để dừng. PostgreSQL chạy trong container riêng ở cổng loopback ngẫu nhiên. Nếu ngắt cưỡng bức hãy kiểm tra container nguoitrunggian-fe4e3 còn chạy. Dữ liệu trong bảng tạm được bỏ khi đóng kết nối. Thoát một phiên không xóa lịch sử chung.

## Quy tắc và API

POST /session đổi mã vai trò lấy phiên Bearer 15 phút, tối đa 12 phiên. DELETE /session thu hồi phiên. Đăng nhập lại cùng vai trò có thể tiếp tục hồ sơ đang giữ. GET /cases đọc danh sách. GET /cases/{id} trả chi tiết và lịch sử. Mỗi lệnh POST /cases/{id}/{action}/{version} không có body. Phiên quyết định vai trò, mẫu cố định quyết định kết quả.

| Trước | Lệnh | Sau |
|---|---|---|
| READY v0 | CLAIM | CLAIMED v1, gắn A hoặc B |
| CLAIMED v1 | PROCESS | PROCESSING v2, chỉ người đã nhận |
| PROCESSING v2 | RESULT | DONE nếu HS-01 khớp, MANUAL nếu HS-02 thiếu phụ lục hoặc HS-03 sai phiên bản |

Trạng thái cuối không nhận lệnh mới. Gửi lại cùng lệnh, vai trò và phiên bản trả sự kiện cũ với replay=true. Phiên bản hoặc người xử lý xung đột trả 409. Observer ghi trả 403. Mất phản hồi cần tải lại. Không tự gửi lại.

Một kết nối PostgreSQL dùng chung cho tiến trình. Mỗi yêu cầu chạy theo thứ tự trong tiến trình. Trạng thái được suy ra từ sự kiện mới nhất. Khóa chính theo hồ sơ và phiên bản. Trigger chặn sửa, xóa và xóa toàn bảng lịch sử. Nhật ký chỉ gồm các lần chuyển trạng thái thành công. Đây không phải kiểm chứng nhiều máy chủ hoặc bảo vệ trước chủ bảng có quyền DDL.

## Kết quả kiểm thử

Linux, PostgreSQL 18.7 và Chromium 1300/375 px đã qua kiểm thử quyền, đồng thời ở tầng HTTP, sai phiên bản, lặp kết quả, hai trường hợp MANUAL, bất biến lịch sử, đăng xuất, hết hạn rút ngắn, lọc và giao diện. Mỗi nhóm thử dùng bảng tạm riêng.

### Windows và Docker Desktop ngày 19/12/2026

Sau bản sửa đăng nhập, người dùng chạy lại với -RunBrowser. Nhật ký PowerShell xác nhận cả năm nhóm kiểm thử đều PASS.

| Nhóm | Kết quả đã xác minh |
|---|---|
| Phân quyền và tiếp nhận | Chỉ một Admin nhận được hồ sơ khi hai bên cùng thao tác. Máy chủ kiểm tra quyền phụ trách, phiên bản và yêu cầu trùng. |
| Xem xét thủ công | Kiểm tra hai nguyên nhân cần xem xét, trạng thái cuối, lịch sử bất biến và đăng xuất. |
| Phiên | Máy chủ từ chối phiên hết hạn trong bài thử rút ngắn. |
| Đăng nhập | Kiểm tra dữ liệu nhập sai, mã cũ, mất kết nối, HTTP 503, dán nguyên dòng mã và tải lại danh sách. |
| Chromium | Kiểm tra ở 1300 và 375 px với hai Admin, Observer, trạng thái cũ, lịch sử và bộ lọc. |

### Kiểm tra thủ công trên Windows

Ba ảnh do người dùng cung cấp cho thấy cả ba hồ sơ đều thuộc Admin A. HS-01 hiển thị Đã hoàn tất. HS-02 và HS-03 hiển thị Cần xem xét. Chi tiết HS-03 ở phiên bản 3 nêu lý do sai phiên bản và ghi ba sự kiện theo thứ tự tiếp nhận, đang xử lý, cần xem xét.

Observer xem được lịch sử HS-03 và không có nút xử lý. Admin B thấy cùng danh sách. Ảnh Admin B chưa mở chi tiết nên kết luận về chặn xử lý chéo dựa trên kiểm thử tự động. Ảnh chưa xác nhận lý do của HS-02. Bài thử tự động xác nhận trường hợp thiếu phụ lục.

### Giới hạn bàn giao

Chốt bản mô phỏng hồ sơ tài liệu độc lập. Không đưa ảnh, mã đăng nhập hay log thô vào Git. Chưa xác minh tích hợp hàng đợi nghiệp vụ, xác thực thật, phân quyền cơ sở dữ liệu vận hành hoặc triển khai nhiều máy chủ. FE-4E.4 chưa chốt.
