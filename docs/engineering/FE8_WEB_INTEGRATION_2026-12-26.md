# FE-8 · Tích hợp giao diện chính · 26/12/2026

GitHub main tại thời điểm đối chiếu là de02cae (PR #30, tài liệu FE-7). Bản vá dựa trên mã FE-7 9b332e4 và gồm cả thay đổi giao diện FE-8 ngày 22/12.

## Phạm vi

- Trang chủ kết nối API chia 12 phòng mỗi trang. Đổi bộ lọc hoặc từ khóa đưa về trang đầu. Lỗi kết nối ẩn thẻ và số liệu cũ.
- Phòng cục bộ và phòng API dùng chung tiến trình bốn bước. Tab Hoạt động của phòng cục bộ chỉ hiện sự kiện, mới nhất trước. Công cụ thay đổi trạng thái cục bộ chỉ hiện khi chạy development và bật NEXT_PUBLIC_DEMO_TOOLS=1.
- /admin yêu cầu phiên ADMIN ở chế độ API. Tổng quan, tất cả phòng và tranh chấp có thẻ và danh sách. Khi vào quan sát vẫn gọi cơ chế kiểm tra quyền và ghi nhận truy cập sẵn có.
- Báo cáo Phòng chờ thanh toán trên web chính dùng sáu thẻ mẫu chỉ đọc, tách riêng với phòng từ API. Tìm theo mã, loại, vai trò và lọc theo trạng thái. Không suy diễn trạng thái chuyển khoản từ trạng thái kết thúc phòng.
- API /preview chỉ tồn tại trong trình chạy thử riêng. Dấu tích xử lý và biên nhận liên kết ba phiên vẫn thuộc môi trường đó. Không có kết nối ngân hàng, thay đổi tài khoản, phân quyền, schema hay phí gia hạn.

## Kiểm tra

Cấu trúc, TypeScript, ESLint và kiểm tra kết xuất React trên Linux đạt. Bản dựng API dùng /api/v1 cùng nguồn cho kiểm tra trình duyệt cục bộ. Chạy trình cập nhật với -Browser để kiểm tra giao diện người dùng và Admin bằng Playwright Chromium với dữ liệu giả. Chưa xác nhận kết quả trình duyệt Windows. Kiểm tra hồi quy tích hợp ba phiên riêng trước khi chốt FE-8.
