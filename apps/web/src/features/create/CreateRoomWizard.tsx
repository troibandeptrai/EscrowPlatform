"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/providers/AppProvider";
import type { ParticipantRole } from "@/domain/models";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, TextareaField } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { formatMoney } from "@/lib/format";
import { estimatePrototypeFee } from "@/domain/policies/fee-policy";

export function CreateRoomWizard() {
  const router = useRouter();
  const { createRoom, appMode } = useApp();

  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<ParticipantRole>("BUYER");
  const [amountText, setAmountText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [values, setValues] = useState({
    title: "",
    description: "",
    deliveryConditions: "",
    deliveryPeriodHours: "48",
    inspectionPeriodHours: "24",
    additionalTerms: "",
    displayName: "",
    phoneNumber: "",
    phoneShareConsent: false,
  });

  const [bankValues, setBankValues] = useState({
    bankCode: "",
    bankName: "",
    accountNumber: "",
    accountHolderName: "",
  });
  const [error, setError] = useState("");

  const amount = Number(amountText.replace(/[.,\s]/g, ""));

  const update = (
    key: keyof typeof values,
    value: string,
  ) => {
    setValues((current) => ({
      ...current,
      [key]: value,
    }));
  };

  // Step 1: validate the declared transaction amount.
  const goToTerms = () => {
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Nhập số tiền giao dịch hợp lệ.");
      return;
    }

    if (!Number.isSafeInteger(amount)) {
      setError("Số tiền phải là số nguyên hợp lệ.");
      return;
    }

    setError("");
    setStep(2);
  };

  // Step 2: validate terms and create through the selected repository.
  // In API mode, createRoom delegates to the Backend HTTP adapter.
  // In mock mode, the existing local aggregate remains unchanged.
  const publishTerms = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitting) return;

    if (
      !Number.isFinite(amount)
      || !Number.isSafeInteger(amount)
      || amount <= 0
    ) {
      setError(
        "Số tiền giao dịch không còn hợp lệ. Quay lại bước đầu để kiểm tra.",
      );
      return;
    }

    if (
      !values.title.trim()
      || !values.description.trim()
      || !values.deliveryConditions.trim()
    ) {
      setError(
        "Vui lòng điền tên giao dịch, mô tả và điều kiện bàn giao.",
      );
      return;
    }

    if (!values.displayName.trim()) {
      setError("Nhập tên hiển thị để người còn lại nhận biết bạn.");
      return;
    }

    const phoneDigits = values.phoneNumber.replace(/\D/g, "");

    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      setError("Số điện thoại cần có từ 8 đến 15 chữ số.");
      return;
    }

    if (appMode === "api" && (
      bankValues.bankCode.trim().length < 2
      || bankValues.bankCode.trim().length > 32
      || !/^[A-Za-z0-9._-]+$/.test(bankValues.bankCode.trim())
      || bankValues.bankName.trim().length < 2
      || bankValues.bankName.trim().length > 120
      || !/^\d{6,20}$/.test(bankValues.accountNumber)
      || bankValues.accountHolderName.trim().length < 2
      || bankValues.accountHolderName.trim().length > 120
      || !/^[\p{L}\p{M} .'-]+$/u.test(bankValues.accountHolderName.trim())
    )) {
      setError("Thông tin tài khoản ngân hàng chưa hợp lệ. Kiểm tra mã ngân hàng, tên ngân hàng, số tài khoản và tên chủ tài khoản.");
      return;
    }

    const deliveryHours = Number(values.deliveryPeriodHours);
    const inspectionHours = Number(values.inspectionPeriodHours);

    if (!Number.isSafeInteger(deliveryHours) || deliveryHours < 1) {
      setError(
        "Thời gian bàn giao phải là số giờ nguyên lớn hơn 0.",
      );
      return;
    }

    if (!Number.isSafeInteger(inspectionHours) || inspectionHours < 1) {
      setError(
        "Thời gian kiểm tra phải là số giờ nguyên lớn hơn 0.",
      );
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const roomId = await createRoom({
        role,
        amount,
        title: values.title.trim(),
        description: values.description.trim(),
        deliveryConditions: values.deliveryConditions.trim(),
        deliveryPeriodHours: deliveryHours,
        inspectionPeriodHours: inspectionHours,
        additionalTerms: values.additionalTerms.trim(),
        displayName: values.displayName.trim(),
        phoneNumber: values.phoneNumber.trim(),
        phoneShareConsent: values.phoneShareConsent,
        bankDestination: appMode === "api" ? {
          bankCode: bankValues.bankCode.trim().toUpperCase(),
          bankName: bankValues.bankName.trim(),
          accountNumber: bankValues.accountNumber,
          accountHolderName: bankValues.accountHolderName.trim(),
        } : undefined,
      });

      router.push(`/room/${roomId}?created=1`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : appMode === "api"
            ? "Không thể tạo phòng trên Backend. Hãy thử lại."
            : "Không thể tạo phòng trong dữ liệu mô phỏng. Hãy thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-breadcrumb">
        <Link href="/">Trang chủ</Link>
        <Icon name="arrow-right" size={12} />
        <span>Tạo giao dịch</span>
      </div>

      <SectionHeading
        eyebrow="Tạo phòng giao dịch"
        title="Bắt đầu từ những thông tin cơ bản"
        description="Chọn vai trò và số tiền trước. Sau đó bạn sẽ bổ sung điều kiện để người còn lại xem trước khi tham gia."
      />

      <div className="wizard-layout">
        <div className="wizard-main">
          <Card className="wizard-card">
            <div className="wizard-steps" aria-label={`Bước ${step} trên 2`}>
              <span className={`wizard-step${step === 1 ? " is-active" : " is-done"}`}>
                <i className="wizard-step__number">
                  {step > 1 ? <Icon name="check" size={13} /> : "1"}
                </i>
                Vai trò & số tiền
              </span>

              <span className="wizard-step__line" />

              <span className={`wizard-step${step === 2 ? " is-active" : ""}`}>
                <i className="wizard-step__number">2</i>
                Điều kiện giao dịch
              </span>
            </div>

            {step === 1 ? (
              <>
                <h2>Bạn tham gia với vai trò nào?</h2>
                <p className="wizard-card__lead">
                  Vai trò được giữ cố định trong phòng này. Người tạo phòng
                  không mặc định là người mua hoặc người bán.
                </p>

                <div className="role-select">
                  <button
                    type="button"
                    className={`role-option${role === "BUYER" ? " is-selected" : ""}`}
                    onClick={() => setRole("BUYER")}
                  >
                    <span className="role-option__icon">
                      <Icon name="shopping-bag" size={19} />
                    </span>
                    <span className="role-option__copy">
                      <strong>Người mua</strong>
                      <span>
                        Bạn là người thanh toán và kiểm tra hàng theo thỏa thuận.
                      </span>
                    </span>
                    {role === "BUYER" && (
                      <span className="role-option__check">
                        <Icon name="check-circle" size={17} />
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    className={`role-option${role === "SELLER" ? " is-selected" : ""}`}
                    onClick={() => setRole("SELLER")}
                  >
                    <span className="role-option__icon">
                      <Icon name="store" size={19} />
                    </span>
                    <span className="role-option__copy">
                      <strong>Người bán</strong>
                      <span>
                        Bạn là người bàn giao sản phẩm hoặc dịch vụ.
                      </span>
                    </span>
                    {role === "SELLER" && (
                      <span className="role-option__check">
                        <Icon name="check-circle" size={17} />
                      </span>
                    )}
                  </button>
                </div>

                <div className="field" style={{ marginTop: 24 }}>
                  <label className="field__label" htmlFor="transaction-amount">
                    Số tiền giao dịch <span className="required-mark">*</span>
                  </label>

                  <div className="amount-input">
                    <input
                      id="transaction-amount"
                      className="input"
                      inputMode="numeric"
                      value={amountText}
                      onChange={(event) =>
                        setAmountText(
                          event.target.value.replace(/[^0-9.,\s]/g, ""),
                        )
                      }
                      placeholder="Nhập số tiền"
                    />
                    <span>VNĐ</span>
                  </div>

                  <p className="field__hint">
                    Số tiền sẽ được hiển thị cho cả hai bên trước khi xác nhận điều kiện.
                  </p>
                </div>

                {error && (
                  <p className="inline-error" role="alert">
                    {error}
                  </p>
                )}

                <div className="wizard-actions">
                  <Button
                    variant="ghost"
                    onClick={() => router.push("/")}
                    leadingIcon={<Icon name="arrow-left" size={15} />}
                  >
                    Quay lại
                  </Button>

                  <Button
                    onClick={goToTerms}
                    trailingIcon={<Icon name="arrow-right" size={15} />}
                  >
                    Tiếp tục
                  </Button>
                </div>
              </>
            ) : (
              <form onSubmit={publishTerms}>
                <h2>Thiết lập điều kiện giao dịch</h2>

                <p className="wizard-card__lead">
                  Người còn lại sẽ xem toàn bộ điều kiện này và phải chấp nhận
                  cùng phiên bản trước khi thanh toán.
                </p>

                <div className="stack">
                  <div className="field-grid">
                    <Field
                      label="Tên hiển thị của bạn"
                      name="displayName"
                      value={values.displayName}
                      onChange={(event) => update("displayName", event.target.value)}
                      placeholder="Tên để đối tác nhận biết"
                      required
                      maxLength={50}
                    />

                    <Field
                      label="Số điện thoại liên hệ"
                      name="phoneNumber"
                      type="tel"
                      value={values.phoneNumber}
                      onChange={(event) => update("phoneNumber", event.target.value)}
                      placeholder="Số điện thoại (chưa xác minh)"
                      required
                    />
                  </div>

                  {appMode === "api" && (
                    <div className="stack">
                      <div>
                        <h3>Thông tin tài khoản ngân hàng của bạn</h3>
                        <p className="field__hint">
                          Tài khoản này chỉ gắn với phòng hiện tại. Người mua dùng làm đích hoàn tiền trong tương lai; người bán dùng làm đích nhận payout trong tương lai. Chưa có xác minh quyền sở hữu tài khoản.
                        </p>
                      </div>
                      <div className="field-grid">
                        <Field
                          label="Mã ngân hàng / BIN"
                          name="bankCode"
                          value={bankValues.bankCode}
                          onChange={(event) => setBankValues((current) => ({ ...current, bankCode: event.target.value.toUpperCase() }))}
                          placeholder="Ví dụ: mã định danh ngân hàng"
                          required
                          maxLength={32}
                          autoComplete="off"
                        />
                        <Field
                          label="Tên ngân hàng"
                          name="bankName"
                          value={bankValues.bankName}
                          onChange={(event) => setBankValues((current) => ({ ...current, bankName: event.target.value }))}
                          placeholder="Nhập tên ngân hàng"
                          required
                          maxLength={120}
                          autoComplete="off"
                        />
                      </div>
                      <div className="field-grid">
                        <Field
                          label="Số tài khoản"
                          name="bankAccountNumber"
                          value={bankValues.accountNumber}
                          onChange={(event) => setBankValues((current) => ({ ...current, accountNumber: event.target.value.replace(/\D/g, "").slice(0, 20) }))}
                          placeholder="6–20 chữ số"
                          inputMode="numeric"
                          autoComplete="off"
                          required
                          maxLength={20}
                        />
                        <Field
                          label="Tên chủ tài khoản"
                          name="bankAccountHolderName"
                          value={bankValues.accountHolderName}
                          onChange={(event) => setBankValues((current) => ({ ...current, accountHolderName: event.target.value }))}
                          placeholder="Nhập đúng tên chủ tài khoản"
                          required
                          maxLength={120}
                          autoComplete="off"
                        />
                      </div>
                      <p className="fine-print">
                        Dữ liệu số tài khoản và tên chủ tài khoản được mã hóa trước khi lưu. Giao diện chỉ hiển thị thông tin đã che sau khi tạo phòng.
                      </p>
                    </div>
                  )}

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={values.phoneShareConsent}
                      onChange={(event) =>
                        setValues((current) => ({
                          ...current,
                          phoneShareConsent: event.target.checked,
                        }))
                      }
                    />
                    Tôi đồng ý chia sẻ số điện thoại với người còn lại nếu họ cũng đồng ý.
                  </label>

                  <Field
                    label="Tên giao dịch"
                    name="title"
                    value={values.title}
                    onChange={(event) => update("title", event.target.value)}
                    placeholder="Ví dụ: Mua bàn phím cơ Keychron"
                    required
                    maxLength={100}
                  />

                  <TextareaField
                    label="Mô tả sản phẩm hoặc dịch vụ"
                    name="description"
                    value={values.description}
                    onChange={(event) => update("description", event.target.value)}
                    placeholder="Mô tả rõ sản phẩm, tình trạng, phiên bản hoặc phạm vi dịch vụ..."
                    required
                    maxLength={1200}
                  />

                  <TextareaField
                    label="Điều kiện bàn giao"
                    name="deliveryConditions"
                    value={values.deliveryConditions}
                    onChange={(event) => update("deliveryConditions", event.target.value)}
                    placeholder="Người bán cần bàn giao những gì? Cách thức bàn giao?"
                    required
                    maxLength={1200}
                  />

                  <div className="field-grid">
                    <Field
                      label="Thời gian bàn giao"
                      name="deliveryPeriodHours"
                      type="number"
                      min={1}
                      value={values.deliveryPeriodHours}
                      onChange={(event) => update("deliveryPeriodHours", event.target.value)}
                      hint="Tính từ khi thanh toán được xác nhận."
                      required
                    />

                    <Field
                      label="Thời gian kiểm tra"
                      name="inspectionPeriodHours"
                      type="number"
                      min={1}
                      value={values.inspectionPeriodHours}
                      onChange={(event) => update("inspectionPeriodHours", event.target.value)}
                      hint="Bắt đầu khi người bán xác nhận bàn giao."
                      required
                    />
                  </div>

                  <TextareaField
                    label="Điều khoản bổ sung"
                    name="additionalTerms"
                    value={values.additionalTerms}
                    onChange={(event) => update("additionalTerms", event.target.value)}
                    placeholder="Điều kiện khác mà hai bên muốn ghi nhận (không bắt buộc)..."
                    maxLength={1200}
                  />
                </div>

                {error && (
                  <p className="inline-error" role="alert">
                    {error}
                  </p>
                )}

                <div className="wizard-actions">
                  <Button
                    variant="ghost"
                    disabled={submitting}
                    onClick={() => setStep(1)}
                    leadingIcon={<Icon name="arrow-left" size={15} />}
                  >
                    Quay lại
                  </Button>

                  <Button
                    type="submit"
                    disabled={submitting}
                    trailingIcon={<Icon name="arrow-right" size={15} />}
                  >
                    {submitting
                      ? "Đang tạo phòng…"
                      : "Tạo phòng và công bố điều kiện"}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>

        <aside className="wizard-side">
          <Card className="side-summary">
            <h3>Tóm tắt giao dịch</h3>

            <div className="summary-row">
              <span>Vai trò của bạn</span>
              <strong>{role === "BUYER" ? "Người mua" : "Người bán"}</strong>
            </div>

            <div className="summary-row">
              <span>Số tiền</span>
              <strong>{amount > 0 ? formatMoney(amount) : "Chưa nhập"}</strong>
            </div>

            {appMode === "mock" ? (
              <>
                <div className="summary-row">
                  <span>Phí trung gian mẫu</span>
                  <strong>
                    {amount > 0 ? formatMoney(estimatePrototypeFee(amount)) : "—"}
                  </strong>
                </div>
                <p className="fine-print">
                  Mức phí 1%, tối thiểu 1.000đ và tối đa 50.000đ chỉ là cấu hình
                  minh họa để kiểm thử UI; chưa phải biểu phí đã chốt.
                </p>
              </>
            ) : (
              <div className="summary-row">
                <span>Phí giao dịch</span>
                <strong>Chưa được Backend xác định</strong>
              </div>
            )}
          </Card>

          <div className="notice notice--info">
            <Icon name="clock" size={17} />
            <p>
              {appMode === "mock"
                ? "Sau khi tạo phòng, có 1 giờ để người còn lại tham gia, hai bên thống nhất điều kiện và người mua hoàn thành thanh toán mô phỏng."
                : "Backend quản lý thời hạn thiết lập phòng. Luồng thanh toán thật chưa được tích hợp."}
            </p>
          </div>

          <div className="notice notice--warning">
            <Icon name="shield-check" size={17} />
            <p>
              Hệ thống hiện chưa kết nối ngân hàng hoặc payOS. Không nhập thông tin thanh toán thật.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}