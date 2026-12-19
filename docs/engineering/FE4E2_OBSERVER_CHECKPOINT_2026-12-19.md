# FE-4E.2 · Bàn giao Admin Observer mô phỏng ngày 19/12/2026

Đọc [quy tắc v2](FE4E2_OBSERVER_CONTRACT_V2_2026-12-19.md) trước khi sửa. Giữ nguyên dashboard tĩnh. Trang cục bộ giới hạn trường chi tiết, che số độc lập khi in và khi hết thời gian, ẩn bản chụp sai mẫu. Mỗi kết nối chạy tuần tự các truy vấn của phiên đó.

## Kiểm tra lặp lại

Từ thư mục gốc trên Windows với Docker Desktop, Node 20.9 trở lên và thư viện pg của apps/api đã cài, dùng PowerShell. Hai lệnh kiểm thử giao diện yêu cầu Python, Playwright và Chromium. Có thể đặt CHROMIUM_PATH tới tệp thực thi Chromium đã cài. Không dùng tùy chọn -RunBrowser nếu thiếu môi trường trình duyệt.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\apps\api\scripts\observer-demo\live\start.ps1 -VerifyOnly -RunBrowser
if ($LASTEXITCODE -ne 0) { throw "Observer regression failed" }
python -X utf8 scripts/Verify-FE4E2-Admin-Demo.py
if ($LASTEXITCODE -ne 0) { throw "Static regression failed" }
```

Nếu đặt CHROMIUM_PATH, truyền thêm --chromium "$env:CHROMIUM_PATH" cho lệnh Python. Chạy start.ps1 không có tham số để mở thử bằng địa chỉ và mã cục bộ trong terminal. Không đưa mã vào Git.

## Bằng chứng Linux

| Kiểm tra | Kết quả |
|---|---|
| PostgreSQL 18.7, sự kiện, bản chụp cố định, rollback | PASS |
| Tám phiên đồng thời, giới hạn phiên thứ chín, lặp yêu cầu, tái sử dụng sau thoát | PASS |
| Hết hạn sau 1,2 giây trong máy chủ kiểm thử, chặn chi tiết, liên hệ và ghi chú | PASS |
| HTTP danh sách, lịch sử, liên hệ, quyền chỉ đọc, đăng xuất | PASS |
| Chromium 1300 và 375 px, lọc, ẩn khi in, trạng thái, phản hồi sai phòng và sai nhãn, mô phỏng 401 | PASS |
| Tự che sau 15 giây ở 1300 px | PASS |
| Dashboard tĩnh 1280 và 390 px | PASS |

## Xác minh Windows ngày 19/12/2026

Người dùng đã chạy gói Observer Closeout với Docker PostgreSQL và cả hai bộ kiểm thử trình duyệt trên Windows. Log xác nhận PASS cho SQL, snapshot mẫu, tám phiên đồng thời, từ chối phiên thứ chín, thu hồi phiên, HTTP, quyền chỉ đọc, ghi chú, liên hệ và nhật ký. Observer qua ở 1300 và 375 px. Dashboard tĩnh qua ở 1280 và 390 px. Git báo chuyển đổi LF sang CRLF trên bốn tệp. Bước kiểm tra kết thúc thành công.

Trình cài chỉ xem trước Git. Phạm vi bàn giao gồm 16 tệp trong observer-demo, 3 tệp dashboard, 1 bài kiểm thử dashboard và 6 tài liệu. Không đưa log thô, mã truy cập hay mật khẩu vào kho. Các ghi chú thử nghiệm cũ phản ánh thời điểm từng bản được tạo. Kết quả trên thay thế các ghi chú chờ chạy Windows.

## Phạm vi tiếp theo

Chốt Admin Observer mô phỏng. Không coi ghi chú REVIEWED là kết quả xử lý hồ sơ. Không có thay đổi quyền của người quan sát.

Đối chiếu [đặc tả FE-4E](FE4E_REFUND_WORKFLOW_DOMAIN_CONTRACT_2026-12-14.md) trước FE-4E.3. Chưa xác nhận phần lõi dùng chung, bản chụp nghiệp vụ và hàng đợi Admin được phân quyền của FE-4E.2. Bản chụp nhãn mẫu không thay thế các phần này. Có thể bắt đầu rà soát yêu cầu FE-4E.3 ở phạm vi mô phỏng. Không coi kiểm thử trên là bằng chứng cho tích hợp thật, ACL vận hành hoặc kết quả của FE-4E.3.
