# FE-7A đến FE-7D · Trung tâm quản trị

Nhánh `feat/fe7-admin-core` kế thừa FE-6 tại `5091473`. Trên web chính ở chế độ API, phiên ADMIN mở Trung tâm quản trị từ trang chủ. Đường dẫn `/admin` mở tổng quan, `/admin/disputes` mở trực tiếp danh sách tranh chấp ưu tiên.

- **FE-7A** cung cấp điều hướng chung trên máy tính và điện thoại. Khi đang xem nội dung, dùng Rời phòng để kết thúc phiên và trở lại danh sách.
- **FE-7B** thống kê toàn bộ phòng có quyền xem, phòng đang hoạt động, đã hoàn tất và đang tranh chấp. Phòng hủy và hết hạn chỉ nằm trong tổng số. Năm phòng mới nhất xếp theo thời gian tạo.
- **FE-7C** tìm không phân biệt dấu theo tên, mã còn hiệu lực hoặc ID. Lọc theo trạng thái. Danh sách chia 10 phòng mỗi trang trên trình duyệt. API vẫn tải toàn bộ danh sách mỗi 3 giây khi trang hiện. Cần phân trang phía máy chủ trước khi mở rộng quy mô.
- **FE-7D** sử dụng lại phiên quan sát, nhật ký, ghi chú riêng và hiển thị liên hệ theo yêu cầu của FE-6H. Chỉ tải nội dung sau thao tác Vào quan sát. Không thêm quyền cho Admin. Danh sách chỉ gồm phòng được API cho phép và không gồm phòng Admin từng là thành viên.

## Kiểm tra

Dùng dữ liệu giả. Trình chạy Windows build API rồi chạy FE-5 và FE-6 mở rộng bằng PostgreSQL tạm. Để kiểm thử thủ công, trong cửa sổ Admin vào trang chủ, chọn Trung tâm quản trị, kiểm tra các bộ đếm, lọc Đã hoàn tất, tìm LP-TEST3, vào và rời phòng. Mở tranh chấp từ một cửa sổ thành viên, kiểm tra mục ưu tiên và quyền chỉ đọc.

Bài kiểm thử giao diện độc lập dùng Next.js đã build ở chế độ API với đường dẫn tương đối /api/v1, chạy trên 127.0.0.1 cổng 38472. Chạy `python -B apps/api/scripts/fe7_admin_preview.py` khi đã có Chromium trong Playwright hoặc đặt CHROMIUM_PATH. Bài này chặn API trong trình duyệt và trả về 23 phòng mẫu. Không dùng kết quả này để kết luận quyền truy cập máy chủ.

Không có migration mới trong đợt 1. Báo cáo dòng tiền, hồ sơ, lưu lượng, SOC và sức khỏe dịch vụ nằm ở các đợt sau.

## Kết quả trên Linux

Build web ở chế độ API, kiểm tra kiểu, cấu trúc, bảo mật, FE-5 và giao diện 23 phòng ở 375 và 1280 px đều đạt. Lint còn hai cảnh báo cũ trong admin-demo. Lượt tích hợp với PostgreSQL và Nest đã qua tổng quan và danh sách phòng rồi dừng ở bước tìm tranh chấp sau khi tải lại trang. Đã sửa bài kiểm thử để mở mục ưu tiên và chạy lại thành công đoạn ba phiên gồm quan sát, rời phòng và rút yêu cầu. Chưa chạy lại toàn bộ chuỗi sau sửa đổi hoặc kiểm thử trên Windows.

## Bàn giao đợt 1 ngày 21/12/2026

Người dùng xác nhận đợt 1 đã xong và yêu cầu cập nhật tài liệu trước đợt 2. Code đợt 1: `09c9f1bdb4449a839ffc67c759c12e7af420cb51`. Không có log Windows mới được gửi kèm, vì vậy không ghi thêm kết quả PASS Windows hoặc CI chưa xác minh. Phạm vi đã bàn giao là FE-7A–D. Giữ các giới hạn nêu trên.

Đợt 2 tiếp tục theo [roadmap FE-7 đến FE-14 đã điều chỉnh](ROADMAP_FE7_FE14_2026-12-21.md). Chuyển các mốc FE-8–12 cũ thành FE-9–13, bổ sung FE-8 hoàn thiện web chính và FE-14 đánh giá điều kiện vận hành.
