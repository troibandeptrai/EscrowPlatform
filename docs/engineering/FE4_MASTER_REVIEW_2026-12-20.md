# FE-4 · Rà soát ngày 20/12/2026

Nhánh `feat/fe4g-demo-reporting` dựa trên FE-4F `2c4661c`. Đã kiểm tra báo cáo mẫu và các bản mô phỏng độc lập. Chưa nghiệm thu hệ thống xử lý tiền hay quyền truy cập của môi trường vận hành.

## Quy tắc phí khi hoàn theo đồng thuận

Khi cả hai bên đồng ý hoàn toàn bộ giá trị giao dịch, người mua nhận lại phần giá trị giao dịch. nguoitrunggian giữ phí trung gian đã thu. Báo cáo không trừ phí khi thấy một khoản hoàn giao dịch và không cộng phí lần nữa vào tổng tiền vào. Quy tắc này chưa quyết định cách xử lý ngoại lệ do lỗi hoặc tranh chấp.

Trong kỳ mẫu 12–18/12, phí đã tính là 1.000.000 ₫. Sáu dòng có bằng chứng thu tổng cộng 900.000 ₫. Một dòng 100.000 ₫ chờ xác minh. Khoản này chưa được tính vào phí đã thu. Riêng ngày 18/12 phải hiện “Chưa xác minh”. Chưa có số liệu doanh thu kế toán. Số dư mẫu cuối kỳ là 100.000.000 + 124.500.000 − 86.300.000 = 138.200.000 ₫. Chênh lệch ròng bằng 0 vẫn có 100.000 ₫ thừa và 100.000 ₫ thiếu.

## Phạm vi đã kiểm tra và giới hạn

| Mốc | Thành phần đã có | Giới hạn còn lại |
|---|---|---|
| A | Thông tin ngân hàng gắn với phòng, thành viên và định danh ngân hàng ở phiên bản mã hóa v2 | Dữ liệu v1 chưa xác minh. Kiểm tra toàn vẹn chưa xác thực chủ tài khoản hoặc nguồn danh mục bên ngoài. |
| B | Payment Intent và nhà cung cấp mô phỏng | `payments.module.ts` dùng `UnconfiguredFeeQuoteProvider`. Quy tắc giữ phí không quyết định công thức báo phí hay làm tròn. |
| C | Hộp thư sự kiện, chống xử lý trùng, kiểm tra quyền xử lý theo thời hạn | Webhook mẫu chưa chứng minh kết quả đối soát bên ngoài. |
| D | Sổ cái bất biến và `PaymentLedgerBridge` chỉ đọc | Chưa bật ghi sổ từ cầu nối. Trạng thái thu phí và ghi nhận doanh thu vẫn là `NOT_ESTABLISHED`. |
| E | Người đề xuất mặc nhiên đồng ý, bên kia chấp nhận hoặc từ chối. Giao diện phòng đã loại phí khỏi số tiền hoàn. Observer chỉ xem phòng. | Các demo Observer và Admin dùng phiên riêng. Phân quyền API và worker thực tế còn mở. Migration 0010 đã thử với dữ liệu giả, chưa xác minh kho lịch sử thực tế. |
| F | Hai quản trị viên độc lập đối chiếu tài liệu mẫu. [CI của FE-4F](https://github.com/troibandeptrai/EscrowPlatform/actions/runs/50510859575) | Không tạo lệnh chi. Các hồ sơ F độc lập với phòng DEMO và dữ liệu G. |
| G | [Báo cáo theo kỳ, CSV, bản in và phí](FE4G_DEMO_2026-12-19.md) | Dữ liệu tĩnh công khai. Nhật ký chỉ giữ 50 sự kiện trong tab, xóa khi thoát. Chưa có phân quyền máy chủ hay nhật ký bền vững. |

## Bằng chứng kiểm thử Linux

- Đạt kiểm tra cấu trúc giao diện và actionlint cho workflow FE-4E.4.
- Đạt sáu nhóm kiểm tra API về định danh ngân hàng v2, Payment Intent, đề xuất, sổ cái, điều khoản và bảo vệ dữ liệu. Lần chạy Payment Intent đầu bị chặn vì mock tắt. Chạy lại trong tiến trình test với mock bật đã qua.
- PostgreSQL 18.7 tạm trên Linux, dùng bộ chạy cục bộ thay phần cấp phát Docker. FE-4E.4 qua kiểm tra Admin, Observer, snapshot, phiên và trình duyệt. FE-4F qua 24 kiểm tra HTTP và 12 yêu cầu song song, kiểm tra quyền, lịch sử và trình duyệt ở 1300/375 px.
- FE-4G qua Node và Chromium ở 1280/390 px. Kiểm tra kỳ trống, ngày sai, khoản hoàn độc lập với phí, CSV, bản in, quyền theo phiên mẫu và nhật ký không chứa từ khóa tìm kiếm.
- Chưa chạy lại toàn bộ bản dựng Next.js. Chưa có kết quả Windows hoặc GitHub Actions cho bản chốt này.

## Kiểm tra lại trên Windows

Từ thư mục gốc đã cài phụ thuộc, mở Docker Desktop và chuẩn bị Python Playwright cùng Chromium. Chạy lần lượt, dừng nếu có lỗi.

```powershell
node scripts/Verify-Frontend-Structure.mjs
node scripts/Verify-FE4G.cjs
node apps/api/scripts/fe4e4-demo/phase2.cjs --run-browser
node apps/api/scripts/fe4f-demo/run.cjs --browser
```

Kiểm tra thủ công kỳ 12–18/12 và riêng ngày 18/12 trên thẻ phí, CSV và bản in. Xác nhận bộ lọc bảng chi tiết không làm đổi tổng kỳ. Sau khi đẩy nhánh, kiểm tra kết quả CI theo đúng mã commit. Giữ các phần còn mở trong bảng trên khi bàn giao.
