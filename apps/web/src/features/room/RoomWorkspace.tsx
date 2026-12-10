"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/providers/AppProvider";
import type { Participant, ParticipantRole, RoomEvent, ChatMessage, TransactionRoom } from "@/domain/models";
import { EVENT_META, ROOM_STATUS_META, canRequestDeliveryExtension, formatRole } from "@/domain/rules";
import { formatDateTime, formatDuration, formatMoney, formatShortTime, initials } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Field, TextareaField } from "@/components/ui/Field";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ApiRoomWorkspace } from "@/features/room/ApiRoomWorkspace";

interface RoomWorkspaceProps { roomId: string }
type WorkspaceTab = "TIMELINE" | "TERMS" | "PAYMENT";
type TimelineItem = { kind: "event"; sequence: number; value: RoomEvent } | { kind: "message"; sequence: number; value: ChatMessage };

function roleParticipant(room: TransactionRoom, role: ParticipantRole, participants: Participant[]) {
  const id = role === "BUYER" ? room.buyerParticipantId : room.sellerParticipantId;
  return participants.find((participant) => participant.id === id);
}

function paymentStatusLabel(status: TransactionRoom["payment"]["status"]): string {
  return ({ NOT_STARTED: "Chưa tạo yêu cầu", PENDING: "Đang chờ thanh toán", DETECTED: "Đã phát hiện · đang xác minh", CONFIRMED: "Đã xác nhận (mô phỏng)", FAILED: "Thanh toán chưa thành công" })[status];
}

function hasFutureDeliveryExtensionDeadline(
  deliveryDeadlineAt: string | null | undefined,
  extensionHours: number,
): boolean {
  if (!deliveryDeadlineAt) return true;

  const currentDeadline = Date.parse(deliveryDeadlineAt);
  if (!Number.isFinite(currentDeadline)) return false;

  const proposedDeadline = currentDeadline + extensionHours * 3_600_000;
  return proposedDeadline > Date.now();
}
function MockRoomWorkspace({ roomId }: RoomWorkspaceProps) {
  const router = useRouter();
  const {
    state, hydrated, getParticipantForCurrentPrincipal, getRoomMessages, getRoomEvents,
    markRoomRead, sendMessage, acceptTerms, declineTerms, createPaymentIntent, confirmMockPayment, updateRoomTerms,
    submitDelivery, confirmBuyerReceived, requestDeliveryExtension, respondToExtension,
    confirmCompletion, openDispute, setPhoneShareConsent, simulateNextStep,
    simulateOtherCompletion, simulateOtherRead, simulatePayoutSuccess, joinAsObserver,
  } = useApp();
  const [tab, setTab] = useState<WorkspaceTab>("TIMELINE");
  const [messageText, setMessageText] = useState("");
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [extensionHours, setExtensionHours] = useState("24");
  const [extensionReason, setExtensionReason] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [termsEditOpen, setTermsEditOpen] = useState(false);
  const [termsDraft, setTermsDraft] = useState({
    title: "", description: "", amount: "", deliveryConditions: "",
    deliveryPeriodHours: "", inspectionPeriodHours: "", additionalTerms: "",
  });
  const [formError, setFormError] = useState("");
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [copiedJoinLink, setCopiedJoinLink] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");

  const room = state?.rooms.find((item) => item.id === roomId);
  const participant = getParticipantForCurrentPrincipal(roomId);
  const role = participant?.role ?? null;
  const messages = getRoomMessages(roomId);
  const events = getRoomEvents(roomId);
  const statusMeta = room ? ROOM_STATUS_META[room.status] : null;

  const roomReadIdentity = room?.id ?? null;
  const participantReadIdentity = participant?.id ?? null;

  useEffect(() => {
    if (hydrated && roomReadIdentity && participantReadIdentity) {
      markRoomRead(roomId);
    }
  }, [hydrated, roomReadIdentity, participantReadIdentity, roomId, markRoomRead]);
  const timeline = useMemo<TimelineItem[]>(() => [
    ...events.map((value) => ({ kind: "event" as const, sequence: value.sequence, value })),
    ...messages.map((value) => ({ kind: "message" as const, sequence: value.sequence, value })),
  ].sort((a, b) => a.sequence - b.sequence), [events, messages]);

  if (!hydrated || !state) return <div className="app-loading"><div className="loader-mark"><Icon name="shield-check" size={25}/></div><strong>Đang tải phòng giao dịch</strong></div>;
  if (!room || !participant) return (
    <div className="page-stack"><div className="page-breadcrumb"><Link href="/">Trang chủ</Link><Icon name="arrow-right" size={12}/><span>Phòng giao dịch</span></div><div className="empty-state"><Icon name="lock" size={28}/><strong>Không thể mở phòng này</strong><span>Phòng không tồn tại hoặc danh tính hiện tại chưa có quyền tham gia.</span><Button variant="outline" onClick={() => router.push("/")}>Về trang chủ</Button></div></div>
  );

  const buyer = roleParticipant(room, "BUYER", state.participants);
  const seller = roleParticipant(room, "SELLER", state.participants);
  const bothPhoneConsented = Boolean(buyer?.phoneShareConsent && seller?.phoneShareConsent);
  const pendingExtension = room.extensionRequests.find((request) => request.status === "PENDING");
  const currentHasAccepted = participant.termsAcceptedVersion === room.termsVersion;
  const isDeliveryPhase = room.status === "WAITING_FOR_DELIVERY" || (room.status === "OVERDUE" && room.overduePhase === "DELIVERY");
  const isInspectionPhase = room.status === "INSPECTION" || (room.status === "OVERDUE" && room.overduePhase === "INSPECTION");
  const completionReady = isInspectionPhase && Boolean(room.buyerReceivedAt);
  const deadline = isInspectionPhase ? room.inspectionDeadlineAt : room.paymentVerifiedAt ? room.deliveryDeadlineAt : room.setupExpiresAt;
  const canDispute = Boolean(buyer && seller) && !["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status);
  const canEditTerms = room.creatorPrincipalId === state.principal.id
    && ["WAITING_FOR_PARTICIPANT", "TERMS_PENDING", "WAITING_FOR_PAYMENT"].includes(room.status)
    && room.payment.status === "NOT_STARTED"
    && !room.paymentVerifiedAt;

  const openTermsEditor = () => {
    setTermsDraft({
      title: room.terms.title,
      description: room.terms.description,
      amount: String(room.terms.amount),
      deliveryConditions: room.terms.deliveryConditions,
      deliveryPeriodHours: String(room.terms.deliveryPeriodHours),
      inspectionPeriodHours: String(room.terms.inspectionPeriodHours),
      additionalTerms: room.terms.additionalTerms,
    });
    setFormError("");
    setTermsEditOpen(true);
  };

  const submitTermsEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amount = Number(termsDraft.amount.replace(/[.,\s]/g, ""));
    const deliveryPeriodHours = Number(termsDraft.deliveryPeriodHours);
    const inspectionPeriodHours = Number(termsDraft.inspectionPeriodHours);
    if (!Number.isSafeInteger(amount) || amount <= 0) { setFormError("Số tiền phải là số nguyên dương hợp lệ."); return; }
    if (!Number.isSafeInteger(deliveryPeriodHours) || deliveryPeriodHours < 1) { setFormError("Thời gian bàn giao phải là số giờ nguyên lớn hơn 0."); return; }
    if (!Number.isSafeInteger(inspectionPeriodHours) || inspectionPeriodHours < 1) { setFormError("Thời gian kiểm tra phải là số giờ nguyên lớn hơn 0."); return; }
    const updated = updateRoomTerms(roomId, {
      title: termsDraft.title,
      description: termsDraft.description,
      amount,
      deliveryConditions: termsDraft.deliveryConditions,
      deliveryPeriodHours,
      inspectionPeriodHours,
      additionalTerms: termsDraft.additionalTerms,
    });
    if (!updated) { setFormError("Không thể cập nhật điều kiện. Hãy kiểm tra quyền tạo phòng và trạng thái thanh toán."); return; }
    setTermsEditOpen(false);
    setFormError("");
  };

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedRoomCode(true);
      setCopyFeedback("Mã phòng đã được sao chép.");
      window.setTimeout(() => setCopiedRoomCode(false), 1800);
      window.setTimeout(() => setCopyFeedback(""), 2200);
    } catch {
      setCopiedRoomCode(false);
      setCopyFeedback("Không thể sao chép mã phòng. Bạn có thể bôi đen mã để sao chép thủ công.");
    }
  };

  const copyJoinLink = async () => {
    if (room.joinCodeClaimedAt || room.codeReleasedAt || (room.buyerParticipantId && room.sellerParticipantId)) {
      setCopyFeedback("Mã tham gia đã được sử dụng hoặc thu hồi.");
      return;
    }
    const joinLink = `${window.location.origin}/join?code=${encodeURIComponent(room.code)}`;
    try {
      await navigator.clipboard.writeText(joinLink);
      setCopiedJoinLink(true);
      setCopyFeedback("Link tham gia đã được sao chép. Link sử dụng chính Room Code này.");
      window.setTimeout(() => setCopiedJoinLink(false), 1800);
      window.setTimeout(() => setCopyFeedback(""), 2200);
    } catch {
      setCopiedJoinLink(false);
      setCopyFeedback("Không thể sao chép link. Hãy thử lại trên localhost hoặc kết nối HTTPS.");
    }
  };

  const submitMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!messageText.trim()) return;
    if (messageText.length > 1000) { setFormError("Tin nhắn tối đa 1.000 ký tự."); return; }
    sendMessage(roomId, messageText);
    setMessageText("");
    setFormError("");
  };

  const submitExtension = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const hours = Number(extensionHours);
    if (!Number.isSafeInteger(hours) || hours < 1) { setFormError("Thời gian gia hạn phải là số giờ nguyên lớn hơn 0."); return; }
    if (!extensionReason.trim()) { setFormError("Nhập lý do gia hạn."); return; }
    if (!hasFutureDeliveryExtensionDeadline(room.deliveryDeadlineAt, hours)) { setFormError("Thời hạn mới phải nằm trong tương lai. Tăng số giờ gia hạn."); return; }
    requestDeliveryExtension(roomId, hours, extensionReason.trim());
    setExtensionOpen(false);
    setExtensionReason("");
    setFormError("");
  };

  const submitDispute = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!disputeReason.trim()) { setFormError("Nhập lý do mở tranh chấp."); return; }
    openDispute(roomId, disputeReason.trim());
    setDisputeOpen(false);
    setDisputeReason("");
    setFormError("");
  };

  return (
    <div className="workspace-page">
      <div className="page-breadcrumb"><Link href="/">Trang chủ</Link><Icon name="arrow-right" size={12}/><span>{room.code}</span></div>
      <div className="workspace-top">
        <div className="workspace-title">
          <span className="workspace-title__icon"><Icon name="file" size={20}/></span>
          <div><h1>{room.terms.title || "Phòng giao dịch"}</h1><p>Bạn là {formatRole(role!)} · Cập nhật {formatDateTime(room.lastActivityAt)}</p></div>
        </div>
        <div className="workspace-top__actions">
          <Badge tone={statusMeta?.tone ?? "neutral"} dot>{statusMeta?.label}</Badge>
          <Button variant="outline" size="sm" leadingIcon={<Icon name="copy" size={14}/>} onClick={copyJoinLink} disabled={Boolean(room.joinCodeClaimedAt || room.codeReleasedAt || (room.buyerParticipantId && room.sellerParticipantId))}>{room.codeReleasedAt ? "Mã đã thu hồi" : room.joinCodeClaimedAt || (room.buyerParticipantId && room.sellerParticipantId) ? "Mã đã được sử dụng" : copiedJoinLink ? "Đã sao chép link" : "Sao chép link tham gia"}</Button>
        </div>
      </div>
      {room.isDemo && <div className="notice notice--warning"><Icon name="info" size={17}/><p>Đây là phòng dữ liệu mô phỏng. Không có khoản tiền thật, QR thật hoặc lệnh chuyển tiền nào được tạo.</p></div>}
      {room.status === "DISPUTED" && <div className="notice notice--danger"><Icon name="alert" size={17}/><p>Phòng đang có tranh chấp. Các bước hoàn tất và xử lý tài chính tự động đang tạm dừng. Quản trị viên (nếu được mời) chỉ có quyền quan sát.</p></div>}

      <div className="workspace-grid">
        <aside className="workspace-left">
          <Card className="room-overview-card">
            <div className="room-code-panel">
              <div className="room-code-panel__content">
                <span className="room-code-panel__label">{room.codeReleasedAt ? "Mã phòng · đã thu hồi" : room.joinCodeClaimedAt ? "Mã phòng · đã được sử dụng" : "Mã phòng · chia sẻ cho người còn lại"}</span>
                <code className="room-code-panel__value">{room.code}</code>
                <p className="room-code-panel__hint" aria-live="polite">{copyFeedback || (room.codeReleasedAt ? "Mã đã trở lại kho và có thể được cấp cho phòng khác." : room.joinCodeClaimedAt ? "Mã đã được dùng để nhận vị trí còn trống; không thể tham gia thêm." : "Chia sẻ mã này. Người đầu tiên xác nhận tham gia thành công sẽ nhận vị trí còn trống.")}</p>
              </div>
              <div className="room-code-panel__action">
                <Button variant="outline" size="sm" leadingIcon={<Icon name={copiedRoomCode ? "copy-check" : "copy"} size={14}/>} onClick={copyRoomCode} disabled={Boolean(room.joinCodeClaimedAt || room.codeReleasedAt || (room.buyerParticipantId && room.sellerParticipantId))}>
                  {room.codeReleasedAt ? "Mã đã thu hồi" : room.joinCodeClaimedAt || (room.buyerParticipantId && room.sellerParticipantId) ? "Mã đã sử dụng" : copiedRoomCode ? "Đã sao chép mã" : "Sao chép mã"}
                </Button>
              </div>
            </div>
            <p className="room-overview-card__title">Giá trị giao dịch</p>
            <div className="room-amount">{formatMoney(room.terms.amount)}</div>
            <div className="room-facts">
              <div className="room-fact"><span>Phí trung gian (mẫu)</span><strong>{formatMoney(room.payment.feeAmount)}</strong></div>
              <div className="room-fact"><span>Thanh toán</span><strong>{paymentStatusLabel(room.payment.status)}</strong></div>
            </div>
            <div className="divider" style={{ margin: "17px 0" }}/>
            <div className="panel-title"><div><h3>Thành viên</h3><p>Hai bên tham gia phòng</p></div><Badge tone="success">2 vai trò</Badge></div>
            <div className="participant-list">
              {[{ label: "Người mua", item: buyer }, { label: "Người bán", item: seller }].map(({ label, item }) => (
                <div className="participant-item" key={label}>
                  <span className="participant-avatar">{initials(item?.displayName || label)}</span>
                  <span className="participant-item__copy"><strong>{item?.displayName || `Chưa có ${label.toLowerCase()}`}</strong><span>{label}{item?.principalId === state.principal.id ? " · Bạn" : ""}</span></span>
                  <span className="participant-item__right">{item ? <Badge tone="success">Đã tham gia</Badge> : <Badge tone="warning">Đang chờ</Badge>}</span>
                </div>
              ))}
            </div>
            <div className="divider" style={{ margin: "16px 0" }}/>
            <div className="phone-sharing">
              <div className="row-between"><strong className="field__label">Số điện thoại liên hệ</strong><Badge tone={bothPhoneConsented ? "success" : "neutral"}>{bothPhoneConsented ? "Đã đồng ý chia sẻ" : "Đang ẩn"}</Badge></div>
              <p>{bothPhoneConsented ? "Hai bên đã đồng ý chia sẻ. Thông tin liên hệ được hiển thị cho Buyer và Seller." : "Chỉ hiển thị khi cả hai bên cùng đồng ý chia sẻ."}</p>
              {bothPhoneConsented && <div className="phone-shared-values"><span>Buyer: {buyer?.phoneNumber || "Chưa nhập"}</span><span>Seller: {seller?.phoneNumber || "Chưa nhập"}</span></div>}
              <label className="checkbox-row"><input type="checkbox" checked={participant.phoneShareConsent} onChange={(event) => setPhoneShareConsent(roomId, event.target.checked)}/>{participant.phoneShareConsent ? "Tôi đồng ý chia sẻ số điện thoại đã nhập." : "Tôi đồng ý chia sẻ số điện thoại đã nhập."}</label>
            </div>
          </Card>

          <Card className="timer-card">
            <div className="timer-card__head"><strong><Icon name="clock" size={14}/> {isInspectionPhase ? "Thời gian kiểm tra" : room.paymentVerifiedAt ? "Thời hạn bàn giao" : "Thời hạn thống nhất & thanh toán"}</strong><Badge tone={room.status === "OVERDUE" ? "danger" : "info"}>{room.status === "OVERDUE" ? "Quá hạn" : isInspectionPhase ? "Giai đoạn 2" : room.paymentVerifiedAt ? "Giai đoạn 1" : "Thiết lập phòng"}</Badge></div>
            <div className="timer-card__value">{formatDuration(deadline)}</div>
            <p className="timer-card__sub">{deadline ? `Hạn: ${formatDateTime(deadline)}` : "Bộ đếm bắt đầu sau khi thanh toán được xác nhận."}</p>
          </Card>

          <Card className="action-panel">
            <div><h3>Bước tiếp theo</h3><p>{getActionDescription(room, role)}</p></div>
            {room.status === "TERMS_PENDING" && !currentHasAccepted && <div className="action-grid"><Button onClick={() => acceptTerms(roomId)} leadingIcon={<Icon name="check" size={15}/>}>Đồng ý điều kiện</Button><Button variant="outline" onClick={() => declineTerms(roomId)}>Chưa đồng ý</Button></div>}
            {room.status === "WAITING_FOR_PAYMENT" && role === "BUYER" && <div className="stack"><Button block onClick={() => createPaymentIntent(roomId)} disabled={room.payment.status === "PENDING"}>Tạo hướng dẫn thanh toán mô phỏng</Button>{room.payment.status === "PENDING" && <Button block variant="secondary" onClick={() => confirmMockPayment(roomId)}>Mô phỏng xác nhận tiền vào</Button>}</div>}
            {room.status === "WAITING_FOR_PAYMENT" && role === "SELLER" && <div className="notice notice--info"><Icon name="clock" size={16}/><p>Đang chờ người mua hoàn tất thanh toán. Bạn không cần thực hiện thao tác nào lúc này.</p></div>}
            {isDeliveryPhase && role === "SELLER" && <Button block onClick={() => submitDelivery(roomId)} leadingIcon={<Icon name="package" size={15}/>}>Xác nhận đã bàn giao</Button>}
            {isDeliveryPhase && role === "BUYER" && <div className="notice notice--info"><Icon name="clock" size={16}/><p>Đang chờ người bán xác nhận bàn giao. Khi họ xác nhận, thời gian kiểm tra sẽ bắt đầu.</p></div>}
            {isInspectionPhase && role === "BUYER" && !room.buyerReceivedAt && <Button block onClick={() => confirmBuyerReceived(roomId)} leadingIcon={<Icon name="check-circle" size={15}/>}>Xác nhận đã nhận hàng</Button>}
            {room.buyerReceivedAt && isInspectionPhase && <div className="stack"><div className="notice notice--success"><Icon name="check-circle" size={16}/><p>Người mua đã xác nhận nhận hàng. Mỗi bên cần xác nhận hoàn tất riêng.</p></div><div className="completion-checks"><span>{room.completionConsents.BUYER ? <Icon name="check-circle" size={14}/> : <Icon name="clock" size={14}/>} Người mua {room.completionConsents.BUYER ? "đã xác nhận" : "chưa xác nhận"}</span><span>{room.completionConsents.SELLER ? <Icon name="check-circle" size={14}/> : <Icon name="clock" size={14}/>} Người bán {room.completionConsents.SELLER ? "đã xác nhận" : "chưa xác nhận"}</span></div></div>}
            {pendingExtension && <div className="extension-pending"><strong>Yêu cầu gia hạn đang chờ</strong><span>Đề xuất hạn mới: {formatDateTime(pendingExtension.requestedDeadlineAt)}</span>{pendingExtension.requestedByRole !== role && <div className="action-grid"><Button size="sm" onClick={() => respondToExtension(roomId, pendingExtension.id, true)}>Đồng ý</Button><Button size="sm" variant="outline" onClick={() => respondToExtension(roomId, pendingExtension.id, false)}>Từ chối</Button></div>}</div>}
            {canRequestDeliveryExtension(room) && !pendingExtension && <Button block variant="outline" leadingIcon={<Icon name="calendar" size={15}/>} onClick={() => setExtensionOpen(true)}>Đề nghị gia hạn bàn giao</Button>}
            <Button block className="completion-fixed-trigger" disabled={!completionReady || room.completionConsents[role!]} onClick={() => confirmCompletion(roomId)} leadingIcon={<Icon name="check-double" size={15}/>}>{room.completionConsents[role!] ? "Bạn đã xác nhận hoàn tất" : "Xác nhận hoàn tất giao dịch"}</Button>
            {!completionReady && <p className="fine-print">Nút hoàn tất chỉ khả dụng sau khi người mua xác nhận đã nhận hàng.</p>}
            <Button block variant="outline" disabled={!canDispute || room.status === "DISPUTED"} onClick={() => setDisputeOpen(true)} leadingIcon={<Icon name="alert" size={15}/>}>Mở tranh chấp</Button>
            <div className="refund-placeholder"><strong>Hoàn tiền cho người mua</strong><span>Quyền khởi tạo yêu cầu hoàn tiền đang chờ chốt trong đặc tả. Khi được bật, yêu cầu vẫn cần cả hai bên xác nhận.</span></div>
            {room.status === "DISPUTED" && <Button block variant="secondary" onClick={() => { joinAsObserver(roomId); router.push(`/observer/disputes/${roomId}`); }} leadingIcon={<Icon name="eye" size={15}/>}>Mở chế độ quan sát (demo)</Button>}
          </Card>
        </aside>

        <section className="workspace-right">
          <div className="workspace-tabs" role="tablist" aria-label="Nội dung phòng giao dịch">
            <button className={`workspace-tab${tab === "TIMELINE" ? " is-active" : ""}`} role="tab" aria-selected={tab === "TIMELINE"} onClick={() => setTab("TIMELINE")}><Icon name="message" size={14}/> Trao đổi</button>
            <button className={`workspace-tab${tab === "TERMS" ? " is-active" : ""}`} role="tab" aria-selected={tab === "TERMS"} onClick={() => setTab("TERMS")}><Icon name="file" size={14}/> Điều kiện</button>
            <button className={`workspace-tab${tab === "PAYMENT" ? " is-active" : ""}`} role="tab" aria-selected={tab === "PAYMENT"} onClick={() => setTab("PAYMENT")}><Icon name="credit-card" size={14}/> Thanh toán</button>
          </div>

          {tab === "TIMELINE" && <Card padding="none" className="timeline-card">
            <div className="timeline-card__head"><div><h2>Trao đổi giao dịch</h2><p>Thông báo hệ thống và tin nhắn được hiển thị theo thứ tự thời gian.</p></div><Badge tone="success"><span className="live-dot"/> Timeline</Badge></div>
            <div className="timeline-body" aria-live="polite">
              <div className="timeline-date">Lịch sử phòng giao dịch</div>
              {timeline.length === 0 && <div className="empty-state empty-state--compact"><Icon name="message" size={25}/><strong>Chưa có nội dung trao đổi</strong><span>Tin nhắn và thông báo hệ thống sẽ xuất hiện tại đây.</span></div>}
              {timeline.map((item) => item.kind === "event" ? <SystemEventItem key={item.value.id} event={item.value}/> : <ChatMessageItem key={item.value.id} message={item.value} own={item.value.senderPrincipalId === state.principal.id}/>) }
            </div>
            <form className="timeline-composer" onSubmit={submitMessage}>
              <div className="timeline-composer__field"><textarea
                value={messageText}
                onChange={(event) => setMessageText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey) return;
                  if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }}
                maxLength={1000}
                rows={1}
                placeholder="Nhập tin nhắn cho người còn lại…"
                aria-label="Nội dung tin nhắn"
              /><button className="timeline-composer__send" type="submit" disabled={!messageText.trim()} aria-label="Gửi tin nhắn"><Icon name="send" size={17}/></button></div>
              <div className="timeline-composer__foot"><span>Enter để gửi · Shift+Enter để xuống dòng · Chỉ hỗ trợ văn bản.</span><span>{messageText.length}/1.000</span></div>
              {formError && <p className="inline-error">{formError}</p>}
            </form>
          </Card>}

          {tab === "TERMS" && <Card className="workspace-tab-panel">
            <div className="panel-title"><div><h2>Điều kiện giao dịch</h2><p>Phiên bản {room.termsVersion} · Hai bên cần chấp nhận cùng phiên bản</p></div><div className="row-between">{canEditTerms && <Button size="sm" variant="outline" leadingIcon={<Icon name="edit" size={14}/>} onClick={openTermsEditor}>Sửa điều kiện</Button>}<Badge tone={currentHasAccepted ? "success" : "warning"}>{currentHasAccepted ? "Bạn đã đồng ý" : "Chờ bạn xác nhận"}</Badge></div></div>
            <div className="terms-detail-list">
              <TermDetail label="Tên giao dịch" value={room.terms.title}/>
              <TermDetail label="Mô tả sản phẩm / dịch vụ" value={room.terms.description}/>
              <TermDetail label="Giá trị giao dịch" value={formatMoney(room.terms.amount)}/>
              <TermDetail label="Điều kiện bàn giao" value={room.terms.deliveryConditions}/>
              <TermDetail label="Thời gian bàn giao" value={`${room.terms.deliveryPeriodHours} giờ kể từ khi thanh toán xác nhận`}/>
              <TermDetail label="Thời gian kiểm tra" value={`${room.terms.inspectionPeriodHours} giờ kể từ khi người bán xác nhận bàn giao`}/>
              <TermDetail label="Điều khoản bổ sung" value={room.terms.additionalTerms || "Không có"}/>
            </div>
            <div className="divider" style={{ margin: "17px 0" }}/>
            <div className="acceptance-grid"><span><strong>Người mua</strong><Badge tone={room.termsAcceptedBy.BUYER === room.termsVersion ? "success" : "warning"}>{room.termsAcceptedBy.BUYER === room.termsVersion ? "Đã đồng ý" : "Chưa đồng ý"}</Badge></span><span><strong>Người bán</strong><Badge tone={room.termsAcceptedBy.SELLER === room.termsVersion ? "success" : "warning"}>{room.termsAcceptedBy.SELLER === room.termsVersion ? "Đã đồng ý" : "Chưa đồng ý"}</Badge></span></div>
          </Card>}

          {tab === "PAYMENT" && <Card className="workspace-tab-panel">
            <div className="panel-title"><div><h2>Trạng thái thanh toán</h2><p>Chế độ thanh toán giả lập, chưa kết nối payOS hoặc ngân hàng.</p></div><Badge tone="warning">Mock provider</Badge></div>
            <div className="mock-payment-panel">
              <div className="mock-payment-panel__symbol"><Icon name="credit-card" size={26}/></div>
              <div><span className="field__label">Số tiền giao dịch</span><div className="room-amount">{formatMoney(room.payment.amount)}</div></div>
              <div className="summary-row"><span>Phí trung gian tạm tính</span><strong>{formatMoney(room.payment.feeAmount)}</strong></div>
              <div className="summary-row"><span>Tổng người mua cần thanh toán</span><strong>{formatMoney(room.payment.amount + room.payment.feeAmount)}</strong></div>
              <div className="summary-row"><span>Trạng thái</span><strong>{paymentStatusLabel(room.payment.status)}</strong></div>
              {room.payment.reference && <div className="summary-row"><span>Mã tham chiếu mô phỏng</span><strong>{room.payment.reference}</strong></div>}
              <div className="notice notice--warning"><Icon name="alert" size={16}/><p>Không quét QR và không chuyển tiền thật. Màn hình này chỉ chứng minh cách giao diện phản ứng với các trạng thái thanh toán mẫu.</p></div>
            </div>
          </Card>}

          <details className="demo-controls">
            <summary><Icon name="activity" size={14}/> Công cụ kiểm thử tiến trình (chỉ dùng trong prototype)</summary>
            <div className="demo-controls__body">
              <p>Các thao tác dưới đây giả lập hành động của bên còn lại hoặc nhà cung cấp. Chúng không gọi ngân hàng, payOS hay backend thật.</p>
              <div className="action-grid">
                <Button size="sm" variant="outline" onClick={() => simulateNextStep(roomId)}>Mô phỏng bước tiếp theo</Button>
                {isInspectionPhase && room.buyerReceivedAt && <Button size="sm" variant="outline" onClick={() => simulateOtherCompletion(roomId)}>Mô phỏng xác nhận bên kia</Button>}
                {messages.some((message) => message.senderPrincipalId === state.principal.id && message.deliveryStatus !== "READ") && <Button size="sm" variant="outline" onClick={() => simulateOtherRead(roomId)}>Mô phỏng bên kia đã đọc chat</Button>}
                {room.status === "PAYOUT_PROCESSING" && <Button size="sm" variant="outline" onClick={() => simulatePayoutSuccess(roomId)}>Mô phỏng kết quả chi trả</Button>}
              </div>
            </div>
          </details>
        </section>
      </div>

      <Modal open={termsEditOpen} title="Cập nhật điều kiện giao dịch" description="Chỉ người tạo phòng được chỉnh sửa trước khi thanh toán. Phiên bản mới sẽ yêu cầu cả hai bên xác nhận lại." onClose={() => setTermsEditOpen(false)}>
        <form className="stack" onSubmit={submitTermsEdit}>
          <Field label="Tên giao dịch" name="edit-title" value={termsDraft.title} onChange={(event) => setTermsDraft((current) => ({ ...current, title: event.target.value }))} required maxLength={120}/>
          <TextareaField label="Mô tả sản phẩm / dịch vụ" name="edit-description" value={termsDraft.description} onChange={(event) => setTermsDraft((current) => ({ ...current, description: event.target.value }))} required maxLength={2000}/>
          <Field label="Số tiền giao dịch (VND)" name="edit-amount" type="text" inputMode="numeric" value={termsDraft.amount} onChange={(event) => setTermsDraft((current) => ({ ...current, amount: event.target.value }))} required hint="Nhập số nguyên VND, không nhập ký hiệu tiền tệ."/>
          <TextareaField label="Điều kiện bàn giao" name="edit-delivery-conditions" value={termsDraft.deliveryConditions} onChange={(event) => setTermsDraft((current) => ({ ...current, deliveryConditions: event.target.value }))} required maxLength={2000}/>
          <div className="field-grid">
            <Field label="Thời gian bàn giao (giờ)" name="edit-delivery-hours" type="number" min={1} step={1} value={termsDraft.deliveryPeriodHours} onChange={(event) => setTermsDraft((current) => ({ ...current, deliveryPeriodHours: event.target.value }))} required/>
            <Field label="Thời gian kiểm tra (giờ)" name="edit-inspection-hours" type="number" min={1} step={1} value={termsDraft.inspectionPeriodHours} onChange={(event) => setTermsDraft((current) => ({ ...current, inspectionPeriodHours: event.target.value }))} required/>
          </div>
          <TextareaField label="Điều khoản bổ sung (không bắt buộc)" name="edit-additional-terms" value={termsDraft.additionalTerms} onChange={(event) => setTermsDraft((current) => ({ ...current, additionalTerms: event.target.value }))} maxLength={2000}/>
          <div className="notice notice--warning"><Icon name="alert" size={16}/><p>Khi lưu, hệ thống tăng phiên bản điều kiện. Xác nhận của người còn lại sẽ được đặt lại và cần chấp nhận phiên bản mới.</p></div>
          {formError && <p className="inline-error">{formError}</p>}
          <Button type="submit" block>Lưu phiên bản điều kiện mới</Button>
        </form>
      </Modal>

      <Modal open={extensionOpen} title="Đề nghị gia hạn bàn giao" description="Chỉ thời gian bàn giao được gia hạn. Thời gian kiểm tra hàng không thay đổi." onClose={() => setExtensionOpen(false)}>
        <form className="stack" onSubmit={submitExtension}>
          <Field label="Gia hạn thêm (giờ)" name="extension-hours" type="number" min={1} value={extensionHours} onChange={(event) => setExtensionHours(event.target.value)} required hint="Nhập số giờ muốn gia hạn thêm. Thời hạn mới không thể ngắn hơn thời hạn hiện tại." />
          <TextareaField label="Lý do gia hạn" name="extension-reason" value={extensionReason} onChange={(event) => setExtensionReason(event.target.value)} placeholder="Giải thích ngắn gọn lý do cần thêm thời gian…" required maxLength={500}/>
          {formError && <p className="inline-error">{formError}</p>}
          <div className="notice notice--info"><Icon name="info" size={16}/><p>Yêu cầu chỉ được áp dụng sau khi người còn lại đồng ý. Hạn mới không được sớm hơn hạn hiện tại.</p></div>
          <Button type="submit" block>Gửi yêu cầu gia hạn</Button>
        </form>
      </Modal>

      <Modal open={disputeOpen} title="Mở tranh chấp" description="Khi mở tranh chấp, các bước hoàn tất và xử lý tài chính tự động sẽ tạm dừng." onClose={() => setDisputeOpen(false)}>
        <form className="stack" onSubmit={submitDispute}>
          <TextareaField label="Lý do tranh chấp" name="dispute-reason" value={disputeReason} onChange={(event) => setDisputeReason(event.target.value)} placeholder="Mô tả rõ vấn đề cần hai bên làm rõ…" required maxLength={1000}/>
          {formError && <p className="inline-error">{formError}</p>}
          <div className="notice notice--warning"><Icon name="eye" size={16}/><p>Quản trị viên chỉ được mời vào quan sát nội dung và lịch sử. Họ không có quyền quyết định hoặc thay đổi giao dịch.</p></div>
          <Button type="submit" variant="danger" block>Gửi yêu cầu tranh chấp</Button>
        </form>
      </Modal>
    </div>
  );
}

function SystemEventItem({ event }: { event: RoomEvent }) {
  const icon = EVENT_META[event.type].icon as IconName;
  return <div className="timeline-event"><span className="timeline-event__icon"><Icon name={icon} size={14}/></span><div className="timeline-event__copy"><strong>{event.message}</strong>{event.details && <span>{event.details}</span>}<time>{formatShortTime(event.createdAt)} · Bot hệ thống</time></div></div>;
}

function ChatMessageItem({ message, own }: { message: ChatMessage; own: boolean }) {
  return <div className={`chat-message${own ? " chat-message--own" : ""}`}><span className="chat-message__sender">{own ? "Bạn" : message.senderName} · {formatRole(message.senderRole)}</span><div className="chat-message__bubble">{message.text}</div><span className="chat-message__meta">{formatShortTime(message.createdAt)} {own && <><Icon name={message.deliveryStatus === "READ" ? "check-double" : "check"} size={12}/>{message.deliveryStatus === "READ" ? "Đã đọc" : "Đã gửi"}</>}</span></div>;
}

function TermDetail({ label, value }: { label: string; value: string }) {
  return <div className="term-detail"><span>{label}</span><p>{value || "Chưa có thông tin"}</p></div>;
}

function getActionDescription(room: TransactionRoom, role: ParticipantRole | null): string {
  if (room.status === "TERMS_PENDING") return "Xem kỹ điều kiện và xác nhận phiên bản hiện tại.";
  if (room.status === "WAITING_FOR_PAYMENT") return role === "BUYER" ? "Tạo hướng dẫn và thử nghiệm xác nhận thanh toán mẫu." : "Người mua đang thực hiện bước thanh toán.";
  if (room.status === "WAITING_FOR_DELIVERY") return role === "SELLER" ? "Khi đã bàn giao, xác nhận để bắt đầu thời gian kiểm tra." : "Theo dõi mốc bàn giao đã thỏa thuận.";
  if (room.status === "INSPECTION") return role === "BUYER" ? "Kiểm tra hàng và xác nhận đã nhận khi phù hợp." : "Theo dõi thời gian kiểm tra của người mua.";
  if (room.status === "DISPUTED") return "Hai bên cần trao đổi và tự thống nhất hướng giải quyết.";
  if (room.status === "PAYOUT_PROCESSING") return "Hai bên đã xác nhận. Chờ kết quả mô phỏng từ nhà cung cấp.";
  if (room.status === "COMPLETED") return "Giao dịch mẫu đã hoàn tất.";
  return "Theo dõi các cập nhật của phòng giao dịch.";
}

export function RoomWorkspace({ roomId }: RoomWorkspaceProps) {
  const { appMode } = useApp();

  return appMode === "api"
    ? <ApiRoomWorkspace roomId={roomId} />
    : <MockRoomWorkspace roomId={roomId} />;
}