import type { DemoState, Participant, RoomEvent, RoomTerms, TransactionRoom } from "@/domain/models";
import { createId } from "@/lib/ids";

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

function makeTerms(overrides: Partial<RoomTerms>): RoomTerms {
  return {
    title: "Giao dịch mẫu",
    description: "Nội dung minh họa cho giao diện thử nghiệm.",
    amount: 1_000_000,
    deliveryConditions: "Người bán bàn giao đúng mô tả và đóng gói cẩn thận.",
    deliveryPeriodHours: 48,
    inspectionPeriodHours: 24,
    additionalTerms: "Hai bên trao đổi trong khung chat của phòng.",
    ...overrides,
  };
}

function makeRoom(args: {
  id: string; code: string; status: TransactionRoom["status"]; currentRole?: "BUYER" | "SELLER";
  amount: number; title: string; createdAt: string; delivered?: boolean; dispute?: boolean; completed?: boolean;
  creatorPrincipalId: string; otherPrincipalId: string; inviteOnly?: boolean;
}): { room: TransactionRoom; participants: Participant[]; events: RoomEvent[] } {
  const currentParticipantId = createId("participant");
  const otherParticipantId = createId("participant");
  const currentRole = args.currentRole ?? "BUYER";
  const buyerParticipantId = currentRole === "BUYER" ? currentParticipantId : otherParticipantId;
  const sellerParticipantId = currentRole === "SELLER" ? currentParticipantId : otherParticipantId;
  const createdAt = args.createdAt;
  const paymentConfirmedAt = ["WAITING_FOR_DELIVERY", "INSPECTION", "DISPUTED", "COMPLETED"].includes(args.status) ? hoursAgo(5) : undefined;
  const deliveredAt = args.delivered || args.status === "INSPECTION" || args.status === "COMPLETED" ? hoursAgo(2) : undefined;
  const room: TransactionRoom = {
    id: args.id,
    code: args.code,
    joinCodeClaimedAt: args.inviteOnly ? undefined : hoursAgo(4.75),
    codeReleasedAt: args.status === "COMPLETED" ? hoursAgo(0.5) : undefined,

    creatorPrincipalId: args.creatorPrincipalId,
    status: args.status,
    terms: makeTerms({ amount: args.amount, title: args.title }),
    termsVersion: 1,
    termsAcceptedBy: args.inviteOnly ? { BUYER: 1, SELLER: null } : { BUYER: 1, SELLER: 1 },
    buyerParticipantId: args.inviteOnly ? buyerParticipantId : buyerParticipantId,
    sellerParticipantId: args.inviteOnly ? undefined : sellerParticipantId,
    payment: {
      status: paymentConfirmedAt ? "CONFIRMED" : "NOT_STARTED",
      amount: args.amount,
      feeAmount: Math.min(50_000, Math.max(1_000, Math.round(args.amount * 0.01))),
      provider: "MOCK",
      reference: paymentConfirmedAt ? `MOCK-${args.code}` : undefined,
      detectedAt: paymentConfirmedAt,
      confirmedAt: paymentConfirmedAt,
    },
    createdAt,
    setupExpiresAt: new Date(new Date(createdAt).getTime() + 60 * 60_000).toISOString(),
    paymentVerifiedAt: paymentConfirmedAt,
    deliveryDeadlineAt: paymentConfirmedAt ? hoursFromNow(args.status === "OVERDUE" ? -3 : 22) : undefined,
    deliverySubmittedAt: deliveredAt,
    inspectionDeadlineAt: deliveredAt ? hoursFromNow(18) : undefined,
    buyerReceivedAt: args.completed ? hoursAgo(1) : undefined,
    completionConsents: args.completed ? { BUYER: true, SELLER: true } : { BUYER: false, SELLER: false },
    extensionRequests: [],
    dispute: args.dispute ? { id: createId("dispute"), openedByRole: "BUYER", reason: "Hai bên cần làm rõ nội dung bàn giao.", openedAt: hoursAgo(1) } : undefined,
    lastActivityAt: hoursAgo(0.25),
    isDemo: true,
  };
  const currentParticipant: Participant = {
    id: currentParticipantId,
    roomId: room.id,
    principalId: args.creatorPrincipalId,
    role: currentRole,
    displayName: currentRole === "BUYER" ? "Bạn · Người mua" : "Bạn · Người bán",
    phoneNumber: "",
    phoneShareConsent: false,
    termsAcceptedVersion: 1,
    joinedAt: hoursAgo(5),
    isCurrentPrincipal: true,
  };
  const otherParticipant: Participant = {
    id: otherParticipantId,
    roomId: room.id,
    principalId: args.otherPrincipalId,
    role: currentRole === "BUYER" ? "SELLER" : "BUYER",
    displayName: currentRole === "BUYER" ? "Người bán" : "Người mua",
    phoneNumber: "",
    phoneShareConsent: false,
    termsAcceptedVersion: args.inviteOnly ? null : 1,
    joinedAt: args.inviteOnly ? createdAt : hoursAgo(4.75),
    isCurrentPrincipal: false,
  };
  const participants = args.inviteOnly ? [currentParticipant] : [currentParticipant, otherParticipant];
  const eventTypes: Array<{ type: RoomEvent["type"]; message: string; at: string }> = [
    { type: "ROOM_CREATED", message: "Phòng giao dịch được tạo.", at: createdAt },
  ];
  if (!args.inviteOnly) {
    eventTypes.push({ type: currentRole === "BUYER" ? "BUYER_JOINED" : "SELLER_JOINED", message: `${currentParticipant.displayName} đã tham gia phòng.`, at: hoursAgo(5) });
    eventTypes.push({ type: currentRole === "BUYER" ? "SELLER_JOINED" : "BUYER_JOINED", message: `${otherParticipant.displayName} đã tham gia phòng.`, at: hoursAgo(4.75) });
    eventTypes.push({ type: "TERMS_ISSUED", message: "Điều kiện giao dịch phiên bản 1 được công bố.", at: hoursAgo(4.7) });
  }
  if (paymentConfirmedAt) eventTypes.push({ type: "PAYMENT_CONFIRMED", message: "Thanh toán mô phỏng đã được xác nhận.", at: paymentConfirmedAt });
  if (deliveredAt) eventTypes.push({ type: "DELIVERY_SUBMITTED", message: "Người bán đã xác nhận bàn giao.", at: deliveredAt });
  if (args.dispute && room.dispute) eventTypes.push({ type: "DISPUTE_OPENED", message: "Tranh chấp đã được mở.", at: room.dispute.openedAt });
  if (args.completed) eventTypes.push({ type: "SETTLED", message: "Kết quả thanh toán mô phỏng đã được xác nhận.", at: hoursAgo(0.5) });
  const events = eventTypes.map((item, index) => ({
    id: createId("event"), roomId: room.id, type: item.type, actorLabel: "Bot hệ thống",
    message: item.message, createdAt: item.at, sequence: index + 1,
  }));
  return { room, participants, events };
}

export function createDemoState(principalId: string, recoveryCodeHash: string): DemoState {
  const otherA = createId("principal");
  const otherB = createId("principal");
  const otherC = createId("principal");
  const otherD = createId("principal");
  const seeds = [
    makeRoom({ id: "room-demo-a81f", code: "LP-A81f2", status: "WAITING_FOR_DELIVERY", currentRole: "BUYER", amount: 2_400_000, title: "Mua bàn phím cơ Keychron", createdAt: hoursAgo(5), creatorPrincipalId: principalId, otherPrincipalId: otherA }),
    makeRoom({ id: "room-demo-b29k", code: "LP-B29k7", status: "INSPECTION", currentRole: "SELLER", amount: 6_800_000, title: "Bán màn hình đồ họa 27 inch", createdAt: hoursAgo(7), delivered: true, creatorPrincipalId: principalId, otherPrincipalId: otherB }),
    makeRoom({ id: "room-demo-c73m", code: "LP-C73m4", status: "DISPUTED", currentRole: "BUYER", amount: 1_100_000, title: "Mua phụ kiện máy ảnh", createdAt: hoursAgo(10), dispute: true, creatorPrincipalId: principalId, otherPrincipalId: otherC }),
    makeRoom({ id: "room-demo-d18q", code: "LP-D18q6", status: "COMPLETED", currentRole: "SELLER", amount: 850_000, title: "Bán bộ phụ kiện bàn làm việc", createdAt: hoursAgo(30), completed: true, delivered: true, creatorPrincipalId: principalId, otherPrincipalId: otherD }),
  ];
  // A demo invite room lets the join flow be tested in the same browser without pretending the current principal created it.
  const inviteSeed = makeRoom({ id: "room-demo-join", code: "LP-Demo1", status: "WAITING_FOR_PARTICIPANT", amount: 520_000, title: "Giao dịch mẫu để thử tham gia phòng", createdAt: new Date().toISOString(), creatorPrincipalId: otherA, otherPrincipalId: principalId, inviteOnly: true });
  inviteSeed.room.creatorPrincipalId = otherA;
  inviteSeed.participants[0].isCurrentPrincipal = false;
  inviteSeed.room.buyerParticipantId = inviteSeed.participants[0].role === "BUYER" ? inviteSeed.participants[0].id : undefined;
  inviteSeed.room.sellerParticipantId = inviteSeed.participants[0].role === "SELLER" ? inviteSeed.participants[0].id : undefined;
  const all = [...seeds, inviteSeed];
  const participants = all.flatMap((entry) => entry.participants);
  // Seed records for the current principal use one stable principal identity even though rooms are isolated.
  participants.forEach((participant) => {
    if (participant.isCurrentPrincipal) participant.principalId = principalId;
  });
  return {
    schemaVersion: 2,
    principal: {
      id: principalId,
      createdAt: new Date().toISOString(),
      recoveryCodeHash,
      recoveryCodeCreatedAt: new Date().toISOString(),
      recoveryCodeAcknowledged: false,
    },
    participants,
    rooms: all.map((entry) => entry.room),
    availableRoomCodes: all.filter((entry) => Boolean(entry.room.codeReleasedAt)).map((entry) => entry.room.code),
    messages: [
      { id: createId("message"), roomId: "room-demo-a81f", senderPrincipalId: otherA, senderRole: "SELLER", senderName: "Người bán", text: "Mình đã chuẩn bị hàng, sẽ bàn giao trong hôm nay.", createdAt: hoursAgo(0.6), deliveryStatus: "READ", readAt: hoursAgo(0.55), sequence: 5 },
      { id: createId("message"), roomId: "room-demo-a81f", senderPrincipalId: principalId, senderRole: "BUYER", senderName: "Bạn", text: "Bạn gửi giúp mình mã vận đơn khi bàn giao nhé.", createdAt: hoursAgo(0.3), deliveryStatus: "SENT", sequence: 6 },
      { id: createId("message"), roomId: "room-demo-b29k", senderPrincipalId: otherB, senderRole: "BUYER", senderName: "Người mua", text: "Mình đã nhận hàng và đang kiểm tra theo điều kiện đã thống nhất.", createdAt: hoursAgo(0.4), deliveryStatus: "READ", readAt: hoursAgo(0.3), sequence: 5 },
      { id: createId("message"), roomId: "room-demo-c73m", senderPrincipalId: otherC, senderRole: "SELLER", senderName: "Người bán", text: "Mình muốn trao đổi lại về điều kiện bàn giao.", createdAt: hoursAgo(0.5), deliveryStatus: "SENT", sequence: 6 },
    ],
    events: all.flatMap((entry) => entry.events),
    notifications: [
      { id: createId("notification"), roomId: "room-demo-a81f", title: "Có tin nhắn mới", body: "Người bán đã gửi tin nhắn trong phòng LP-A81F.", createdAt: hoursAgo(0.3), category: "CHAT" },
      { id: createId("notification"), roomId: "room-demo-c73m", title: "Phòng đang có tranh chấp", body: "Phòng LP-C73M đang tạm dừng các bước xử lý tự động.", createdAt: hoursAgo(0.5), category: "ROOM" },
    ],
    notificationPreferences: { inAppEnabled: true, browserEnabled: false, emailEnabled: false, emailAddress: "", emailVerified: false },
  };
}
