# nguoitrunggian / EscrowPlatform — FE-4 Master Status & Handoff

## Rà soát ngày 20/12/2026

Khi hai bên đồng ý hoàn tiền, người mua nhận lại giá trị giao dịch. nguoitrunggian giữ lại phí trung gian đã thu. Phí chờ xác minh chưa tính vào phí đã thu. Chưa xác lập doanh thu kế toán. Xem [kết quả kiểm thử và các phần còn mở của FE-4](FE4_MASTER_REVIEW_2026-12-20.md).

## Cập nhật ngày 19/12/2026

[FE-4E.4 · Kết quả kiểm thử mô phỏng](FE4E4_CLOSEOUT_2026-12-19.md) trên nhánh `feat/fe4e4-security-closeout` tổng hợp các thử nghiệm Observer và Admin. Đã chốt kiểm thử mô phỏng tại [2aa5b65](https://github.com/troibandeptrai/EscrowPlatform/commit/2aa5b65a9bceb884fa5397db3228cec9b40d28bf). Trên Windows, hai đợt đạt 16/16 và 10/10, lệnh `pnpm check` cũng đã qua. [GitHub Actions #50507573132](https://github.com/troibandeptrai/EscrowPlatform/actions/runs/50507573132) xác nhận 10/10 bước thành công. Chưa xác nhận ACL thực tế hoặc nghiệm thu quy trình hoàn tiền toàn hệ thống.

[FE-4F · Đối chiếu hồ sơ mẫu](FE4F_PHASE3_2026-12-19.md) đã có API thử nghiệm, giao diện và kiểm thử hai Admin cùng Observer. Linux đã qua các nhóm demo. Windows đợt 3 và [CI FE-4F](https://github.com/troibandeptrai/EscrowPlatform/actions/runs/50510859575) đã qua. Build web toàn bộ chưa xác nhận. Phần hồ sơ này độc lập với mục 8 về thanh toán cho người bán. Chưa nghiệm thu mục 8.

[FE-4G · Dòng tiền và đối soát mẫu](FE4G_DEMO_2026-12-19.md) bổ sung thống kê, đối chiếu từng dòng, bộ lọc, CSV và bản in trong Admin demo. Dữ liệu tĩnh chỉ phục vụ kiểm thử giao diện. Chưa kết nối nguồn thật, xác minh quyền máy chủ hoặc lưu nhật ký bền vững.

## Mốc lịch sử ngày 14/12/2026

Các mục dưới đây giữ nguyên theo lần đối chiếu cũ với main.

**Ngày cập nhật:** 2026-12-14  
**Repository:** `troibandeptrai/EscrowPlatform`  
**Branch được đối chiếu:** `main`  
**Mốc source đã kiểm tra:** merge commit `954a40b1c67367067e946e8b500801af300af571` (PR #12, 2026-12-13)  
**Trạng thái tài liệu:** Master progress record và handoff cho FE-4D  
**Nguyên tắc:** Chỉ phát triển mock/sandbox và mô phỏng. Không thu, giữ, hoàn, chuyển hoặc quyết toán tiền thật.

---

## 1. Mục đích và cách đọc trạng thái

Tài liệu này tập hợp phạm vi FE-4B đến FE-4G đã được thống nhất, tình trạng triển khai đối chiếu với source `main`, các giới hạn đã biết, các quyết định còn mở và điều kiện chuyển tiếp giữa các milestone.

Các nhãn được dùng:

- **Đã có trong `main`:** Có source/schema/API tương ứng trong nhánh được đối chiếu.
- **Đã kiểm thử theo tài liệu:** Có tài liệu ghi lại kết quả kiểm thử. Cần phân biệt kết quả user-run với CI độc lập.
- **Một phần / foundation:** Có khung kỹ thuật nhưng chưa đáp ứng toàn bộ mục tiêu vận hành.
- **Chưa triển khai:** Chưa thấy module/schema/flow tương ứng trong source được đối chiếu.
- **Chưa xác nhận:** Không đủ bằng chứng để khẳng định trạng thái trên database hoặc môi trường chạy hiện tại.
- **Bị khóa bởi quyết định:** Không được tự suy đoán hoặc hardcode thay cho quyết định nghiệp vụ/pháp lý.

Tình trạng trong tài liệu không đồng nghĩa với production readiness. Một endpoint, migration hoặc test PASS không chứng minh rằng nguoitrunggian được phép xử lý tiền thật.

## 2. Bản đồ phạm vi FE-4 đã thống nhất

| Milestone | Phạm vi chính | Trạng thái tổng quát tại 2026-12-14 |
|---|---|---|
| **FE-4A** | Bank destination theo room, bank catalogue và UI nhập/chọn/cập nhật | Core đã merge; hardening đã được đưa vào `main`; còn giới hạn xác minh quyền sở hữu tài khoản |
| **FE-4B** | Payment Provider abstraction, Mock Provider, Payment Intent và API | Backend foundation đã có; Fee Quote policy/provider vẫn fail-closed; chưa có luồng payable hoàn chỉnh |
| **FE-4C** | Payment verification, webhook, provider-event deduplication và reconciliation | Provider-neutral foundation đã có; provider production và quy trình manual review vận hành còn thiếu |
| **FE-4D** | Immutable double-entry ledger và fee accounting | Chưa triển khai; milestone tiếp theo |
| **FE-4E** | Refund workflow | Chưa triển khai |
| **FE-4F** | Seller payout và settlement simulation | Chưa triển khai |
| **FE-4G** | Reconciliation dashboard và financial reporting | Chưa triển khai |

> FE-4C reconciliation và FE-4G reconciliation là hai phạm vi khác nhau. FE-4C xử lý kỹ thuật sự kiện/provider/payment state. FE-4G là đối soát tài chính, payout/settlement và báo cáo vận hành cho Admin.

---

## 3. FE-4A — Room-scoped Bank Destination

### 3.1 Phạm vi đã thực hiện

- PR #9 đưa room-scoped participant bank destinations vào `main`.
- PR #11 đưa bank catalogue selector và destination UI/update vào `main`.
- PR #12 bao gồm hardening cho bank destination và security changes liên quan.
- Mỗi participant khai báo một bank destination trong phạm vi một room; không dùng danh sách hồ sơ tài khoản lưu toàn cục, không có default account dùng chung giữa các room.
- Destination lưu bank identifier/name cùng account number và account-holder name; thông tin tài khoản nhạy cảm được mã hóa bằng AES-256-GCM với `BANK_DESTINATION_ENCRYPTION_KEY`.
- Public bank catalogue identifiers như `bankCode` và `bankName` vẫn queryable; chúng không phải thông tin đăng nhập hoặc số tài khoản cá nhân.
- Catalogue service lấy dữ liệu từ VietQR `/v3/banks`, chuẩn hóa/kiểm tra dữ liệu, cache 24 giờ và fail closed khi provider lỗi hoặc dữ liệu không hợp lệ.
- Destination PATCH chỉ cho phép room creator trong trạng thái `WAITING_FOR_PARTICIPANT`. Sau khi participant thứ hai tham gia và room chuyển trạng thái, không được thay destination bằng đường PATCH này.
- Luồng POST backfill chỉ dành cho participant chưa có destination; không phải API thay thế tài khoản tùy ý.
- Có audit log cho các thao tác bank destination.

### 3.2 Giới hạn và lưu ý

- Không có bằng chứng rằng hệ thống xác minh chủ tài khoản ngân hàng thực sự là participant.
- Bank destination của Seller là nơi nhận tiền dự kiến; không được nhầm với tài khoản thu tiền của provider hoặc bằng chứng rằng provider có khả năng giữ/giải ngân có điều kiện.
- Dữ liệu ngân hàng phải tiếp tục được che/mask khi hiển thị mặc định, chỉ mở theo quyền và luồng xác thực thích hợp.
- Không lưu bank password, PIN, OTP hoặc thông tin xác thực ngân hàng.

### 3.3 Trạng thái

**FE-4A core và hardening: đã có trong `main`.** Không được diễn giải trạng thái này thành "đã xác minh tài khoản ngân hàng" hoặc "đã sẵn sàng payout thật".

---

## 4. FE-4B — Payment Provider Abstraction & Payment Intent

### 4.1 Phần đã có trong source

Migration/schema hiện có các cấu trúc chính:

- `fee_quotes`
- `payment_intents`
- `payment_intent_events`

Backend có:

- Provider-neutral `PaymentProvider` port.
- `MockPaymentProvider` cho development/test; mock không quan sát giao dịch chuyển khoản thật.
- `UnconfiguredFeeQuoteProvider` mặc định fail closed.
- API tạo Payment Intent: `POST /api/v1/rooms/:roomId/payment-intents`.
- API đọc trạng thái intent hiện tại: `GET /api/v1/rooms/:roomId/payment-intents/current`.
- Buyer-only intent creation, membership/session authorization, idempotency, request fingerprint và ràng buộc room/terms/amount.
- Backend tự xác định transaction amount, fee quote, total, currency, buyer và provider; client không được tự gửi giá trị có thẩm quyền cho các trường này.
- Có kiểm soát một active intent trên mỗi room và xử lý concurrency bằng database constraints/locking.
- Intent có trạng thái tách biệt giữa `PENDING`, `DETECTED` và `CONFIRMED`; client không được tự đánh dấu thanh toán thành công.
- Room lifecycle expiry đồng bộ với intent expiry; trạng thái `DETECTED` ngăn việc tự động expire room trong khi cần reconciliation.

### 4.2 Fee Quote — blocker chưa được đóng

Theo G0 Decision Log, Buyer trả transaction amount cộng một intermediary fee, nhưng công thức phí chính thức chưa được duyệt. Những nội dung vẫn còn mở:

- Công thức và bậc phí.
- Threshold/minimum/maximum/cap.
- Quy tắc làm tròn.
- Policy version.
- Thời điểm Fee Quote được cố định/immutable cho room.

Vì vậy, `UnconfiguredFeeQuoteProvider` trả HTTP 503 là hành vi có chủ đích. Không được tự đặt phí bằng 0, tự đặt công thức, hoặc tạo total payable không có policy được duyệt.

**Hệ quả:** route tạo Payment Intent đã có về mặt cấu trúc nhưng chưa thể tạo một intent có payable amount thông qua luồng Fee Quote mặc định. FE frontend payment flow tiếp tục bị khóa cho đến khi fee contract và cách hiển thị được duyệt.

### 4.3 Verification được ghi nhận

Tài liệu FE-4B ghi nhận user-run verification ngày 2026-12-12:

- Payment Intent policy tests: PASS.
- PostgreSQL integration: 6/6 PASS.
- Room lifecycle integration: 3/3 PASS.
- HTTP/session authorization integration: PASS.
- API typecheck, API build và repository `pnpm check`: PASS tại lần chạy được ghi nhận.

Giới hạn quan trọng: các harness PostgreSQL/lifecycle/HTTP trong slice FE-4B là test fixture tạm thời và đã bị xóa sau khi chạy. Đây không phải bằng chứng rằng toàn bộ bộ integration test đã được lưu và chạy tự động trong CI. HTTP integration cũng chưa chứng minh successful Payment Intent creation vì Fee Quote Provider vẫn cố ý trả 503.

### 4.4 Trạng thái

**FE-4B backend foundation: đã có. FE-4B operational closeout: chưa hoàn tất.** Cần duyệt fee policy, triển khai Fee Quote Provider đã review, lưu test bền vững trong repo/CI và chạy được happy-path HTTP sau khi cấu hình policy.

---

## 5. FE-4C — Payment Verification, Webhook & Reconciliation

### 5.1 Phần đã có trong source

- Public webhook receiver giữ exact raw request body để adapter xác minh chữ ký.
- Provider-neutral webhook inbox lưu normalized event fields và payload hash; không lưu raw payload hoặc signature.
- Unique constraint theo `(provider, provider_event_id)` để chống xử lý event trùng.
- Cùng event ID và cùng payload được xác nhận duplicate/idempotent; cùng event ID nhưng payload khác bị từ chối.
- Test-only HMAC adapter kiểm tra timestamp + event ID + raw body, timing-safe signature comparison, replay window 5 phút, giới hạn body size và normalized payload validation.
- Test adapter chỉ bật ngoài production bằng feature flag/secret thử nghiệm; production adapter registry vẫn chưa có provider được cấu hình và fail closed bằng HTTP 503.
- Reconciliation worker dùng row lock và `SKIP LOCKED`, processing lease, fencing token UUID, retry có giới hạn và exponential backoff.
- Provider status lookup được thực hiện ngoài database transaction.
- Chỉ cho phép reconcile khi provider reference, amount và currency khớp chính xác.
- `PENDING` chỉ được chuyển tới `DETECTED`; một authoritative provider observation tiếp theo mới có thể đưa intent đến `CONFIRMED` theo thời điểm/quy tắc được kiểm soát.
- Mismatch, invalid transition hoặc tình huống bất thường được đưa vào `MANUAL_REVIEW`.
- Provider failures chỉ chuyển sang `FAILED` thông qua payment-intent transition policy hiện hữu.
- Migration `0011_payment_provider_event_inbox.sql` và `0012_payment_inbox_claim_token.sql` hỗ trợ inbox và fencing claim.

### 5.2 Kiểm thử được ghi nhận

Tài liệu FE-4C nêu integration script được giữ lại:

`apps/api/scripts/test-payment-webhook-integration.ts`

Các trường hợp đã được tài liệu mô tả bao gồm:

- Invalid signature và stale timestamp.
- Provider chưa cấu hình.
- Webhook hợp lệ, duplicate và event-ID/payload conflict.
- Concurrent duplicate delivery.
- Provider pending/retry.
- Callback amount mismatch và provider lookup mismatch.
- Provider failure.
- `DETECTED` sau đó mới `CONFIRMED`.
- Event ordering.
- Không lưu raw payload/signature.

Script được giới hạn với disposable loopback database `escrow_platform_payment_test_20261212`. Tài liệu hiện có không đủ để khẳng định workflow CI độc lập đã chạy tất cả test này trên mọi commit.

### 5.3 Phần còn thiếu để đóng FE-4C

#### A. Production Provider Adapter

- Chọn provider thực tế và xác minh merchant/account eligibility.
- Triển khai signature verification theo tài liệu chính thức của provider: canonicalization, thuật toán, timestamp, header và quy tắc so sánh.
- Quản lý webhook/API secret an toàn, rotation và cấu hình môi trường.
- Chuẩn hóa provider event types/statuses mà không làm mất ý nghĩa trạng thái nguồn.
- Xác minh retry, duplicate, delayed và out-of-order delivery trên sandbox.

HMAC adapter hiện có là giao thức thử nghiệm nội bộ, **không phải** PayOS adapter và không được tái sử dụng mặc định như đặc tả provider.

#### B. Authoritative provider lookup

- Gọi API chính thức để kiểm tra trạng thái giao dịch.
- Xử lý timeout, retry, rate limit, network failure và provider unavailable.
- Đối chiếu provider reference, amount, currency và trạng thái cuối cùng.
- Xác định cách xử lý khi webhook và API lookup mâu thuẫn hoặc thanh toán đến muộn.

#### C. Manual Review workflow

- Xác định role/actor Admin có thẩm quyền mở case và xem bằng chứng.
- Xác định các bằng chứng được phép dùng, thời gian lưu và audit fields.
- Thiết kế hành động/decision có giới hạn, idempotent và audit đầy đủ.
- Không tạo endpoint cho phép Admin sửa `payment_intent.status` tùy ý hoặc bỏ qua transition policy.
- Xác định quy trình tiếp tục retry, giữ case, từ chối hoặc đưa sang quy trình xử lý khác.

Hiện có cơ chế phân loại vào `MANUAL_REVIEW`, nhưng chưa có một workflow Admin hoàn chỉnh được chứng minh.

#### D. Test/CI và sandbox closeout

- Bảo đảm webhook integration test là test bền vững, được gọi trong quy trình kiểm thử thích hợp.
- Thêm kiểm thử provider sandbox sau khi có provider thật.
- Kiểm tra replay, duplicate concurrency, worker crash/reclaim, stale fencing token, event ordering, provider outage và reconciliation sau retry.
- Ghi lại kết quả CI thực tế theo commit, không suy ra CI PASS từ local test.

### 5.4 Trạng thái và cách xử lý tiếp

**FE-4C provider-neutral foundation: đã có. FE-4C production closeout: còn thiếu.**

Phần production adapter phụ thuộc quyết định chọn provider và khả năng sandbox/merchant account. Phần này không cần giả lập hoặc bịa ra trước khi có tài liệu provider chính thức.

FE-4D có thể bắt đầu theo hướng provider-neutral dựa trên các business event đã xác thực. Tuy nhiên, không được coi `DETECTED` là tiền đã nhận và không được ghi nhận một khoản tiền đã thu vào ledger chỉ dựa trên webhook chưa xác minh.

---

## 6. FE-4D — Immutable Double-Entry Ledger & Fee Accounting


**Trạng thái:** Chưa triển khai trong source `main` đã đối chiếu. Đây là milestone tiếp theo.

### 6.1 Phạm vi mục tiêu

FE-4D tạo sổ cái tài chính nội bộ làm nguồn ghi nhận bất biến cho các sự kiện tiền và fee. Không được lấy trạng thái hiển thị trên UI, một trường balance có thể sửa, hoặc webhook chưa xác thực làm sổ cái.

Phạm vi dự kiến:

- Chart of Accounts / loại tài khoản ledger.
- Journal entry và journal lines theo double-entry bookkeeping.
- Quy tắc ghi nhận các khoản tiền liên quan Payment Intent.
- Fee accounting dựa trên Fee Quote đã được server phát hành và policy version.
- Posting service idempotent, transactional và có source-event reference.
- Reversal/adjustment entry thay vì sửa hoặc xóa entry đã post.
- Audit trail và truy vấn lịch sử theo room/payment intent/source event.

### 6.2 Nguyên tắc thiết kế bắt buộc

1. **Double-entry:** mỗi journal entry đã post phải cân bằng; tổng Debit bằng tổng Credit trong cùng currency/journal.
2. **Integer amounts:** dùng integer VND theo domain hiện tại; không dùng floating-point để lưu hoặc tính tiền.
3. **Append-only:** journal đã post không được UPDATE/DELETE. Sai sót được xử lý bằng reversal/adjustment entry có liên kết đến entry gốc.
4. **Atomic posting:** tạo journal header, lines, source linkage và audit trong cùng transaction database.
5. **Idempotency:** cùng một business source event không thể tạo hai lần posting. Cần unique constraint ở database, không chỉ kiểm tra trong application memory.
6. **Verified source:** chỉ event đã vượt qua xác minh backend tương ứng mới đủ điều kiện phát sinh journal ghi nhận tiền đã nhận.
7. **No client authority:** client không được tự tạo journal, chọn tài khoản debit/credit hoặc sửa balance.
8. **Traceability:** mỗi posting phải truy ngược được tới nguồn như Payment Intent, provider event, fee quote, refund hoặc payout record phù hợp.
9. **No personal data in ledger metadata:** ledger giữ identifier nghiệp vụ cần thiết; không sao chép phone number, display name, account number hoặc thông tin cá nhân vào description/metadata.
10. **No assumed custody:** không tạo cách hạch toán thể hiện nguoitrunggian đang giữ tiền thật hoặc có quyền giải ngân nếu provider/legal/operating model chưa được xác minh. Giai đoạn hiện tại chỉ chạy test/simulation.

### 6.3 Ranh giới Payment Intent và Ledger

- `PENDING`: chưa xác nhận tiền nhận; không post cash-received journal.
- `DETECTED`: provider event mới được phát hiện/chưa đạt xác nhận cuối; không được xem như tiền đã nhận.
- `CONFIRMED`: có thể trở thành source event cho payment posting sau khi điều kiện xác minh và idempotency đã thỏa mãn.
- `FAILED`, `EXPIRED`, `CANCELLED`: không tạo journal ghi nhận tiền thu thành công.
- Fee Quote là snapshot giá trị phí được báo cho room; bản thân Fee Quote không phải bằng chứng fee đã thu.
- Cần phân biệt fee quoted/assessed với fee collected/recognized. Quy tắc hạch toán và thời điểm ghi nhận phải được thiết kế rõ, không tự suy luận từ một con số fee.

### 6.4 Các nhóm schema dự kiến — chưa phải schema được duyệt

Tên dưới đây là nhóm khái niệm để bắt đầu thiết kế; exact columns, constraints và account mapping phải được review trước khi viết migration:

- `ledger_accounts`
- `ledger_journals` hoặc `ledger_entries`
- `ledger_entry_lines`
- source-event/idempotency reference cho từng posting
- account configuration/metadata theo chart of accounts

G0 architecture có nêu `ledger_accounts` và `ledger_entries`; không được coi danh sách này là thiết kế cuối cùng. Cần quyết định rõ `ledger_entries` là journal header hay posting record và tách line items như thế nào để constraint cân bằng có thể kiểm chứng.

### 6.5 Tiêu chí nghiệm thu FE-4D

- Có chart of accounts và mapping được review.
- Có thể tạo journal entry với ít nhất hai lines và kiểm tra Debit = Credit.
- Journal mất cân bằng bị từ chối ở service và có bảo vệ phù hợp ở database/application boundary.
- Posting trong một DB transaction; lỗi giữa chừng không để lại journal dở dang.
- Hai worker/request đồng thời cùng xử lý một source event chỉ tạo một posting.
- Không thể sửa/xóa journal đã post bằng các repository/service public path.
- Reversal tạo journal mới tham chiếu entry gốc; không viết lại lịch sử.
- Payment chưa `CONFIRMED` không thể ghi nhận tiền đã thu.
- Fee Quote chưa hợp lệ/đã hết hạn/không đúng room hoặc buyer không thể được dùng để post fee.
- Metadata không chứa PII hoặc bank destination plaintext.
- Có unit tests, PostgreSQL integration tests, concurrency/idempotency tests và migration tests được giữ trong repo.

---

## 7. FE-4E — Refund Workflow

**Trạng thái:** Chưa triển khai.

### 7.1 Phạm vi dự kiến

- Refund request gắn với payment intent và room gốc.
- Consent của hai participant phải được lưu độc lập và có audit.
- Chỉ xử lý refund sau khi đáp ứng consent và eligibility policy.
- Provider refund operation phải idempotent, có provider reference và trạng thái rõ ràng.
- Refund không được chỉnh sửa/xóa journal payment gốc; tác động tài chính được ghi bằng reversal/compensating journal theo FE-4D.
- Quản lý thất bại, timeout, retry, refund pending và refund đã được provider xác nhận.

### 7.2 Quyết định còn mở

- Bên nào được quyền khởi tạo refund request vẫn chưa được chốt.
- G0 đã chốt rằng cả Buyer và Seller phải consent trước khi refund workflow được tiến hành.
- Chưa có bằng chứng provider được chọn hỗ trợ refund theo đúng mô hình cần thiết.
- Chưa có quyền pháp lý/vận hành để hoàn tiền thật được xác nhận.

### 7.3 Tiêu chí nghiệm thu

- Không có refund chỉ dựa trên một bên yêu cầu.
- Không xử lý trùng khi request/webhook được gửi lại.
- Refund amount không vượt quá số tiền eligible còn lại.
- Lịch sử refund và journal gốc được bảo toàn.
- Có test concurrent request, consent revoke/expiry nếu policy cho phép, provider failure, partial/full refund và mismatch.
- Không bật refund tiền thật trước khi provider và legal/operator gate được duyệt.

---

## 8. FE-4F — Seller Payout & Settlement Simulation

**Trạng thái:** Chưa triển khai.

### 8.1 Phạm vi dự kiến

- Tạo payout order gắn với room và Seller bank destination đã snapshot theo room.
- Payout simulation/manual payout records trước; không chuyển tiền thật.
- Payout state machine, idempotency, attempt/event log và failure handling.
- Liên kết payout với ledger journal/settlement records từ FE-4D.
- Tách các trạng thái đã chuẩn bị, chờ phê duyệt, đã xử lý, lỗi và đã đối soát.

### 8.2 Quy tắc Admin đã duyệt

- Chỉ có một staff role `ADMIN` trong MVP; không tách `FINANCE_OPERATOR`, `PAYOUT_ADMIN`, `FINANCE_APPROVER` hoặc role tương tự.
- Các chức năng quản lý và tài chính đặt trong một Admin Console.
- Payout có rủi ro cao dùng maker-checker: hai tài khoản Admin khác nhau; người tạo payout request không được tự duyệt chính request đó.
- Mọi hành động payout phải được audit; Admin không được chỉnh sửa ledger balance trực tiếp.
- `SETTLED` cần bằng chứng reconciliation độc lập, không chỉ dựa vào việc Admin bấm nút hoặc provider báo đã nhận yêu cầu.

### 8.3 Tiêu chí nghiệm thu

- Payout order gắn đúng room, seller participant, amount/currency và destination snapshot.
- Không thể dùng destination của room khác.
- Không thể tự duyệt payout do chính mình tạo.
- Double-click/retry/concurrent worker không tạo payout kép.
- Payout failure/retry/settled có event log bất biến và được đối chiếu với ledger.
- Settlement simulation không được trình bày như bank transfer thật.

---

## 9. FE-4G — Reconciliation Dashboard & Financial Reporting

**Trạng thái:** Chưa triển khai.

### 9.1 Phân biệt với FE-4C

- **FE-4C:** webhook inbox, provider event deduplication, provider lookup và xác minh trạng thái Payment Intent.
- **FE-4G:** đối chiếu số liệu tài chính và trạng thái vận hành giữa payment, ledger, refund, payout/settlement và nguồn đối chiếu ngân hàng/provider.

FE-4G không thay thế FE-4C và không được tự xác nhận một payment intent chỉ bằng cách hiển thị nó trên dashboard.

### 9.2 Phạm vi dự kiến

- Unified Admin Console finance view.
- Tổng hợp transaction amount, fee assessed/collected, amount dự kiến phải trả Seller, payout state và các khoản mismatch.
- Danh sách room/payment/payout theo trạng thái và thời gian.
- Reconciliation records, discrepancy cases, evidence references và audit history.
- Bộ lọc theo room code, trạng thái, thời gian và provider reference theo quyền.
- Export/report chỉ chứa dữ liệu cần thiết, có audit khi truy xuất dữ liệu tài chính nhạy cảm.

### 9.3 Các số liệu cần thể hiện rõ ý nghĩa

Không gộp các khái niệm sau thành một con số:

- Transaction amount.
- Fee quoted/assessed.
- Fee actually collected.
- Payment amount confirmed by provider.
- Amount eligible for Seller payout.
- Payout requested/approved/processed.
- Amount independently reconciled/settled.
- Refund requested/approved/processed.

Dashboard phải thể hiện trạng thái nguồn và thời điểm cập nhật; không tính một trạng thái tổng hợp bằng cách đoán khi thiếu dữ liệu.

### 9.4 Tiêu chí nghiệm thu

- Tổng số liệu có thể truy vết về ledger entries và source records.
- Các tổng trong dashboard khớp truy vấn đối chiếu đã định nghĩa.
- Mismatch hiển thị thành case có trạng thái và audit trail.
- Không cho phép sửa dữ liệu nguồn từ dashboard để ép số liệu khớp.
- Quyền truy cập theo Admin session và audit đầy đủ.
- Test số liệu cho empty period, duplicate event, refund, payout failure, partial settlement và mismatch.

---

## 10. Dependency và trình tự thực hiện

| Thứ tự | Việc | Quan hệ phụ thuộc |
|---|---|---|
| 1 | Đóng các test/CI và quy trình manual review nền tảng FE-4C | Cần tiếp tục song song; provider-specific adapter chờ provider được chọn |
| 2 | **FE-4D Ledger & Fee Accounting** | Có thể bắt đầu provider-neutral; phải dùng verified business events và không ghi nhận `DETECTED` thành tiền đã nhận |
| 3 | FE-4E Refund | Phụ thuộc ledger/reversal của FE-4D và provider refund capability |
| 4 | FE-4F Seller Payout & Settlement Simulation | Phụ thuộc ledger, Seller destination và maker-checker rules |
| 5 | FE-4G Reconciliation Dashboard & Financial Reporting | Tổng hợp dữ liệu payment, ledger, refund và payout từ các phase trước |
| 6 | Provider-specific production integration và legal/operations gate | Chỉ thực hiện sau khi provider, merchant capability, sandbox/contract và legal/operator model được xác minh |

FE-4D không cần chờ quyết định payOS để thiết kế mô hình sổ cái provider-neutral. Nhưng mọi posting phải dùng domain event có thẩm quyền và phải có ranh giới rõ giữa simulation và tiền thật.

---

## 11. Các quyết định và ranh giới phải giữ nguyên

### 11.1 Fee policy và payment

- Buyer trả transaction amount cộng một intermediary fee.
- Công thức fee, threshold, cap, rounding và immutable point chưa được duyệt.
- Không tự giả định fee = 0.
- payOS là provider candidate đầu tiên, không có nghĩa capability/merchant eligibility/conditional hold-release đã được xác nhận.
- Mock Provider không đại diện giao dịch ngân hàng thật.
- Không thu/giữ/giải ngân/refund/payout/settle tiền thật trong giai đoạn này.

### 11.2 Refund

- Cả Buyer và Seller phải consent trước khi refund workflow được xử lý.
- Ai được khởi tạo request vẫn là quyết định mở.

### 11.3 Admin và payout

- Một role `ADMIN`, không tạo thêm staff subroles cho MVP.
- Admin không được phán quyết tranh chấp thay hai participant, sửa điều khoản, xóa chat hoặc ép trạng thái tài chính.
- Maker-checker dùng hai Admin account khác nhau cho payout approval; maker không tự approve.
- IP/User-Agent/browser fingerprint chỉ là risk signals, không phải bằng chứng danh tính độc lập.

### 11.4 Privacy và encryption

- Application-level encryption giới hạn cho dữ liệu cá nhân trực tiếp liên quan người dùng, cùng bank account number/account-holder name thuộc phạm vi bank destination đã duyệt.
- Không mở rộng mã hóa application-level sang room terms, transaction amount, fee amount, status, timestamp, Room Code hoặc operational metadata nếu chưa có phê duyệt riêng.
- Ledger và event metadata không được dùng làm nơi sao chép PII hoặc bank account plaintext.
- PII participant dùng `PERSONAL_DATA_ENCRYPTION_KEY`; bank destination dùng key riêng `BANK_DESTINATION_ENCRYPTION_KEY`.
- Mất key tương ứng có thể khiến dữ liệu đã mã hóa không thể khôi phục; key phải được backup/custody riêng và không commit vào Git.

### 11.5 Database/migration rollout

- Source `main` chứa các migration FE-4B/FE-4C và security hardening.
- Trạng thái database local hiện tại không thể suy ra hoàn toàn từ source GitHub.
- Recent conversation ghi nhận đã chạy lệnh cấu hình personal-data key. Chưa có bằng chứng đầy đủ trong handoff này rằng toàn bộ backfill và finalization migration `0010` đã hoàn tất ở database local.
- Không chạy migration/backfill/finalization trên production như một phần của FE-4D.

---

## 12. Source inventory và tài liệu tham chiếu đã đối chiếu

### 12.1 Repository snapshot

- `main` tại merge commit `954a40b1c67367067e946e8b500801af300af571`.
- PR #12 chứa hardening FE-4A, personal-data encryption changes, FE-4B payment-intent foundation và FE-4C webhook/reconciliation work.
- Mã nguồn `apps/api/src/database/schema.ts` tại mốc đối chiếu có `fee_quotes`, `payment_intents`, `payment_intent_events`, `payment_provider_event_inbox`; chưa có `ledger_accounts`, `ledger_entries`, refund tables hoặc payout tables.
- `apps/api/src/app.module.ts` hiện import `DatabaseModule`, `IdentityModule`, `RoomsModule`, `PaymentsModule`; chưa có Ledger, Refund, Payout hoặc Finance/Reconciliation modules.

### 12.2 Tài liệu repo đã đọc

- `docs/engineering/FE4B_IMPLEMENTATION_SLICE_2026-12-12.md`
- `docs/engineering/FE4B_PAYMENT_INTENT_DESIGN_2026-12-12.md`
- `docs/engineering/FE4C_PROVIDER_WEBHOOK_RECONCILIATION_2026-12-12.md`
- `docs/security/SECURITY_AUDIT_HARDENING_2026-12-12.md`
- `docs/engineering/SESSION_HANDOFF_2026-12-12_FE3_FE4A_CLOSEOUT.md`
- `docs/g0/G0_v1.2_Decision_Log.md`
- `docs/g0/Architecture_Contract_G0_v1.2.md`
- `apps/api/src/database/schema.ts`
- `apps/api/src/app.module.ts`

### 12.3 Documentation drift cần xử lý

`README.md` trên `main` vẫn ghi FE-4A.1/FE-4B/FE-4C như phần local/uncommitted và ghi FE-4C là next step. Nội dung đó không còn khớp với source/PR #12 đã merge vào `main` tại commit `954a40b`.

Cần cập nhật README sau khi tài liệu master này được đưa vào repo, để tránh người tiếp tục dự án dựa vào trạng thái cũ. Không chỉnh README trong phạm vi handoff này.

---

## 13. FE-4D implementation kickoff — việc đầu tiên cần làm

Không bắt đầu bằng cách tạo migration ngay. Thứ tự kỹ thuật đề xuất:

1. **Read current payment domain:** đọc Payment Intent states, event types, provider inbox/reconciliation transitions và Fee Quote contract hiện tại; xác định chính xác event nào đủ điều kiện tạo journal.
2. **Write Ledger Domain Contract:** định nghĩa account types, journal header/lines, currency/amount invariants, source references, posting idempotency và reversal rules.
3. **Review accounting scenarios:** tối thiểu payment confirmed, fee assessed/collected, payment mismatch, late confirmation, correction/reversal. Chưa hardcode fee formula hay account mapping chưa được duyệt.
4. **Threat model:** client forgery, duplicate webhook, concurrent posting, worker retry, stale claim, privilege escalation, journal mutation và PII leakage.
5. **Database design:** constraints/indexes/foreign keys; xem cách bảo đảm balanced journal; quyết định append-only enforcement và migration rollback strategy.
6. **Implementation slice:** module/service/repository trước, sau đó migration và test bền vững; không thêm Admin editing API cho ledger.
7. **Verification:** policy/unit, PostgreSQL integration, concurrency/idempotency, rollback/atomicity, reversal and authorization tests; chạy `pnpm check` cùng kiểm tra migration trên disposable DB.
8. **Closeout:** ghi files changed, migrations, tests, known gaps, commit SHA/PR nếu được user cho phép.

### FE-4D Definition of Done

FE-4D chỉ được đánh dấu hoàn tất khi các invariant double-entry, append-only, atomicity, idempotency, source traceability và verified-event gating được chứng minh bằng test có thể chạy lại; không chỉ vì schema đã được tạo hoặc một ví dụ journal chạy thành công.

---

## 14. Handoff summary

- FE-4A: core bank destination/catalogue/UI và hardening đã vào `main`; không có bank-account ownership verification.
- FE-4B: Payment Intent/provider-neutral foundation đã vào `main`; Fee Quote policy/provider vẫn đóng fail-closed và test HTTP happy path còn thiếu.
- FE-4C: webhook inbox, test-only HMAC, deduplication, reconciliation worker và manual-review routing foundation đã có; production provider adapter, authoritative provider API verification, Admin manual-review workflow và sandbox/CI closeout còn thiếu.
- FE-4D: chưa có ledger implementation; **đây là phase tiếp theo**.
- FE-4E: refund workflow chưa triển khai; hai bên consent là điều kiện, người khởi tạo vẫn chưa chốt.
- FE-4F: payout/settlement simulation chưa triển khai; giữ nguyên room-scoped destination và maker-checker.
- FE-4G: financial reconciliation/reporting chưa triển khai; phải dựa trên ledger/payment/refund/payout records và tách khỏi FE-4C technical reconciliation.
- Không bật bất kỳ luồng tiền thật nào trong các phase này.

**Next milestone:** FE-4D — Immutable Double-Entry Ledger & Fee Accounting.

## 15. FE-4D implementation and verification update - 2026-12-14

> This section supersedes the earlier FE-4D kickoff status and next-milestone statements in this document. The implementation is on `feat/fe4d-ledger-domain-contract`; it has not been merged into `main`.

### 15.1 Current status

**Implementation and user-run verification: PASS. Final source-security review: OPEN. Not approved for merge or production.**

Repository snapshot at handoff:

- Branch: `feat/fe4d-ledger-domain-contract`.
- Base HEAD before this milestone commit: `c0a5e0dbaa24d126aad8494d0d244d6c4dadf01c`.
- `main` and `origin/main` remain at the same base commit; this milestone is kept isolated on its feature branch.
- No production account mapping, live-money posting, refund, payout or settlement has been enabled.

### 15.2 Implemented source

- `0013_immutable_ledger.sql`: additive `ledger_accounts`, `ledger_journals` and `ledger_entry_lines` schema; VND/integer constraints; source identity uniqueness; references and indexes; deferred double-entry balance verification; append-only UPDATE/DELETE/TRUNCATE guards; same-transaction journal/line enforcement; account identity guard; exact full-reversal line validation; Fee Quote and Payment Intent commercial snapshot immutability.
- `0014_ledger_security_hardening.sql`: PostgreSQL trigger rejects `ADJUSTMENT` while its policy is unapproved; new writes must use UUID source IDs and symbolic metadata values. Existing rows are not rewritten by the `NOT VALID` constraints.
- `ledger.policy.ts`: positive PostgreSQL BIGINT amounts, VND-only rule, balanced journal validation, deterministic posting fingerprint, source metadata validation, separate Fee Collected/Revenue Recognized milestones, Adjustment fail-closed policy.
- `ledger-posting.service.ts`: internal atomic posting, database-backed source idempotency, posting/source fingerprint conflict detection, account currency/status checks and test-only posting gate.
- `ledger-reversal.service.ts`: exact full reversal with explicit `effectiveAt`, unique full-reversal handling and idempotent retry. Reversal does not mean refund or payout.
- `payment-ledger.bridge.ts`: read-only validation of confirmed Payment Intent, backend confirmation event, processed provider inbox event and Fee Quote snapshot. It does not create a journal; fee collection and revenue recognition remain `NOT_ESTABLISHED`.
- `disposable-database.policy.ts`, database service and migration runner: explicit test database identity and loopback checks before test-only Ledger operations/migrations.
- Drizzle schema, `LedgerModule`, package scripts and root `pnpm check` were updated. No public Ledger CRUD/posting endpoint was added.

### 15.3 Verification evidence

User-run verification on disposable PostgreSQL database `escrow_platform_ledger_test_20261214_125615_8dbb1ad5`:

- Migration `0013_immutable_ledger.sql`: already applied and recognized as `SKIP` on final rerun.
- Migration `0014_ledger_security_hardening.sql`: applied successfully; recognized as `SKIP` on final rerun.
- Migrations `0009_sensitive_data_encryption.sql` and `0010_remove_legacy_plaintext_sensitive_data.sql`: remained `DEFERRED`, as required; this FE-4D run did not execute them.
- `pnpm check`: PASS, including frontend structure (56 TS/TSX files, 7 routes, 48 icons), frontend typecheck/lint/build, API typecheck/build and Ledger policy tests.
- `pnpm --filter @escrow/api test:ledger:policy`: PASS.
- `pnpm --filter @escrow/api test:ledger:postgres`: PASS - balance, idempotency, append-only, Adjustment gate and metadata privacy.
- `pnpm --filter @escrow/api test:ledger:services`: PASS - posting, idempotency, concurrency, inactive-account reversal, reversal retry, Payment Bridge verification and snapshot immutability.
- Final runner reported `FE-4D final hardening verification: PASS`. The disposable database was retained; no database was dropped.

These are local/user-run results, not a claim that an independent GitHub Actions CI workflow has run them. PostgreSQL and service integration suites are invoked by the FE-4D runner; root `pnpm check` currently includes deterministic Ledger policy tests, not those two database suites.

### 15.4 Security findings still open

**P1 - database host override validation.** The current safety policy checks `new URL(connectionString).hostname`, but the `pg` connection-string parser supports a query-string `host` override. The declared URL hostname can therefore be loopback while the actual PostgreSQL client target is remote. `current_database()` confirms the database name, not the connected server address. Before merge, harden the common connection-string validation used by migration and posting, reject unsafe host overrides, and verify the actual server address on the same connection used for the protected operation. Add a regression case with a loopback authority and a remote `?host=` parameter. Until then, the test-only target gate is not considered fully verified.

**P2 - metadata patterns are not a semantic allowlist.** Regex shape checks block ordinary free text but still accept arbitrary uppercase strings, including strings that could encode personal data. Replace the generic pattern with field-specific, source-controlled symbolic-code allowlists and mirror the rule in PostgreSQL.

**P2 - source event integrity dependency.** The Payment Ledger Bridge consumes `payment_intent_events` and `payment_provider_event_inbox`. Confirm that immutable source evidence (event identity, transition, provider reference, amount, currency and payload hash) cannot be rewritten through application/database paths. Preserve only the operational fields that must change during inbox processing. Complete this before enabling posting from FE-4C sources.

**P2 - missing regression cases.** Add explicit tests for posting rollback when line insertion fails; two concurrent full-reversal attempts with different source identities for the same original journal; and direct SQL attempts to insert an incorrectly constructed reversal. Current service tests verify same-source retry and normal full-reversal behavior but do not establish all three cases.

**P2 - CI coverage.** Keep PostgreSQL and service integration tests durable and wire them into a CI job using a disposable PostgreSQL service, or document an equally enforceable required verification workflow. Do not treat a local runner PASS as independent CI evidence.

### 15.5 Security priority for subsequent milestones

Security is the top acceptance priority across nguoitrunggian. Threat modeling and verification must explicitly cover server takeover/RCE, privilege escalation, unauthorized database changes, API credential/session compromise, IDOR and replay/concurrency abuse.

Bank-beneficiary substitution is a critical financial threat, especially for Seller payout. Before any payout capability is enabled, verify server-side authorization and participant/room binding; immutable or fully auditable destination change history; state-based change restrictions; protection against stale/concurrent requests and mass assignment; integrity of the bank catalogue/API source; independent confirmation of the intended beneficiary where supported; and fail-closed behavior when destination integrity is uncertain. UI checks or a successful bank-list API response are not security controls by themselves. Never expose bank destination details in Ledger metadata or logs.

### 15.6 FE-4D closeout decision and next milestone

- FE-4D implementation and local verification are recorded as complete for this feature branch.
- FE-4D final security approval remains open until the P1 host-override issue is fixed and P2 findings are addressed or explicitly accepted with a documented reason.
- Do not merge this branch into `main`, deploy it to production, seed production accounts, or enable live-money operations based only on the current test results.
- FE-4E may begin with its Domain Contract and Threat Model while FE-4D hardening remains tracked. Refund remains mock/sandbox only, requires consent from both Buyer and Seller, and must not invent the still-open request initiator or provider refund capability.
- FE-4F payout work must treat bank-beneficiary substitution and unauthorized bank destination changes as critical threat scenarios. No real payout is enabled.

**Next milestone:** FE-4E - Refund Workflow (Domain Contract and Threat Model first; mock/sandbox only).
## 16. FE-4E Refund Workflow kickoff - 2026-12-14

> This section supersedes the earlier FE-4D branch/merge statements in sections 15.1 and 15.6. FE-4D PR #14 is merged into main; its security findings remain open.

### 16.1 Repository baseline

- `main` merge commit: `f6fb824f15f14a9f874915f26e5c939602af56e9` (PR #14).
- FE-4E working branch: `feat/fe4e-refund-workflow`.
- FE-4D P1/P2 findings in section 15.4 remain open; merge is not equivalent to security approval.
- `main` was observed unprotected with required status-check enforcement disabled; branch protection and required CI checks remain repository governance work.

### 16.2 Confirmed FE-4E decisions

- Buyer or Seller may initiate a refund request; both Buyer and Seller must explicitly consent before Admin processing.
- The initiating participant action is recorded as that participant's explicit consent; the other participant must consent separately.
- Refund amount equals the original Payment Intent `transaction_amount` only. The intermediary fee is excluded. Example: transaction 1,000,000 VND + fee 10,000 VND => refund 1,000,000 VND.
- Buyer is the beneficiary. The existing room-scoped Buyer bank destination is reused; FE-4E does not rebuild bank-data entry.
- Admin processes `BUYER_REFUND` using a shared disbursement core designed for later `SELLER_PAYOUT` reuse in FE-4F.
- No Payment Provider refund API is assumed. All operations remain mock/sandbox/simulation only; no real money movement is enabled.

### 16.3 Existing bank-destination source review

- `participant_bank_destinations` is room/participant scoped and encrypted using AES-256-GCM.
- Participant read path returns masked account details and is restricted to the current participant.
- Current bank-destination routes use `EndUserOnlyGuard`; they are not an Admin beneficiary-reveal API.
- FE-4E must add a narrow Admin-only reveal action linked to a refund/disbursement, with immutable beneficiary snapshot and an audit event. Do not weaken current guards or accept client-supplied beneficiary data.

### 16.4 FE-4E.0 baseline

- Domain Contract and Threat Model: `docs/engineering/FE4E_REFUND_WORKFLOW_DOMAIN_CONTRACT_2026-12-14.md`.
- No migration or runtime code is included in FE-4E.0.
- Next slice: FE-4E.1 Refund Request, consent evidence, eligibility policy and PostgreSQL constraints.
- Pending-consent expiry/cancellation semantics, exact eligible room states, maker-checker applicability and future manual-transfer evidence remain explicit open policy items.

### 16.5 Security gates

- Do not allow refunds without confirmed payment evidence and two-party consent.
- Do not use `total_amount`; do not refund the intermediary fee.
- Do not permit wrong-room, wrong-role, client-supplied or mutable beneficiary data.
- Do not retry ambiguous transfer outcomes automatically.
- Keep Ledger posting disabled and do not equate accounting reversal with money returned to Buyer.
- Resolve inherited FE-4D findings before enabling sensitive posting or any live-money path.

## 17. FE-4E PostgreSQL Evidence Hardening - 2026-12-15

### 17.1 Scope and status

**Status: PASS - user-run local verification completed.**

This verification slice hardens and tests immutable payment evidence and provider inbox records before proceeding with the Refund Request implementation.

No refund API, refund disbursement, live payment, or real-money operation was enabled in this slice.

### 17.2 Database migration verification

Disposable PostgreSQL test database:

- Database: `escrow_platform_test_fe4e`
- PostgreSQL: 18.7
- Client endpoint: `127.0.0.1:55433`
- Backend identity pinned to `172.17.0.2:5432`

Migration results:

- `0001` through `0008`: PASS.
- `0009_sensitive_data_encryption.sql`: DEFERRED.
- `0010_remove_legacy_plaintext_sensitive_data.sql`: DEFERRED.
- `0011` through `0016`: PASS.

Migrations 0009 and 0010 were not rerun against the development database. Their previously completed development-database work remains separate from this fresh disposable test database.

### 17.3 PostgreSQL integration evidence

`pnpm --filter @escrow/api test:ledger:postgres`: PASS.

Verified cases:

- Provider inbox: seven operational fields, eleven immutable fields, DELETE and TRUNCATE rejection.
- Mixed operational and immutable update rejection.
- Future provider inbox columns are immutable by default.
- Payment Intent event: nine immutable fields, DELETE and TRUNCATE rejection.
- Existing FE-4D ledger PostgreSQL checks: balance, idempotency, append-only, adjustment gate and metadata privacy.

A test-harness PostgreSQL array parameter binding defect was fixed by passing the two migration names as one array parameter.

### 17.4 Repository quality gate

`pnpm check`: PASS.

Included:

- Frontend structure verification: 56 TypeScript/TSX files, seven required routes and 48 icon definitions.
- Frontend typecheck, lint and production build.
- API typecheck and build.
- Ledger policy tests.

Additional `git diff --check`: PASS. Git emitted only the LF-to-CRLF working-copy warning.

These are user-run local results. They do not claim independent CI execution.

### 17.5 Changed files and repository state

Known modified file:

- `apps/api/scripts/test-ledger-postgres.ts`

The local test file includes durable regression coverage for Payment Intent event immutability, provider inbox mixed updates and future-column immutability.

No commit or push is included in this verification.

### 17.6 Closeout and next step

**FE-4E Phase 1 verification: COMPLETE.**

Do not repeat the migration or PostgreSQL verification unless relevant source, schema or test behavior changes.

Next implementation slice:

**FE-4E.1 - Refund Request, two-party consent evidence, eligibility policy and PostgreSQL constraints.**

Continue to enforce the existing decisions:

- Buyer or Seller may initiate a refund request.
- Both participants must explicitly consent before Admin processing.
- Refund amount is the original Payment Intent transaction amount only; intermediary fee is excluded.
- Buyer is the refund beneficiary.
- Beneficiary data must come from the existing room-scoped encrypted Buyer bank destination, never client-supplied data.
- All operations remain mock/sandbox/simulation only.
