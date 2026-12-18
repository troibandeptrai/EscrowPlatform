"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { useApp } from "@/providers/AppProvider";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { formatDateTime, formatMoney, formatShortTime } from "@/lib/format";
import { EVENT_META } from "@/domain/rules";
import type { ChatMessage, RoomEvent } from "@/domain/models";

interface ObserverViewProps { roomId: string }
type ObserverTimelineItem = { kind: "event"; sequence: number; value: RoomEvent } | { kind: "message"; sequence: number; value: ChatMessage };

export function ObserverView({ roomId }: ObserverViewProps) {
  const { state, hydrated, getRoomMessages, getRoomEvents, joinAsObserver } = useApp();
  const room = state?.rooms.find((item) => item.id === roomId);
  const messages = getRoomMessages(roomId);
  const events = getRoomEvents(roomId);
  useEffect(() => { if (hydrated && room?.status === "DISPUTED") joinAsObserver(roomId); }, [hydrated, room?.status, roomId, joinAsObserver]);
  const timeline = useMemo<ObserverTimelineItem[]>(() => [
    ...events.map((value) => ({ kind: "event" as const, sequence: value.sequence, value })),
    ...messages.map((value) => ({ kind: "message" as const, sequence: value.sequence, value })),
  ].sort((a, b) => a.sequence - b.sequence), [events, messages]);

  if (!hydrated || !state) return <div className="app-loading"><div className="loader-mark"><Icon name="eye" size={25}/></div><strong>Đang tải chế độ quan sát</strong></div>;
  if (!room || room.status !== "DISPUTED") return <div className="page-stack"><SectionHeading title="Không thể truy cập phòng quan sát" description="Chế độ quan sát chỉ dành cho phòng đang ở trạng thái tranh chấp."/><Card className="card--md"><Link className="button button--outline button--md" href="/">Về trang chủ</Link></Card></div>;

  return (
    <div className="page-stack">
      <div className="page-breadcrumb"><Link href="/">Trang chủ</Link><Icon name="arrow-right" size={12}/><Link href={`/room/${roomId}`}>{room.code}</Link><Icon name="arrow-right" size={12}/><span>Chế độ quan sát</span></div>
      <SectionHeading eyebrow="Quyền truy cập giới hạn" title="Quan sát tranh chấp" description="Chế độ chỉ đọc: không có quyền thay đổi giao dịch, gửi tin nhắn hoặc xử lý tiền." action={<Badge tone="info"><Icon name="eye" size={12}/> Chỉ xem</Badge>}/>
      <div className="readonly-banner"><Icon name="lock" size={18}/><p><strong>Dispute Observer</strong> chỉ được xem điều kiện đã thống nhất, nội dung chat và lịch sử sự kiện. Số điện thoại của hai bên không được hiển thị. Bản prototype chưa có xác thực quyền ở Backend.</p></div>
      <div className="observer-grid">
        <div className="stack">
          <Card className="card--md">
            <div className="panel-title"><div><h2>{room.terms.title}</h2><p>{room.code} · Tranh chấp mở lúc {formatDateTime(room.dispute?.openedAt)}</p></div><Badge tone="danger">Đang tranh chấp</Badge></div>
            <div className="room-amount">{formatMoney(room.terms.amount)}</div>
            <div className="terms-detail-list">
              <div className="term-detail"><span>Mô tả</span><p>{room.terms.description}</p></div>
              {room.terms.deliveryConditions !== undefined && <div className="term-detail"><span>Điều kiện bàn giao</span><p>{room.terms.deliveryConditions}</p></div>}
              {room.terms.deliveryPeriodHours !== undefined && <div className="term-detail"><span>Thời gian bàn giao</span><p>{room.terms.deliveryPeriodHours} giờ</p></div>}
              {room.terms.inspectionPeriodHours !== undefined && <div className="term-detail"><span>Thời gian kiểm tra</span><p>{room.terms.inspectionPeriodHours} giờ</p></div>}
              <div className="term-detail"><span>Điều khoản bổ sung</span><p>{room.terms.additionalTerms || "Không có"}</p></div>
            </div>
          </Card>
          <Card className="card--md">
            <div className="panel-title"><div><h2>Trạng thái xác nhận</h2><p>Quan sát thông tin xác nhận, không thay đổi trạng thái.</p></div></div>
            <div className="observer-status-row"><span>Điều kiện phiên bản {room.termsVersion}</span><Badge tone={room.termsAcceptedBy.BUYER === room.termsVersion && room.termsAcceptedBy.SELLER === room.termsVersion ? "success" : "warning"}>{room.termsAcceptedBy.BUYER === room.termsVersion && room.termsAcceptedBy.SELLER === room.termsVersion ? "Hai bên đã chấp nhận" : "Chưa đủ xác nhận"}</Badge></div>
            <div className="observer-status-row"><span>Thanh toán</span><Badge tone={room.payment.status === "CONFIRMED" ? "success" : "warning"}>{room.payment.status === "CONFIRMED" ? "Đã xác nhận (mô phỏng)" : "Chưa xác nhận"}</Badge></div>
            <div className="observer-status-row"><span>Yêu cầu hoàn tất / giải ngân</span><Badge tone="warning">Đang tạm dừng</Badge></div>
          </Card>
        </div>
        <Card padding="none" className="timeline-card observer-timeline">
          <div className="timeline-card__head"><div><h2>Lịch sử trao đổi</h2><p>Chat và sự kiện hệ thống theo trình tự.</p></div><Badge tone="info">Read-only</Badge></div>
          <div className="timeline-body">
            {timeline.map((item) => item.kind === "event" ? <ObserverEvent key={item.value.id} event={item.value}/> : <ObserverMessage key={item.value.id} message={item.value}/>) }
          </div>
          <div className="observer-footer"><Icon name="lock" size={14}/> Chỉ xem · Không có ô nhập tin nhắn hoặc nút thao tác</div>
        </Card>
      </div>
      <div><Link href={`/room/${roomId}`} className="button button--outline button--md"><Icon name="arrow-left" size={15}/> Quay về phòng giao dịch</Link></div>
    </div>
  );
}

function ObserverEvent({ event }: { event: RoomEvent }) {
  const name = EVENT_META[event.type].icon as IconName;
  return <div className="timeline-event"><span className="timeline-event__icon"><Icon name={name} size={14}/></span><div className="timeline-event__copy"><strong>{event.message}</strong>{event.details && <span>{event.details}</span>}<time>{formatShortTime(event.createdAt)} · Bot hệ thống</time></div></div>;
}

function ObserverMessage({ message }: { message: ChatMessage }) {
  return <div className="observer-message"><div className="row-between"><strong>{message.senderName} · {message.senderRole === "BUYER" ? "Người mua" : "Người bán"}</strong><time>{formatShortTime(message.createdAt)}</time></div><p>{message.text}</p></div>;
}
