# FE-4E.2 — Beneficiary Snapshot thử nghiệm

Chạy apps/api/scripts/observer-demo/live/start.ps1. Dùng -VerifyOnly để dừng sau kiểm thử.

Mỗi phiên tạo bảng tạm và một bản chụp cố định cho ROOM-D01, DEMO-003, SAMPLE-A, phiên bản 1. ROOM-D02 không có hồ sơ liên kết. Trigger chặn INSERT, UPDATE, DELETE và TRUNCATE sau khi nạp mẫu. API chi tiết so sánh với bộ mẫu cố định. Khi thiếu, trùng, sai mã hoặc sai phiên bản, API chỉ trả UNVERIFIED cho phần snapshot. NO_RECORD dành cho D02. Danh sách không chứa snapshot.

Chỉ kiểm chứng nhãn giả lập. Bảng tạm thuộc tài khoản thử nghiệm. Trigger không bảo vệ trước chủ bảng có quyền DDL. Không có thông tin ngân hàng, xác minh người nhận thực, lưu trữ lâu dài hoặc tích hợp thanh toán. Không đăng ký migration. Không thay đổi quyền quan sát.

Đã thử PostgreSQL 18.7, API và Chromium 375/1300 px trên Linux. Chưa thử trình cài Windows.
