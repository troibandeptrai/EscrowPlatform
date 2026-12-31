"use client";

import { useState } from "react";
import { isTerminalRoomStatus } from "@/domain/rules";
import { ROOM_PREVIEW } from "@/lib/app-runtime";
import { RoomActivity } from "./RoomActivity";
import { PreviewFinish, PreviewReceipt } from "nguoitrunggian-preview";
import { ResolutionPanel } from "./ResolutionPanel";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useApiRoom } from "@/features/rooms/useApiRooms";
import { roomDisplayStatus } from "./PaymentPreview";
import { RoomOverview } from "./RoomOverview";
import { BankDestinationPanel } from "@/features/room/BankDestinationPanel";

interface ApiRoomWorkspaceProps {
  roomId: string;
}

function InviteCode({ code }: { code: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback("Đã sao chép mã phòng.");
    } catch {
      setFeedback("Hãy chọn mã phía trên và sao chép thủ công.");
    }
  }
  return (
    <section className="notice notice--info" aria-label="Mời người còn lại">
      <div className="stack">
        <strong>Mã mời dùng một lần</strong>
        <code style={{ fontSize: "1.4rem", userSelect: "all" }}>{code}</code>
        <span>Gửi riêng mã này cho người còn lại. Mã phân biệt chữ hoa và chữ thường.</span>
        <Button variant="outline" onClick={copy}>Sao chép mã phòng</Button>
        <span role="status">{feedback}</span>
      </div>
    </section>
  );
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
  const status = roomDisplayStatus(room);
  return (
    <div className="page-stack" data-room-role={currentRole}>
      <div className="page-breadcrumb">
        <Link href="/">Trang chủ</Link>
        <Icon name="arrow-right" size={12}/>
        <span>{room.roomCode ?? "Mã đã thu hồi"}</span>
      </div>

      <SectionHeading
        eyebrow={currentRole === "SELLER" ? "Phòng giao dịch · Người bán" : currentRole === "BUYER" ? "Phòng giao dịch · Người mua" : "Phòng giao dịch"}
        title={room.terms.title}
        description="Hai bên dùng chung một cuộc trò chuyện. Khi có tranh chấp, quản trị viên chỉ được quan sát."
        action={room.status === "COMPLETED" ? undefined : <Badge tone={status.tone} dot>{status.label}</Badge>}
      />

      <div className="workspace-grid">
        <div className="stack">
          {currentRole && room.status === "WAITING_FOR_PARTICIPANT" && room.roomCode &&
            !room.joinCodeClaimedAt && room.participants.length === 1 && (
              <InviteCode key={room.roomId} code={room.roomCode} />
            )}
          {process.env.NODE_ENV === "development" && ROOM_PREVIEW && ((room.status === "COMPLETED" && currentRole === "SELLER") || (room.status === "CANCELLED" && currentRole === "BUYER")) && (
            <PreviewReceipt key={room.roomId} roomId={room.roomId} refund={room.status === "CANCELLED"} />
          )}
          <RoomOverview room={room} />
          {room.joinCodeClaimedAt && !room.codeReleasedAt && (
            <p className="notice" role="status">Mã mời đã dùng. Phòng đã đủ hai thành viên.</p>
          )}
          {!ROOM_PREVIEW && !isTerminalRoomStatus(room.status) && <BankDestinationPanel roomId={room.roomId} roomStatus={room.status} />}
        </div>

        <div className="stack">
          <RoomActivity key={"activity-" + room.roomId + currentRole} room={room}>
          {process.env.NODE_ENV === "development" && ROOM_PREVIEW && currentRole && room.interactionAllowed && room.status === "AWAITING_RESOLUTION" && (
            <PreviewFinish key={room.roomId + currentRole} roomId={room.roomId} role={currentRole} />
          )}
          {!ROOM_PREVIEW && room.interactionAllowed && currentRole && room.participants.length === 2 && !["DISPUTED","COMPLETED","EXPIRED","CANCELLED"].includes(room.status) && (
            <ResolutionPanel key={room.roomId + currentRole} roomId={room.roomId} role={currentRole} amount={room.amount} />
          )}
          </RoomActivity>
          <Button block variant="outline" onClick={() => void reload()}>
            <Icon name="refresh" size={14}/> Tải lại dữ liệu
          </Button>
        </div>
      </div>
    </div>
  );
}