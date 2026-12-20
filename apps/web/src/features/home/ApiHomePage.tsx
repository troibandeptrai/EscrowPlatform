"use client";

import { useApp } from "@/providers/AppProvider";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useApiRooms } from "@/features/rooms/useApiRooms";
import { ROOM_STATUS_META } from "@/domain/rules";
import { formatDateTime, formatMoney } from "@/lib/format";

type RoomFilter = "ALL" | "ACTIVE" | "DISPUTED" | "COMPLETED";

export function ApiHomePage() {
  const {accessLevel}=useApp();
  const { rooms, loading, error, reload } = useApiRooms();
  const [filter, setFilter] = useState<RoomFilter>("ALL");
  const [search, setSearch] = useState("");

  const activeCount = rooms.filter(
    (room) => !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status),
  ).length;

  const disputedCount = rooms.filter((room) => room.status === "DISPUTED").length;
  const completedCount = rooms.filter((room) => room.status === "COMPLETED").length;

  const filteredRooms = useMemo(() => rooms.filter((room) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [
      room.roomCode ?? "",
      room.roomId,
      room.terms.title,
    ].join(" ").toLowerCase().includes(query);

    const matchesFilter = filter === "ALL"
      || (filter === "ACTIVE" && !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status))
      || (filter === "DISPUTED" && room.status === "DISPUTED")
      || (filter === "COMPLETED" && room.status === "COMPLETED");

    return matchesSearch && matchesFilter;
  }), [rooms, search, filter]);

  return (
    <div className="page-stack">
      {accessLevel === "ADMIN" && (
        <Link className="button button--outline button--md" href="/admin/disputes">
          Quan sát tranh chấp
        </Link>
      )}
      <SectionHeading
        eyebrow="Phòng giao dịch"
        title="Không gian giao dịch của bạn"
        description="Theo dõi các phòng bạn đã tham gia và xem lại lịch sử giao dịch."
        action={
          <Button
            variant="outline"
            size="sm"
            leadingIcon={<Icon name="refresh" size={14}/>}
            onClick={() => void reload()}
            disabled={loading}
          >
            {loading ? "Đang tải…" : "Làm mới"}
          </Button>
        }
      />

      <div className="action-hub">
        <div className="action-hub__create">
          <div className="action-hub__icon"><Icon name="plus" size={22}/></div>
          <div>
            <h2>Bắt đầu giao dịch mới</h2>
            <p>Sau khi tạo phòng, bạn sẽ nhận được mã để mời người còn lại.</p>
            <Link className="button button--outline button--md" href="/create">
              Tạo giao dịch <Icon name="arrow-right" size={16}/>
            </Link>
          </div>
        </div>
        <div className="action-hub__join">
          <div>
            <div className="action-hub__icon"><Icon name="log-in" size={17}/></div>
            <h3>Tham gia giao dịch</h3>
            <p>Nhập mã phòng để xem trước điều khoản và xác nhận tham gia.</p>
          </div>
          <Link className="text-link" href="/join">Mở trang tham gia <Icon name="arrow-up-right" size={13}/></Link>
        </div>
      </div>

      <section className="home-metrics" aria-label="Tổng quan phòng giao dịch">
        <div className="metric-card">
          <span className="metric-card__icon"><Icon name="layers" size={18}/></span>
          <div className="metric-card__copy"><span>Tổng phòng có quyền truy cập</span><strong>{rooms.length.toString().padStart(2, "0")}</strong></div>
        </div>
        <div className="metric-card">
          <span className="metric-card__icon metric-card__icon--amber"><Icon name="activity" size={18}/></span>
          <div className="metric-card__copy"><span>Đang hoạt động</span><strong>{activeCount.toString().padStart(2, "0")}</strong></div>
        </div>
        <div className="metric-card">
          <span className="metric-card__icon metric-card__icon--blue"><Icon name="check-circle" size={18}/></span>
          <div className="metric-card__copy"><span>Đã hoàn tất</span><strong>{completedCount.toString().padStart(2, "0")}</strong></div>
        </div>
      </section>

      <div className="home-footnote">
        <Icon name="info" size={15}/>
        <p>Giá trị bên dưới là giá trị giao dịch khai báo. Đây không phải số tiền đã thu, đang giữ hoặc đã giải ngân.</p>
      </div>

      {error && (
        <div className="notice notice--danger" role="alert">
          <Icon name="alert" size={17}/>
          <p>{error}</p>
        </div>
      )}

      <section className="home-transactions" aria-labelledby="api-transactions-heading">
        <div className="home-transactions__head">
          <div>
            <p className="eyebrow">Server-backed rooms</p>
            <h2 id="api-transactions-heading">Phòng giao dịch</h2>
            <p>Phòng đang hoạt động và lịch sử bạn có quyền truy cập.</p>
          </div>
        </div>

        <div className="transaction-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Lọc phòng">
            {([
              ["ALL", "Tất cả"],
              ["ACTIVE", "Đang hoạt động"],
              ["DISPUTED", `Tranh chấp · ${disputedCount}`],
              ["COMPLETED", "Đã hoàn tất"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                className={`filter-tab${filter === value ? " is-active" : ""}`}
                role="tab"
                aria-selected={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="search-box">
            <Icon name="search" size={15}/>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm theo mã phòng hoặc tên giao dịch"
              aria-label="Tìm phòng"
            />
          </label>
        </div>

        {loading ? (
          <div className="empty-state"><Icon name="activity" size={26}/><strong>Đang tải danh sách phòng…</strong></div>
        ) : filteredRooms.length > 0 ? (
          <div className="transaction-grid">
            {filteredRooms.map((room) => {
              const status = ROOM_STATUS_META[room.status];
              const roleLabel = room.role === "BUYER"
                ? "Người mua"
                : room.role === "SELLER"
                  ? "Người bán"
                  : "Quản trị · chỉ đọc";

              return (
                <Link href={`/room/${room.roomId}`} className="transaction-card" key={room.roomId}>
                  <div className="transaction-card__top">
                    <div className="transaction-card__title">
                      <span className="transaction-card__icon"><Icon name="file" size={17}/></span>
                      <span>
                        <strong>{room.terms.title}</strong>
                        <small>{room.roomCode ?? "Mã đã thu hồi"} · {roleLabel}</small>
                      </span>
                    </div>
                    <Badge tone={status.tone} dot>{status.label}</Badge>
                  </div>
                  <div className="transaction-card__amount">
                    <strong>{formatMoney(room.amount)}</strong>
                    <span>Giá trị khai báo</span>
                  </div>
                  <div className="transaction-card__meta">
                    <span><Icon name="clock" size={12}/>{formatDateTime(room.createdAt)}</span>
                    {room.codeReleasedAt && <span><Icon name="file" size={12}/>Lưu trữ</span>}
                  </div>
                  <div className="transaction-card__bottom">
                    <span className="fine-print">Phòng giao dịch</span>
                    <span className="transaction-card__action">Mở phòng <Icon name="arrow-right" size={13}/></span>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <Icon name="package" size={28}/>
            <strong>{rooms.length === 0 ? "Bạn chưa có phòng giao dịch" : "Không tìm thấy phòng"}</strong>
            <span>{rooms.length === 0 ? "Tạo phòng đầu tiên hoặc tham gia bằng mã phòng." : "Thử thay đổi bộ lọc hoặc nội dung tìm kiếm."}</span>
            {rooms.length === 0 && <Link className="button button--outline button--md" href="/create">Tạo phòng</Link>}
            {rooms.length > 0 && <Button variant="outline" size="sm" onClick={() => { setSearch(""); setFilter("ALL"); }}>Xóa bộ lọc</Button>}
          </div>
        )}
      </section>
    </div>
  );
}