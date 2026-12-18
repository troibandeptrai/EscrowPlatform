# FE-4E.1 — Xác minh checkpoint mô phỏng (18/12/2026)

Nhánh: feat/fe4e1-refund-request. Base đã kiểm tra: de84945.
Đây là checkpoint nghiên cứu, học tập và kiểm thử với dữ liệu giả, không phải
bản cho phép triển khai dịch vụ tài chính thực tế.

## Thay đổi cuối

- Sửa 35 dòng lỗi mã hóa tiếng Việt CP437/UTF-8 trong JoinRoomPanel.tsx.
  Chỉ khôi phục văn bản hiển thị; không đổi luồng nghiệp vụ.
- Bổ sung scripts/Verify-FE4E1-UI-Text.mjs để phát hiện lỗi mã hóa cụ thể này.
- Bổ sung biên bản tổng hợp này. Không thêm migration hay thay đổi quyền DB.

## Kết quả đã xác nhận

| Kiểm tra | Kết quả | Nguồn |
| --- | --- | --- |
| Migration 0001–0009, 0011–0019 | PASS | Log Windows đã gửi |
| Migration 0010 | DEFERRED | Log Windows đã gửi |
| Nest HTTP, PostgreSQL, FE-4D regression, ACL chỉ đọc | PASS | Log Windows đã gửi trước bản sửa UI |
| API typecheck và build | PASS | Workspace Linux |
| Cấu trúc frontend, typecheck, ESLint | PASS | Workspace Linux |
| Next build (webpack, mock mode) | PASS | Workspace Linux |
| Kiểm tra chính sách và SQL tĩnh | PASS | Workspace Linux |
| Kiểm tra UTF-8 JoinRoomPanel | PASS | Workspace Linux |
| Chromium: /, /create, /join, /help, /privacy, /terms | PASS | 1280×800 và 390×844, mock mode |

Browser smoke test kiểm tra tải trang HTTP thành công, văn bản mục tiêu hiển thị,
không có marker lỗi mã hóa đã nêu, không có lỗi JavaScript pageerror quan sát được.
Không gửi dữ liệu cá nhân, không giao dịch tiền thật. Không phải kiểm thử E2E
toàn bộ luồng trên browser hoặc kiểm định trực quan pixel-by-pixel.

## Giới hạn vẫn còn

- ACL runtime OPEN: hồ sơ chỉ đọc không chứng minh phân quyền ghi API/worker.
  Tài khoản quản trị DB thử nghiệm vẫn có quyền rộng.
- 0010 chưa được áp dụng vì cần quy trình backfill/finalization đã xác minh riêng.
- Không chứng minh hệ thống vận hành tài chính thật, không kết nối provider thật.
- Windows chưa chạy bản sửa UI và build mới; cần chạy script xác minh.
- Chưa commit, push hay merge; cần rà soát diff trước khi cập nhật kho mã.

Có thể chốt checkpoint **mô phỏng** sau khi chạy lại bản sửa, với tất cả giới hạn
trên vẫn được ghi rõ. Không đánh dấu ACL runtime hoặc production readiness là PASS.
