"use client";

import { ROOM_PREVIEW } from "@/lib/app-runtime";
import { RoomActivity } from "./RoomActivity";
import { ResolutionPanel } from "./ResolutionPanel";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useApiRoom } from "@/features/rooms/useApiRooms";
import { ROOM_STATUS_META } from "@/domain/rules";
import { RoomOverview } from "./RoomOverview";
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
        <strong>Đang tải thông tin phòng</strong>
        <span>Đang xác minh quyền truy cập và đọc dữ liệu phòng…</span>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="page-stack">
        <SectionHeading
          eyebrow="Phòng giao dịch"
          title="Không thể mở phòng giao dịch"
          description={error ?? "Chưa tải được thông tin phòng."}
        />
        <Card className="card--md">
          <div className="notice notice--danger">
            <Icon name="lock" size={17}/>
            <p>Kiểm tra lại đường dẫn và quyền truy cập phòng của bạn.</p>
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
  return (
    <div className="page-stack">
      <div className="page-breadcrumb">
        <Link href="/">Trang chủ</Link>
        <Icon name="arrow-right" size={12}/>
        <span>{room.roomCode ?? "Mã đã thu hồi"}</span>
      </div>

      <SectionHeading
        eyebrow="Phòng giao dịch"
        title={room.terms.title}
        description="Hai bên dùng chung một cuộc trò chuyện. Khi có tranh chấp, quản trị viên chỉ được quan sát."
        action={room.status === "COMPLETED" ? undefined : <Badge tone={status.tone} dot>{status.label}</Badge>}
      />

      <div className="workspace-grid">
        <div className="stack">
          <RoomOverview room={room} />
          {!ROOM_PREVIEW && <BankDestinationPanel roomId={room.roomId} roomStatus={room.status} />}
        </div>

        <div className="stack">
          <RoomActivity key={"activity-" + room.roomId + currentRole} room={room} />
          {!ROOM_PREVIEW && room.interactionAllowed && currentRole && room.participants.length === 2 && !["DISPUTED","COMPLETED","EXPIRED","CANCELLED"].includes(room.status) && (
            <ResolutionPanel key={room.roomId + currentRole} roomId={room.roomId} role={currentRole} amount={room.amount} />
          )}
          <Button block variant="outline" onClick={() => void reload()}>
            <Icon name="refresh" size={14}/> Tải lại dữ liệu
          </Button>
        </div>
      </div>
    </div>
  );
}