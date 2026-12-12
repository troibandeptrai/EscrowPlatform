"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import type { BankDestinationInput, RoomStatus } from "@/domain/models";
import { formatDateTime } from "@/lib/format";
import { ApiError } from "@/infrastructure/http/api-client";
import { BankDestinationFields } from "@/features/bank/BankDestinationFields";
import {
  bankDestinationApi,
  type MyBankDestinationResponse,
} from "@/infrastructure/http/bank-destination-api";

interface BankDestinationPanelProps {
  roomId: string;
  roomStatus: RoomStatus;
}

const EMPTY_BANK_DESTINATION_VALUES: BankDestinationInput = {
  bankCode: "",
  bankName: "",
  accountNumber: "",
  accountHolderName: "",
};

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
  const [draft, setDraft] = useState<{ roomId: string; values: BankDestinationInput }>({
    roomId,
    values: EMPTY_BANK_DESTINATION_VALUES,
  });
  const values = draft.roomId === roomId ? draft.values : EMPTY_BANK_DESTINATION_VALUES;
  const [saving, setSaving] = useState(false);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [formError, setFormError] = useState<{ roomId: string; message: string } | null>(null);
  const error = formError?.roomId === roomId ? formError.message : loadError;
  const canEditSavedDestination = roomStatus === "WAITING_FOR_PARTICIPANT";
  const editing = editingRoomId === roomId && canEditSavedDestination;

  const updateValues = (patch: Partial<BankDestinationInput>) => {
    setDraft((current) => ({
      roomId,
      values: {
        ...(current.roomId === roomId ? current.values : EMPTY_BANK_DESTINATION_VALUES),
        ...patch,
      },
    }));
  };

  const resetDraft = () => {
    setDraft({ roomId, values: { ...EMPTY_BANK_DESTINATION_VALUES } });
  };

  useEffect(() => {
    let active = true;
    bankDestinationApi.getMine(roomId)
      .then((result) => {
        if (active) setLoadState({ roomId, status: "loaded", data: result });
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadState({
            roomId,
            status: "error",
            error: cause instanceof Error ? cause.message : "Không thể tải tài khoản ngân hàng.",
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
      setFormError({ roomId, message: "Vui lòng chọn ngân hàng và kiểm tra số tài khoản, tên chủ tài khoản." });
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const input: BankDestinationInput = {
        bankCode: values.bankCode.trim(),
        bankName: values.bankName.trim(),
        accountNumber: values.accountNumber,
        accountHolderName: values.accountHolderName.trim(),
      };
      const result = editing
        ? await bankDestinationApi.updateMine(roomId, input)
        : await bankDestinationApi.createMine(roomId, input);

      setLoadState({ roomId, status: "loaded", data: result });
      setEditingRoomId(null);
      resetDraft();
    } catch (cause) {
      if (editing && cause instanceof ApiError && [404, 405].includes(cause.status)) {
        setFormError({
          roomId,
          message: "Giao diện chỉnh sửa đã sẵn sàng, nhưng Backend chưa triển khai API PATCH. Chưa có thông tin nào được thay đổi.",
        });
      } else {
        setFormError({
          roomId,
          message: cause instanceof Error ? cause.message : "Không thể lưu tài khoản ngân hàng.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const roleLabel = data?.role === "BUYER" ? "Người mua" : "Người bán";
  const showForm = Boolean(
    data && (editing || (!data.destination && data.canAddDestination)),
  );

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
      ) : null}

      {data?.destination && !editing && (
        <div className="stack">
          <div className="summary-row"><span>Vai trò</span><strong>{roleLabel}</strong></div>
          <div className="summary-row"><span>Ngân hàng</span><strong>{data.destination.bankName}</strong></div>
          <div className="summary-row"><span>Số tài khoản</span><strong>{data.destination.accountNumberMasked}</strong></div>
          <div className="summary-row"><span>Chủ tài khoản</span><strong>{data.destination.accountHolderNameMasked}</strong></div>
          <p className="fine-print">
            Đã lưu lúc {formatDateTime(data.destination.createdAt)}. Số tài khoản và tên chủ tài khoản đầy đủ không được trả về trong API đọc thông thường.
          </p>
          {canEditSavedDestination ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetDraft();
                setFormError(null);
                setEditingRoomId(roomId);
              }}
            >
              Chỉnh sửa tài khoản
            </Button>
          ) : (
            <p className="fine-print">Tài khoản được khóa sau khi người còn lại tham gia. Thay đổi sau thời điểm này cần quy trình xác minh riêng.</p>
          )}
        </div>
      )}

      {!loading && data && !data.destination && data.canAddDestination && (
        <div className="notice notice--info">
          <Icon name="shield-check" size={16}/>
          <p>
            {roomStatus === "WAITING_FOR_PARTICIPANT"
              ? "Bổ sung tài khoản cho participant đã tạo phòng trước khi người còn lại tham gia."
              : "Phòng được tạo trước FE-4A; bạn có thể bổ sung tài khoản một lần khi đang chờ thanh toán."}
          </p>
        </div>
      )}

      {showForm && (
        <form className="stack bank-destination-edit-form" onSubmit={submit}>
          {editing && (
            <div className="notice notice--info">
              <Icon name="shield-check" size={16}/>
              <p>
                Vì lý do bảo mật, hệ thống không thể hiển thị đầy đủ số tài khoản và tên chủ tài khoản hiện tại. Hãy nhập lại thông tin mới để thay thế.
              </p>
            </div>
          )}
          <BankDestinationFields
            idPrefix={`${roomId}-bank-destination`}
            values={values}
            onChange={updateValues}
            disabled={saving}
          />
          <div className="field-grid">
            {editing && (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setEditingRoomId(null);
                  setFormError(null);
                  resetDraft();
                }}
              >
                Hủy chỉnh sửa
              </Button>
            )}
            <Button type="submit" disabled={saving}>
              {saving
                ? "Đang lưu..."
                : editing
                  ? "Lưu thay đổi"
                  : "Lưu tài khoản cho phòng này"}
            </Button>
          </div>
        </form>
      )}

      {!loading && data && !data.destination && !data.canAddDestination && (
        <div className="notice notice--warning">
          <Icon name="info" size={16}/>
          <p>Chưa có tài khoản ngân hàng cho participant này và trạng thái phòng hiện tại không cho phép bổ sung.</p>
        </div>
      )}

      {error && <p className="inline-error" role="alert">{error}</p>}
    </Card>
  );
}
