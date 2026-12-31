# nguoitrunggian / EscrowPlatform — FE-4E Refund Workflow

## Rà soát ngày 20/12/2026

Khi hai bên đồng ý hoàn tiền, người mua nhận lại giá trị giao dịch. nguoitrunggian giữ lại phí trung gian đã thu. Phí chờ xác minh chưa tính vào phí đã thu. Chưa xác lập doanh thu kế toán. Xem [kết quả kiểm thử và các phần còn mở của FE-4](FE4_MASTER_REVIEW_2026-12-20.md).

**Ngày:** 2026-12-14  
**Baseline:** `main` tại merge commit `f6fb824f15f14a9f874915f26e5c939602af56e9` (PR #14 / FE-4D).  
**Branch dự kiến:** `feat/fe4e-refund-workflow`  
**Trạng thái:** Domain Contract và Threat Model — implementation baseline; chưa phải production approval.  
**Chế độ:** mock/sandbox/simulation only. Không tích hợp hoặc thực hiện chuyển tiền thật.

---

## 1. Mục tiêu và phạm vi

FE-4E triển khai quy trình yêu cầu hoàn tiền cho Buyer sau khi Payment Intent của giao dịch đã được backend xác nhận. Buyer hoặc Seller đều có thể khởi tạo yêu cầu; cả hai participant phải đồng ý trước khi yêu cầu được đưa vào hàng đợi Admin.

Admin xử lý hoàn tiền theo một cơ chế disbursement dùng chung với Seller Payout ở FE-4F. FE-4E chỉ bật loại nghiệp vụ `BUYER_REFUND`; FE-4F có thể tái sử dụng cùng cơ chế với loại `SELLER_PAYOUT`. Không xây một Refund Provider API riêng để gọi ngược Payment Provider, vì quy trình đã chọn là Admin xử lý chuyển khoản theo thông tin ngân hàng của Buyer.

FE-4E không làm lại chức năng nhập ngân hàng. Hệ thống phải tái sử dụng bank destination đã được participant nhập khi tạo/tham gia room.

### Ngoài phạm vi

- Refund API của PayOS hoặc bất kỳ Payment Provider cụ thể nào.
- Chuyển tiền thật, payout thật, custody hoặc settlement thật.
- Cho phép Admin quyết định thay Buyer/Seller về tranh chấp hoặc tự bỏ qua consent.
- Hoàn lại phí trung gian.
- Hoàn tiền một phần trong milestone này.
- Sửa/xóa Payment Intent, provider evidence hoặc Journal gốc để tạo cảm giác đã hoàn tiền.
- Xây lại UI/API nhập hoặc cập nhật bank destination hiện có.

## 2. Quyết định nghiệp vụ đã được xác nhận

| Chủ đề | Quyết định |
|---|---|
| Người khởi tạo | Buyer hoặc Seller đều có thể khởi tạo yêu cầu hoàn tiền. |
| Consent | Cả Buyer và Seller phải đồng ý. Thiếu một consent thì không được chuyển đến Admin. |
| Người nhận | Buyer của Payment Intent gốc. |
| Người xử lý | Admin xử lý yêu cầu trong danh sách công việc tài chính. |
| Nguồn thông tin ngân hàng | Bank destination của Buyer đã lưu trong chính room đó. Không yêu cầu nhập lại. |
| Số tiền hoàn | Bằng `PaymentIntent.transaction_amount`; không bao gồm phí trung gian. |
| Hoàn một phần | Không thuộc FE-4E MVP; một yêu cầu hoàn toàn bộ giá trị giao dịch. |
| Mô hình xử lý | Dùng chung disbursement core với Seller Payout; khác `purpose` và beneficiary role. |
| Provider refund | Không gọi API refund của Payment Provider. Admin xử lý theo thông tin thụ hưởng. |
| Tiền thật | Bị khóa; chỉ simulation/mock trong FE-4E và FE-4F cho tới khi có phê duyệt riêng. |

### Ví dụ tính số tiền

Nếu Payment Intent ghi nhận:

- `transaction_amount = 1.000.000 VND`
- `fee_amount = 10.000 VND`
- `total_amount = 1.010.000 VND`

thì số tiền hoàn là **1.000.000 VND**. Không dùng `total_amount` làm số tiền hoàn và không cộng phí trung gian vào số tiền hoàn. `fee_amount` vẫn là dữ liệu riêng; việc ghi nhận/hoàn phí không được tự suy diễn trong FE-4E.

### Cách hiểu về hành động khởi tạo

Hành động `initiate refund` của participant được ghi nhận như sự đồng ý của chính người khởi tạo đối với yêu cầu có đúng số tiền do backend tính. Participant còn lại phải gửi consent riêng. Không được coi việc xem thông báo, mở room, hoặc không phản hồi là consent.

## 3. Đối chiếu source hiện tại — dữ liệu ngân hàng

Các thành phần sau đã tồn tại trên `main`:

- Migration `0006_room_scoped_bank_destinations.sql` tạo `participant_bank_destinations`, liên kết `(room_id, participant_id)`, có unique constraint; account number và account-holder name được lưu trong `encrypted_payload`.
- `bank-destination.crypto.ts` dùng AES-256-GCM; AAD gắn với `roomId` và `participantId`; `BANK_DESTINATION_ENCRYPTION_KEY` là key riêng.
- `RoomsService.create()` lưu bank destination của người tạo phòng trong cùng transaction tạo room.
- `BankDestinationService.createForMine()` lưu bank destination của participant tham gia phòng; `getMine()` truy vấn theo `principalId` hiện tại và chỉ trả account number/account holder name đã mask.
- `BankDestinationService.updateForMine()` giới hạn cập nhật cho creator khi room còn `WAITING_FOR_PARTICIPANT`; không phải API đổi tài khoản tùy ý sau khi giao dịch đi vào luồng thanh toán.
- `RoomMembershipGuard` cho Admin quyền đọc room qua policy GET-only; mutation không được tự động mở cho Admin.
- Các route `/rooms/:roomId/bank-destination` hiện dùng `EndUserOnlyGuard`. Route đọc hiện tại gọi `getMine()` nên không phải endpoint để Admin lấy tài khoản Buyer.

### Kết luận bắt buộc cho FE-4E

1. Không tạo bảng/profile nhập ngân hàng lần thứ hai.
2. Backend phải tìm Buyer theo `room_id` + role `BUYER` + participant active, sau đó lấy đúng `participant_bank_destinations` thuộc cùng room và participant.
3. Không nhận `bankCode`, `bankName`, `accountNumber`, `accountHolderName` hay `beneficiaryParticipantId` có thẩm quyền từ request body của client.
4. Admin cần endpoint/action riêng, yêu cầu `accessLevel = ADMIN`, chỉ trả dữ liệu cần thiết cho một refund/disbursement cụ thể và phải ghi audit event cho mỗi lần xem thông tin ngân hàng đầy đủ.
5. Không bỏ `EndUserOnlyGuard`, không nới `RoomMembershipGuard`, và không tái sử dụng `getMine()` cho Admin.
6. Khi tạo disbursement, lưu immutable beneficiary snapshot cho đúng Buyer. Snapshot chứa bank code/name và phần account data đã mã hóa; không ghi plaintext vào log, audit metadata, event metadata hoặc Ledger.
7. Nếu decrypt/AES-GCM authentication thất bại, thiếu destination, destination không thuộc Buyer/room, hoặc snapshot không khớp thì fail closed và chuyển case sang `MANUAL_REVIEW`; tuyệt đối không yêu cầu client gửi STK thay thế.

Việc snapshot cần dùng AAD/context riêng của disbursement hoặc thiết kế lưu tham chiếu ciphertext gốc có ràng buộc room/participant rõ ràng. Không copy ciphertext sang một record mới rồi decrypt bằng AAD không khớp. Thiết kế helper re-encrypt và test round-trip phải được review trước migration.

## 4. Refund Domain Contract

### 4.1 Aggregate và liên kết nguồn

Một `RefundRequest` đại diện cho yêu cầu hoàn toàn bộ transaction amount của một Payment Intent gốc.

Các liên kết bắt buộc:

- `refund_request.room_id` phải trùng `payment_intent.room_id`.
- `refund_request.payment_intent_id` là Payment Intent nguồn duy nhất.
- `buyer_participant_id` phải là participant có role `BUYER` trong room đó và phải trùng `payment_intent.buyer_participant_id`.
- Participant khởi tạo và participant consent phải là đúng hai member active của cùng room, có role Buyer/Seller đối ứng.
- `refund_amount` được backend lấy từ immutable `payment_intents.transaction_amount`.
- Currency phải là `VND` theo contract hiện tại.
- `disbursement.purpose = BUYER_REFUND` và beneficiary role phải là `BUYER`.

Không tin room ID, Payment Intent ID, Buyer ID, số tiền, role, trạng thái hoặc Admin ID chỉ vì client gửi lên. Mỗi liên kết phải được kiểm tra lại bằng database query có scope đầy đủ.

### 4.2 Điều kiện đủ điều kiện hoàn tiền

Trước khi tạo request và trước khi đưa request vào Admin queue, backend phải xác minh tối thiểu:

1. Payment Intent tồn tại và thuộc room trong URL/request.
2. Payment Intent có `status = CONFIRMED` và `confirmed_at IS NOT NULL`.
3. Payment Intent buyer participant, room và Buyer role khớp hoàn toàn.
4. `transaction_amount` là số nguyên dương trong giới hạn integer an toàn; không lấy `total_amount`.
5. Refund chưa có disbursement đã hoàn thành hoặc một kết quả transfer chưa rõ ràng.
6. Không có Refund Request khác đang hoạt động cho cùng Payment Intent.
7. Bank destination của Buyer thuộc đúng `(room_id, buyer_participant_id)` và giải mã/authentication thành công.
8. Room đang ở trạng thái được phép yêu cầu refund theo lifecycle contract hiện hành. FE-4E.1 phải đối chiếu enum/transition thực tế trong backend và frontend trước khi hardcode allowlist; không suy luận room state từ nhãn UI.
9. Khi FE-4F có Seller Payout, eligibility phải loại trừ room/payment intent đã có payout được chuyển/ghi nhận hoàn tất. Không tạo cơ chế clawback/thu hồi Seller Payout trong FE-4E.

Nếu bất kỳ kiểm tra nào không đủ bằng chứng, backend không tạo lệnh chuyển tiền. Trường hợp có xung đột hoặc kết quả tiền đã chuyển không chắc chắn phải chuyển sang `MANUAL_REVIEW`, không tự retry.

### 4.3 Chính sách số tiền

- `refund_amount = payment_intents.transaction_amount`.
- `fee_amount` không nằm trong refund.
- Client không gửi amount có thẩm quyền; nếu request DTO có amount để hiển thị/xác nhận thì server vẫn phải so sánh và dùng amount tính từ Payment Intent.
- Không cho partial refund, amount âm, zero, float, currency khác hoặc amount lớn hơn eligible amount.
- Không cộng hoặc trừ fee tùy logic UI.

### 4.4 Consent evidence

Mỗi consent phải được ghi thành evidence riêng với tối thiểu:

- refund request ID;
- participant ID và principal ID được server xác định từ authenticated session;
- role được đọc từ database;
- action (`INITIATED_AND_CONSENTED`, `CONSENTED`, `DECLINED`, hoặc action được policy duyệt);
- timestamp server-side;
- request/correlation ID và idempotency identity phù hợp;
- trạng thái trước/sau.

Không nhận actorPrincipalId, participantId, role hoặc consent timestamp từ client. Event history phải append-only ở application path và được database bảo vệ phù hợp. Không ghi nội dung tự do hoặc PII vào event metadata.

### 4.5 Một request hoạt động và chống hoàn trùng

- Chỉ có tối đa một refund request đang hoạt động cho một Payment Intent.
- Backend lock Payment Intent/room trong transaction trước khi kiểm tra eligibility và tạo request để serialize hai request đồng thời.
- Có database unique constraint/partial unique index phù hợp; không chỉ dùng kiểm tra trong memory.
- `idempotency_key` được hash ở server; cùng key + cùng fingerprint trả lại kết quả trước, cùng key + payload fingerprint khác trả conflict.
- Một refund đã hoàn tất sẽ chặn mọi refund request tiếp theo cho Payment Intent đó.
- Nếu request trước bị `DECLINED` hoặc `CANCELLED`, policy có thể cho tạo request mới sau khi trạng thái đóng hoàn toàn; việc này phải được kiểm soát bằng request sequence và unique active constraint. Không được xóa request cũ.
- Kết quả bank transfer không rõ ràng không được coi là failed chắc chắn và không được retry tự động.

## 5. State Machine

### 5.1 Refund Request

| State | Ý nghĩa | Actor/action hợp lệ |
|---|---|---|
| `PENDING_CONSENT` | Đã có yêu cầu và consent của người khởi tạo; chờ participant còn lại | Participant còn lại consent hoặc decline; initiator có thể request cancel theo policy |
| `READY_FOR_ADMIN` | Cả hai participant đã consent; eligibility và beneficiary snapshot đã được kiểm tra | Admin có quyền xử lý; participant không được sửa amount/beneficiary |
| `PROCESSING` | Admin đã nhận xử lý; disbursement được khóa để tránh worker/admin khác xử lý trùng | Admin action cụ thể, có audit |
| `SIMULATED_COMPLETED` | Mock/simulation ghi nhận hoàn tiền giả lập thành công | Chỉ test/sandbox execution path |
| `DECLINED` | Một participant từ chối yêu cầu | Terminal cho request đó; lưu evidence |
| `CANCELLED` | Yêu cầu được hủy trước khi chuyển tiền | Chỉ theo cancellation policy; lưu evidence |
| `MANUAL_REVIEW` | Beneficiary mismatch, decryption failure, duplicate ambiguity hoặc transfer outcome chưa rõ | Admin chỉ xem/đối soát theo action được cấp; không tự động chuyển tiếp |

### 5.2 Chuyển trạng thái chính

```text
Initiator submits request with explicit consent
                     |
                     v
              PENDING_CONSENT
                /       \
           decline     second consent
              |             |
              v             v
          DECLINED    Eligibility re-check
                           |
                    +------+------+
                    |             |
                  blocked       eligible
                    |             |
                    v             v
             MANUAL_REVIEW  READY_FOR_ADMIN
                                  |
                              Admin claim
                                  |
                                  v
                              PROCESSING
                              /        \
                   uncertain result  mock success
                         |               |
                         v               v
                  MANUAL_REVIEW  SIMULATED_COMPLETED
```

`MANUAL_REVIEW` không phải một cách bỏ qua consent và cũng không trao cho Admin quyền sửa nghiệp vụ gốc. Từ trạng thái này chỉ được đi tiếp bằng action chuyên biệt sau khi có bằng chứng xử lý; mọi quyết định phải được audit.

### 5.3 Shared Disbursement

Refund Request và Disbursement là hai khái niệm khác nhau:

- Refund Request ghi nhận yêu cầu, consent và eligibility.
- Disbursement ghi nhận lệnh chuyển tiền ra ngoài theo mục đích và người thụ hưởng.

FE-4E chỉ tạo `purpose = BUYER_REFUND`. FE-4F có thể thêm `purpose = SELLER_PAYOUT` trên cùng disbursement core, nhưng không được dùng chung quyền đọc beneficiary hay bỏ qua role binding.

Disbursement dự kiến có các trạng thái độc lập: `QUEUED`, `PROCESSING`, `SIMULATED_COMPLETED`, `FAILED_CONFIRMED`, `MANUAL_REVIEW`. Những tên cuối cùng phải được chuẩn hóa trong implementation policy trước khi migration.

`SIMULATED_COMPLETED` chỉ có nghĩa là mock test path hoàn thành. Nó không chứng minh tiền đã vào tài khoản ngân hàng. Giao diện Admin không được dùng nhãn hoặc báo cáo khiến người vận hành hiểu simulation là chuyển tiền thật.

## 6. Shared disbursement design — conceptual, chưa phải schema cuối

Các entity khái niệm:

- `refund_requests`: request gốc, Payment Intent, Buyer, initiator, số tiền snapshot, currency, state và idempotency identity.
- `refund_request_events`: append-only event log cho initiation, consent, decline, cancel và state transition.
- `disbursements`: common outbound transfer record; `purpose` phân biệt `BUYER_REFUND` và về sau `SELLER_PAYOUT`; lưu source identity, amount, currency, beneficiary role/participant, encrypted beneficiary snapshot và state.
- `disbursement_events` hoặc `disbursement_attempts`: append-only record cho mỗi lần claim/process/result, gồm Admin actor và simulation outcome; không ghi account number plaintext.

Đây là domain boundary, chưa chốt exact columns/index names. FE-4E.1 phải đối chiếu migration 0013/0014 và Drizzle schema trước khi viết migration mới. Không sửa hoặc đổi nghĩa các Journal đã post.

### Snapshot thụ hưởng

- Snapshot phải được tạo từ bank destination record đã lưu, không từ client.
- Snapshot phải ràng buộc với `disbursement_id`, `room_id`, `buyer_participant_id`, `refund_request_id` và `purpose`.
- Account number và account-holder name phải tiếp tục được mã hóa bằng key phù hợp; bank code/name có thể lưu queryable.
- AAD phải bao gồm context duy nhất của snapshot. Khi re-encrypt từ destination gốc sang snapshot mới phải xác thực decrypt nguồn trước, encrypt lại với AAD đích, và kiểm tra round-trip.
- Sau khi tạo snapshot, không cho UPDATE người thụ hưởng/số tiền của disbursement. Sửa sai phải tạo request/disbursement mới theo policy, lưu lịch sử cũ.
- Admin chỉ được reveal đầy đủ beneficiary data từ endpoint gắn với refund/disbursement cụ thể; mỗi lần reveal được audit. Default queue list chỉ mask STK.

## 7. Admin workflow và API boundary

### Queue item

Danh sách Admin cần phân biệt rõ:

- Loại xử lý: `HOAN_TIEN` / `BUYER_REFUND`.
- Room Code/Room ID hiển thị theo chính sách hiện tại.
- Buyer và Seller role.
- Số tiền hoàn (server snapshot, transaction amount; không có intermediary fee).
- Trạng thái consent của hai bên.
- Ngân hàng, tên chủ tài khoản và STK Buyer theo field-level reveal; default nên mask account number.
- Mốc tạo yêu cầu, mốc chuyển sang hàng đợi, Admin đang xử lý và lịch sử sự kiện.

Không hiển thị thông tin tài khoản Seller trong một refund case và không dùng nhầm destination của người khởi tạo. Beneficiary luôn là Buyer của Payment Intent gốc.

### API boundary dự kiến

Tên route có thể thay đổi khi implementation, nhưng authorization contract phải giữ:

- End-user route để initiate/consent/decline/cancel nằm dưới session guard và room membership guard.
- Actor participant được lấy từ session + room membership trong database.
- Admin queue/detail/reveal/process là admin-only action-specific routes.
- `RoomMembershipGuard` GET-only policy hiện tại không tự cấp quyền thực hiện disbursement.
- Không thêm generic endpoint kiểu `PATCH status`, `POST /complete` nhận object tự do, hoặc endpoint nhận account number từ client.
- Admin state change yêu cầu DTO allowlist, reason code allowlist, idempotency/concurrency guard và audit record.

### Admin audit

Ghi audit cho ít nhất: mở refund detail, reveal beneficiary, claim/process, mock completion, definite failure, chuyển manual review và các lần từ chối action. Audit record gồm Admin principal ID, refund/disbursement ID, room ID, action, timestamp, correlation ID và reason code allowlist. Không ghi account number, plaintext beneficiary, encryption key, raw webhook payload hoặc token.

## 8. Ledger boundary

- Refund không sửa/xóa Payment Intent, Fee Quote, provider inbox event hoặc Journal gốc.
- Nếu sau này có accounting reversal, reversal là journal mới và chỉ thể hiện điều chỉnh kế toán; **reversal không phải bằng chứng tiền đã được chuyển trả cho Buyer**.
- FE-4D hiện có posting service test-only/disabled và Payment Ledger Bridge read-only. Không bật posting để giả vờ ghi nhận refund.
- Chưa có fee recognition mapping được duyệt; không tự ghi fee revenue hoặc fee refund.
- Refund/disbursement business record phải có source identity để nối ledger trong giai đoạn sau, nhưng FE-4E không tự tạo account mapping production.

## 9. Threat Model và yêu cầu bảo mật

| Threat | Rủi ro | Kiểm soát bắt buộc |
|---|---|---|
| IDOR / room mix-up | User xem/tạo refund cho room khác | Query scope đồng thời room ID, Payment Intent ID, participant ID, role và active membership; trả lỗi không tiết lộ tồn tại |
| Forged consent | Một người giả consent của người còn lại | Actor/role derive từ authenticated session; unique consent per participant; server timestamp; append-only evidence |
| Client mass assignment | Client tự đổi amount, beneficiary, status, admin actor | DTO allowlist; amount/beneficiary/status derive server-side; reject unknown fields |
| Duplicate/refund replay | Lặp request/API retry tạo nhiều lần hoàn | Idempotency hash + request fingerprint + DB uniqueness + row locks |
| Race between two requests | Hai request đồng thời cùng được READY | Lock Payment Intent/room; unique active request/disbursement source identity; PostgreSQL concurrency test |
| Wrong beneficiary | Dùng STK Seller hoặc STK của room khác | Buyer role binding; same-room composite FK; source destination ID; encrypted snapshot; assert beneficiary role = BUYER |
| Bank destination substitution | Tài khoản bị đổi trong lúc yêu cầu xử lý | Destination state gate; immutable disbursement snapshot; no client-supplied bank fields; reveal audit; fail closed |
| Admin privilege abuse | Admin thay beneficiary/amount hoặc ép complete | Explicit admin-only command; immutable snapshot; narrow action allowlist; audit; simulation-only gate |
| Admin data overexposure | Lộ STK toàn bộ qua list/log/API chung | Default mask; targeted reveal endpoint; reveal audit; no export/list-all plaintext |
| AES-GCM/AAD misuse | Copy ciphertext nhưng decrypt sai context hoặc bị tráo | Source decrypt verification; snapshot-specific AAD; round-trip tests; decryption failure -> MANUAL_REVIEW |
| Uncertain transfer outcome | Retry khi ngân hàng có thể đã chuyển | Mark MANUAL_REVIEW; no automatic retry; attempt/event history; reconcile before any retry |
| PII/log leakage | Account number/name bị ghi vào logs, event, ledger metadata | Structured log allowlist; encrypted snapshot; redaction tests; ledger metadata contains only opaque IDs |
| SQL injection / unsafe query | Unauthorized SQL execution/data modification | Parameterized Drizzle queries; fixed SQL fragments only; input schemas; least-privilege DB role |
| Server/secret compromise | Exfiltration or tampering of keys/beneficiary | Secret manager/environment key custody; rotation/backup plan; least privilege; no secrets in Git; monitoring and incident response |
| Source-event tampering | Forged payment confirmation enables refund | Require confirmed Payment Intent + backend evidence; close FE-4D/FE-4C source-integrity findings before ledger posting/production |
| CSRF/session abuse | Attacker triggers actions with a victim session | Verify existing cookie/session CSRF protections; SameSite is not assumed sufficient; origin/token policy tests for state-changing routes |

### Evidence-integrity limitation

The append-only database triggers prevent UPDATE, DELETE and TRUNCATE of existing payment evidence rows. They do not authenticate a new INSERT. Refund eligibility must therefore verify the trusted payment-confirmation path and correlate the confirmation event to the provider inbox identity, provider reference, amount and currency. A payload hash or signed timestamp stored in a row is not, by itself, proof that the provider signature was verified. Do not describe migration 0015 as solving forged evidence insertion or a compromised application/database credential.

### Critical financial invariants

1. No refund without `CONFIRMED` Payment Intent and backend confirmation evidence.
2. No refund unless both Buyer and Seller have explicit consent evidence.
3. No refund for any beneficiary other than the Buyer bound to the original Payment Intent.
4. No client-controlled amount or destination.
5. No duplicate active refund or duplicate completed refund for one Payment Intent.
6. No auto-retry after an ambiguous bank-transfer result.
7. No live money capability in FE-4E/FE-4F until separate approval.
8. Bank beneficiary substitution remains a critical threat, not a UI validation issue.

## 10. Verification / acceptance matrix

### Policy and unit tests

- Refund amount is exactly `transaction_amount`, excludes `fee_amount`, never uses `total_amount`.
- Only `VND`, positive safe integer amounts.
- Only Buyer/Seller of the same active room can initiate/consent.
- Initiator event counts as explicit initiator consent; second participant consent is mandatory.
- No transition to `READY_FOR_ADMIN` with missing/duplicate/wrong-role consent.
- No client-supplied amount, actor, beneficiary, status or account fields.
- Terminal `SIMULATED_COMPLETED` blocks future refund request.

### PostgreSQL integration and concurrency

- Two simultaneous initiations for one Payment Intent yield one active request.
- Two consent requests from the same participant cannot create two distinct valid consent events.
- Concurrent final consent and Admin claim cannot cause duplicate disbursement.
- Duplicate idempotency key/same fingerprint is stable; different fingerprint conflicts.
- DB composite FKs prevent cross-room Buyer/Payment Intent/bank destination links.
- Immutable consent/disbursement snapshots reject UPDATE/DELETE.
- Failed transaction rolls back request, events and disbursement snapshot atomically.
- Competing Admin process requests cannot both claim the same disbursement.

### Security and privacy tests

- Seller destination cannot be substituted for Buyer destination.
- Buyer destination from a different room is rejected.
- Tampered ciphertext/AAD mismatch fails closed.
- Admin cannot access beneficiary reveal through end-user bank destination route.
- Non-admin cannot call Admin queue/reveal/process routes.
- Admin reveal is audited; account number is absent from normal logs and general list responses.
- State transition endpoint rejects arbitrary status and unknown fields.
- Uncertain transfer outcome enters `MANUAL_REVIEW` and cannot be retried automatically.
- Payment Intent not `CONFIRMED`, missing `confirmed_at`, mismatched buyer, or invalid source evidence blocks refund.

### Repository checks

- Root `pnpm check`.
- API typecheck/build and frontend typecheck/lint/build.
- Durable refund policy suite.
- Disposable PostgreSQL integration suite.
- CI job must run PostgreSQL tests; local PASS is not GitHub Actions PASS.
- Never run test migrations against a production or non-disposable database.

## 11. Implementation slices

### FE-4E.0 — Domain Contract and Threat Model

This document is the baseline. No schema or runtime code is changed in this slice.

### FE-4E.1 — Refund Request + Consent + Eligibility

- Confirm actual room lifecycle allowlist from source/G0 docs.
- Add refund policy and state transition tests before service implementation.
- Add database model for refund request and append-only events/consents.
- Add initiate, consent, decline and cancellation commands with lock/idempotency.
- Require CONFIRMED Payment Intent and exact Buyer/room binding.

### FE-4E.2 — Shared Disbursement + Beneficiary Snapshot + Admin Queue

- Build common disbursement core with `BUYER_REFUND` only.
- Snapshot existing Buyer destination, encrypted with correct AAD context.
- Add Admin queue/detail/reveal endpoints with narrow authorization and audit.
- Do not change existing participant bank-destination routes/guards.

### FE-4E.3 — Admin Simulation Processing

- Add claim/process/result operations under explicit Admin authorization.
- Record simulation outcome; no external provider call and no real transfer.
- Manual review on uncertain or mismatched results; no blind retry.
- Prepare shared API/domain boundary for later `SELLER_PAYOUT`, but do not implement seller payout in FE-4E.

### FE-4E.4 — Security Verification and Closeout

- Unit, PostgreSQL, concurrency, authorization, tampering and privacy tests.
- CI integration with disposable PostgreSQL.
- Update master handoff, list exact files/migrations/tests and known limitations.
- No merge/push without the project's normal explicit review/approval step.

## 12. Dependencies and inherited findings

FE-4D PR #14 is merged into `main` as merge commit `f6fb824f15f14a9f874915f26e5c939602af56e9`. This does not close the FE-4D security findings previously recorded in Master Status §15.4:

- **P1:** PostgreSQL `?host=` override / effective target verification for disposable database gate.
- **P2:** metadata regexes are shape checks rather than semantic allowlists.
- **P2:** immutability/provenance of Payment Intent event and provider inbox evidence.
- **P2:** missing PostgreSQL regressions for posting rollback, concurrent full reversals with different source identities, and direct SQL invalid reversal.
- **P2:** PostgreSQL/service integration tests not yet evidenced as required GitHub Actions CI.
- **Repository governance:** `main` was observed unprotected at the reviewed baseline, with required status-check enforcement disabled. Enable branch protection and require the relevant CI checks before treating a merge as a verified release gate.

FE-4E must not present these findings as fixed. Refund eligibility may use a confirmed Payment Intent only after validating the authoritative evidence paths; Ledger posting remains disabled. The P1 finding must be fixed before any sensitive test-only posting operation or production money flow is enabled.

## 13. Open policy items to resolve before the corresponding implementation slice

These are not reasons to delay the Domain Contract, but must be explicit before their code/UI is finalized:

1. Consent expiry and how long a `PENDING_CONSENT` request remains actionable.
2. Whether initiator can cancel before second consent and whether consent can be withdrawn before Admin claims the case.
3. Exact room lifecycle states eligible for refund, verified against backend transition rules.
4. Whether refund processing needs maker-checker approval in addition to the existing Admin authorization/audit model. Do not silently create new Admin subroles.
5. Evidence fields required when an Admin records a manual result in a future non-simulation operating model. The current milestone remains simulation-only.

Until each item is approved, use fail-closed behavior rather than inventing a business rule.

---

## Appendix A — Source paths checked on `main`

- `apps/api/src/rooms/bank-destination.service.ts`
- `apps/api/src/rooms/bank-destination.crypto.ts`
- `apps/api/src/rooms/rooms.service.ts`
- `apps/api/src/rooms/rooms.controller.ts`
- `apps/api/src/rooms/room-membership.guard.ts`
- `apps/api/src/rooms/rooms.module.ts`
- `apps/api/src/payments/payment-intent.service.ts`
- `apps/api/src/payments/payment-intent.controller.ts`
- `apps/api/src/database/schema.ts`
- `apps/api/db/migrations/0006_room_scoped_bank_destinations.sql`
- `apps/api/db/migrations/0007_bank_destination_update_audit.sql`
- `apps/api/db/migrations/0008_payment_intents.sql`
- `apps/api/db/migrations/0013_immutable_ledger.sql`
- `apps/api/db/migrations/0014_ledger_security_hardening.sql`
- `docs/engineering/FE4_MASTER_STATUS_AND_HANDOFF_2026-12-14.md`

