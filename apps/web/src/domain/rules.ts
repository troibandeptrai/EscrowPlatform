import type { Participant, ParticipantRole, RoomEventType, RoomStatus, TransactionRoom } from "./models";

export const ROOM_STATUS_META: Record<RoomStatus, { label: string; tone: "neutral" | "info" | "warning" | "success" | "danger" }> = {
  DRAFT: { label: "Bản nháp", tone: "neutral" },
  WAITING_FOR_PARTICIPANT: { label: "Chờ người còn lại", tone: "warning" },
  TERMS_PENDING: { label: "Chờ thống nhất điều kiện", tone: "warning" },
  WAITING_FOR_PAYMENT: { label: "Chờ thanh toán", tone: "warning" },
  PAYMENT_DETECTED: { label: "Đang xác minh thanh toán", tone: "info" },
  AWAITING_RESOLUTION: { label: "Chờ hai bên thống nhất", tone: "info" },
  WAITING_FOR_DELIVERY: { label: "Chờ bàn giao", tone: "info" },
  INSPECTION: { label: "Đang kiểm tra hàng", tone: "info" },
  OVERDUE: { label: "Đã quá thời hạn", tone: "danger" },
  DISPUTED: { label: "Đang tranh chấp", tone: "danger" },
  REFUND_PENDING: { label: "Chờ xác nhận hoàn tiền", tone: "warning" },
  PAYOUT_PROCESSING: { label: "Đang xử lý thanh toán ra", tone: "info" },
  COMPLETED: { label: "Đã hoàn tất", tone: "success" },
  EXPIRED: { label: "Phòng đã hết hạn", tone: "neutral" },
  CANCELLED: { label: "Đã hủy", tone: "neutral" },
};

export const EVENT_META: Record<RoomEventType, { label: string; icon: string }> = {
  ROOM_CREATED: { label: "Phòng giao dịch được tạo", icon: "plus" },
  BUYER_JOINED: { label: "Người mua đã tham gia", icon: "user" },
  SELLER_JOINED: { label: "Người bán đã tham gia", icon: "store" },
  TERMS_ISSUED: { label: "Điều kiện giao dịch được cập nhật", icon: "file" },
  TERMS_ACCEPTED: { label: "Một bên đã chấp nhận điều kiện", icon: "check" },
  TERMS_DECLINED: { label: "Một bên chưa đồng ý điều kiện", icon: "alert" },
  PAYMENT_CREATED: { label: "Yêu cầu thanh toán được tạo", icon: "credit-card" },
  PAYMENT_DETECTED: { label: "Đã phát hiện giao dịch tiền vào", icon: "search" },
  PAYMENT_CONFIRMED: { label: "Thanh toán đã được xác nhận", icon: "shield" },
  PAYMENT_FAILED: { label: "Thanh toán chưa thành công", icon: "alert" },
  DELIVERY_SUBMITTED: { label: "Người bán đã xác nhận bàn giao", icon: "package" },
  INSPECTION_STARTED: { label: "Thời gian kiểm tra hàng bắt đầu", icon: "clock" },
  BUYER_CONFIRMED: { label: "Người mua đã xác nhận nhận hàng", icon: "check" },
  EXTENSION_REQUESTED: { label: "Có yêu cầu gia hạn bàn giao", icon: "calendar" },
  EXTENSION_APPROVED: { label: "Yêu cầu gia hạn đã được đồng ý", icon: "check" },
  EXTENSION_DECLINED: { label: "Yêu cầu gia hạn không được đồng ý", icon: "alert" },
  EXTENSION_APPLIED: { label: "Thời hạn bàn giao đã được gia hạn", icon: "calendar" },
  OVERDUE: { label: "Giao dịch đã quá thời hạn", icon: "alert" },
  DISPUTE_OPENED: { label: "Tranh chấp đã được mở", icon: "alert" },
  DISPUTE_OBSERVER_JOINED: { label: "Quản trị viên đã tham gia quan sát", icon: "eye" },
  DISPUTE_OBSERVER_LEFT: { label: "Quản trị viên đã rời phòng", icon: "eye" },
  REFUND_REQUESTED: { label: "Yêu cầu hoàn tiền được tạo", icon: "refresh" },
  REFUND_CONSENTED: { label: "Một bên đã đồng ý hoàn tiền", icon: "check" },
  REFUND_PROCESSING: { label: "Đang xử lý hoàn tiền", icon: "refresh" },
  REFUND_SUCCEEDED: { label: "Hoàn tiền đã được xác nhận", icon: "check" },
  REFUND_FAILED: { label: "Hoàn tiền chưa thực hiện được", icon: "alert" },
  COMPLETION_CONFIRMED: { label: "Một bên đã xác nhận hoàn tất", icon: "check" },
  PAYOUT_PROCESSING: { label: "Đang xử lý thanh toán cho người bán", icon: "wallet" },
  SETTLED: { label: "Thanh toán ra đã được xác nhận", icon: "check" },
  ROOM_EXPIRED: { label: "Phòng giao dịch đã hết hạn", icon: "clock" },
};

export function formatRole(role: ParticipantRole): string {
  return role === "BUYER" ? "Người mua" : "Người bán";
}


export function getRoomAction(room: TransactionRoom, role: ParticipantRole | null): string {
  if (room.status === "WAITING_FOR_PARTICIPANT") return "Chia sẻ phòng để mời người còn lại";
  if (room.status === "TERMS_PENDING") return "Hoàn tất việc thống nhất điều kiện";
  if (room.status === "WAITING_FOR_PAYMENT") return role === "BUYER" ? "Thực hiện thanh toán" : "Chờ người mua thanh toán";
  if (room.status === "PAYMENT_DETECTED") return "Đang xác minh thanh toán";
  if (room.status === "AWAITING_RESOLUTION") return "Chờ hai bên thống nhất";
  if (room.status === "OVERDUE") return "Cần hai bên thống nhất hướng xử lý";
  if (room.status === "DISPUTED") return "Giao dịch đang tạm dừng";
  if (room.status === "REFUND_PENDING") return "Chờ hai bên xác nhận hoàn tiền";
  if (room.status === "PAYOUT_PROCESSING") return "Đang xử lý thanh toán ra";
  if (room.status === "COMPLETED") return "Giao dịch đã hoàn tất";
  if (room.status === "EXPIRED") return "Phòng đã hết hạn";
  return "Xem chi tiết giao dịch";
}

export function isTerminalRoomStatus(status: RoomStatus): boolean {
  return ["COMPLETED", "EXPIRED", "CANCELLED"].includes(status);
}

export function nextSequence(roomId: string, messages: { roomId: string; sequence: number }[], events: { roomId: string; sequence: number }[]): number {
  const all = [...messages, ...events].filter((item) => item.roomId === roomId);
  return all.reduce((max, item) => Math.max(max, item.sequence), 0) + 1;
}


export function mockRoomUnlocked(room: TransactionRoom, participants: Participant[]) {
  const members = participants.filter(p => p.roomId === room.id);
  const buyer = members.find(p => p.id === room.buyerParticipantId && p.role === "BUYER");
  const seller = members.find(p => p.id === room.sellerParticipantId && p.role === "SELLER");
  return members.length === 2 && !!buyer && !!seller && buyer.principalId !== seller.principalId
    && members.every(p => p.termsAcceptedVersion === room.termsVersion && room.termsAcceptedBy[p.role] === room.termsVersion)
    && room.payment.status === "CONFIRMED" && !!room.paymentVerifiedAt
    && ["AWAITING_RESOLUTION", "DISPUTED"].includes(room.status);
}
