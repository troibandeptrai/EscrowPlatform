# FE-8.4 · Tách công cụ thử nghiệm khỏi web chính

Bản nền GitHub e145434. Chưa đủ điều kiện nhận giao dịch thật.

- Web chính dùng API. Trang chủ và quản trị bỏ dải chú thích chung. Tại nơi người dùng nhập thông tin hoặc xem phòng vẫn có cảnh báo không dùng tiền và thông tin thật. Phiên kiểm thử tiếp tục có cảnh báo.
- Chuyển bộ Admin tĩnh sang apps/web/test-fixtures. Không phục vụ thư mục này qua máy chủ tĩnh. Khi phát hành cần thay thế thư mục public cũ, loại bỏ bản sao cũ và xóa cache tương ứng. Hai URL trang Admin cũ vẫn chuyển hướng về /admin, nơi quyền được kiểm tra như trước.
- Phòng chờ thanh toán chỉ hiện dữ liệu mẫu khi chạy preview phát triển. Web thông thường thông báo nguồn chưa kết nối. Không suy ra số phòng bằng 0.
- Không bật NEXT_PUBLIC_ROOM_PREVIEW hoặc NEXT_PUBLIC_DEMO_TOOLS khi build. API chỉ xử lý email mẫu trong NODE_ENV=test. Không triển khai máy chủ test-fe5 hoặc công khai cổng của nó.
- Danh mục ngân hàng chờ request khi chạy web. Không thêm kết nối thanh toán. Chưa có xác nhận tích hợp nhà cung cấp thật.

## Hồi quy

Chạy pnpm check rồi node scripts/Verify-FE84.cjs --built trên bản build mới. Kiểm tra này tìm một số dấu hiệu của chức năng mẫu trong JavaScript và kiểm tra service email. Nó không thay thế kiểm tra phân quyền HTTP.

Với web đã build, chạy pnpm --filter @escrow/web exec next start --hostname 127.0.0.1 --port 3088 rồi ở cửa sổ khác chạy python scripts/Verify-FE8-Web.py 3088. Kiểm tra này giả lập API và xác nhận tài nguyên cũ trả 404, không có thẻ mẫu và người thường không có quyền Admin. Dừng web trước khi chạy node apps/api/scripts/test-fe5.cjs --main-web cho bộ kiểm thử cô lập.

## Kết quả Windows ngày 28/12/2026

Người dùng xác nhận pnpm check và node scripts/Verify-FE84.cjs --built đạt sau khi tách module preview. Đã tách các tệp Admin mẫu khỏi public. Bộ kiểm tra chỉ xác minh các dấu hiệu đã liệt kê trong bundle.

| Bộ kiểm tra | Kết quả |
|---|---|
| Verify-FE8-Web.py 3088, bản build với HTTP giả lập | PASS người dùng 1280, 375, 320 px và Admin 1280, 375 px |
| test-fe5.cjs --main-web, API và PostgreSQL tạm | PASS FE6B, FE6G, FE7, FE6C, FE6F, FE6D, FE7K, FE6H, FE6E và FE6A |
| Hồi quy Admin | Đã qua bước chọn Đã hoàn tất từng gây lỗi strict mode, kiểm tra quyền, quan sát chỉ đọc và rút tranh chấp |

Đã đạt phạm vi hồi quy FE-8.4. Không dùng kết quả này để xác nhận dữ liệu thật, tích hợp ngân hàng, MFA hay quyền database vận hành. Database gốc và backup giữ nguyên. 34 bản ghi giả V1 chưa xác thực vẫn tách khỏi phiên kiểm thử.

Mốc tiếp theo theo roadmap là FE-9 về bảo mật và SOC. Ưu tiên xác thực quản trị, MFA, phân quyền và thu hồi phiên. Yêu cầu gia hạn phòng do người bán chịu phí vẫn mở.
