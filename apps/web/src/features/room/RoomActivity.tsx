"use client";

import { useState, type ReactNode } from "react";
import type { ApiRoomDetail } from "@/domain/api-room";
import { PaymentPreview, paymentLabel, roomDisplayStatus } from "./PaymentPreview";
import { DisputePanel } from "../disputes/DisputePanel";
import { RoomChat } from "./RoomChat";
import { completionSummary } from "./completionSummary";
import styles from "./RoomActivity.module.css";

const views = ["Trao đổi", "Điều khoản", "Thanh toán", "Hoạt động"] as const;

export function RoomActivity({ room, demoStep, children }: { room: ApiRoomDetail; demoStep?: ReactNode; children?: ReactNode }) {
  const [selected, setView] = useState<(typeof views)[number]>("Trao đổi");
  const [unread, setUnread] = useState(0);
  const role = room.participants.find((p) => p.isCurrentUser)?.role;
  if (!role) return <p role="alert">Không xác định được thành viên trong phòng.</p>;
  const accepted = room.participants.filter((p) => p.termsAccepted).length;
  const terms = room.terms;
  const status = roomDisplayStatus(room).label;
  const closed = ["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status);
  const unlocked = room.interactionAllowed && room.participants.length === 2 && accepted === 2;
  const locked = !closed && !unlocked;
  const view = (locked && selected === "Trao đổi") || (selected === "Thanh toán" && accepted < 2)
    ? (accepted < 2 ? "Điều khoản" : "Thanh toán")
    : selected;
  const ready = accepted === 2 && room.participants.length === 2;
  const hint = paymentLabel(room, role, ready);
  const timing = completionSummary(room.createdAt, room.completedAt ?? room.endedAt ?? null);
  return (
    <div className={styles.activity}>
      {closed && (
        <section className={styles.finish} aria-label="Kết quả phòng">
          <small>KẾT QUẢ PHÒNG</small>
          <h2>{room.status === "COMPLETED" ? "Giao dịch đã hoàn tất" : status}</h2>
          <p>
            {terms.title} · {room.amount.toLocaleString("vi-VN")} ₫
          </p>
          <p>Vai trò của bạn · {role === "BUYER" ? "Người mua" : "Người bán"}</p>
          {timing ? (
              <dl className={styles.timing}>
                <div>
                  <dt>{room.status === "COMPLETED" ? "Hoàn tất lúc" : "Kết thúc lúc"}</dt>
                  <dd>
                    <time dateTime={timing.iso}>{timing.label}</time>
                  </dd>
                </div>
                <div>
                  <dt>{room.status === "COMPLETED" ? "Tổng thời gian giao dịch" : "Thời gian tồn tại của phòng"}</dt>
                  <dd>{timing.duration}</dd>
                </div>
              </dl>
            ) : (
              <p>Chưa có dữ liệu về thời điểm kết thúc.</p>
            )}
          <p>{room.status === "COMPLETED" ? "Hai bên đã xác nhận hoàn tất."
            : room.status === "EXPIRED" ? "Đã hết thời gian thiết lập phòng." : "Phòng đã được hủy."}
            {" "}Bạn có thể xem lại lịch sử và điều khoản. Phòng đã đóng nên không thể gửi thêm tin nhắn.</p>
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
            disabled={(locked && label === "Trao đổi") || (!ready && label === "Thanh toán")}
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
        <button className={styles.notice} type="button" aria-label={unread + " tin chưa đọc · Xem trao đổi"} onClick={() => setView("Trao đổi")}>
          <span role="status">{unread} tin chưa đọc · Xem trao đổi</span>
        </button>
      )}
      {unlocked && room.status !== "WAITING_FOR_PAYMENT" && demoStep}
      {!closed && (unlocked || room.status === "DISPUTED") && <DisputePanel role={role} roomId={room.roomId}>{children}</DisputePanel>}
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
        {ready && <PaymentPreview room={room} role={role} label={hint} />}
        {ready && !unlocked && room.status === "WAITING_FOR_PAYMENT" && !room.paymentHint && demoStep}
      </section>
    </div>
  );
}
