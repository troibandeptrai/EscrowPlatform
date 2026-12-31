"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { formatMoney, formatDateTime } from "@/lib/format";
import { getRoomCodeCandidate } from "@/lib/room-reference";
import { ApiError } from "@/infrastructure/http/api-client";
import { roomCodeApi } from "@/infrastructure/http/room-code-api";
import type { ApiRoomCodePreview } from "@/infrastructure/http/room-code-api";
import type { ParticipantRole } from "@/domain/models";
import { ROOM_PREVIEW } from "@/lib/app-runtime";
import { SampleProfile, ROOM_SAMPLE } from "nguoitrunggian-preview";
import { BankDestinationFields } from "@/features/bank/BankDestinationFields";

function formatRole(role: ParticipantRole): string {
  return role === "BUYER" ? "Người mua" : "Người bán";
}

export function ApiJoinRoomPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [codeOrLink, setCodeOrLink] = useState(
    () => searchParams.get("code") ?? "",
  );
  const [preview, setPreview] = useState<ApiRoomCodePreview | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState(ROOM_PREVIEW ? "0000000002" : "");
  const [phoneShareConsent, setPhoneShareConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [bankValues, setBankValues] = useState(process.env.NODE_ENV === "development" && ROOM_PREVIEW ? ROOM_SAMPLE : {
    bankCode: "",
    bankName: "",
    accountNumber: "",
    accountHolderName: "",
  });

  const [error, setError] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const lookupRoom = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (loadingPreview || submitting) return;

    const roomCode = getRoomCodeCandidate(codeOrLink);

    if (!roomCode) {
      setError("Mã phòng không hợp lệ. Định dạng: LP-xxxxx.");
      return;
    }

    setError("");
    setPreview(null);
    setLoadingPreview(true);

    try {
      const result = await roomCodeApi.preview(roomCode);
      setPreview(result);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không tìm thấy phòng hoặc mã phòng không còn hiệu lực.",
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const submitClaim = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!preview || submitting) return;

    if (!termsAccepted) {
      setError("Bạn cần xác nhận đã đọc và đồng ý với toàn bộ điều kiện giao dịch.");
      return;
    }

    if (!displayName.trim()) {
      setError("Nhập tên hiển thị để hai bên dễ nhận biết.");
      return;
    }

    const digits = phoneNumber.replace(/\D/g, "");

    if (digits.length < 8 || digits.length > 15) {
      setError("Số điện thoại cần có từ 8 đến 15 chữ số.");
      return;
    }

    if (
      bankValues.bankCode.trim().length < 2
      || bankValues.bankCode.trim().length > 32
      || !/^[A-Za-z0-9._-]+$/.test(bankValues.bankCode.trim())
      || bankValues.bankName.trim().length < 2
      || bankValues.bankName.trim().length > 120
      || !/^\d{6,20}$/.test(bankValues.accountNumber)
      || bankValues.accountHolderName.trim().length < 2
      || bankValues.accountHolderName.trim().length > 120
      || !/^[\p{L}\p{M} .'-]+$/u.test(bankValues.accountHolderName.trim())
    ) {
      setError("Thông tin tài khoản ngân hàng chưa hợp lệ. Vui lòng chọn ngân hàng và kiểm tra số tài khoản, tên chủ tài khoản.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      // Backend independently checks eligibility and derives the opposite
      // participant role. The client never submits a role or Room ID.
      const result = await roomCodeApi.claim({
        roomCode: preview.roomCode,
        displayName: displayName.trim(),
        phoneNumber: phoneNumber.trim(),
        phoneShareConsent,
        bankDestination: {
          bankCode: bankValues.bankCode.trim().toUpperCase(),
          bankName: bankValues.bankName.trim(),
          accountNumber: bankValues.accountNumber,
          accountHolderName: bankValues.accountHolderName.trim(),
        },
      });

      router.push(`/room/${result.roomId}?joined=1`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) {
        changeRoomCode();
        setCodeOrLink("");
        setError("Mã phòng không còn khả dụng. Hãy kiểm tra lại với người tạo phòng.");
        return;
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể tham gia phòng. Phòng có thể đã có đủ hai thành viên.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const changeRoomCode = () => {
    setPreview(null);
    setError("");
    setDisplayName("");
    setPhoneNumber(ROOM_PREVIEW ? "0000000002" : "");
    setPhoneShareConsent(false);
    setTermsAccepted(false);
    setBankValues(process.env.NODE_ENV === "development" && ROOM_PREVIEW ? ROOM_SAMPLE : { bankCode: "", bankName: "", accountNumber: "", accountHolderName: "" });
  };

  const joiningRole = preview?.joiningRole ?? null;

  return (
    <div className="page-stack" data-room-role={joiningRole}>
      <div className="page-breadcrumb">
        <Link href="/">Trang chủ</Link>
        <Icon name="arrow-right" size={12}/>
        <span>Tham gia giao dịch</span>
      </div>

      <div className="join-layout">
        <section className="join-visual">
          <div>
            <Badge tone="success">THAM GIA PHÒNG</Badge>
            <h1>{joiningRole ? "Bạn là " + formatRole(joiningRole).toLowerCase() : "Tham gia bằng mã"}</h1>
            <p>
              Nhập mã do người tạo chia sẻ. Người đầu tiên tham gia
              thành công sẽ nhận vị trí còn trống.
            </p>
          </div>

          <div className="join-visual__steps">
            <div className="join-visual__step">
              <span>1</span> Tìm đúng phòng giao dịch
            </div>
            <div className="join-visual__step">
              <span>2</span> Xem vai trò và điều kiện
            </div>
            <div className="join-visual__step">
              <span>3</span> Xác nhận tham gia
            </div>
          </div>
        </section>

        <Card className="join-form-card">
          {!preview ? (
            <>
              <h2>Nhập mã phòng</h2>
              <p>
                Xem trước thông tin phòng trước khi quyết định tham gia.
                Xem trước không giữ chỗ và không cấp quyền đọc lịch sử phòng.
              </p>

              <form className="stack" onSubmit={lookupRoom}>
                <Field
                  label="Mã phòng hoặc liên kết"
                  name="join-code"
                  disabled={loadingPreview}
                  autoCapitalize="none"
                  spellCheck={false}
                  value={codeOrLink}
                  onChange={(event) => {
                    setCodeOrLink(event.target.value);
                    setError("");
                  }}
                  placeholder="LP-aB3x9 hoặc dán link"
                  hint="Phân biệt chữ hoa và chữ thường trong 5 ký tự sau LP-."
                  leading={<Icon name="link" size={16}/>}
                  required
                />

                {error && (
                  <p className="inline-error" role="alert">{error}</p>
                )}

                <Button
                  block
                  type="submit"
                  disabled={loadingPreview}
                  trailingIcon={<Icon name="arrow-right" size={15}/>}
                >
                  {loadingPreview ? "Đang kiểm tra phòng…" : "Xem trước phòng"}
                </Button>

                <Button
                  block
                  variant="ghost"
                  onClick={() => router.push("/")}
                >
                  Quay lại trang chủ
                </Button>
              </form>
            </>
          ) : (
            <form className="join-result" onSubmit={submitClaim}>
              <div className="panel-title">
                <div>
                  <p className="eyebrow">Mã phòng</p>
                  <h2>Xem thông tin phòng</h2>
                </div>
                <Badge tone="success">Còn một chỗ</Badge>
              </div>

              <div className="room-preview">
                <div className="room-preview__code">
                  <span>MÃ PHÒNG</span>
                  <strong>{preview.roomCode}</strong>
                </div>

                <h3 className="room-preview__title">
                  {preview.terms.title}
                </h3>

                <div className="room-preview__amount">
                  {formatMoney(preview.amount)}
                </div>

                <div className="summary-row">
                  <span>Người tạo</span>
                  <strong>{preview.creator.displayName}</strong>
                </div>

                <div className="summary-row">
                  <span>Vai trò người tạo</span>
                  <strong>{formatRole(preview.creator.role)}</strong>
                </div>

                <div className="summary-row">
                  <span>Vai trò sẽ nhận</span>
                  <strong>{joiningRole ? formatRole(joiningRole) : "—"}</strong>
                </div>

                <div className="summary-row">
                  <span>Phòng tạo lúc</span>
                  <strong>{formatDateTime(preview.createdAt)}</strong>
                </div>

                <div className="summary-row">
                  <span>Hạn thiết lập</span>
                  <strong>{formatDateTime(preview.setupExpiresAt)}</strong>
                </div>
              </div>

              <div className="stack">
                <div>
                  <p className="field__label">Điều kiện giao dịch hiện tại</p>
                  <div className="terms-preview-list">
                    <div>
                      <span>Mô tả</span>
                      <p>{preview.terms.description}</p>
                    </div>
                    {preview.terms.deliveryConditions !== undefined && <div>
                      <span>Điều kiện bàn giao</span>
                      <p>{preview.terms.deliveryConditions}</p>
                    </div>}
                    {preview.terms.deliveryPeriodHours !== undefined && <div>
                      <span>Thời gian bàn giao</span>
                      <p>
                        {preview.terms.deliveryPeriodHours} giờ kể từ khi
                        thanh toán được xác nhận
                      </p>
                    </div>}
                    {preview.terms.inspectionPeriodHours !== undefined && <div>
                      <span>Thời gian kiểm tra</span>
                      <p>
                        {preview.terms.inspectionPeriodHours} giờ kể từ khi
                        người bán xác nhận bàn giao
                      </p>
                    </div>}
                    {preview.terms.additionalTerms && (
                      <div>
                        <span>Điều khoản bổ sung</span>
                        <p>{preview.terms.additionalTerms}</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="divider"/>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(event) => setTermsAccepted(event.target.checked)}
                    required
                  />
                  Tôi xác nhận đã đọc và đồng ý với toàn bộ điều kiện giao dịch ở trên.
                </label>

                <Field
                  label="Tên hiển thị"
                  name="display-name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Tên để đối tác nhận biết"
                  required
                  maxLength={100}
                />

                <Field
                  label="Số điện thoại liên hệ"
                  name="phone-number" readOnly={ROOM_PREVIEW}
                  type="tel"
                  value={phoneNumber}
                  onChange={(event) => setPhoneNumber(event.target.value)}
                  placeholder="Nhập số điện thoại"
                  hint="Thông tin liên hệ chưa được xác minh OTP."
                  required
                />

                {process.env.NODE_ENV === "development" && ROOM_PREVIEW && <SampleProfile buyer={joiningRole==="BUYER"} code={bankValues.bankCode} change={setBankValues}/>}
                {ROOM_PREVIEW ? <p className="notice">Số điện thoại và tài khoản là dữ liệu mẫu. Chỉ nhập tên giả.</p> : (
                <div className="stack">
                  <div>
                    <p className="field__label">Tài khoản ngân hàng cho vai trò {joiningRole ? formatRole(joiningRole) : "của bạn"}</p>
                    <p className="field__hint">
                      Nhập một tài khoản chỉ dành cho phòng này. Tài khoản không dùng làm QR thanh toán; quyền sở hữu chưa được ngân hàng xác minh.
                    </p>
                  </div>
                  <BankDestinationFields
                    idPrefix="claim-room-bank"
                    values={bankValues}
                    onChange={(patch) => setBankValues((current) => ({ ...current, ...patch }))}
                  />
                </div>
                )}

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={phoneShareConsent}
                    onChange={(event) =>
                      setPhoneShareConsent(event.target.checked)
                    }
                  />
                  Tôi đồng ý chia sẻ số điện thoại với người còn lại nếu họ cũng đồng ý.
                </label>
              </div>

              <div className="notice notice--warning">
                <Icon name="info" size={17}/>
                <p>
                  Chỉ người đầu tiên xác nhận thành công mới vào được phòng. Sau đó mã sẽ hết hiệu lực.
                </p>
              </div>

              {error && (
                <p className="inline-error" role="alert">{error}</p>
              )}

              <div className="field-grid">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={changeRoomCode}
                >
                  Đổi mã phòng
                </Button>

                <Button
                  type="submit"
                  disabled={submitting || !termsAccepted}
                >
                  {submitting ? "Đang xác nhận…" : "Đồng ý điều kiện và tham gia"}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}