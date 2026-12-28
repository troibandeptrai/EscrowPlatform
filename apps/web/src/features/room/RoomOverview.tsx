import type { ApiRoomDetail } from "@/domain/api-room";
import { roomDisplayStatus } from "./PaymentPreview";
import { formatDateTime, formatMoney } from "@/lib/format";
import s from "./RoomOverview.module.css";

export function RoomOverview({ room }: { room: ApiRoomDetail }) {
  const accepted = room.participants.filter((p) => p.termsAccepted).length;
  return (
    <aside className={s.summary} aria-label="Tổng quan phòng">
      <section className={s.amount}>
        <div>
          <span>{room.roomCode || "Mã đã thu hồi"}</span>
          <span>{room.participants.length}/2 thành viên</span>
        </div>
        <h2>{room.terms.title}</h2>
        <small>Giá trị giao dịch</small>
        <strong>{formatMoney(room.amount)}</strong>
      </section>
      <RoomProgress members={room.participants.length} accepted={accepted} status={room.status} label={roomDisplayStatus(room).label} />
      <section className={s.card}>
        <h2>Thành viên</h2>
        {(["BUYER", "SELLER"] as const).map((role) => {
          const p = room.participants.find((member) => member.role === role);
          return (
            <div key={role} className={s.member}>
              <b aria-hidden="true">{role === "BUYER" ? "M" : "B"}</b>
              <div>
                <strong>
                  {role === "BUYER" ? "Người mua" : "Người bán"}
                  {p?.isCurrentUser ? " · Bạn" : ""}
                </strong>
                <small>
                  {p
                    ? p.displayName + " · " + (p.termsAccepted ? "Đã đồng ý" : "Chưa đồng ý")
                    : "Chưa tham gia"}
                </small>
              </div>
            </div>
          );
        })}
        <details>
          <summary>Thông tin chi tiết</summary>
          <p>Tạo lúc · {formatDateTime(room.createdAt)}</p>
          {["WAITING_FOR_PARTICIPANT", "TERMS_PENDING", "WAITING_FOR_PAYMENT"].includes(room.status) && (
            <p>Hạn thiết lập · {formatDateTime(room.setupExpiresAt)}</p>
          )}
          {room.participants.map((p) => (
            <p key={p.role}>
              {p.role === "BUYER" ? "Người mua" : "Người bán"} tham gia · {formatDateTime(p.joinedAt)}
            </p>
          ))}
          <p>
            Sử dụng mã · {room.joinCodeClaimedAt ? formatDateTime(room.joinCodeClaimedAt) : "Chưa dùng"}
          </p>
          <p>
            Thu hồi mã · {room.codeReleasedAt ? formatDateTime(room.codeReleasedAt) : "Chưa thu hồi"}
          </p>
        </details>
      </section>
    </aside>
  );
}


export function RoomProgress({members, accepted, status, label}: {
  members: number;
  accepted: number;
  status: ApiRoomDetail["status"];
  label: string;
}) {
  const complete = status === "COMPLETED";
  const paused = status === "DISPUTED";
  const stopped = paused || ["EXPIRED", "CANCELLED"].includes(status);
  const index = complete
    ? 4
    : members < 2
      ? 0
      : accepted < 2
        ? 1
        : ["WAITING_FOR_PAYMENT", "PAYMENT_DETECTED"].includes(status)
          ? 2
          : [
                "AWAITING_RESOLUTION",
                "WAITING_FOR_DELIVERY",
                "INSPECTION",
                "OVERDUE",
                "PAYOUT_PROCESSING",
                "REFUND_PENDING",
              ].includes(status)
            ? 3
            : -1;
  const steps = ["Tham gia phòng", "Đồng ý điều khoản", "Thanh toán", "Xác nhận kết quả"];
  return (
      <section className={s.card}>
        <h2>Tiến trình phòng</h2>
        {!complete && <p className={stopped ? s.pause : s.state}>{label}</p>}
        <ol aria-label="Các bước giao dịch">
          {steps.map((name, i) => {
            const done =
              complete ||
              (i === 0 && members === 2) ||
              (i === 1 && accepted === 2) ||
              (!stopped && i === 2 && index > 2);
            const current = !stopped && !done && index === i;
            return (
              <li key={name} data-done={done} aria-current={current ? "step" : undefined}>
                <span aria-hidden="true">{done ? "✓" : i + 1}</span>
                {name}
                {done && <small>Đã xong</small>}
              </li>
            );
          })}
        </ol>
        {paused && <p>Chỉ người mở được rút tranh chấp. Hai bên vẫn có thể trao đổi.</p>}
      </section>
  );
}
