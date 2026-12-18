# FE-4E.1 — Tổng kết checkpoint mô phỏng (18/12/2026)

Base: de84945, branch feat/fe4e1-refund-request.

## Bằng chứng bổ sung

- Windows: Run-FE4E1-Final-Verification.ps1 đã PASS theo log người dùng,
  gồm UTF-8, structure, frontend/backend typecheck, lint, mock build và các
  kiểm thử chính sách. Kết quả PostgreSQL/Nest/ACL chỉ đọc từ lượt trước
  được giữ nguyên; DB replay được skip ở lượt này đúng chủ đích.
- Workspace Linux: thêm scripts/Verify-FE4E1-Mock-Browser.py.
  Chromium đã PASS ở 1280×800 và 390×844: xác nhận banner mock, kiểm tra
  modal mã demo (không đọc/log mã), điều hướng Home/Help, mở/đóng FAQ,
  lỗi form rỗng, từ chối mã phòng sai, xem trước phòng mẫu, đổi mã và
  quay lại trang chủ. Chặn yêu cầu API, phương thức không phải GET/HEAD,
  và mọi yêu cầu ngoài origin cục bộ. Không tham gia phòng, không gửi dữ
  liệu cá nhân, không tạo giao dịch, không gửi lệnh tài chính.
- Đã rà soát tên file thay đổi và git diff --check. Không tự động stage,
  commit, push, merge hoặc xóa dữ liệu.

## Dữ liệu cũ

Bộ test-room-terms đã PASS với điều khoản cũ/mới. Rà soát nguồn xác nhận
0019 cài trigger resolution_legacy_closed, còn service có nhánh
LEGACY_REVIEW. Đây là bằng chứng đọc mã, chưa phải kiểm thử nâng cấp trên
DB có bản ghi 0018 được tạo trước đó. Không tự động chuyển đổi bản ghi cũ.

## Trạng thái còn mở (không được đánh dấu PASS)

- ACL runtime: tài khoản quản trị DB thử nghiệm vẫn rộng quyền; test chỉ
  đọc không xác minh worker/API write roles hoặc quyền vận hành thật.
- Migration 0010: deferred; chưa xác minh backfill trên dữ liệu lịch sử.
  Không chạy finalize hoặc xóa dữ liệu trong checkpoint này.
- E2E: kiểm thử browser điều hướng và preview mock đã PASS; toàn luồng
  tài chính thực tế không thuộc phạm vi và chưa được xác minh.
- Cần kiểm tra các thay đổi tại Windows trước khi lưu checkpoint Git.
  Browser test mới được chạy ở Linux; script PowerShell cập nhật phải
  được người dùng chạy tại Windows.

Checkpoint chỉ dành cho nghiên cứu và thử nghiệm với dữ liệu giả; không phải
xác nhận đủ điều kiện cung cấp dịch vụ tài chính hoặc vận hành với tiền thật.
