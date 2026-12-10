"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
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
  if (room.status === "WAITING_FOR_DELIVERY" && role === "SELLER") return true;
  if (room.status === "INSPECTION") {
    if (role === "BUYER" && !room.buyerReceivedAt) return true;
    if (room.buyerReceivedAt && role && !room.completionConsents[role]) return true;
  }
  if (room.extensionRequests.some((request) => request.status === "PENDING" && request.requestedByRole !== role)) return true;
  return false;
}

function visibleStatus(status: RoomStatus) {
  return ROOM_STATUS_META[status];
}

function MockHomePage() {
  const router = useRouter();
  const { state, currentRooms, resetDemoData, appMode } = useApp();
  const [filter, setFilter] = useState<RoomFilter>("ALL");
  const [search, setSearch] = useState("");
  const [joinCode, setJoinCode] = useState("");

  const rooms = currentRooms;
  const unreadForRoom = (roomId: string) => state?.messages.filter((message) => message.roomId === roomId && message.senderPrincipalId !== state.principal.id && message.deliveryStatus !== "READ").length ?? 0;
  const filteredRooms = useMemo(() => rooms.filter((room) => {
    const role = state ? currentRole(room, state.participants, state.principal.id) : null;
    const matchesSearch = `${room.code} ${room.terms.title}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesFilter = filter === "ALL"
      || (filter === "NEEDS_ACTION" && roomNeedsAction(room, role))
      || (filter === "ACTIVE" && !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status))
      || (filter === "COMPLETED" && room.status === "COMPLETED");
    return matchesSearch && matchesFilter;
  }), [rooms, state, search, filter]);

  const needsActionCount = rooms.filter((room) => state && roomNeedsAction(room, currentRole(room, state.participants, state.principal.id))).length;
  const activeCount = rooms.filter((room) => !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status)).length;
  const completedCount = rooms.filter((room) => room.status === "COMPLETED").length;

  const submitJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!joinCode.trim()) return;
    router.push(`/join?code=${encodeURIComponent(joinCode.trim())}`);
  };

  return (
    <div className="home-page">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero__intro">
          <p className="eyebrow">Không gian giao dịch của bạn</p>
          <h1 id="home-title">Thỏa thuận rõ ràng.<br /><em>Theo dõi từng bước.</em></h1>
          <p>Tạo một phòng riêng cho giao dịch của bạn. Hai bên cùng xem điều kiện, trao đổi và theo dõi tiến trình tại một nơi.</p>
          <div className="home-hero__signals">
            <span className="home-hero__signal"><Icon name="shield-check" size={14}/> Lịch sử được ghi nhận</span>
            <span className="home-hero__signal"><Icon name="message" size={14}/> Trao đổi theo từng phòng</span>
          </div>
        </div>

        <div className="action-hub" aria-label="Thao tác giao dịch">
          <div className="action-hub__create">
            <div className="action-hub__icon"><Icon name="plus" size={22}/></div>
            <div>
              <h2>Bắt đầu một giao dịch mới</h2>
              <p>Chọn vai trò, nhập số tiền rồi bổ sung các điều kiện cùng đối tác.</p>
              <Link className="button button--outline button--md" href="/create">Tạo giao dịch <Icon name="arrow-right" size={16}/></Link>
            </div>
          </div>
          <div className="action-hub__join">
            <div>
              <div className="action-hub__icon"><Icon name="log-in" size={17}/></div>
              <h3>Tham gia giao dịch</h3>
              <p>Nhập mã phòng hoặc mở link mời.</p>
            </div>
            <form className="join-inline" onSubmit={submitJoin}>
              <input value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="Ví dụ: LP-A81F" aria-label="Mã phòng giao dịch" />
              <button type="submit" aria-label="Tiếp tục tham gia"><Icon name="arrow-right" size={17}/></button>
            </form>
          </div>
          <div className="action-hub__join action-hub__join--help">
            <div>
              <div className="action-hub__icon"><Icon name="help" size={17}/></div>
              <h3>Chưa biết bắt đầu?</h3>
              <p>Xem cách tạo phòng và thống nhất điều kiện.</p>
            </div>
            <Link className="text-link" href="/help">Xem hướng dẫn <Icon name="arrow-up-right" size={13}/></Link>
          </div>
        </div>
      </section>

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
              <Link href={`/room/${room.id}`} className="transaction-card" key={room.id}>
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

      <div className="home-footnote"><Icon name="info" size={15}/><p>{appMode === "mock" ? "Các phòng và trạng thái đang hiển thị là dữ liệu mô phỏng trên trình duyệt. Thanh toán, hoàn tiền và giải ngân thật chưa được bật." : "Phiên danh tính đã được kết nối với Backend. Danh sách phòng và các nghiệp vụ giao dịch sẽ được tích hợp theo từng giai đoạn tiếp theo."}</p></div>
    </div>
  );
}

export function HomePage() {
  const { appMode } = useApp();

  return appMode === "api"
    ? <ApiHomePage />
    : <MockHomePage />;
}