"use client";

import { RoomStart, matchesRoom } from "./RoomStart";
import Link from "next/link";
import { useMemo, useState } from "react";

import { useApp } from "@/providers/AppProvider";
import { ApiHomePage } from "@/features/home/ApiHomePage";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { formatMoney, formatRelative } from "@/lib/format";
import { getRoomAction, ROOM_STATUS_META } from "@/domain/rules";
import type { Participant, ParticipantRole, RoomStatus, TransactionRoom } from "@/domain/models";

 type RoomFilter = "ALL" | "NEEDS_ACTION" | "ACTIVE" | "COMPLETED";

function currentRole(room: TransactionRoom, participants: Participant[], principalId: string): ParticipantRole | null {
  const member = participants.find((item) => item.roomId === room.id && item.principalId === principalId);
  return member?.role ?? null;
}

function roomNeedsAction(room: TransactionRoom, role: ParticipantRole | null): boolean {
  if (room.status === "DISPUTED" || room.status === "OVERDUE") return true;
  if (room.status === "TERMS_PENDING" && role && room.termsAcceptedBy[role] !== room.termsVersion) return true;
  if (room.status === "WAITING_FOR_PAYMENT" && role === "BUYER") return true;
  if (room.status === "AWAITING_RESOLUTION" && role) return !room.completionConsents[role];
  return false;
}

function visibleStatus(status: RoomStatus) {
  return ROOM_STATUS_META[status];
}

function MockHomePage() {

  const { state, currentRooms, resetDemoData, appMode } = useApp();
  const [filter, setFilter] = useState<RoomFilter>("ALL");
  const [search, setSearch] = useState("");
  const rooms = currentRooms;
  const unreadForRoom = (roomId: string) => state?.messages.filter((message) => message.roomId === roomId && message.senderPrincipalId !== state.principal.id && message.deliveryStatus !== "READ").length ?? 0;
  const filteredRooms = useMemo(() => rooms.filter((room) => {
    const role = state ? currentRole(room, state.participants, state.principal.id) : null;
    const matchesSearch = matchesRoom(search, room.code ?? "", room.terms.title);
    const matchesFilter = filter === "ALL"
      || (filter === "NEEDS_ACTION" && roomNeedsAction(room, role))
      || (filter === "ACTIVE" && !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status))
      || (filter === "COMPLETED" && room.status === "COMPLETED");
    return matchesSearch && matchesFilter;
  }), [rooms, state, search, filter]);

  const needsActionCount = rooms.filter((room) => state && roomNeedsAction(room, currentRole(room, state.participants, state.principal.id))).length;
  const activeCount = rooms.filter((room) => !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status)).length;
  const completedCount = rooms.filter((room) => room.status === "COMPLETED").length;

  return (
    <div className="home-page">
      <RoomStart />

      <section className="home-metrics" aria-label="Tổng quan giao dịch">
        <div className="metric-card"><span className="metric-card__icon"><Icon name="layers" size={18}/></span><div className="metric-card__copy"><span>Tổng phòng đã tham gia</span><strong>{rooms.length.toString().padStart(2, "0")}</strong></div></div>
        <div className="metric-card"><span className="metric-card__icon metric-card__icon--amber"><Icon name="activity" size={18}/></span><div className="metric-card__copy"><span>Cần bạn xử lý</span><strong>{needsActionCount.toString().padStart(2, "0")}</strong></div></div>
        <div className="metric-card"><span className="metric-card__icon metric-card__icon--blue"><Icon name="check-circle" size={18}/></span><div className="metric-card__copy"><span>Đã hoàn tất</span><strong>{completedCount.toString().padStart(2, "0")}</strong></div></div>
      </section>

      <section className="home-transactions" aria-labelledby="transactions-heading">
        <div className="home-transactions__head">
          <div><p className="eyebrow">Không gian cá nhân</p><h2 id="transactions-heading">Giao dịch của tôi</h2><p>Tất cả phòng bạn đã tạo hoặc tham gia đều được tập hợp tại đây.</p></div>
          {appMode === "mock" && <Button variant="outline" size="sm" leadingIcon={<Icon name="refresh" size={14}/>} onClick={() => void resetDemoData()}>Làm mới dữ liệu mẫu</Button>}
        </div>
        <div className="transaction-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Lọc giao dịch">
            {([ ["ALL", "Tất cả"], ["NEEDS_ACTION", "Cần xử lý"], ["ACTIVE", "Đang diễn ra"], ["COMPLETED", "Đã hoàn tất"] ] as const).map(([value, label]) => (
              <button key={value} className={`filter-tab${filter === value ? " is-active" : ""}`} role="tab" aria-selected={filter === value} onClick={() => setFilter(value)}>{label}{value === "ACTIVE" ? ` · ${activeCount}` : value === "NEEDS_ACTION" ? ` · ${needsActionCount}` : ""}</button>
            ))}
          </div>
          <label className="search-box"><Icon name="search" size={15}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo mã hoặc tên giao dịch" aria-label="Tìm giao dịch" /></label>
        </div>

        {filteredRooms.length > 0 ? <div className="transaction-grid">
          {filteredRooms.map((room) => {
            const role = state ? currentRole(room, state.participants, state.principal.id) : null;
            const status = visibleStatus(room.status);
            const unread = unreadForRoom(room.id);
            return (
              <Link href={`/room/${room.id}`} data-role={role} className="transaction-card" key={room.id}>
                <div className="transaction-card__top">
                  <div className="transaction-card__title">
                    <span className="transaction-card__icon"><Icon name="file" size={17}/></span>
                    <span><strong>{room.terms.title || "Giao dịch chưa đặt tên"}</strong><small>{room.code} · {role === "BUYER" ? "Người mua" : role === "SELLER" ? "Người bán" : "Thành viên"}</small></span>
                  </div>
                  <Badge tone={status.tone} dot>{status.label}</Badge>
                </div>
                <div className="transaction-card__amount"><strong>{formatMoney(room.terms.amount)}</strong><span>{getRoomAction(room, role)}</span></div>
                <div className="transaction-card__meta">
                  <span><Icon name="clock" size={12}/>{formatRelative(room.lastActivityAt)}</span>
                  <span><Icon name="message" size={12}/>Chat theo phòng</span>
                  {room.dispute && <span><Icon name="alert" size={12}/>Có tranh chấp</span>}
                </div>
                <div className="transaction-card__bottom"><span className="fine-print">{room.isDemo ? "Dữ liệu mô phỏng" : "Giao dịch"}</span><span className="row"><span className="transaction-card__action">Mở phòng <Icon name="arrow-right" size={13}/></span>{unread > 0 && <span className="transaction-card__unread">{unread}</span>}</span></div>
              </Link>
            );
          })}
        </div> : <div className="empty-state"><Icon name="search" size={28}/><strong>Không tìm thấy giao dịch</strong><span>Thử thay đổi bộ lọc hoặc tìm bằng mã phòng khác.</span><Button variant="outline" size="sm" onClick={() => { setSearch(""); setFilter("ALL"); }}>Xóa bộ lọc</Button></div>}
      </section>

      <div className="home-footnote"><Icon name="info" size={15}/><p>Phòng mẫu được lưu trên trình duyệt này. Không nhập thông tin cá nhân thật.</p></div>
    </div>
  );
}

export function HomePage() {
  const { appMode } = useApp();

  return appMode === "api"
    ? <ApiHomePage />
    : <MockHomePage />;
}
