# FE-4E.1 · Đề xuất kết quả giao dịch

Mốc gốc `de84945` trên `feat/fe4e1-refund-request`. Quy tắc ngày 18/12 thay thế cách bỏ phiếu độc lập trong biên bản ngày 15 và 17/12. Đây là bản thử nghiệm. Không gửi lệnh hoàn, chuyển tiền, tạo bút toán hoặc trao quyền quyết định cho quản trị viên.

## Hành vi

Người mua hoặc người bán gửi đề xuất hoàn tất hoặc hoàn tiền. Hành động gửi là sự đồng ý của người gửi. Chỉ bên kia được chọn đồng ý hoặc từ chối. Người gửi có thể hủy khi chờ. Sau khi hủy hoặc từ chối, một trong hai bên có thể mở yêu cầu mới với ID mới. Phản hồi cũ không thể tác động lên lần mới. Đồng ý chốt duy nhất REFUND_READY hoặc COMPLETION_READY. Tiền hoàn là transactionAmount VND, không gồm phí. READY chỉ ghi nhận đồng thuận.

Phòng mới bỏ ba trường bàn giao và kiểm tra. Phòng cũ giữ điều khoản và lịch sử. Chế độ demo cục bộ bỏ chuyển trạng thái bàn giao và kiểm tra. Giao diện đề xuất hai bên dùng phòng API.

## API và dữ liệu

Đường dẫn gốc `/rooms/:roomId/resolution` dưới tiền tố API. GET đọc trạng thái theo ảnh chụp nhất quán. POST cần cookie phiên, quyền USER và Idempotency-Key dài 16–128 ký tự. Gửi lại cùng thao tác và khóa trả về kết quả gốc. Dùng GET để lấy trạng thái mới nhất.

| POST | JSON |
|---|---|
| proposal | {"type":"REFUND"} hoặc {"type":"COMPLETION"} |
| respond | {"proposalId":"<uuid>","decision":"ACCEPT"} hoặc DECLINE |
| cancel | {"proposalId":"<uuid>"} |

Migration 0019 lưu mỗi hành động thành một dòng bất biến. Phiên bản cao nhất của thanh toán là trạng thái hiện tại. Ghi khóa phòng trước thanh toán. Trình kích hoạt kiểm tra bằng chứng, vai trò, phiên bản, số tiền và tính hợp lệ của chuyển trạng thái. API kiểm tra AES-GCM v2 lúc đề xuất và khi đồng ý hoàn tiền. Bản ghi cũ 0018 giữ nguyên và khóa ghi. Phòng có quyết định cũ trả LEGACY_REVIEW, cần rà soát riêng. Không tự đồng thuận thay dữ liệu cũ.

## Kiểm tra ngày 18/12

Đạt trên bản làm việc Linux với Node 24 và PostgreSQL 18.7 cô lập.

- Kiểm tra cấu trúc, TypeScript API và web, build API, ESLint web, Next build với webpack, kiểm tra diff.
- Chính sách đề xuất, điều khoản cũ/mới, AES-GCM v2, chính sách thanh toán với mock bật trong test, kiểm tra tĩnh SQL và bảo vệ dữ liệu.
- Ledger policy, PostgreSQL, services. Đã thay SQL ghép chuỗi trong test bằng câu lệnh tĩnh và kiểm tra việc cấm đưa CONFIRMED về DETECTED.
- Nest HTTP và PostgreSQL với dữ liệu giả, kiểm tra phiên, vai trò, khóa trùng, đua tạo và phản hồi, từ chối, hủy, yêu cầu cũ, sai ngân hàng, sai bằng chứng, rollback và lịch sử bất biến.
- Chromium với hai phiên chạy thành phần ResolutionPanel nối Nest và PostgreSQL thật trong môi trường thử nghiệm. Đã thử từ chối hoàn tiền rồi đồng ý hoàn tất. Chưa kiểm thử toàn trang từ tạo phòng đến webhook.

## Điều kiện chạy lại

Gói PowerShell chỉ cập nhật mã nguồn và chạy kiểm tra không cần DB. Chưa áp dụng migration vào máy của người dùng. Hai phiên bản API và DB cần đồng bộ trước khi thử tính năng. Không chạy ứng dụng mới với DB thiếu 0019.

Chỉ trên DB thử nghiệm riêng escrow_platform_test_fe4e tại 127.0.0.1 cổng 55433. Kiểm tra đúng máy chủ PostgreSQL thực tế sau chuyển tiếp cổng. Dùng NODE_ENV=test, DATABASE_URL, NGUOITRUNGGIAN_CONFIRM_FE4E1_TEST_DATABASE=true, NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_DATABASE_NAME, NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS và NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT đã xác minh. Migration cần thêm NGUOITRUNGGIAN_CONFIRM_FE4E1_MIGRATION=true và NGUOITRUNGGIAN_CONFIRM_FE4E1_PROPOSALS=true. Kiểm tra 0017–0019 đã áp dụng trước khi chạy pnpm --filter @escrow/api test:resolution:postgres. Test ghi dữ liệu giả bất biến. Không dùng chung DB có dữ liệu cần giữ. 0009 và 0010 vẫn hoãn trong bộ thử này. Chưa chạy test:sql-injection-db cần dữ liệu đã chuyển đổi.

## Giới hạn

Tài khoản SQL có quyền ghi rộng vẫn có thể giả danh người tham gia bằng ID hợp lệ. Trigger không thay thế xác thực phiên hay kiểm tra mật mã tại API. Cần tách quyền DB và worker, kiểm tra bằng chứng đầu vào, xử lý hồ sơ cũ, kiểm thử toàn luồng trước khi xem xét triển khai thật.
