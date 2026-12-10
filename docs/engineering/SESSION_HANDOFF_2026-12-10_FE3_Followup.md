# EscrowPlatform — Session Handoff / FE-3 Follow-up

**Ngày ghi nhận:** 2026-12-10
**Repository:** `troibandeptrai/EscrowPlatform`
**Mục đích:** Ghi lại trạng thái thực tế sau phiên FE-3, các quyết định đã chốt và thứ tự công việc tiếp theo.
**Phạm vi:** Đây là session handoff bổ sung, không thay thế Architecture Contract G0 v1.2 hoặc Decision Log.

---

## 1. Tóm tắt trạng thái

### Source code

FE-3 follow-up đã được chỉnh sửa trong working tree local, gồm xử lý Terms Acceptance, đồng bộ trạng thái phòng sau claim, dữ liệu role từ API và các test liên quan.

Các thay đổi này **chưa được commit/push** tại thời điểm ghi nhận.

Trạng thái Git trong lần kiểm tra gần nhất:

- Branch: `docs/current-implementation-status-2026-12-10`
- HEAD: `440f1aad36f27381af0408b29dc84a1a18ad164b`
- `origin/main` lúc fetch: `bb4ce69e4e60c453908c0aa4e260ba465557fba3`
- 16 tracked files có thay đổi local.
- 2 untracked files:
  - `Test-Room-Claim-State-Sync.ps1`
  - `apps/api/db/migrations/0005_participant_terms_acceptance.sql`
- Không có staged changes tại lần kiểm tra đó.

Các thay đổi source local được liệt kê trong output Git gồm:

- `Test-RoomCode-OneTime-Claim.ps1`
- `Test-RoomCode-Preview-And-Claim.ps1`
- `Test-RoomLifecycle-And-Preview.ps1`
- `apps/api/src/database/schema.ts`
- `apps/api/src/rooms/room-code-claim.dto.ts`
- `apps/api/src/rooms/room-code-claim.service.ts`
- `apps/api/src/rooms/room-lifecycle.service.ts`
- `apps/api/src/rooms/rooms.controller.ts`
- `apps/api/src/rooms/rooms.service.ts`
- `apps/web/next-env.d.ts`
- `apps/web/src/domain/api-room.ts`
- `apps/web/src/features/join/ApiJoinRoomPanel.tsx`
- `apps/web/src/features/room/ApiRoomWorkspace.tsx`
- `apps/web/src/features/rooms/useApiRooms.ts`
- `apps/web/src/infrastructure/http/room-api.ts`
- `apps/web/src/infrastructure/http/room-code-api.ts`

Không reset, checkout đè, stash, hoặc discard các thay đổi trên khi chưa review.

### Markdown / tài liệu

Các tài liệu Markdown canonical **chưa được cập nhật trong phiên này**.

Script `Update-EscrowPlatform-Docs-FE3-Checkpoint-2026-12-10-v2.ps1` đã qua PowerShell Parse và source preflight, nhưng dừng ở các kiểm tra anchor của tài liệu:

1. Decision Log checkpoint anchor.
2. `Set-ExactReplacement` không cho phép chuỗi rỗng.
3. G0 README checkpoint anchor.

Các lần chạy đều báo không ghi file. Do đó không được xem sáu tài liệu canonical là đã được đồng bộ.

Không tiếp tục vá script v2 theo từng anchor. Nếu cần cập nhật tài liệu canonical, hãy review toàn bộ nội dung và lập một thay đổi riêng sau.

---

## 2. FE-3 follow-up — nội dung source đã triển khai local

Theo source preflight và các thay đổi local:

- Participant schema bổ sung thông tin thời điểm chấp nhận điều khoản.
- Claim DTO yêu cầu consent `termsAccepted`.
- Creator acceptance được ghi nhận ở bước tạo/publish room theo flow đang triển khai.
- Claimant acceptance được ghi nhận trong flow claim.
- Claim/consent/code consumption được xử lý trong backend flow.
- UI Join có bước đồng ý điều khoản.
- API room model trả role theo dữ liệu server.
- Room list và room detail API mode có các thay đổi đồng bộ dữ liệu.
- Migration mới: `apps/api/db/migrations/0005_participant_terms_acceptance.sql`.

Lưu ý: phải review diff source và migration trước khi merge. Migration backfill lịch sử cần được xem xét như một giả định dữ liệu, không tự động coi là đã được kiểm toán cho production.

## 3. Kết quả kiểm tra được người dùng báo cáo

Đây là kết quả local do người dùng thực thi và báo lại, không phải CI result do bên thứ ba xác minh độc lập.

| Kiểm tra | Kết quả được báo cáo | Giới hạn |
|---|---|---|
| `pnpm check` | PASS | Frontend structure, web typecheck, lint, Next.js build, API typecheck và API build. |
| `pnpm api:db:migrate` | Migration 0005 PASS; 0001–0004 đã áp dụng nên SKIP | Chỉ xác nhận migration chạy thành công trên database local hiện tại. |
| `Test-RoomLifecycle-And-Preview.ps1` | PASS cho các case đã chạy | Preview không tạo membership, claim sau preview, expiry, lịch sử room đóng, release/reuse code. |
| `Test-RoomCode-OneTime-Claim.ps1` | PASS | Hai claimant đồng thời: một HTTP 201, một HTTP 404; winner đọc được room, loser không đọc được và code không claim lần nữa. |
| `Test-Room-Claim-State-Sync.ps1` | Người dùng báo PASS | Output vẫn hiển thị nhãn `TERMS_PENDING`. Cần sửa nhãn và xác minh trực tiếp giá trị state được assert trước khi dùng test này làm bằng chứng cho `WAITING_FOR_PAYMENT`. |
| Browser API-mode flow | Partial | Hai phía đã vào trạng thái chờ thanh toán; Buyer chưa thấy QR/hướng dẫn thanh toán; Seller thấy trạng thái chờ. Đây chưa phải payment E2E hoàn chỉnh. |

Không suy diễn rằng dedicated `Test-RoomCode-Preview-And-Claim.ps1` đã được chạy riêng nếu chưa có output thực thi riêng để xác nhận.

---

## 4. Quyết định sản phẩm đã chốt, cần giữ nhất quán

### 4.1 Room Code là credential mời/claim duy nhất

- Room Code dạng `LP-` + 5 ký tự chữ hoa/chữ thường/số, phân biệt hoa thường.
- Không phát hành Invitation Token riêng.
- Preview chỉ đọc, không tạo membership và không tiêu thụ code.
- Người claim hợp lệ đầu tiên chiếm slot còn trống.
- Backend tự xác định role đối diện với creator.
- Claim thành công tiêu thụ code; claimant tiếp theo bị từ chối.
- Room ID và authenticated session + active membership mới được dùng cho quyền đọc room.

### 4.2 Terms Acceptance

- Cả creator và claimant phải chấp nhận điều khoản bằng hành động rõ ràng.
- Consent phải được lưu phía server cùng dấu thời gian.
- Khi cả hai đã chấp nhận cùng bộ điều khoản hiện hành, trạng thái dự kiến là `WAITING_FOR_PAYMENT`.
- `TERMS_PENDING` chỉ dành cho trường hợp còn thiếu acceptance hoặc một thay đổi điều khoản trong tương lai yêu cầu chấp nhận lại.
- Cần xác nhận bằng test assertion thực tế, không dựa trên nhãn console.

### 4.3 Một tài khoản ngân hàng cho mỗi participant trong từng room

Quyết định mới thay thế mô hình cũ lưu nhiều tài khoản ngân hàng trên hồ sơ cá nhân.

- Buyer và Seller mỗi người cung cấp đúng một tài khoản ngân hàng cho từng room.
- Creator cung cấp tài khoản sau khi chọn role và trước khi publish room.
- Invitee cung cấp tài khoản sau khi backend xác định role đối diện, trước khi hoàn tất claim/membership.
- Thông tin gồm ngân hàng, số tài khoản, tên chủ tài khoản.
- Không lưu danh sách tài khoản dùng chung cấp profile, không chọn default và không tự động tái sử dụng qua room khác.
- Lưu snapshot gắn với participant/room; mã hóa số tài khoản khi lưu và che mặc định khi hiển thị.
- Buyer destination chỉ dùng cho refund tương lai khi đủ điều kiện refund; Seller destination dùng cho payout tương lai.
- Hai destination này không phải tài khoản nhận tiền/QR collection của Payment Intent.
- Không yêu cầu mật khẩu ngân hàng, PIN, CVV hoặc OTP.

Phần này là quyết định sản phẩm; chưa được xem là đã implement.

### 4.4 Màu role Buyer / Seller

- Buyer giữ màu xanh hiện tại: `--green: #1e5942`, `--green-soft: #e9f2eb`.
- Seller dùng màu đỏ trầm đã có: `--red: #aa4a43`, `--red-soft: #fcf0ee`.
- Áp dụng nhất quán ở danh sách My Transactions và room workspace API mode.
- Có nhãn chữ rõ ràng `Người mua` / `Người bán`; không dùng màu làm tín hiệu duy nhất.
- Chỉ dùng accent vừa phải cho role label, icon/avatar, viền hoặc nền nhẹ; không nhuộm toàn bộ giao diện Seller thành đỏ.
- Màu nhận diện role không được làm thay đổi ý nghĩa màu của trạng thái giao dịch, lỗi, tranh chấp hay cảnh báo.
- Role phải lấy từ dữ liệu API/server đã xác thực, không lấy từ URL hoặc input client.

Phần này đã được thống nhất về thiết kế, nhưng chưa được implement trong JSX/CSS.

### 4.5 Ranh giới tài chính

- Giao diện Payment trong giai đoạn tới chỉ sử dụng mock/sandbox.
- Không nhận, giữ, hoàn hoặc payout tiền thật.
- Buyer sẽ có QR/hướng dẫn thanh toán dựa trên Payment Intent/backend/provider config khi tích hợp.
- Seller sẽ có panel “Đang chờ người mua thanh toán” với bố cục/kích thước tương xứng.
- Cả hai phía hiển thị cùng amount/reference context và cập nhật theo trạng thái được backend xác nhận.
- Không dùng tài khoản Buyer refund destination hay Seller payout destination làm QR collection account.

---

## 5. Việc tiếp theo — thứ tự đề xuất

1. **Test state synchronization:** sửa `Test-Room-Claim-State-Sync.ps1` để output không còn nhãn `TERMS_PENDING` gây hiểu nhầm; kiểm tra rõ state thực tế và assertion cho `WAITING_FOR_PAYMENT`; chạy lại.
2. **Role-based UI:** triển khai Buyer green / Seller muted red trong My Transactions list và API room workspace; giữ nguyên ý nghĩa semantic của status badges; kiểm tra responsive.
3. **FE-4A — Room-scoped bank destination:** thiết kế DTO/API/schema và luồng cung cấp tài khoản theo từng room cho cả hai role; đảm bảo claim và lưu destination có tính nguyên tử.
4. **FE-4B — Symmetric payment UI:** Buyer thấy QR/instructions; Seller thấy waiting panel tương xứng; cả hai dùng cùng dữ liệu amount/reference từ backend.
5. **FE-4C — Payment sandbox/mock:** kiểm thử các trạng thái phát hiện, xác minh và thất bại; không kết nối luồng tiền thật.
6. **FE-5:** API-backed chat, room events/timeline, read cursors/realtime, delivery, inspection, completion và dispute theo milestone riêng.

Không bắt đầu FE-4A khi state synchronization còn chưa được xác minh rõ.

---

## 6. Tài liệu cần đồng bộ sau

Các tài liệu canonical cần được review và cập nhật có kiểm soát:

1. `docs/g0/G0_v1.2_Decision_Log.md`
2. `docs/g0/Architecture_Contract_G0_v1.2.md`
3. `docs/g0/README_G0_v1.2.md`
4. `docs/engineering/CURRENT_IMPLEMENTATION_STATUS_2026-12-10.md`
5. `docs/engineering/FE3_IMPLEMENTATION_STATUS_2026-12-10.md`
6. `docs/g0/G1_UIUX_Blueprint_v1.0.md`

Mục tiêu cập nhật:

- Loại bỏ hoặc đánh dấu rõ nội dung stale về Seller profile-wide bank accounts.
- Cập nhật implementation checkpoint từ test evidence thật.
- Nêu rõ FE-3 local modifications chưa commit/push.
- Không ghi state `WAITING_FOR_PAYMENT` là verified cho đến khi test assertion được xác nhận.
- Bổ sung quyết định per-room bank destination và Buyer/Seller role colors.
- Phân biệt rõ implemented, locally tested, partially verified, not implemented và future scope.

File handoff này chỉ là điểm tiếp nối tạm thời; không thay thế các tài liệu canonical nêu trên.

---

## 7. Git handling / an toàn thay đổi

- Không stage hoặc commit source FE-3 cùng với note này.
- Khi tạo commit cho note, chỉ stage đúng file handoff.
- Trước commit phải xem `git diff --cached --check`, `git diff --cached --stat` và nội dung staged diff.
- Source changes tiếp tục nằm trong working tree để review riêng.
- Không reset, clean, checkout đè hoặc discard source changes.
- Chưa có xác nhận commit/push source FE-3.
