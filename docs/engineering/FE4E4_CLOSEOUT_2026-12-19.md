# FE-4E.4 · Biên bản kiểm thử ngày 19/12/2026

Nhánh `feat/fe4e4-security-closeout` phát triển từ `5ff9e3c`. Đã xác nhận kiểm thử trên Windows và CI cho commit [2aa5b65](https://github.com/troibandeptrai/EscrowPlatform/commit/2aa5b65a9bceb884fa5397db3228cec9b40d28bf). Phạm vi gồm Observer, Admin xử lý tài liệu mẫu và hồi quy giao diện tĩnh.

## Bằng chứng

| Môi trường | Kết quả | Phạm vi |
|---|---|---|
| [Đợt 1](FE4E4_PHASE1_2026-12-19.md) trên Windows | 16/16 PASS | Quyền, nhật ký, phiên, rollback, dữ liệu mẫu và trình duyệt |
| [Đợt 2](FE4E4_PHASE2_2026-12-19.md) trên Windows | 10/10 PASS | 8 nhóm ứng dụng và 2 bước Docker. Tổng thời gian các bước là 33,307 giây |
| Đợt 3 trên Linux | 8/8 nhóm ứng dụng PASS | Chạy lại đợt 2 bằng PostgreSQL 18.7 tạm và Chromium. Trình chạy riêng quản lý vòng đời PostgreSQL, không tính hai bước Docker |
| Windows trước khi push | `pnpm check` PASS | Cấu trúc, typecheck web và API, lint web, build web và API, kiểm thử chính sách sổ cái |
| [GitHub Actions #50507573132](https://github.com/troibandeptrai/EscrowPlatform/actions/runs/50507573132) | 10/10 PASS | Job `demos` thành công khi push mã nguồn, không bỏ qua nhóm nào |

### Kết quả trên GitHub Actions

- PostgreSQL tạm được tạo và dọn thành công.
- Hai nhóm SQL, API và quyền truy cập của Admin và Observer đều qua.
- Ba nhóm kiểm tra đồng thời và cách ly đều qua với 12 phiên Admin, 8 phiên Observer và kiểm tra chéo giữa hai demo.
- Ba nhóm trình duyệt đều qua, gồm khôi phục khi mất phản hồi kết quả, mất phản hồi ghi chú và kiểm tra dashboard tĩnh.

Các đợt có kiểm tra trùng nhau. Không cộng số nhóm thành số ca độc lập. Nguồn Windows là log do người kiểm thử cung cấp. Không lưu log thô hoặc mã phiên trong Git.

## Quyền và giới hạn

- Người quan sát chỉ đọc nội dung phòng. Ghi chú và tiến độ riêng không sửa kết quả. Kiểm thử quyền xem số chỉ dùng số giả lập.
- Admin A và B dùng chung danh sách. Kiểm thử 12 phiên tranh quyền trên ba hồ sơ và 8 phiên Observer gửi ghi chú lặp. Sau mất phản hồi, tải lại cho thấy sự kiện chỉ ghi một lần.
- Hai ứng dụng độc lập. Phiên và trạng thái không truyền giữa chúng. Một kết nối tuần tự trong tiến trình chưa xác minh tranh chấp giữa nhiều máy chủ.
- Mã vai trò cục bộ chưa thay thế xác thực quản trị. Nhật ký truy cập chỉ giữ 128 sự kiện gần nhất trong bộ nhớ. Bảng tạm do vai trò thử nghiệm sở hữu. ACL của ứng dụng và worker vẫn mở.
- FE-4E.1 đã thử migration 0010 trên dữ liệu tổng hợp. Đợt này không chạy migration trên dữ liệu lịch sử thực. Snapshot chỉ kiểm tra liên kết nhãn mẫu. Chưa nghiệm thu toàn bộ mục 10 và 11 của [đặc tả](FE4E_REFUND_WORKFLOW_DOMAIN_CONTRACT_2026-12-14.md).

## Kiểm tra lại

Từ gốc repo, chạy từng lệnh và dừng nếu mã thoát khác 0.

```powershell
pnpm check
node apps/api/scripts/fe4e4-demo/phase2.cjs --run-browser
Get-Content -LiteralPath coverage/fe4e4/report.md -Encoding UTF8
```

Workflow bỏ qua thay đổi chỉ liên quan đến Markdown. Với lần push có thay đổi mã thuộc phạm vi workflow, đối chiếu SHA của nhánh với HEAD và lượt chạy FE-4E.4 demo regression. Kiểm tra cả 10 dòng trong Job Summary, không chấp nhận FAIL hoặc SKIP. Nếu thiếu báo cáo, kiểm tra bước cài đặt và log CI trước khi kết luận.

## Kiểm tra toàn kho trên Linux

Với pnpm 10.0.0, kiểm tra cấu trúc, typecheck web và API, lint web, build web và API đều qua. Lệnh tổng hợp pnpm check trả mã 1 ở bước cuối vì CLI tsx không mở được IPC (EPERM). Chạy riêng bằng node --import tsx trong apps/api cho kết quả PASS ở cả scripts/test-ledger-policy.ts và scripts/test-security-hardening.ts. Kiểm tra SQL tĩnh chỉ bao gồm 80 tệp TypeScript, chưa bao phủ CJS của demo. Trên Windows, toàn bộ lệnh `pnpm check` sau đó đã chạy thành công.
