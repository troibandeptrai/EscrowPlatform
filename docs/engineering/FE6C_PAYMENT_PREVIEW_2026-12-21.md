# FE-6C · Xem trước bước thanh toán trên web chính

Nhánh `feat/fe6c-payment-preview` tiếp nối FE-6B tại `fe9a391`.

## Hành vi

1. Chỉ mở thẻ Thanh toán khi có hai vai trò và cả hai đã đồng ý điều khoản.
2. Trong phiên thử, người mua thấy giá trị phòng, phí trung gian ước tính và tổng tiền mẫu. Dùng lại quy tắc mẫu 1% làm tròn theo đồng, tối thiểu 1.000 ₫, tối đa 50.000 ₫. Đây là ước tính giao diện, không phải phí đã thu.
3. Khung QR chỉ là chữ và CSS. Không có dữ liệu ngân hàng, mã quét, đường dẫn hay lệnh chuyển tiền. Chỉ hiện cho người mua trong lúc chờ.
4. Người bán thấy trạng thái và giá trị phòng. Không hiện QR hay yêu cầu thanh toán.
5. Chi tiết phòng có thêm paymentHint, đọc từ yêu cầu gần nhất. Yêu cầu thất bại hoặc hết hạn vẫn khóa tương tác. Hết hạn yêu cầu và hết hạn phòng là hai trạng thái riêng.
6. Khi trang đang hiển thị, mỗi 5 giây tải lại trạng thái. Khi có mạng trở lại hoặc mở lại thẻ, giao diện yêu cầu cập nhật ngay. Không thêm kênh WebSocket thanh toán.
7. Giữ quyền do máy chủ xác minh qua roomUnlocked. Chỉ sau xác nhận mới mở chat, tranh chấp và đề nghị hoàn tất. Tranh chấp tạm dừng đề nghị. Chỉ người mở được rút. Admin chỉ quan sát.
8. Phiên thử có luồng hoàn tất FE-5H cho đúng các phòng mẫu được trình chạy kiểm thử cho phép. Người đề nghị tự đồng ý. Bên còn lại có thể đồng ý hoặc từ chối. Không có nút tự xác nhận thanh toán trên web chính.

## Kiểm tra thủ công

Chạy `node apps/api/scripts/test-fe5.cjs --main-web --demo` sau khi build API và cài Python Playwright, Chromium, Docker Linux. Chỉ nhập dữ liệu giả.

- Trong lúc tự kiểm thử, hai trình duyệt theo dõi phòng LP-TEST2 qua các tình huống chờ, xác minh, thất bại, hết hạn và xác nhận. Đây là các bản ghi thử độc lập, không phải mở lại một yêu cầu hết hạn.
- Sau lượt tự động, hai thành viên ở phòng LP-TEST3 đã xác nhận mẫu. Thử gửi đề nghị hoàn tất, rút hoặc phản hồi ở phía bên kia. Cửa sổ thứ ba dành cho quản trị viên.
- Về trang chủ, tạo phòng mới và tham gia từ phiên khác để kiểm tra thẻ Thanh toán. Phòng tự tạo dừng ở bước chờ. Chỉ trình kiểm thử cấp dữ liệu xác nhận cho các phòng định sẵn trong cơ sở dữ liệu tạm.
- Không chạy migration trên cơ sở dữ liệu hiện hữu. Không kích hoạt nhà cung cấp thanh toán hay thay đổi sổ cái.

## Kết quả ngày 21/12/2026

- Đạt trên Linux, PostgreSQL tạm và Chromium headless. Hai vai trò tạo phòng, mã một lần, kiểm tra phí 1.000 ₫ trên phòng 10.000 ₫, QR minh họa chỉ ở phía mua, cập nhật không F5, ngắt mạng, tải lại, khóa trước xác nhận, đồng ý hoàn tất và từ chối sau khi rút tranh chấp đều đạt.
- Đã sửa lịch sử lặp khi phòng chuyển sang chỉ đọc. Lượt chạy cuối không còn cảnh báo khóa React trùng.
- Đạt kiểm tra cấu trúc, TypeScript web/API, build API, bảo mật, chính sách đề nghị, FE-6A.1 và hồi quy FE-5 trên máy tính và di động. ESLint còn hai cảnh báo cũ của admin-demo.
- pnpm 11 trong môi trường Linux chặn cài tự động esbuild. Đã dùng trực tiếp công cụ trong node_modules và không đổi chính sách cài đặt. Chưa chạy PowerShell, Docker Desktop Windows hoặc build production web.
