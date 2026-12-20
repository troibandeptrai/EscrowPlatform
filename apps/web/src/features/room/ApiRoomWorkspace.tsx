"use client";

import { DisputePanel } from "../disputes/DisputePanel";
import { RoomChat } from "./RoomChat";
import { ResolutionPanel } from "./ResolutionPanel";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useApiRoom } from "@/features/rooms/useApiRooms";
import { ROOM_STATUS_META } from "@/domain/rules";
import { formatDateTime, formatMoney } from "@/lib/format";
import { BankDestinationPanel } from "@/features/room/BankDestinationPanel";

interface ApiRoomWorkspaceProps {
  roomId: string;
}

export function ApiRoomWorkspace({ roomId }: ApiRoomWorkspaceProps) {
  const { room, loading, error, reload } = useApiRoom(roomId);

  if (loading) {
    return (
      <div className="app-loading">
        <div className="loader-mark"><Icon name="shield-check" size={25}/></div>
        <strong>Đang tải phòng từ Backend</strong>
        <span>Đang xác minh quyền truy cập và đọc dữ liệu phòng…</span>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="page-stack">
        <SectionHeading
          eyebrow="Backend room"
          title="Không thể mở phòng giao dịch"
          description={error ?? "Backend không trả về dữ liệu phòng."}
        />
        <Card className="card--md">
          <div className="notice notice--danger">
            <Icon name="lock" size={17}/>
            <p>Backend từ chối hoặc không tìm thấy phòng. Trang này không sử dụng dữ liệu local để thay thế.</p>
          </div>
          <div className="row">
            <Button variant="outline" onClick={() => void reload()}>Thử lại</Button>
            <Link className="button button--ghost button--md" href="/">Về danh sách phòng</Link>
          </div>
        </Card>
      </div>
    );
  }

  const currentRole = room.participants.find((participant) => participant.isCurrentUser)?.role;
  const status = ROOM_STATUS_META[room.status];
  const participantsByRole = new Map(
    room.participants.map((participant) => [participant.role, participant] as const),
  );

  return (
    <div className="page-stack">
      <div className="page-breadcrumb">
        <Link href="/">Trang chủ</Link>
        <Icon name="arrow-right" size={12}/>
        <span>{room.roomCode ?? room.roomId}</span>
      </div>

      <SectionHeading
        eyebrow="Dữ liệu phòng từ Backend"
        title={room.terms.title}
        description="Chi tiết được truy xuất từ API có kiểm tra phiên và membership. Tài khoản ngân hàng của bạn được lưu riêng theo phòng và chỉ hiển thị dạng che."
        action={<Badge tone={status.tone} dot>{status.label}</Badge>}
      />

      <div className="workspace-grid">
        <div className="stack">
          <Card className="card--md">
            <div className="panel-title">
              <div><h2>Tổng quan giao dịch</h2><p>Thông tin do Backend quản lý.</p></div>
              <Badge tone="success">Server-backed</Badge>
            </div>
            <div className="room-amount">{formatMoney(room.amount)}</div>
            <div className="summary-row"><span>Room ID</span><strong>{room.roomId}</strong></div>
            <div className="summary-row"><span>Room Code</span><strong>{room.roomCode ?? "Đã thu hồi"}</strong></div>
            <div className="summary-row"><span>Trạng thái</span><strong>{status.label}</strong></div>
            <div className="summary-row"><span>Tạo lúc</span><strong>{formatDateTime(room.createdAt)}</strong></div>
            <div className="summary-row"><span>Hết hạn thiết lập</span><strong>{formatDateTime(room.setupExpiresAt)}</strong></div>
            <div className="summary-row"><span>Claim lúc</span><strong>{room.joinCodeClaimedAt ? formatDateTime(room.joinCodeClaimedAt) : "Chưa claim"}</strong></div>
            <div className="summary-row"><span>Room Code được thu hồi</span><strong>{room.codeReleasedAt ? formatDateTime(room.codeReleasedAt) : "Chưa thu hồi"}</strong></div>
          </Card>

          <Card className="card--md">
            <div className="panel-title">
              <div><h2>Thành viên</h2><p>Hai vị trí Buyer và Seller trong phòng.</p></div>
              <Badge tone={room.participants.length === 2 ? "success" : "warning"}>
                {room.participants.length}/2 đã tham gia
              </Badge>
            </div>
            <div className="participant-list">
              {(["BUYER", "SELLER"] as const).map((role) => {
                const member = participantsByRole.get(role);
                const roleLabel = role === "BUYER" ? "Người mua" : "Người bán";

                return (
                  <div className="participant-item" key={role}>
                    <span className="participant-avatar">
                      {member?.displayName.slice(0, 1).toUpperCase() ?? (role === "BUYER" ? "M" : "B")}
                    </span>
                    <span className="participant-item__copy">
                      <strong>{member?.displayName ?? `Chưa có ${roleLabel.toLowerCase()}`}</strong>
                      <span>{roleLabel}{member?.isCurrentUser ? " · Bạn" : ""}</span>
                      {member && <span>Tham gia lúc {formatDateTime(member.joinedAt)}</span>}
                      {member && <span>{member.termsAccepted ? "Đã đồng ý điều kiện" : "Chưa đồng ý điều kiện"}</span>}
                    </span>
                    <span className="participant-item__right">
                      {member
                        ? <Badge tone="success">Đã tham gia</Badge>
                        : <Badge tone="warning">Đang chờ</Badge>}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <BankDestinationPanel roomId={room.roomId} roomStatus={room.status} />

          <Card className="card--md">
            <div className="panel-title"><div><h2>Điều kiện giao dịch</h2><p>Dữ liệu điều kiện đã được lưu ở Backend.</p></div></div>
            <div className="terms-detail-list">
              <div className="term-detail"><span>Tên giao dịch</span><p>{room.terms.title}</p></div>
              <div className="term-detail"><span>Mô tả</span><p>{room.terms.description}</p></div>
              {room.terms.deliveryConditions != null && (<div className="term-detail"><span>Điều kiện bàn giao</span><p>{room.terms.deliveryConditions}</p></div>)}
              {room.terms.deliveryPeriodHours != null && (<div className="term-detail"><span>Thời gian bàn giao</span><p>{room.terms.deliveryPeriodHours} giờ kể từ khi thanh toán được xác nhận</p></div>)}
              {room.terms.inspectionPeriodHours != null && (<div className="term-detail"><span>Thời gian kiểm tra</span><p>{room.terms.inspectionPeriodHours} giờ kể từ khi người bán xác nhận bàn giao</p></div>)}
              <div className="term-detail"><span>Điều khoản bổ sung</span><p>{room.terms.additionalTerms || "Không có"}</p></div>
            </div>
          </Card>
        </div>

        <div className="stack">
          {currentRole && room.participants.length === 2 && <DisputePanel key={room.roomId + currentRole + "dispute"} roomId={room.roomId} role={currentRole}/>}
          {currentRole && <RoomChat key={room.roomId + currentRole} roomId={room.roomId} />}
          {currentRole && room.participants.length === 2 && room.status !== "DISPUTED" && (
            <ResolutionPanel key={room.roomId + currentRole} roomId={room.roomId} role={currentRole} amount={room.amount} />
          )}
          <Card className="card--md">
            <div className="panel-title"><div><h2>Quyền truy cập</h2><p>Phân quyền được kiểm tra tại Backend.</p></div><Icon name="shield-check" size={20}/></div>
            <div className="notice notice--info">
              <Icon name="lock" size={17}/>
              <p>Room ID chỉ là định danh. Người dùng thông thường phải có session hợp lệ và membership đang hoạt động mới đọc được phòng.</p>
            </div>
            <div className="notice notice--warning">
              <Icon name="info" size={17}/>
              <p>Thanh toán chưa có đầy đủ API thao tác. Không có nút nào ở trang này giả lập thành công.</p>
            </div>
            <Button block variant="outline" onClick={() => void reload()}>
              <Icon name="refresh" size={14}/> Tải lại dữ liệu
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}