# FE-4E Session Handoff --- 2026-12-15

## 1. Session Overview

**Repository:** `troibandeptrai/EscrowPlatform`\
**Branch:** `feat/fe4e-refund-workflow`\
**Latest known remote commit:** `3354022`\
**Commit message:**
`chore(fe4e): checkpoint refund contract and evidence hardening`

### Session objective

Hoàn thiện kiểm thử bảo mật PostgreSQL cho Payment Intent Evidence và
Provider Inbox, xác minh các migration hiện tại, kiểm tra tổng thể dự án
và chuẩn bị triển khai FE-4E.1.

### Current result

-   Hoàn thành bổ sung PostgreSQL security tests tại local.
-   Hoàn thành các bước kiểm tra frontend, backend và ledger.
-   Xác minh migration `0015` và `0016` trên database kiểm thử riêng.
-   Bổ sung tài liệu handoff.
-   Chưa triển khai mã nguồn FE-4E.1.
-   Chưa commit/push các thay đổi local trong phiên này.

------------------------------------------------------------------------

## 2. Local Changes Not Yet Pushed

Theo trạng thái Git được kiểm tra gần nhất, có hai file đang được chỉnh
sửa local:

  ----------------------------------------------------------------------------------------------------
  File                                                             Nội dung
  ---------------------------------------------------------------- -----------------------------------
  `apps/api/scripts/test-ledger-postgres.ts`                       Bổ sung PostgreSQL security
                                                                   regression tests

  `docs/engineering/FE4_MASTER_STATUS_AND_HANDOFF_2026-12-14.md`   Bổ sung tiến độ và thông tin bàn
                                                                   giao
  ----------------------------------------------------------------------------------------------------

Diff gần nhất:

-   2 modified files.
-   334 insertions.
-   24 deletions.
-   `git diff --check`: PASS.
-   Có cảnh báo chuyển đổi LF/CRLF, chưa ghi nhận lỗi whitespace.

**Important:** Hai file trên chưa được commit/push tại thời điểm lập tài
liệu này. Phải giữ nguyên nội dung local, không checkout, reset hoặc ghi
đè.

------------------------------------------------------------------------

## 3. PostgreSQL Security Test Improvements

File:

`apps/api/scripts/test-ledger-postgres.ts`

### 3.1 Payment Intent Event Immutability

Đã bổ sung helper:

`assertPaymentIntentEventImmutability(pool)`

Kiểm tra tính bất biến của chín trường:

-   `id`
-   `payment_intent_id`
-   `room_id`
-   `actor_principal_id`
-   `event_type`
-   `from_status`
-   `to_status`
-   `metadata`
-   `created_at`

Các trường hợp được kiểm tra:

-   UPDATE các trường bất biến phải bị từ chối.
-   DELETE phải bị từ chối.
-   TRUNCATE phải bị từ chối.
-   Fixture được tạo trong transaction và rollback sau khi kiểm thử.

### 3.2 Provider Inbox Identity Protection

Bổ sung kiểm thử hỗn hợp UPDATE:

-   Thay đổi processing status đồng thời sửa provider identity phải bị
    từ chối toàn bộ.
-   Xác minh provider identity không thay đổi.
-   Xác minh processing status vẫn giữ trạng thái ban đầu.

Bổ sung kiểm tra khả năng chặn UPDATE trên cột không nằm trong danh sách
được phép.

### 3.3 Operational Fields

Kiểm tra bảy trường vận hành được phép cập nhật:

1.  `processing_status`
2.  `attempt_count`
3.  `next_attempt_at`
4.  `processing_lease_until`
5.  `processing_claim_token`
6.  `last_error_code`
7.  `processed_at`

### 3.4 Migration and Trigger Verification

Kiểm tra:

-   Migration `0015` đã được áp dụng.
-   Migration `0016` đã được áp dụng.
-   Bốn trigger bảo vệ evidence tồn tại và đang được bật:
    -   `payment_intent_events_immutable_guard`
    -   `payment_intent_events_truncate_guard`
    -   `payment_provider_event_inbox_identity_guard`
    -   `payment_provider_event_inbox_truncate_guard`

------------------------------------------------------------------------

## 4. Test Results

Kết quả kiểm thử gần nhất do người dùng chạy trên môi trường local:

  Test                                Result
  ----------------------------------- --------
  Provider Inbox immutability         PASS
  Payment Intent Event immutability   PASS
  FE-4D PostgreSQL tests              PASS
  Structure verification              PASS
  Frontend typecheck                  PASS
  Frontend lint                       PASS
  Frontend production build           PASS
  API typecheck                       PASS
  API build                           PASS
  Ledger policy tests                 PASS
  `git diff --check`                  PASS

PostgreSQL test output:

``` text
Provider inbox immutability tests: PASS
(7 operational fields, 11 immutable fields, DELETE, TRUNCATE)

Payment Intent event immutability tests: PASS
(9 immutable fields, DELETE, TRUNCATE)

FE-4D PostgreSQL tests: PASS
(balance, idempotency, append-only, adjustment gate, metadata privacy)
```

Structure verification:

``` text
56 TS/TSX source files
7 required routes
48 icon definitions
Local imports resolved
```

Các kết quả trên phản ánh lần chạy kiểm thử gần nhất, không phải xác
nhận rằng mã nguồn mới của FE-4E.1 đã được kiểm thử.

------------------------------------------------------------------------

## 5. Isolated PostgreSQL Test Environment

Đã tạo database kiểm thử độc lập:

  Property         Value
  ---------------- --------------------------------------
  Container        `escrow-platform-fe4e-test-postgres`
  PostgreSQL       18.7
  Database         `escrow_platform_test_fe4e`
  Database user    `escrow_test`
  Host port        `55433`
  Container port   `5432`
  Backend IP       `172.17.0.2`
  Storage          Temporary `tmpfs`

### Database isolation

-   Database kiểm thử sử dụng port `55433`.
-   Database phát triển sử dụng port `55432`.
-   Không được nhầm hai môi trường.
-   Không sửa `.env` để chuyển database.
-   Không dừng, xóa hoặc reset container phát triển.
-   Không chạy migration kiểm thử trên database phát triển.

### Migration status

Các migration `0001` đến `0008` và `0011` đến `0016` đã chạy thành công
trên database kiểm thử.

Migration `0009` được deferred vì yêu cầu xác nhận riêng cho
sensitive-data migration.

Migration `0010` được deferred vì yêu cầu hoàn tất quy trình backfill và
xác minh trước khi finalization.

Không tự động chạy lại hai migration này.

------------------------------------------------------------------------

## 6. FE-4E.1 Implementation Status

**NOT IMPLEMENTED**

FE-4E.1 chưa có mã nguồn triển khai trong phiên này.

### Scope dự kiến

  Component                     Status
  ----------------------------- ---------
  Refund Request domain         Pending
  Two-party consent             Pending
  Refund state machine          Pending
  Refund eligibility policy     Pending
  PostgreSQL migration `0017`   Pending
  Refund API                    Pending
  Refund service                Pending
  Idempotency protection        Pending
  Concurrency protection        Pending
  PostgreSQL regression tests   Pending
  Documentation update          Pending

### Confirmed business rules

1.  Buyer hoặc Seller đều có thể khởi tạo refund request.
2.  Người khởi tạo được tính là đã đồng ý.
3.  Người còn lại phải xác nhận riêng.
4.  Refund chỉ bằng `transaction_amount`.
5.  Không bao gồm intermediary fee.
6.  Buyer là người nhận tiền hoàn.
7.  Tái sử dụng Buyer bank destination đã gắn với room.
8.  Không nhận beneficiary hoặc tài khoản ngân hàng do client tự gửi
    trong refund request.
9.  Không trả plaintext bank account qua API.
10. Không cho phép mở lại refund request đã ở trạng thái terminal.
11. Initiator chỉ được hủy khi request còn `PENDING_CONSENT`.
12. Người còn lại có thể từ chối request.
13. Chỉ có một active refund request cho mỗi Payment Intent.
14. Không tự đặt thời hạn consent 72 giờ.
15. FE-4E.1 không triển khai admin processing hoặc thực hiện chuyển
    tiền.

### Proposed states

-   `PENDING_CONSENT`
-   `READY_FOR_ADMIN`
-   `DECLINED`
-   `CANCELLED`
-   `MANUAL_REVIEW`

State transitions phải được kiểm soát ở backend và database, không dựa
trên trạng thái do frontend gửi lên.

------------------------------------------------------------------------

## 7. Critical Architecture Limitation

Trong quá trình rà soát, phát hiện backend hiện chưa có lifecycle
transition authority đầy đủ cho các trạng thái:

-   Delivery
-   Inspection
-   Overdue
-   Dispute

`room-lifecycle.service.ts` hiện chỉ xử lý setup expiry đối với:

-   `WAITING_FOR_PARTICIPANT`
-   `TERMS_PENDING`
-   `WAITING_FOR_PAYMENT`

Do đó:

**Không được sử dụng frontend room status hoặc client-supplied status
làm căn cứ xác nhận refund eligibility.**

Hướng xử lý an toàn:

-   Tiếp tục xây dựng request và consent domain.
-   Kiểm tra eligibility bằng dữ liệu backend authoritative.
-   Fail closed nếu chưa có đủ lifecycle evidence.
-   Không tự động chuyển request sang `READY_FOR_ADMIN` khi chưa chứng
    minh được điều kiện nghiệp vụ.
-   Ghi rõ giới hạn này trong domain contract và test cases.

Đây là giới hạn kiến trúc cần giải quyết, không được che giấu bằng cách
nới lỏng policy.

------------------------------------------------------------------------

## 8. Security Requirements

Các yêu cầu sau phải được giữ nguyên trong FE-4E:

### Authorization

-   Xác định principal từ authenticated request.
-   Kiểm tra participant membership ở backend.
-   Kiểm tra participant còn active.
-   Xác định Buyer/Seller role từ database.
-   Không tin role hoặc participant ID do client tự khai báo.

### Database integrity

-   Lock room và Payment Intent trong transaction.
-   Kiểm tra ownership và room binding.
-   Chống race condition khi tạo refund request.
-   Dùng unique constraint cho active request.
-   Dùng idempotency key hash ở server.
-   Append-only consent và evidence.
-   Chặn sửa source attributes sau khi tạo request.

### Bank destination security

-   Buyer là beneficiary duy nhất.
-   Tái sử dụng room-scoped bank destination.
-   Không nhận tài khoản ngân hàng từ client để quyết định nơi hoàn
    tiền.
-   Không để admin reveal quyền xem tài khoản ngân hàng trở thành quyền
    sửa beneficiary.
-   Không trả plaintext bank account trong response thông thường.
-   Mọi thao tác reveal trong tương lai phải có authorization hẹp và
    audit.

### Financial integrity

-   Chỉ sử dụng `transaction_amount`.
-   Không dùng `total_amount` làm refund amount.
-   Không nhầm ledger reversal với tiền đã thực sự được hoàn.
-   Không giả định có Payment Provider refund API.
-   Không giả định refund đã hoàn tất chỉ vì database đã ghi nhận một sự
    kiện.

------------------------------------------------------------------------

## 9. Explicitly Out of Scope

FE-4E.1 không được tự ý mở rộng sang:

-   Real-money transfer.
-   Payment Provider refund API.
-   Admin refund processing.
-   Maker-checker workflow.
-   Ledger posting.
-   Automatic retry cho giao dịch chuyển tiền có kết quả không xác định.
-   Manual transfer evidence workflow.

Các nội dung này thuộc phạm vi giai đoạn tiếp theo hoặc cần quyết định
riêng.

Live-money vẫn DISABLED cho đến khi hoàn tất đánh giá provider, pháp lý,
security và operational controls.

------------------------------------------------------------------------

## 10. Next Session Plan

### Step 1 --- Git safety check

-   Kiểm tra branch.
-   Kiểm tra commit mới nhất.
-   Xác minh hai file local chưa bị thay đổi ngoài dự kiến.
-   Không ghi đè local modifications.

### Step 2 --- Source verification

Đọc lại source GitHub trên branch `feat/fe4e-refund-workflow`, đặc biệt:

-   `apps/api/src/database/schema.ts`
-   `apps/api/src/database/migrate.ts`
-   `apps/api/src/rooms/rooms.module.ts`
-   `apps/api/src/rooms/bank-destination.crypto.ts`
-   `apps/api/src/rooms/room-membership.guard.ts`
-   `apps/api/src/rooms/end-user-only.guard.ts`
-   `apps/api/src/payments/payments.module.ts`
-   `apps/api/src/payments/payment-intent.policy.ts`
-   Migrations `0015` và `0016`
-   API package scripts

### Step 3 --- FE-4E.1 implementation

Chuẩn bị một gói PowerShell triển khai đồng bộ:

-   Tạo migration `0017`.
-   Cập nhật Drizzle schema.
-   Tạo RefundsModule.
-   Tạo service, controller và policy.
-   Tích hợp authorization.
-   Bổ sung idempotency và concurrency protection.
-   Bổ sung PostgreSQL regression tests.
-   Cập nhật documentation.

Không ghi đè các file local đang được chỉnh sửa.

### Step 4 --- Validation

Sau khi áp dụng code:

-   API typecheck.
-   API build.
-   Refund policy tests.
-   PostgreSQL integration tests.
-   Migration verification.
-   Authorization tests.
-   Idempotency tests.
-   Concurrency tests.
-   Bank beneficiary integrity tests.
-   `git diff --check`.

Chỉ báo PASS khi có kết quả thực tế.

### Step 5 --- Git checkpoint

-   Review toàn bộ diff.
-   Cập nhật master handoff.
-   Chỉ commit/push sau khi người dùng xác nhận.

------------------------------------------------------------------------

## 11. Final Session Status

  Area                                   Status
  -------------------------------------- -------------------
  FE-4D evidence hardening tests         Completed locally
  PostgreSQL isolated test environment   Ready
  Migration 0015--0016 verification      Passed
  Frontend validation                    Passed
  API validation                         Passed
  Local handoff updates                  Present
  Local Git changes                      Not pushed
  FE-4E.1 implementation                 Not started
  FE-4E.1 tests                          Not started
  Real-money processing                  Disabled

**Next milestone:** FE-4E.1 --- Refund Request and Two-party Consent.

**Working principle:** Security and financial integrity take priority
over implementation speed. Do not weaken authorization, database
constraints, beneficiary integrity or evidence provenance to make tests
pass.
