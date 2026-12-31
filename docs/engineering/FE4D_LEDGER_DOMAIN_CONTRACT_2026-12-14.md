# nguoitrunggian / EscrowPlatform — FE-4D Ledger Domain Contract

**Ngày:** 2026-12-14
**Milestone:** FE-4D.0 — Ledger Domain Contract
**Phạm vi FE-4D:** Immutable Double-Entry Ledger & Fee Accounting (Fee Collected tách biệt Revenue Recognized)
**Repository baseline:** `troibandeptrai/EscrowPlatform`
**Base branch dự kiến:** `main`
**Branch dự kiến:** `feat/fe4d-ledger-domain-contract`
**Trạng thái:** Revised implementation contract — đã bổ sung ranh giới Fee Collected / Revenue Recognized; cần kiểm tra trên local branch trước khi apply migration
**Nguyên tắc bắt buộc:** Development/test/sandbox only. Không thu, giữ, hoàn, chuyển hoặc quyết toán tiền thật.

---

## 0. Mục đích và trạng thái tài liệu

Tài liệu này là hợp đồng miền (Domain Contract) dùng chung cho năm workstream FE-4D.1 đến FE-4D.5. Mục tiêu là thống nhất ngôn ngữ nghiệp vụ, cấu trúc dữ liệu, bất biến kế toán, ranh giới trách nhiệm và điều kiện an toàn trước khi các workstream triển khai song song.

Đây **chưa phải** xác nhận rằng nguoitrunggian đã có một hệ thống kế toán sản xuất, đã được phép hoạt động như đơn vị giữ tiền, hoặc đã có cơ sở ghi nhận doanh thu/nghĩa vụ tài chính thực tế. Ledger trong milestone này là sổ cái nội bộ phục vụ mô hình hóa và kiểm thử nghiệp vụ trong môi trường development/test/sandbox.

Các quyết định còn mở trong G0 Decision Log vẫn giữ nguyên trạng thái. Tài liệu này không tự phê duyệt thay cho người dùng các nội dung như Fee Policy, quyền giữ tiền, cấu trúc custody, nghĩa vụ hoàn tiền, quyền giải ngân hoặc tư cách pháp lý của đơn vị vận hành.

### 0.1. Quy ước trạng thái

- **MUST:** yêu cầu bắt buộc trong thiết kế/triển khai FE-4D.
- **MUST NOT:** hành vi bị cấm.
- **SHOULD:** khuyến nghị mạnh; nếu không áp dụng phải có lý do và review.
- **OPEN:** nội dung cần quyết định riêng; không được tự suy đoán.
- **TEST-ONLY:** chỉ được dùng trong test fixture hoặc môi trường không production.

### 0.2. Tài liệu nền được đối chiếu

- `docs/g0/Architecture_Contract_G0_v1.2.md`
- `docs/g0/G0_v1.2_Decision_Log.md`
- `docs/engineering/FE4_MASTER_STATUS_AND_HANDOFF_2026-12-14.md`
- `docs/engineering/FE4B_IMPLEMENTATION_SLICE_2026-12-12.md`
- `docs/engineering/FE4C_PROVIDER_WEBHOOK_RECONCILIATION_2026-12-12.md`
- Source `main`: `apps/api/src/database/schema.ts`, `apps/api/db/migrations/0008_payment_intents.sql`, `apps/api/src/payments/payment-intent.service.ts`, `apps/api/src/app.module.ts`.

---

## 1. Phạm vi FE-4D

FE-4D chịu trách nhiệm xây dựng sổ cái kép bất biến và cơ chế ghi nhận phí có thể truy vết. FE-4D cung cấp nền tảng dữ liệu tài chính cho các milestone sau, nhưng không hấp thụ toàn bộ chức năng Refund, Payout, Settlement hoặc Finance Dashboard.

### 1.1. In-scope

1. Chart of Accounts (danh mục tài khoản kế toán nội bộ).
2. Journal Header và Journal Lines.
3. Quy tắc Debit/Credit và cân bằng theo từng Journal.
4. Ledger Posting Engine với transaction atomic và idempotency.
5. Liên kết posting với source event đã được xác minh từ Payment Intent.
6. Liên kết và bảo toàn snapshot Fee Quote/fee policy version.
7. Phân biệt bốn sự kiện: Fee Quoted, Fee Assessed, Fee Collected và Revenue Recognized.
8. Reversal Journal và Adjustment Journal theo nguyên tắc append-only.
9. Truy vết theo Room, Payment Intent, Fee Quote và source event.
10. Unit, PostgreSQL integration, concurrency, migration, security và regression tests.

### 1.2. Out-of-scope

- Tích hợp production PayOS hoặc provider khác; thuộc FE-4C.
- Quyết định công thức phí, threshold, cap, minimum/maximum hoặc rounding; đây là quyết định Fee Policy chưa được duyệt và là phụ thuộc FE-4B.
- Refund request, mutual consent và provider refund; thuộc FE-4E.
- Seller payout, maker-checker payout approval và settlement simulation; thuộc FE-4F.
- Reconciliation dashboard, finance reports và Admin UI; thuộc FE-4G.
- Custody, escrow holding, release, real-money collection hoặc real-money transfer.
- Tạo hoặc sửa trực tiếp dữ liệu Room/Payment Intent để làm cho Ledger cân bằng.

---

## 2. Financial boundary — ranh giới không được vượt qua

### 2.1. Ledger không chứng minh quyền custody

G0 v1.2 xác định prototype chỉ được triển khai mock/sandbox và không ủy quyền nhận, giữ, chuyển, hoàn hoặc giải ngân tiền thật. Khả năng của Payment Provider, hợp đồng, tài khoản nhận tiền, quyền vận hành và cơ sở pháp lý vẫn là các vấn đề cần xác minh riêng.

Vì vậy:

- Ledger MUST được gọi là **internal ledger/subledger for the prototype** trong tài liệu và UI nội bộ.
- Ledger MUST NOT tự suy ra nguoitrunggian là chủ sở hữu tiền, đơn vị giữ tiền, ngân hàng, tổ chức trung gian thanh toán hoặc escrow custodian.
- Không được tạo sẵn bút toán hoặc account mapping ngụ ý rằng nguoitrunggian đang nắm giữ tiền Buyer hay có nghĩa vụ giải ngân cho Seller khi mô hình dòng tiền chưa được phê duyệt.
- Không được biến `PaymentIntent.status = CONFIRMED` của mock provider thành bằng chứng nhận tiền ngoài đời.
- Mọi dữ liệu test phải được đánh dấu/giới hạn ở môi trường test; không trộn với dữ liệu tài chính thực tế.

### 2.2. Posting rule mặc định phải fail closed

Ledger Posting Engine có thể được xây dựng hoàn chỉnh về mặt cơ chế, nhưng posting template cho nghiệp vụ thanh toán/phí phải ở trạng thái disabled cho đến khi có mapping được review và phê duyệt.

Khi thiếu account mapping, thiếu posting rule version, source event không đạt điều kiện hoặc fee policy chưa hợp lệ:

- Không tạo Journal.
- Không dùng tài khoản mặc định hoặc tài khoản suspense để lách lỗi.
- Không ghi nhận phí bằng 0 để cho luồng chạy tiếp.
- Trả về lỗi domain có mã ổn định, ví dụ `LEDGER_POSTING_RULE_UNCONFIGURED`, `LEDGER_SOURCE_NOT_VERIFIED` hoặc `LEDGER_FEE_SNAPSHOT_MISMATCH`.
- Ghi log kỹ thuật đã redact; không ghi PII, số tài khoản ngân hàng, raw webhook payload hoặc secret.

### 2.3. Không tự phê duyệt accounting treatment

Các account class `ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `EXPENSE` là phân loại kế toán tổng quát, không phải quyết định rằng một khoản cụ thể thuộc tài sản, nợ phải trả hay doanh thu của nguoitrunggian.

Chart of Accounts cho production và mapping Debit/Credit theo từng dòng tiền chỉ được chốt sau khi mô hình dòng tiền, vai trò provider, quyền vận hành và accounting treatment được xác nhận. Dữ liệu chart dùng trong test phải là fixture TEST-ONLY.

---

## 3. Nguyên tắc kế toán nền tảng

### 3.1. Double-entry invariant

Mỗi Journal đã post phải có ít nhất hai Journal Lines và thỏa mãn:

`SUM(DEBIT.amount) = SUM(CREDIT.amount) = Journal.total_amount`

Điều kiện này áp dụng trong cùng một Journal và cùng một currency. Không bù trừ giữa các Journal khác nhau; không bù trừ giữa các currency khác nhau.

### 3.2. Currency và amount

- FE-4D phiên bản đầu chỉ hỗ trợ `VND`.
- Amount là số nguyên dương theo đơn vị VND; không dùng floating point, `float`, `double` hoặc phép tính tiền qua số thực.
- PostgreSQL lưu amount bằng `BIGINT` với CHECK `amount > 0`.
- Ledger domain nên dùng JavaScript `bigint` trong nội bộ để tránh mất chính xác. Khi trao đổi JSON/API, serialize amount thành decimal string.
- Tại ranh giới tích hợp với code Payment Intent hiện tại đang dùng JavaScript `number`, phải kiểm tra `Number.isSafeInteger`, giới hạn dương và chuyển đổi tường minh sang `bigint`. Không cast mù hoặc làm tròn.
- Phạm vi FE-4D không tự bổ sung FX, quy đổi tỷ giá, phí đa tiền tệ hoặc decimal sub-unit.

### 3.3. Không duy trì số dư có thể sửa tùy ý

Journal Lines là nguồn dữ liệu gốc. Số dư tài khoản được tính từ tổng Debit/Credit theo account và currency.

- Không cho phép API cập nhật một cột `balance` như nguồn sự thật.
- Nếu cần projection/cache để tăng tốc ở milestone sau, projection phải rebuild được từ Journal Lines và có quy trình đối chiếu.
- Không được sửa Journal Lines để khớp số dư cache.

### 3.4. Một Journal chỉ có một currency

Mỗi Journal có duy nhất một currency. Tất cả account được sử dụng trong Journal phải hỗ trợ currency đó. Không ghi Debit VND đối ứng Credit USD trong cùng Journal.

---

## 4. Domain model và thuật ngữ chuẩn

| Khái niệm | Ý nghĩa | Quy tắc |
|---|---|---|
| Chart of Accounts | Danh mục tài khoản nội bộ | Account code ổn định, không xóa sau khi sử dụng |
| Ledger Account | Một tài khoản thuộc Chart of Accounts | Có account class, normal side và currency |
| Journal | Một chứng từ ghi nhận một sự kiện kế toán | Được tạo hoàn chỉnh và post atomic |
| Journal Line | Một dòng Debit hoặc Credit | Amount dương, thuộc đúng một Account |
| Posting Rule | Quy tắc ánh xạ source event sang các Journal Lines | Có version; không có default fallback |
| Posting Source | Sự kiện nghiệp vụ được phép kích hoạt posting | Phải do backend xác minh, không nhận từ client |
| Fee Quote | Báo giá phí được tạo từ Fee Policy version | Chưa phải phí đã thu hoặc doanh thu |
| Fee Assessed | Phí được xác định theo một Fee Quote hợp lệ | Chưa đồng nghĩa tiền đã về |
| Fee Collected | Phần phí đã được xác nhận nhận/settle theo nguồn có thẩm quyền | Không tự suy ra nguoitrunggian đã sở hữu tiền hoặc khoản đó là doanh thu |
| Revenue Recognized | Khoản doanh thu được ghi nhận theo accounting policy đã phê duyệt và điều kiện ghi nhận đã thỏa mãn | Là sự kiện kế toán riêng; không suy ra chỉ từ Fee Collected |
| Reversal Journal | Journal mới đảo ngược đầy đủ một Journal đã post | Không sửa Journal gốc |
| Adjustment Journal | Journal mới ghi nhận điều chỉnh | Có reason và reference; không sửa Journal gốc |

### 4.1. Chart of Accounts

Account record cần có tối thiểu các thuộc tính logic:

- `id`: UUID nội bộ.
- `code`: account code ổn định, duy nhất trong currency.
- `name`: tên mô tả không chứa thông tin cá nhân.
- `account_class`: `ASSET`, `LIABILITY`, `EQUITY`, `REVENUE` hoặc `EXPENSE`.
- `normal_side`: `DEBIT` hoặc `CREDIT`.
- `currency`: FE-4D v1 chỉ `VND`.
- `status`: `ACTIVE` hoặc `INACTIVE`.
- `is_system`: phân biệt account hệ thống với account được tạo qua quy trình được phép.
- `created_at` và các audit metadata cần thiết.

Ràng buộc:

- Unique `(currency, code)`.
- Account class, normal side và currency phải thuộc allowlist.
- Account đã được dùng trong Journal không được DELETE.
- Không tái sử dụng code cũ cho một ý nghĩa kinh tế khác.
- Account không còn dùng phải chuyển `INACTIVE`; Journal lịch sử vẫn truy vấn được.
- Không cho client hoặc Buyer/Seller tạo account.
- Không seed production account mapping có ý nghĩa custody/revenue/liability trước khi được duyệt.

Danh mục account class ở trên là cấu trúc phân loại, **không phải** danh sách account nghiệp vụ đã được duyệt. Test fixture có thể tạo account mẫu, nhưng mọi account fixture phải bị giới hạn ở test database.

### 4.2. Journal Header

Journal Header cần thể hiện tối thiểu:

- `id`.
- `journal_kind`: `STANDARD`, `REVERSAL`, `ADJUSTMENT`.
- `currency`.
- `total_amount`.
- `posting_source_id` hoặc bộ source reference có ràng buộc idempotency tương đương.
- `posting_rule_version`.
- `source_fingerprint` để xác định nội dung source được xử lý.
- `description` ngắn, có allowlist; không chứa PII.
- `effective_at`: thời điểm nghiệp vụ theo source đã xác minh.
- `posted_at`: thời điểm hệ thống hoàn tất posting.
- `created_at`.
- `reversal_of_journal_id` đối với Reversal Journal.
- `adjustment_of_journal_id` đối với Adjustment Journal.

Một Journal đã ghi nhận phải được tạo ở trạng thái hoàn chỉnh trong một database transaction. Không cần lưu một bản ghi `DRAFT` có thể chỉnh sửa trong database ở FE-4D v1; draft calculation có thể thực hiện trong memory trước khi insert.

Journal Header và Lines phải được insert trong cùng transaction. Không được để một Journal đã commit mà chưa có Lines hoặc có Lines chưa cân bằng.

### 4.3. Journal Lines

Mỗi Journal Line cần có:

- `id`.
- `journal_id`.
- `line_number` duy nhất trong Journal.
- `account_id`.
- `side`: `DEBIT` hoặc `CREDIT`.
- `amount`: BIGINT dương.
- `memo` tùy chọn, giới hạn độ dài và không chứa PII.

Ràng buộc:

- `amount > 0`.
- `side` chỉ nhận `DEBIT` hoặc `CREDIT`.
- Unique `(journal_id, line_number)`.
- Account phải tồn tại, đang active khi posting và tương thích currency.
- Journal có tối thiểu hai Lines.
- Không tạo line amount bằng 0 để cân bằng giả.
- Không lưu bank account number, account-holder name, phone, email, recovery secret, session token, raw webhook payload hoặc provider secret trong memo/metadata.

---

## 5. Journal lifecycle và immutability

### 5.1. Chỉ post một lần

FE-4D v1 sử dụng mô hình append-only: Journal được tính toán/validate trước trong memory, sau đó Header và toàn bộ Lines được insert trong một transaction. Khi commit thành công, Journal được xem là posted.

- Không có endpoint public để tạo Draft Journal.
- Không cho sửa Header/Lines sau khi commit.
- Không cho xóa Journal hoặc Lines đã commit.
- Không cho đổi `posted_at`, `total_amount`, currency, source reference hoặc account mapping của Journal lịch sử.
- Không cho phép client gửi trực tiếp danh sách Debit/Credit.

### 5.2. Bảo vệ ở PostgreSQL

Không được chỉ dựa vào TypeScript service để bảo đảm bất biến. Database phải có nhiều lớp kiểm soát:

1. CHECK constraints cho amount, side, currency, enum và field bắt buộc.
2. Unique constraints/indexes cho source idempotency và line number.
3. Foreign keys với `ON DELETE RESTRICT` cho Journal, Lines và Accounts.
4. Deferred constraint trigger hoặc cơ chế database tương đương để kiểm tra tại thời điểm COMMIT rằng mỗi Journal có ít nhất hai Lines và tổng Debit bằng tổng Credit bằng `total_amount`.
5. Trigger/permission policy từ chối UPDATE/DELETE trên posted Journal và Journal Lines.
6. Runtime database role không có quyền DDL và không được cấp quyền UPDATE/DELETE không cần thiết đối với Ledger tables.
7. Migrations được chạy bằng vai trò migration riêng theo mô hình quyền hiện có của repository; không tự đoán credential/role name.

Deferred validation phải chạy sau khi toàn bộ Header/Lines đã được insert trong transaction, tránh từ chối trạng thái trung gian hợp lệ bên trong transaction.

A committed Journal MUST reject any later INSERT of additional Lines. The database records `txid_current()` on the Journal Header and the line-insert trigger requires the same transaction ID. This closes the append-after-commit gap that UPDATE/DELETE guards alone do not prevent.

### 5.3. Account immutability

Account master data có thể có lifecycle riêng, nhưng account code, account class, normal side và currency không được thay đổi sau khi account đã được sử dụng. Không DELETE account có history. Deactivation không được làm thay đổi khả năng đọc Journal cũ.

---

## 6. Posting Engine, source và idempotency

### 6.1. Trách nhiệm của Posting Engine

Posting Engine chịu trách nhiệm:

1. Nhận source event từ service nội bộ đã xác thực.
2. Tải lại source từ database và kiểm tra trạng thái/quan hệ ownership.
3. Kiểm tra Posting Rule đang được enable và đúng version.
4. Tạo danh sách Journal Lines từ rule; không dùng amount/account do client gửi.
5. Validate amount, currency, account status, source fingerprint và Debit/Credit equality.
6. Insert Journal Header + Lines trong một PostgreSQL transaction.
7. Để database deferred trigger xác minh lại invariant trước COMMIT.
8. Trả Journal ID hiện có nếu request là retry hợp lệ cùng source/idempotency/fingerprint.

### 6.2. Source phải có thẩm quyền

Source event là event backend đã lưu và xác minh. Không sử dụng các dữ liệu sau làm source duy nhất:

- Request body do frontend gửi.
- URL/query string.
- Client-side state.
- Ảnh chụp màn hình hoặc thông báo do participant cung cấp.
- Webhook chưa xác minh chữ ký hoặc event đang ở `MANUAL_REVIEW`.
- Payment status chỉ được đánh dấu bởi người dùng.

FE-4D chỉ được tích hợp với Payment Intent event do Payments/Reconciliation service phát hành sau khi kiểm tra authoritative provider observation theo quy tắc FE-4C. Trong môi trường hiện tại, Mock Provider/test observations chỉ được dùng trong test/development có flag phù hợp.

### 6.3. Idempotency

Idempotency phải được bảo vệ bằng database unique constraint, không chỉ bằng `if` check trong application code.

Định danh posting nên được tạo từ các thành phần nội bộ ổn định, ví dụ:

`source_type + source_event_id + posting_code`

Quy tắc:

- Cùng source, cùng posting code và cùng source fingerprint: trả về Journal đã tồn tại; không insert Journal mới.
- Cùng source key nhưng fingerprint khác: từ chối bằng conflict/domain error và tạo cảnh báo bảo mật/đối soát phù hợp.
- Hai worker đồng thời xử lý cùng source: chỉ một transaction được tạo Journal; worker còn lại đọc Journal đã tồn tại.
- Không dựa vào thời gian, random UUID mới hoặc request retry count để tạo idempotency identity.
- Không dùng raw idempotency key do client gửi làm bằng chứng rằng source đã xác thực.

### 6.4. Transaction boundary

Đọc và xác minh source, kiểm tra posting eligibility, reserve/claim source identity, ghi Header và Lines, và tạo mapping idempotency phải có transaction boundary rõ ràng.

Nếu bất kỳ bước nào thất bại:

- Transaction rollback toàn bộ Journal Header, Lines và posting source mới.
- Không để lại Journal dở dang.
- Không cập nhật Payment Intent sang trạng thái mới như một side effect của posting thất bại.
- Retry chỉ được thực hiện theo idempotency policy và không nhân đôi Journal.

Provider lookup/network call không được thực hiện bên trong database transaction. FE-4C đã xác định provider query phải chạy ngoài DB transaction; Ledger chỉ tiêu thụ kết quả source đã xác thực và đã lưu.

---

## 7. Payment Intent và Fee Accounting contract

### 7.1. Trạng thái Payment Intent

| Payment Intent state / source | Ledger behavior |
|---|---|
| `CREATED` | Không posting |
| `PENDING` | Không posting |
| Webhook `RECEIVED` hoặc `PROCESSING` | Không posting |
| `DETECTED` | Không posting; chưa phải confirmed collection |
| `MANUAL_REVIEW` / mismatch | Không posting |
| `CONFIRMED` sau authoritative verification | Chỉ là candidate source; cần posting rule được enable và source event hợp lệ |
| `FAILED` | Không ghi nhận thu tiền thành công |
| `EXPIRED` | Không ghi nhận thu tiền thành công |
| `CANCELLED` | Không ghi nhận thu tiền thành công |

Để posting từ `CONFIRMED`, service phải kiểm tra lại tối thiểu:

- Payment Intent tồn tại và hiện đang `CONFIRMED`.
- `confirmed_at` có giá trị.
- Có event backend tương ứng chuyển trạng thái sang `CONFIRMED`.
- Event không phải client event; actor/source provenance hợp lệ.
- Provider reference, amount và currency đã được FE-4C xác minh.
- Room, Buyer Participant, Fee Quote và Payment Intent scope khớp nhau.
- Source không đang ở trạng thái manual review hoặc bị quarantine.
- Posting Rule version đang được enable.

Chỉ `CONFIRMED` không tự động có nghĩa là có thể ghi nhận một khoản tiền thuộc quyền sở hữu/custody của nguoitrunggian. Điều kiện hạch toán cụ thể vẫn phụ thuộc mô hình dòng tiền được duyệt.

### 7.2. Fee lifecycle — phân biệt ba khái niệm

**Fee Quoted**

- Fee Quote là báo giá được tạo từ Fee Policy version.
- Lưu `transaction_amount`, `fee_amount`, `total_amount`, `currency`, `terms_fingerprint`, `policy_version`, thời điểm tạo và hết hạn.
- Fee Quote không chứng minh Buyer đã thanh toán hoặc nguoitrunggian đã nhận phí.

**Fee Assessed**

- Chỉ được xác định theo Fee Quote hợp lệ đã gắn với Payment Intent.
- Không tính lại bằng policy hiện tại cho một Payment Intent lịch sử.
- Không được thay đổi amount/version của Fee Quote đã được Payment Intent tham chiếu.
- Fee Assessed không đồng nghĩa Fee Collected hoặc Revenue Recognized.

**Fee Collected**

- Là sự kiện xác nhận khoản phí đã thực sự được nhận/settle theo nguồn có thẩm quyền và theo đúng mô hình dòng tiền được phê duyệt.
- Không được suy ra Fee Collected chỉ từ Fee Quote, Fee Assessed hoặc trạng thái `PaymentIntent = CONFIRMED` nếu nguồn xác nhận không đủ để xác định phần phí đã thu.
- Fee Collected không tự chứng minh nguoitrunggian là chủ sở hữu tiền, đơn vị custody, hoặc khoản phí đã đủ điều kiện ghi nhận thành doanh thu.

**Revenue Recognized**

- Là một sự kiện kế toán riêng, chỉ phát sinh khi có accounting policy được phê duyệt và các điều kiện ghi nhận doanh thu của chính sách đó đã được thỏa mãn.
- Không tự suy ra Revenue Recognized từ Fee Collected; việc thu tiền và thời điểm ghi nhận doanh thu có thể khác nhau theo accounting treatment.
- Chính sách ghi nhận doanh thu, nghĩa vụ dịch vụ liên quan, thời điểm ghi nhận và tài khoản đối ứng hiện chưa được phê duyệt. FE-4D không tự xác lập các điều kiện đó.

**Posting boundary**

- FE-4D phải giữ hai trạng thái `fee_collected` và `revenue_recognized` độc lập.
- Không có Fee Collection Posting Rule hoặc Revenue Recognition Posting Rule được bật theo mặc định.
- Khi chưa có treatment được duyệt, cả hai posting rule phải disabled và Ledger không được post bút toán phí/doanh thu.

### 7.3. Kiểm tra snapshot Fee Quote

Khi Payment Intent được dùng làm source, service phải so khớp các trường snapshot:

- `fee_quote_id`.
- `room_id`.
- `buyer_participant_id`.
- `terms_fingerprint`.
- `transaction_amount`.
- `fee_amount`.
- `total_amount`.
- `currency`.
- `policy_version`.

Phải thỏa mãn:

`total_amount = transaction_amount + fee_amount`

Nếu bất kỳ trường nào không khớp, không post và trả `LEDGER_FEE_SNAPSHOT_MISMATCH` hoặc lỗi domain tương ứng. Không tự sửa snapshot để cho khớp.


**Preflight quan trọng từ source hiện tại:** migration `0008_payment_intents.sql` tạo `fee_quotes` với CHECK/FK/unique constraints, nhưng phần migration đã đối chiếu chưa thể hiện trigger/permission ngăn UPDATE hoặc DELETE Fee Quote. Vì vậy, không được coi tên gọi “immutable snapshot” là bằng chứng database đã bảo vệ bất biến. Trước khi FE-4D.3 dựa vào Fee Quote lịch sử, phải kiểm tra toàn bộ migration hiện hành; nếu chưa có guard, bổ sung database protection và tests. Fee Quote đã được Payment Intent tham chiếu không được sửa hoặc xóa; khi cần quote mới, tạo bản ghi mới. Payment Intent snapshot fields (`fee_quote_id`, amount fields, currency, terms fingerprint và buyer/room scope) cũng phải được bảo vệ khỏi thay đổi sau khi tạo; status/provider observations được cập nhật theo state machine riêng.

### 7.4. Fee Policy chưa được phê duyệt

G0 Decision Log vẫn để mở công thức phí, threshold, cap, minimum/maximum, rounding và thời điểm quote cố định. Vì vậy:

- FE-4D không tự tạo Fee Policy.
- FE-4D không hardcode công thức hoặc rounding.
- Không mặc định `fee_amount = 0` để coi như không có phí.
- Có thể thiết kế adapter/interface nhận Fee Quote hiện có và test đối chiếu snapshot.
- Bất kỳ posting nào cần accounting treatment của phí phải fail closed cho tới khi treatment và rule version được phê duyệt.

---

## 8. Reversal và Adjustment

### 8.1. Reversal Journal

Reversal là một Journal mới, có các Debit/Credit Lines đảo ngược đầy đủ các Lines của Journal gốc.

- Original Journal và Lines vẫn được giữ nguyên.
- Reversal Journal có `journal_kind = REVERSAL` và `reversal_of_journal_id` tham chiếu Journal gốc.
- Tổng amount và currency của Reversal phải tương ứng đầy đủ với Journal gốc.
- Mỗi Journal gốc chỉ được có tối đa một full reversal trong FE-4D v1 (unique constraint trên `reversal_of_journal_id`).
- Không reversal một reversal để tạo chuỗi khó hiểu; sai sót sau reversal được xử lý bằng Adjustment Journal mới có reason và liên kết rõ ràng.
- Reversal phải có source event/idempotency key riêng và không được tạo từ request client không xác thực.
- Reversal không đồng nghĩa refund hoặc tiền đã quay về Buyer.

### 8.2. Adjustment Journal

Adjustment Journal ghi nhận phần điều chỉnh bằng một Journal mới.

- Có `journal_kind = ADJUSTMENT`.
- Có `adjustment_of_journal_id` trỏ tới Journal hoặc giao dịch cần điều chỉnh.
- Bắt buộc có reason code và source event/audit reference.
- Các Lines mới phải cân bằng độc lập như mọi Journal khác.
- Không thay đổi hoặc xóa bất kỳ Line nào của Journal gốc.
- Adjustment không được dùng để bypass Refund consent, dispute hold, payout eligibility hoặc Payment Intent state machine.

### 8.3. Quyền gọi Reversal/Adjustment

FE-4D v1 không tạo public endpoint cho Buyer/Seller/Admin tự gửi Debit/Credit Lines hoặc tùy ý sửa sổ cái.

- Reversal tự động chỉ chạy từ source event và policy nội bộ được phép.
- Manual adjustment workflow, quyền phê duyệt và maker-checker cho điều chỉnh sổ cái là **OPEN**, cần quyết định riêng trước khi triển khai UI/API.
- Dispute Observer luôn read-only.
- Không tạo role mới như `FINANCE_OPERATOR` hoặc `FINANCE_APPROVER`; G0 quy định một Admin role duy nhất. Nếu cần maker-checker, đó là kiểm soát theo hành động giữa hai tài khoản ADMIN khác nhau, không phải role split.

---

## 9. Database design contract — logical target

Đây là logical contract; tên bảng/cột cuối cùng phải thống nhất với Drizzle conventions và migration hiện hành trước khi viết SQL.

### 9.1. Bảng chính

| Table | Purpose | Ghi chú |
|---|---|---|
| `ledger_accounts` | Chart of Accounts | Account master; không xóa account đã dùng |
| `ledger_journals` | Journal Header | Append-only; chứa source identity, `source_fingerprint`, `posting_fingerprint`, posting rule version và totals |
| `ledger_entry_lines` | Debit/Credit Lines | Append-only; mỗi line gắn account và journal |

FE-4D v1 lưu source identity trực tiếp trong `ledger_journals` và bảo vệ bằng unique `(source_type, source_id, posting_code)`. `posting_fingerprint` bảo vệ tính đồng nhất của kết quả posting khi retry. Chưa tạo posting-rule editor hoặc bảng rule version có thể cấu hình; rule version hiện chỉ là mã phiên bản nội bộ được gọi tường minh.

### 9.2. Foreign keys và delete behavior

- Journal Line → Journal: `ON DELETE RESTRICT`.
- Journal Line → Ledger Account: `ON DELETE RESTRICT`.
- Reversal/Adjustment reference → original Journal: `ON DELETE RESTRICT`.
- Payment Intent/Fee Quote/source event references phải dùng `ON DELETE RESTRICT` khi bảng nguồn được tham chiếu trực tiếp.
- Không cascade delete từ Room hoặc Payment Intent xuống Ledger.
- Room đóng hoặc Room Code được trả pool không được xóa lịch sử Ledger.

### 9.3. Indexes và uniqueness

Tối thiểu cần index/unique constraints cho:

- `(currency, account_code)`.
- `(journal_id, line_number)`.
- `(source_type, source_id, posting_code)` unique để bảo vệ idempotency.
- `source_fingerprint` và `posting_fingerprint` để phát hiện source/output conflict.
- `payment_intent_id`/source reference để truy vết.
- `(account_id, posted_at)` hoặc đường truy vấn balance/history phù hợp.
- `reversal_of_journal_id` (unique khi không null).
- Room/payment/fee-quote references nếu cần phục vụ truy vấn và audit.

Không tạo index tràn lan trước khi xác định query patterns. Mọi index phải có lý do từ truy vấn/report hoặc constraint.

### 9.4. Migrations

- Migration tiếp theo phải được xác định bằng migration inventory mới nhất tại thời điểm triển khai; không hardcode số `0013` nếu branch đã có migration mới hơn.
- Ledger migration là additive; không DROP/overwrite bảng Payment Intent, Fee Quote hoặc webhook inbox.
- Không chạy migration vào production trong FE-4D.
- Migration test chạy trên disposable PostgreSQL database đúng version baseline.
- Migration không được xóa hoặc rewrite lịch sử Ledger.
- Trigger/function/permission phải có test riêng; không xem migration apply thành công là đủ.

---

## 10. Security, privacy và operational rules

### 10.1. Dữ liệu được phép lưu

Ledger chỉ lưu dữ liệu vận hành/kế toán tối thiểu: UUID, Room ID, Payment Intent ID, Fee Quote ID, source event ID, account code, amount, currency, side, rule version, timestamps, status/reason code và reference cần thiết.

### 10.2. Dữ liệu bị cấm

Không lưu trong Journal/Line/metadata/memo:

- Số điện thoại, email hoặc tên cá nhân nếu không có nhu cầu đã duyệt.
- Số tài khoản ngân hàng, tên chủ tài khoản hoặc dữ liệu từ encrypted bank destination payload.
- Recovery code, session token/cookie, password, MFA secret/OTP.
- API key, provider merchant secret hoặc webhook signature.
- Raw webhook body hoặc raw provider payload.
- Nội dung terms/chat hoặc dữ liệu cá nhân không liên quan kế toán.

### 10.3. Mã hóa

Theo ranh giới bảo vệ dữ liệu đã thống nhất trong dự án:

- Bank destination và PII tiếp tục được bảo vệ bằng encryption hiện hành.
- Ledger amounts, account code, status, timestamps, Room ID, Payment Intent ID và operational metadata không tự động mã hóa ở application layer; phải tiếp tục queryable.
- Không mở rộng phạm vi encryption sang dữ liệu nghiệp vụ chung nếu chưa có phê duyệt riêng.
- Không ghi plaintext PII vào logs/traces.

### 10.4. Authorization

- Posting Engine là internal service, không phải public CRUD API.
- Buyer/Seller không được gửi Journal, sửa Account hoặc tự post/reverse.
- Client không được chọn account, Debit/Credit side, amount, posting rule version hoặc source event identity.
- Mọi read access qua Admin sau này phải được bảo vệ theo Admin session và audit policy G0.
- Admin read access không đồng nghĩa quyền điều chỉnh sổ cái.

### 10.5. SQL và database safety

- Dùng parameterized queries/Drizzle query builder; không ghép untrusted input vào raw SQL.
- Raw SQL cho trigger/function phải là static migration content; không interpolated input.
- Validate mọi ID và status từ source.
- Database constraints là lớp bảo vệ độc lập với DTO validation.
- Không log amount details/PII vượt quá nhu cầu vận hành; log error code và correlation ID.

---

## 11. Shared interfaces giữa 5 workstreams

Năm workstream được triển khai song song nhưng phải dùng chung contract này. Không workstream nào được tự đổi field semantics hoặc dựng một Posting Engine riêng.

### 11.1. Logical command

`PostLedgerCommand` cần có ý nghĩa tương đương:

- `sourceType`.
- `sourceRecordId`.
- `sourceEventId`.
- `postingCode`.
- `postingRuleVersion`.
- `sourceFingerprint`.
- `currency`.
- `effectiveAt`.

Command này chỉ được gọi từ internal service sau khi đã xác minh source. Không expose trực tiếp dưới public API.

### 11.2. Logical result

`PostLedgerResult` cần có ý nghĩa tương đương:

- `journalId`.
- `postingStatus` (`CREATED` hoặc `ALREADY_POSTED`).
- `sourceEventId`.
- `postingRuleVersion`.
- `currency`.
- `totalAmount` serialized thành decimal string khi qua JSON boundary.

### 11.3. Stable domain errors

Ít nhất phải chuẩn hóa các error code:

- `LEDGER_SOURCE_NOT_VERIFIED`.
- `LEDGER_SOURCE_STATE_NOT_ELIGIBLE`.
- `LEDGER_POSTING_RULE_UNCONFIGURED`.
- `LEDGER_POSTING_RULE_VERSION_INVALID`.
- `LEDGER_ACCOUNT_INACTIVE`.
- `LEDGER_ACCOUNT_CURRENCY_MISMATCH`.
- `LEDGER_AMOUNT_INVALID`.
- `LEDGER_UNBALANCED_JOURNAL`.
- `LEDGER_SOURCE_IDEMPOTENCY_CONFLICT`.
- `LEDGER_FEE_SNAPSHOT_MISMATCH`.
- `LEDGER_JOURNAL_IMMUTABLE`.
- `LEDGER_REVERSAL_NOT_ALLOWED`.

Error message gửi client phải không làm lộ PII, provider secret hoặc dữ liệu nội bộ nhạy cảm.

---

## 12. 5 workstreams và quy tắc triển khai đồng thời

### FE-4D.1 — Database Schema & Migration

Deliverables:

- Drizzle declarations cho Ledger tables.
- Additive SQL migration.
- CHECK, FK, unique indexes và query indexes.
- Deferred balance validation trigger.
- Append-only UPDATE/DELETE protection.
- Schema/migration integration tests.

Acceptance:

- Migration apply được trên disposable PostgreSQL database.
- Journal không cân bằng bị database từ chối tại COMMIT.
- Journal thiếu Lines bị từ chối.
- Update/delete Journal/Lines đã post bị từ chối.
- Không cascade delete dữ liệu Ledger.

### FE-4D.2 — Ledger Core & Posting Engine

Deliverables:

- Ledger domain types/policies.
- Internal Chart of Accounts lookup/validation (không có public account CRUD).
- Journal creation and validation.
- Atomic posting transaction.
- Database-backed idempotency/concurrency.
- Read-only Payment Ledger bridge; chưa tự kích hoạt posting template thanh toán.
- Query/read contract cho Journal/Lines được giữ nội bộ ở milestone này.

Acceptance:

- Không thể post Journal mất cân bằng.
- Duplicate retry trả cùng Journal ID.
- Concurrent posting chỉ tạo một Journal.
- Transaction rollback không để lại Journal dở dang.
- Client không thể lựa chọn account/amount/side.

### FE-4D.3 — Payment & Fee Posting Integration

Deliverables:

- Adapter đọc Payment Intent và source event.
- Kiểm tra `CONFIRMED`/`confirmed_at`/provider provenance.
- Fee Quote snapshot validation.
- Mapping version và feature gate.
- Test các trạng thái PENDING/DETECTED/CONFIRMED/FAILED/EXPIRED/CANCELLED.

Acceptance:

- PENDING/DETECTED/FAILED/EXPIRED/CANCELLED không sinh Journal.
- Manual review không sinh Journal.
- Chỉ source event đủ điều kiện mới có thể gọi posting.
- Fee Quote mismatch bị từ chối.
- Không có posting template đã duyệt thì fail closed.
- Test fixtures không thể bật trong production.

### FE-4D.4 — Reversal & Adjustment

Deliverables:

- Full Reversal Journal được tạo từ source nội bộ đã xác thực.
- Adjustment reference/schema và chính sách fail-closed.
- Source/reason linkage.
- Unique full-reversal constraint và DB verification rằng lines đảo ngược chính xác journal gốc.
- Không cung cấp manual adjustment execution cho tới khi chính sách phê duyệt được quyết định.

Acceptance:

- Original Journal không thay đổi.
- Reversal tạo Journal mới có Lines đảo chiều đầy đủ.
- Một Journal gốc không bị full-reverse hai lần.
- Adjustment tạo Journal mới, cân bằng riêng và có reason.
- Không biến reversal thành refund/payout.
- Chưa có public/manual adjustment endpoint nếu quyền phê duyệt chưa được chốt.

### FE-4D.5 — Testing, Security & Regression

Deliverables:

- Durable tests được giữ trong repository.
- PostgreSQL integration/concurrency tests.
- Migration/trigger/permission tests.
- API/service authorization tests.
- Regression với FE-4B/FE-4C.
- Test command và kết quả được ghi trong handoff.

Acceptance:

- Không chỉ dùng test harness tạm thời rồi xóa.
- Unit policy test và PostgreSQL integration/concurrency test được giữ trong repository.
- PostgreSQL test yêu cầu URL loopback, database name có `_test_` và xác nhận tên DB rõ ràng.
- Không có PII/secret trong journal/logs.
- Regression FE-4B/FE-4C không bị phá.
- `pnpm typecheck`, `pnpm lint`, `pnpm build`/`pnpm check` theo scripts thực tế của repo đều PASS.

### 12.1. Phối hợp song song

- D.1 và D.2 có thể phát triển song song sau khi logical schema/interface được chốt; D.2 dùng repository contract hoặc test double trong khi migration hoàn thiện.
- D.3 phát triển adapter và tests song song với D.2, nhưng không tự tạo bút toán account mapping chưa được phê duyệt.
- D.4 phát triển trên Journal contract đã ổn định; không chờ hoàn tất mọi Payment mapping.
- D.5 viết tests từ đầu và bổ sung regression cho từng merge; không để security/testing thành công việc cuối cùng.
- Chỉ một workstream sở hữu thay đổi `schema.ts`/migration sequence tại một thời điểm; các thay đổi DB phải được integrate/review tập trung để tránh migration number và schema conflict.
- Mọi workstream phải dùng cùng naming, error codes, amount semantics, source identity và idempotency rules.

---

## 13. Testing matrix bắt buộc

| Nhóm | Trường hợp | Kỳ vọng |
|---|---|---|
| Balance | Debit = Credit | Commit thành công |
| Balance | Debit > Credit | DB từ chối |
| Balance | Credit > Debit | DB từ chối |
| Balance | Chỉ có một line | DB từ chối |
| Amount | Zero/negative/overflow | Từ chối |
| Currency | Account/Journals không cùng VND | Từ chối |
| Idempotency | Cùng source + cùng fingerprint | Trả cùng Journal |
| Idempotency | Cùng source + khác fingerprint | Conflict |
| Concurrency | Hai worker posting cùng source | Chỉ một Journal |
| Atomicity | Lỗi giữa Header/Lines | Rollback toàn bộ |
| Immutability | UPDATE posted journal | Từ chối |
| Immutability | DELETE posted journal | Từ chối |
| Immutability | UPDATE/DELETE posted line | Từ chối |
| Referential integrity | Xóa account đã được dùng | Từ chối |
| Source | PENDING/DETECTED | Không posting |
| Source | MANUAL_REVIEW/mismatch | Không posting |
| Source | Confirmed event chưa có authoritative provenance | Không posting |
| Fee | Fee Quote snapshot hợp lệ | Có thể tiếp tục kiểm tra posting rule |
| Fee | Amount/version/terms mismatch | Từ chối |
| Fee | Fee rule chưa được enable | Fail closed, không Journal |
| Reversal | Full reversal hợp lệ | Journal mới đảo chiều |
| Reversal | Reversal lần hai cùng original | Từ chối/idempotent theo source policy |
| Adjustment | Adjustment hợp lệ | Journal mới, original unchanged |
| Privacy | Bank account/phone/email trong metadata | Bị validation/test phát hiện |
| Regression | FE-4B/FE-4C tests | Không regress |

Test suite phải chạy trên PostgreSQL thật/disposable test database, không thay thế trigger/concurrency test bằng SQLite hoặc mock repository.

---

## 14. Gate, exit criteria và rollout

### Gate 0 — Domain Contract

- Review và chốt semantics của Journal/Lines, Account, amount, currency, source, idempotency, reversal và database immutability.
- Chốt cách biểu diễn test-only chart và posting rules disabled.
- Xác nhận rõ những phần OPEN không được tự phê duyệt.

### Gate 1 — Schema & Core

- Migration/schema đồng nhất.
- Database deferred invariant và append-only guard có tests.
- Posting Engine có idempotency/concurrency và transaction rollback.

### Gate 2 — Payment/Fee Integration

- Chỉ tiêu thụ event đã xác minh từ FE-4C.
- Fee snapshot validation PASS.
- Chưa có accounting mapping được duyệt thì không có production posting.

### Gate 3 — Reversal/Adjustment

- Reversal/Adjustment immutable, auditable và idempotent.
- Không có endpoint cho phép tùy ý thay đổi Journal.

### Gate 4 — Security/Regression/Closeout

- Test được giữ trong repo/CI và chạy được lặp lại.
- Migration, concurrency, permission, regression đều PASS.
- Handoff ghi rõ lệnh test, kết quả, limitation và open decisions.

### FE-4D chỉ được đánh dấu hoàn tất khi

1. Tất cả acceptance criteria FE-4D.1 đến FE-4D.5 PASS.
2. Database bảo vệ balance và immutability độc lập với service code.
3. Posting idempotency/concurrency được chứng minh bằng PostgreSQL integration tests.
4. Không có PII hoặc bank destination trong Ledger data.
5. Không có live-money feature được enable.
6. Những phần chưa có Fee Policy/provider/legal approval vẫn được giữ fail closed, không bị ghi là đã hoàn thành.
7. FE-4D handoff và Master Status được cập nhật sau khi tests được xác nhận.

---

## 15. Open decisions — không tự ý đóng

| ID | Quyết định còn mở | Ảnh hưởng FE-4D |
|---|---|---|
| O-01 | Công thức Fee Policy, threshold, cap, min/max và rounding | Không được tự tính fee hoặc tạo policy |
| O-02 | Thời điểm Fee Quote được cố định/immutable | Phải bảo toàn snapshot; cần xác nhận point-in-time |
| O-03 | Provider collection source và khả năng authoritative verification | Chỉ test/mock; production source chưa được bật |
| O-04 | nguoitrunggian có quyền nhận/giữ tiền hay chỉ ghi nhận external transfer | Không seed custody/asset/liability mapping production |
| O-05 | Accounting treatment của transaction principal, intermediary fee, provider fee và nghĩa vụ Seller | Không bật posting rule thực tế |
| O-06 | Refund initiator và quy trình mutual consent | FE-4D không xử lý refund; FE-4E phụ trách |
| O-07 | Manual ledger adjustment approval/actor policy | Không tạo manual adjustment UI/API |
| O-08 | Data retention cho financial evidence và audit records | Không tự xóa lịch sử Ledger |
| O-09 | Production legal/operator authority và provider contract | Live-money remains disabled |
| O-10 | Accounting policy, recognition criteria và thời điểm Revenue Recognized | Không được suy ra Revenue Recognized từ Fee Collected; revenue posting remains disabled |

---

## 16. Source-of-truth reconciliation với repository hiện tại

Tại thời điểm lập contract, `main` có các nền tảng liên quan:

- `fee_quotes`, `payment_intents`, `payment_intent_events`.
- `payment_provider_event_inbox` và FE-4C reconciliation foundation.
- `PaymentIntentService` và PaymentsModule.
- G0 v1.2 xác định mock/sandbox only và các giới hạn tài chính.

Chưa có trong source `main` tại thời điểm đối chiếu:

- `ledger_accounts`.
- `ledger_journals`.
- `ledger_entry_lines`.
- Ledger Posting Engine/Module.
- Reversal/Adjustment service.
- Ledger-specific durable PostgreSQL tests.

Do đó FE-4D bắt đầu từ domain/schema/service mới; không giả định có thể tái sử dụng một Ledger implementation cũ. Trước mỗi lần triển khai tiếp theo phải fetch `origin/main`, kiểm tra migration inventory và các thay đổi mới được merge để tránh ghi đè source mới hơn.

---

## 17. Kế hoạch bước tiếp theo

Sau khi Domain Contract được review/chốt:

1. FE-4D.1 chuẩn bị migration additive và Drizzle schema.
2. FE-4D.2 xây Ledger Core/Posting Engine dựa trên cùng interface.
3. FE-4D.3 xây Payment/Fee source adapter; posting rules vẫn disabled cho tới khi accounting treatment được duyệt.
4. FE-4D.4 xây Reversal/Adjustment trên Journal immutability contract.
5. FE-4D.5 tích hợp tests, security và regression liên tục.

Không merge hoặc triển khai vào production chỉ dựa trên việc tài liệu contract đã được tạo. Không bật live-money operations.

---

**End of FE-4D.0 Domain Contract**


## 18. FE-4D initial implementation slice — 2026-12-14

The first implementation slice on `feat/fe4d-ledger-domain-contract` consists of:

- `0013_immutable_ledger.sql`: additive Ledger schema, account/journal/line constraints, deferred balance verification at COMMIT, append-only guards, exact full-reversal line validation, Fee Quote immutability and Payment Intent commercial snapshot immutability.
- `ledger.policy.ts`: VND/BIGINT validation, double-entry policy, deterministic posting fingerprint, explicit Fee Collected vs Revenue Recognized milestones, and manual-adjustment fail-closed policy.
- `ledger-posting.service.ts`: internal atomic posting service with database unique source identity, output fingerprint comparison and inactive-account protection for ordinary posting.
- `payment-ledger.bridge.ts`: read-only validation of Payment Intent `CONFIRMED`, backend `PAYMENT_CONFIRMED` event, corresponding provider inbox event `PROCESSED`, provider reference/amount/currency and Fee Quote snapshot. It deliberately does not post because accounting mapping is not approved.
- `ledger-reversal.service.ts`: exact full-reversal generation. No public endpoint is exposed.
- `ledger.module.ts`: internal module and exported read-only Payment Ledger bridge only.
- `test-ledger-policy.ts` and `test-ledger-postgres.ts`: durable unit and disposable PostgreSQL tests.

The implementation script must be applied only on the existing local feature branch. It does not stage, commit, push or run database migrations. The migration runner deliberately skips `0013_immutable_ledger.sql` unless explicit test-only confirmation is supplied, the exact expected database name matches, the database name includes `_test_`, and the connection host is loopback. `0013_immutable_ledger.sql` must still be reviewed and applied only to a dedicated disposable development/test database. Adjustment execution, fee collection posting and revenue recognition posting remain disabled pending their explicit policies.

The account identity guard freezes code, name, account class, normal side, currency and system designation after first use; only status may then change. Database line-insert triggers acquire shared row locks on journal and account records so account deactivation cannot race a posting line. The PostgreSQL integration test also verifies that account identity cannot be renamed after use.

## Service-level clarification - fee collection versus revenue recognition

- Confirmation of the full Payment Intent amount does not by itself prove that the intermediary-fee component was separately identified and collected.
- `Fee Collected` requires an authoritative source mapped specifically to the fee component; the payment total must not be relabelled as fee collection.
- `Revenue Recognized` additionally requires an approved accounting policy and the applicable recognition criteria. It cannot be inferred from a Fee Quote or from collection alone.
- The Payment Ledger Bridge remains read-only and returns `NOT_ESTABLISHED` for fee collection and revenue recognition until the accounting treatment is approved.
- The Payment Ledger Bridge accepts only a backend confirmation event that transitions from `DETECTED` to `CONFIRMED`, references the matching processed provider inbox event, and has a non-null processing timestamp.
- Full reversal commands require an explicit, stable `effectiveAt` value so a retried source identity cannot silently produce a different posting fingerprint.
## 19. Final security hardening addendum - 2026-12-14

### 19.1 Test-only posting target verification

- A test feature flag is not sufficient to authorize Ledger writes.
- Before posting, the service MUST validate `NODE_ENV=test`, explicit `NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE=true`, an exact `NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME`, a PostgreSQL URL whose host is loopback, and a URL database name equal to the expected name.
- The service MUST query `SELECT current_database()` through the same database pool used for the posting transaction and compare the actual database name to the expected name.
- Posting MUST fail closed if any value is missing, inconsistent, remote, or not a disposable test database.

### 19.2 Adjustment remains database-disabled

- Adjustment posting remains unapproved and MUST be rejected by both the application service and a PostgreSQL BEFORE INSERT trigger.
- Direct SQL MUST NOT be able to create an `ADJUSTMENT` Journal while the policy is open.
- Re-enabling Adjustment requires a separately reviewed migration and an approved actor/authorization/audit policy.

### 19.3 Ledger metadata is system-generated only

- `source_id` MUST be a server-generated UUID for an internal source record; user names, phone numbers, email addresses, provider free-form text and bank-account numbers MUST NOT be used as identifiers.
- `description`, `memo` and `postingRuleVersion` MUST be short allowlisted symbolic codes such as `FULL_REVERSAL`, `REVERSAL_LINE` or `TEST_ONLY_V1`; arbitrary natural-language/user-provided text is prohibited.
- PostgreSQL constraints enforce the system-reference/system-code shape for new rows. Application policy performs the same validation before posting.
- This is data minimization, not blanket encryption. Amounts, currencies, statuses, timestamps and ordinary queryable business records are not encrypted by this change.

### 19.4 Fee collection and revenue recognition

- A confirmed total Payment Intent is not proof that the intermediary fee component was independently collected.
- `Fee Collected` may be true only when a valid immutable Fee Quote exists and authoritative evidence confirms collection of the fee component itself.
- `Revenue Recognized` additionally requires an approved revenue-recognition policy and the policy's recognition criteria. It MUST NOT be inferred from `Fee Collected` or total payment confirmation.
- Until those conditions are approved, the Payment Ledger Bridge remains read-only and reports collection/revenue as not established.

### 19.5 Verification integration

- The root `pnpm check` command includes the deterministic Ledger policy tests.
- PostgreSQL invariant and service integration tests require an explicitly confirmed loopback disposable database and are run through the dedicated FE-4D test runner.
- The repository's general check command MUST NOT silently create, migrate, truncate or delete a database.