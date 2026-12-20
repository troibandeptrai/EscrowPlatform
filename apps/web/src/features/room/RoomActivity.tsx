"use client";

import { useState, type ReactNode } from "react";
import type { ApiRoomDetail } from "@/domain/api-room";
import { ROOM_STATUS_META } from "@/domain/rules";
import { DisputePanel } from "../disputes/DisputePanel";
import { RoomChat } from "./RoomChat";
import styles from "./RoomActivity.module.css";

const views = ["Trao đổi", "Điều khoản", "Thanh toán"] as const;

export function RoomActivity({ room, demoStep }: { room: ApiRoomDetail; demoStep?: ReactNode }) {
  const [view, setView] = useState<(typeof views)[number]>("Trao đổi");
  const role = room.participants.find((p) => p.isCurrentUser)?.role;
  if (!role) return <p role="alert">Không xác định được thành viên trong phòng.</p>;
  const accepted = room.participants.filter((p) => p.termsAccepted).length;
  const terms = room.terms;
  const status = ROOM_STATUS_META[room.status].label;
  return (
    <div className={styles.activity}>
      <div className={styles.progress} aria-live="polite">
        <strong>{status}</strong>
        <span>{accepted}/2 bên đã đồng ý điều khoản</span>
      </div>
      <div className={styles.switcher} role="group" aria-label="Nội dung phòng">
        {views.map((label) => (
          <button key={label} type="button" aria-pressed={label === view} onClick={() => setView(label)}>
            {label}
          </button>
        ))}
      </div>
      {room.status !== "WAITING_FOR_PAYMENT" && demoStep}
      {room.participants.length === 2 && <DisputePanel role={role} roomId={room.roomId} />}
      <div hidden={view !== "Trao đổi"}>
        <RoomChat roomId={room.roomId} shown={view === "Trao đổi"} />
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
        <p>Giá trị giao dịch · {room.amount.toLocaleString("vi-VN")} ₫</p>
        {room.status === "WAITING_FOR_PAYMENT" && demoStep}
        {room.status === "AWAITING_RESOLUTION" && demoStep && <p>Thanh toán đã xác nhận (mô phỏng)</p>}
        <p>Không tạo mã QR hoặc chuyển tiền thật.</p>
      </section>
    </div>
  );
}
