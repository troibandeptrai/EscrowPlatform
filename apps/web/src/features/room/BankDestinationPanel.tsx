"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import type { RoomStatus } from "@/domain/models";
import { formatDateTime } from "@/lib/format";
import {
  bankDestinationApi,
  type MyBankDestinationResponse,
} from "@/infrastructure/http/bank-destination-api";

interface BankDestinationPanelProps {
  roomId: string;
  roomStatus: RoomStatus;
}

const EMPTY_BANK_DESTINATION_VALUES = {
  bankCode: "",
  bankName: "",
  accountNumber: "",
  accountHolderName: "",
};

type BankDestinationFormValues = typeof EMPTY_BANK_DESTINATION_VALUES;

type BankDestinationLoadState =
  | { roomId: string; status: "loading" }
  | { roomId: string; status: "loaded"; data: MyBankDestinationResponse }
  | { roomId: string; status: "error"; error: string };

export function BankDestinationPanel({ roomId, roomStatus }: BankDestinationPanelProps) {
  const [loadState, setLoadState] = useState<BankDestinationLoadState>({
    roomId,
    status: "loading",
  });
  const data =
    loadState.roomId === roomId && loadState.status === "loaded"
      ? loadState.data
      : null;
  const loading = loadState.roomId !== roomId || loadState.status === "loading";
  const loadError =
    loadState.roomId === roomId && loadState.status === "error"
      ? loadState.error
      : "";
  const [draft, setDraft] = useState<{ roomId: string; values: BankDestinationFormValues }>({
    roomId,
    values: EMPTY_BANK_DESTINATION_VALUES,
  });
  const values = draft.roomId === roomId ? draft.values : EMPTY_BANK_DESTINATION_VALUES;
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<{ roomId: string; message: string } | null>(null);
  const error = formError?.roomId === roomId ? formError.message : loadError;

  const updateValues = (patch: Partial<BankDestinationFormValues>) => {
    setDraft((current) => ({
      roomId,
      values: {
        ...(current.roomId === roomId ? current.values : EMPTY_BANK_DESTINATION_VALUES),
        ...patch,
      },
    }));
  };

  useEffect(() => {
    let active = true;
    bankDestinationApi.getMine(roomId)
      .then((result) => {
        if (active) setLoadState({ roomId, status: "loaded", data: result });
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadState({ roomId, status: "error", error: 
cause instanceof Error ? cause.message : "Không thể tải tài khoản ngân hàng."
 });
        }
      });
    return () => { active = false; };
  }, [roomId]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (
      values.bankCode.trim().length < 2
      || values.bankCode.trim().length > 32
      || !/^[A-Za-z0-9._-]+$/.test(values.bankCode.trim())
      || values.bankName.trim().length < 2
      || values.bankName.trim().length > 120
      || !/^\d{6,20}$/.test(values.accountNumber)
      || values.accountHolderName.trim().length < 2
      || values.accountHolderName.trim().length > 120
      || !/^[\p{L}\p{M} .'-]+$/u.test(values.accountHolderName.trim())
    ) {
      setFormError({ roomId, message: "Thông tin tài khoản ngân hàng chưa hợp lệ." });
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const result = await bankDestinationApi.createMine(roomId, {
        bankCode: values.bankCode.trim().toUpperCase(),
        bankName: values.bankName.trim(),
        accountNumber: values.accountNumber,
        accountHolderName: values.accountHolderName.trim(),
      });
      setLoadState({ roomId, status: "loaded", data: result });
      setDraft((current) => current.roomId === roomId ? { roomId, values: EMPTY_BANK_DESTINATION_VALUES } : current);
    } catch (cause) {
      setFormError({ roomId, message: cause instanceof Error ? cause.message : "Không thể lưu tài khoản ngân hàng." });
    } finally {
      setSaving(false);
    }
  };

  const roleLabel = data?.role === "BUYER" ? "Người mua" : "Người bán";

  return (
    <Card className="card--md">
      <div className="panel-title">
        <div>
          <h2>Tài khoản ngân hàng theo phòng</h2>
          <p>Chỉ hiển thị thông tin của participant hiện tại.</p>
        </div>
        <Badge tone={data?.destination ? "success" : "warning"}>
          {data?.destination ? "Đã lưu" : "Theo phòng"}
        </Badge>
      </div>

      {loading ? (
        <p className="muted">Đang tải thông tin tài khoản của bạn...</p>
      ) : data?.destination ? (
        <div className="stack">
          <div className="summary-row"><span>Vai trò</span><strong>{roleLabel}</strong></div>
          <div className="summary-row"><span>Ngân hàng</span><strong>{data.destination.bankName}</strong></div>
          <div className="summary-row"><span>Mã ngân hàng</span><strong>{data.destination.bankCode}</strong></div>
          <div className="summary-row"><span>Số tài khoản</span><strong>{data.destination.accountNumberMasked}</strong></div>
          <div className="summary-row"><span>Chủ tài khoản</span><strong>{data.destination.accountHolderNameMasked}</strong></div>
          <p className="fine-print">Đã lưu lúc {formatDateTime(data.destination.createdAt)}. Thông tin đầy đủ không được trả về trong API đọc thông thường.</p>
        </div>
      ) : data?.canAddDestination ? (
        <form className="stack" onSubmit={submit}>
          <div className="notice notice--info">
            <Icon name="shield-check" size={16}/>
            <p>
              {roomStatus === "WAITING_FOR_PARTICIPANT"
                ? "Bổ sung tài khoản cho participant đã tạo phòng trước khi người còn lại tham gia."
                : "Phòng được tạo trước FE-4A; bạn có thể bổ sung tài khoản một lần khi đang chờ thanh toán."}
            </p>
          </div>
          <div className="field-grid">
            <Field label="Mã ngân hàng / BIN" name="bankCode" value={values.bankCode} onChange={(event) => updateValues({ bankCode: event.target.value.toUpperCase() })} required maxLength={32} autoComplete="off" />
            <Field label="Tên ngân hàng" name="bankName" value={values.bankName} onChange={(event) => updateValues({ bankName: event.target.value })} required maxLength={120} autoComplete="off" />
          </div>
          <div className="field-grid">
            <Field label="Số tài khoản" name="bankAccountNumber" value={values.accountNumber} onChange={(event) => updateValues({ accountNumber: event.target.value.replace(/\D/g, "").slice(0, 20) })} inputMode="numeric" required maxLength={20} autoComplete="off" />
            <Field label="Tên chủ tài khoản" name="bankAccountHolderName" value={values.accountHolderName} onChange={(event) => updateValues({ accountHolderName: event.target.value })} required maxLength={120} autoComplete="off" />
          </div>
          <p className="fine-print">Số tài khoản và tên chủ tài khoản được mã hóa bằng AES-256-GCM trước khi lưu. Không có xác minh quyền sở hữu từ ngân hàng trong FE-4A.</p>
          <Button type="submit" disabled={saving}>
            {saving ? "Đang lưu..." : "Lưu tài khoản cho phòng này"}
          </Button>
        </form>
      ) : (
        <div className="notice notice--warning">
          <Icon name="info" size={16}/>
          <p>Chưa có tài khoản ngân hàng cho participant này và trạng thái phòng hiện tại không cho phép bổ sung.</p>
        </div>
      )}

      {error && <p className="inline-error" role="alert">{error}</p>}
    </Card>
  );
}
