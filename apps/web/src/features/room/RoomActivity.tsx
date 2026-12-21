"use client";

import { useState, type ReactNode } from "react";
import type { ApiRoomDetail } from "@/domain/api-room";
import { ROOM_STATUS_META } from "@/domain/rules";
import { DisputePanel } from "../disputes/DisputePanel";
import { RoomChat } from "./RoomChat";
import { completionSummary } from "./completionSummary";
import styles from "./RoomActivity.module.css";

const views = ["Trao đổi", "Điều khoản", "Thanh toán", "Hoạt động"] as const;

export function RoomActivity({ room, demoStep }: { room: ApiRoomDetail; demoStep?: ReactNode }) {
  const [selected, setView] = useState<(typeof views)[number]>("Trao đổi");
  const [unread, setUnread] = useState(0);
  const role = room.participants.find((p) => p.isCurrentUser)?.role;
  if (!role) return <p role="alert">Không xác định được thành viên trong phòng.</p>;
  const accepted = room.participants.filter((p) => p.termsAccepted).length;
  const terms = room.terms;
  const status = ROOM_STATUS_META[room.status].label;
  const closed = ["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status);
  const unlocked = room.interactionAllowed && room.participants.length === 2 && accepted === 2;
  const locked = !closed && !unlocked;
  const view = locked && selected === "Trao đổi"
    ? (accepted < 2 ? "Điều khoản" : "Thanh toán")
    : selected;
  const hint = room.participants.length < 2 ? "Chờ người còn lại vào phòng."
    : accepted < 2 ? "Hai bên cần đồng ý điều khoản."
    : room.status === "PAYMENT_DETECTED" ? "Đã phát hiện thanh toán. Chờ hệ thống xác minh."
    : role === "BUYER" ? "Chờ hệ thống xác nhận thanh toán của bạn."
    : "Chờ hệ thống xác nhận thanh toán của người mua.";
  const timing = completionSummary(room.createdAt, room.completedAt);
  const paymentText =
    room.status === "DISPUTED"
      ? "Hai bên có thể tiếp tục trao đổi trong phòng."
      : room.status === "WAITING_FOR_PAYMENT"
        ? role === "BUYER"
          ? "Đến bước thanh toán mẫu."
          : "Đang chờ người mua."
        : room.status === "PAYMENT_DETECTED"
          ? "Đang xác minh. Chưa có kết quả cuối cùng."
          : room.status === "AWAITING_RESOLUTION" && demoStep
            ? "Thanh toán đã xác nhận (mô phỏng)"
            : closed
              ? "Phòng đã đóng. Chỉ có thể xem lại thông tin."
              : status;
  return (
    <div className={styles.activity}>
      {closed && (
        <section className={styles.finish} aria-label="Kết quả phòng">
          <small>KẾT QUẢ PHÒNG</small>
          <h2>{room.status === "COMPLETED" ? "Giao dịch đã hoàn tất" : status}</h2>
          <p>
            {terms.title} · {room.amount.toLocaleString("vi-VN")} ₫
          </p>
          {room.status === "COMPLETED" &&
            (timing ? (
              <dl className={styles.timing}>
                <div>
                  <dt>Hoàn tất lúc</dt>
                  <dd>
                    <time dateTime={timing.iso}>{timing.label}</time>
                  </dd>
                </div>
                <div>
                  <dt>Tổng thời gian giao dịch</dt>
                  <dd>{timing.duration}</dd>
                </div>
              </dl>
            ) : (
              <p>Chưa có dữ liệu về thời điểm hoàn tất.</p>
            ))}
          <p>Bạn có thể xem lại tin nhắn và điều khoản đã đồng ý.</p>
          <button type="button" onClick={() => setView("Hoạt động")}>
            Xem lịch sử hoạt động →
          </button>
        </section>
      )}
      {!closed && (
        <div className={styles.progress} aria-live="polite">
          <strong>{status}</strong>
          <span>{accepted}/2 bên đã đồng ý điều khoản</span>
        </div>
      )}
      {locked && <section className={styles.gate} role="status">
        <strong>{hint}</strong>
        <p>Chat, mở tranh chấp, hoàn tất và hoàn tiền chỉ khả dụng sau khi cả hai đồng ý điều khoản và thanh toán được xác nhận.</p>
      </section>}
      <div className={styles.switcher} role="group" aria-label="Nội dung phòng">
        {views.map((label) => (
          <button
            key={label}
            disabled={locked && label === "Trao đổi"}
            type="button"
            aria-label={label}
            aria-pressed={label === view}
            onClick={() => setView(label)}
          >
            {label}
            {label === "Trao đổi" && unread > 0 && view !== "Trao đổi" && (
              <span className={styles.badge} aria-hidden="true">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </button>
        ))}
      </div>
      {!locked && unread > 0 && view !== "Trao đổi" && (
        <button className={styles.notice} type="button" onClick={() => setView("Trao đổi")}>
          <span role="status">{unread} tin chưa đọc · Xem trao đổi</span>
        </button>
      )}
      {unlocked && room.status !== "WAITING_FOR_PAYMENT" && demoStep}
      {!closed && (unlocked || room.status === "DISPUTED") && <DisputePanel role={role} roomId={room.roomId} />}
      <div hidden={view !== "Trao đổi" && view !== "Hoạt động"}>
        {(!locked || view === "Hoạt động") && <RoomChat
          roomId={room.roomId}
          shown={view === "Trao đổi"}
          history={view === "Hoạt động"}
          onUnread={setUnread}
          closed={closed || locked}
        />}
      </div>
      <section className={styles.panel} hidden={view !== "Điều khoản"}>
        <small>
          {room.roomCode ?? "Phòng giao dịch"} · {accepted}/2 bên đã đồng ý
        </small>
        <h2>{terms.title}</h2>
        <p>{terms.description}</p>
        {terms.deliveryConditions && <p>Điều kiện bàn giao · {terms.deliveryConditions}</p>}
        {terms.deliveryPeriodHours != null && (
          <p>Thời gian bàn giao · {terms.deliveryPeriodHours} giờ kể từ khi thanh toán được xác nhận</p>
        )}
        {terms.inspectionPeriodHours != null && (
          <p>
            Thời gian kiểm tra · {terms.inspectionPeriodHours} giờ kể từ khi người bán xác nhận bàn giao
          </p>
        )}
        <h3>Điều khoản bổ sung</h3>
        <p>{terms.additionalTerms || "Không có"}</p>
      </section>
      <section className={styles.panel} hidden={view !== "Thanh toán"}>
        <small>Trạng thái phòng · Mô phỏng</small>
        <h2>{room.status === "DISPUTED" ? "Tạm dừng do tranh chấp" : status}</h2>
        <div className={styles.value}>
          <small>Giá trị giao dịch</small>
          <strong>{room.amount.toLocaleString("vi-VN")} ₫</strong>
        </div>
        {paymentText !== status && <p>{paymentText}</p>}
        {accepted === 2 && room.status === "WAITING_FOR_PAYMENT" && demoStep}

        <p>Không tạo mã QR hoặc chuyển tiền thật.</p>
      </section>
    </div>
  );
}
