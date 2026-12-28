import type { ApiRoomDetail } from "@/domain/api-room";
import type { ParticipantRole } from "@/domain/models";
import { estimatePrototypeFee } from "@/domain/policies/fee-policy";
import { ROOM_STATUS_META } from "@/domain/rules";
import { ROOM_PREVIEW } from "@/lib/app-runtime";
import s from "./PaymentPreview.module.css";

export function roomDisplayStatus(room: ApiRoomDetail) {
  const base = ROOM_STATUS_META[room.status];
  if (room.interactionAllowed || !["WAITING_FOR_PAYMENT", "PAYMENT_DETECTED"].includes(room.status))
    return base;
  if (room.paymentHint === "FAILED") return { label: "Thanh toán không thành công", tone: "danger" as const };
  if (room.paymentHint === "EXPIRED") return { label: "Yêu cầu thanh toán đã hết hạn", tone: "warning" as const };
  if (room.paymentHint === "VERIFYING") return ROOM_STATUS_META.PAYMENT_DETECTED;
  return base;
}

export function paymentLabel(room: ApiRoomDetail, role: ParticipantRole, ready: boolean) {
  if (room.status === "EXPIRED") return "Phòng đã hết hạn";
  if (room.status === "CANCELLED") return "Phòng đã hủy";
  if (room.status === "COMPLETED") return "Phòng đã hoàn tất";
  if (!ready) return room.participants.length < 2
    ? "Chờ người còn lại vào phòng." : "Hai bên cần đồng ý điều khoản.";
  if (room.status === "DISPUTED") return "Tạm dừng do tranh chấp";
  if (room.interactionAllowed) return ROOM_PREVIEW ? "Đã xác nhận thanh toán mẫu" : "Đã xác nhận thanh toán";
  if (room.status === "AWAITING_RESOLUTION") return "Đang xác minh thanh toán";
  if (room.status !== "WAITING_FOR_PAYMENT" || (room.paymentHint && room.paymentHint !== "PENDING"))
    return roomDisplayStatus(room).label;
  return role === "BUYER" ? "Chờ thanh toán" : "Đang chờ người mua thanh toán";
}

const money = (amount: number) => amount.toLocaleString("vi-VN") + " ₫";

export function PaymentPreview({ room, role, label }: {
  room: ApiRoomDetail; role: ParticipantRole; label: string;
}) {
  const buyer = role === "BUYER";
  const fee = estimatePrototypeFee(room.amount);
  const pending = !room.interactionAllowed && room.status === "WAITING_FOR_PAYMENT"
    && (room.paymentHint == null || room.paymentHint === "PENDING");
  return (
    <article className={s.sheet} aria-label="Chi tiết thanh toán">
      <small>{ROOM_PREVIEW ? "MÔ PHỎNG · " : ""}{buyer ? "NGƯỜI MUA" : "NGƯỜI BÁN"}</small>
      <h2 aria-live="polite">{label}</h2>
      {process.env.NODE_ENV === "development" && ROOM_PREVIEW && buyer && pending && (
        <div className={s.preview}>
          <div role="img" aria-label="Khung QR minh họa" className={s.frame}>
            <span>QR MẪU</span>
          </div>
          <div><strong>Chỉ để xem trước</strong>
            <p>Khung này không quét được. Không chuyển tiền.</p>
          </div>
        </div>
      )}
      <dl className={s.amounts}>
        <div><dt>Giá trị giao dịch</dt><dd>{money(room.amount)}</dd></div>
        {process.env.NODE_ENV === "development" && ROOM_PREVIEW && buyer && <>
          <div><dt>Phí trung gian ước tính</dt><dd>{money(fee)}</dd></div>
          <div className={s.total}><dt>Tổng tiền mẫu</dt><dd>{money(room.amount + fee)}</dd></div>
        </>}
      </dl>
      {pending && !buyer && <p>Người bán không cần thanh toán.</p>}
      {pending && <small>Trạng thái tự cập nhật khi hệ thống có kết quả.</small>}
    </article>
  );
}
