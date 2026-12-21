# FE-6A.1 · Quyền thao tác trong phòng · 21/12/2026

Nhánh `feat/fe6a1-room-gates` tiếp nối FE-6A tại `53876be`. Phạm vi kiểm thử dùng dữ liệu giả lập.

## Điều kiện và quyền

| Giai đoạn | Chat | Mở tranh chấp | Đề nghị hoàn tất hoặc hoàn tiền |
| --- | --- | --- | --- |
| Chưa đủ hai thành viên hoặc thiếu đồng ý | Khóa | Khóa | Khóa |
| Chờ thanh toán, mới phát hiện hoặc xác minh thất bại | Khóa | Khóa | Khóa |
| Đủ hai vai trò và có xác nhận hợp lệ | Mở | Mở | Theo chính sách FE-4E.1 |
| Tranh chấp đang mở sau xác nhận | Mở | Khóa | Tạm dừng |
| Đã đóng | Chỉ xem lịch sử | Khóa | Khóa |

1. Chat kiểm tra lại quyền khi gửi, khi kết nối WebSocket và khi đọc lịch sử. Sự kiện hệ thống vẫn xem được trước khi mở chat.
2. Chỉ mở tranh chấp sau xác nhận. Chỉ người mở được rút. Admin quan sát theo lời mời.
3. Hoàn tất và hoàn tiền kiểm tra cả hai thành viên và đồng ý điều khoản. Các kiểm tra chứng từ và điều kiện riêng của FE-4E.1 được giữ lại.
4. Khi khóa, giao diện hướng dẫn chờ người còn lại, đồng ý điều khoản hoặc chờ xác nhận theo vai trò.
5. Hai phiên dùng cùng quyền từ API chi tiết phòng. Giao diện cập nhật theo chu kỳ tải phòng hiện có.
6. Backend đối chiếu đúng phòng, người mua, số tiền, báo phí, sự kiện xác nhận và thông báo đã xử lý. Nhãn AWAITING_RESOLUTION đứng một mình chưa đủ. Một số phòng cũ vẫn có nhãn WAITING_FOR_PAYMENT sau khi có đủ chứng từ. Web hiển thị bước xác nhận kết quả khi máy chủ đã xác minh. PAYMENT_DETECTED luôn khóa.
7. Kiểm thử trên Linux với PostgreSQL tạm, Next.js dev và Chromium. Bộ mô phỏng kiểm tra 15 trạng thái phòng × 5 nhãn thanh toán, phiên bản điều khoản cũ, thiếu thành viên và trùng danh tính. HTTP kiểm tra hai vai trò, quyền bị từ chối, chứng từ sai và WebSocket. Các bài FE-5 kiểm tra mở khóa không tải lại trang, tranh chấp, rút, hoàn tất mẫu và chỉ đọc sau đóng. Web chính kiểm tra phòng khóa LP-TEST2 và phòng đã xác nhận LP-TEST3 ở 1280 và 375 px, Admin ở 1100 px.
8. Cập nhật tài liệu và commit trên nhánh riêng. Không cần migration mới.

## Chạy lại

Sau khi cài phụ thuộc và build API, chạy tại thư mục gốc với Docker Desktop, Python Playwright và Chromium.

```powershell
node apps/api/scripts/test-fe6a1-mock.cjs
node apps/api/scripts/test-fe5.cjs
node apps/api/scripts/test-fe5.cjs --main-web --demo
```

Trong ba cửa sổ sau kiểm thử, quay lại trang chủ ở cửa sổ người mua hoặc người bán để chọn phòng. Trang chính dùng hai phòng riêng, không có nút tự xác nhận thanh toán. Bài chuyển trạng thái trong cùng phòng chạy ở bộ FE-5 cô lập.

Kiểm tra cấu trúc, TypeScript web/API, build API, kiểm tra bảo mật, chính sách đề xuất và hồi quy FE-5 đạt. ESLint còn hai cảnh báo cũ trong admin-demo. Chưa chạy PowerShell trên Windows, build web production hoặc thử dịch vụ thanh toán thật. Lượt Next không bật bảng xử lý tài chính và không kiểm thử hoàn tiền thực tế.
