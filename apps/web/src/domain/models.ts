export type ParticipantRole = "BUYER" | "SELLER";

export type RoomStatus =
  | "DRAFT"
  | "WAITING_FOR_PARTICIPANT"
  | "TERMS_PENDING"
  | "WAITING_FOR_PAYMENT"
  | "PAYMENT_DETECTED"
  | "WAITING_FOR_DELIVERY"
  | "INSPECTION"
  | "OVERDUE"
  | "DISPUTED"
  | "REFUND_PENDING"
  | "PAYOUT_PROCESSING"
  | "COMPLETED"
  | "EXPIRED"
  | "CANCELLED";

export type PaymentStatus = "NOT_STARTED" | "PENDING" | "DETECTED" | "CONFIRMED" | "FAILED";
export type MessageDeliveryStatus = "SENT" | "READ";
export type ExtensionStatus = "PENDING" | "APPROVED" | "DECLINED" | "APPLIED";
export type RefundStatus = "REQUESTED" | "MUTUALLY_APPROVED" | "PROCESSING" | "SUCCEEDED" | "FAILED";
export type NotificationChannel = "IN_APP" | "BROWSER" | "EMAIL";

export interface AnonymousPrincipal {
  id: string;
  createdAt: string;
  recoveryCodeHash: string;
  recoveryCodeCreatedAt: string;
  recoveryCodeAcknowledged: boolean;
}

export interface Participant {
  id: string;
  roomId: string;
  principalId: string;
  role: ParticipantRole;
  displayName: string;
  phoneNumber: string;
  phoneShareConsent: boolean;
  termsAcceptedVersion: number | null;
  joinedAt: string;
  isCurrentPrincipal: boolean;
}

export interface RoomTerms {
  title: string;
  description: string;
  amount: number;
  deliveryConditions: string;
  deliveryPeriodHours: number;
  inspectionPeriodHours: number;
  additionalTerms: string;
}

export interface ExtensionRequest {
  id: string;
  requestedByRole: ParticipantRole;
  currentDeadlineAt: string;
  requestedDeadlineAt: string;
  reason: string;
  status: ExtensionStatus;
  requestedAt: string;
  respondedAt?: string;
  appliedAt?: string;
}

export interface RefundRequest {
  id: string;
  requestedByRole: ParticipantRole;
  reason: string;
  status: RefundStatus;
  buyerConsentAt?: string;
  sellerConsentAt?: string;
  createdAt: string;
}

export interface DisputeInfo {
  id: string;
  openedByRole: ParticipantRole;
  reason: string;
  openedAt: string;
  observerJoinedAt?: string;
}

export interface RoomPayment {
  status: PaymentStatus;
  amount: number;
  feeAmount: number;
  provider: string;
  reference?: string;
  detectedAt?: string;
  confirmedAt?: string;
}

export interface TransactionRoom {
  id: string;
  code: string;

  creatorPrincipalId: string;
  status: RoomStatus;
  overduePhase?: "SETUP" | "DELIVERY" | "INSPECTION";
  terms: RoomTerms;
  termsVersion: number;
  termsAcceptedBy: Record<ParticipantRole, number | null>;
  buyerParticipantId?: string;
  sellerParticipantId?: string;
  payment: RoomPayment;
  createdAt: string;
  setupExpiresAt: string;
  joinCodeClaimedAt?: string;
  codeReleasedAt?: string;
  paymentVerifiedAt?: string;
  deliveryDeadlineAt?: string;
  deliverySubmittedAt?: string;
  inspectionDeadlineAt?: string;
  buyerReceivedAt?: string;
  completionConsents: Record<ParticipantRole, boolean>;
  extensionRequests: ExtensionRequest[];
  refundRequest?: RefundRequest;
  dispute?: DisputeInfo;
  lastActivityAt: string;
  isDemo: boolean;
}

export type RoomEventType =
  | "ROOM_CREATED"
  | "BUYER_JOINED"
  | "SELLER_JOINED"
  | "TERMS_ISSUED"
  | "TERMS_ACCEPTED"
  | "TERMS_DECLINED"
  | "PAYMENT_CREATED"
  | "PAYMENT_DETECTED"
  | "PAYMENT_CONFIRMED"
  | "PAYMENT_FAILED"
  | "DELIVERY_SUBMITTED"
  | "INSPECTION_STARTED"
  | "BUYER_CONFIRMED"
  | "EXTENSION_REQUESTED"
  | "EXTENSION_APPROVED"
  | "EXTENSION_DECLINED"
  | "EXTENSION_APPLIED"
  | "OVERDUE"
  | "DISPUTE_OPENED"
  | "DISPUTE_OBSERVER_JOINED"
  | "DISPUTE_OBSERVER_LEFT"
  | "REFUND_REQUESTED"
  | "REFUND_CONSENTED"
  | "REFUND_PROCESSING"
  | "REFUND_SUCCEEDED"
  | "REFUND_FAILED"
  | "COMPLETION_CONFIRMED"
  | "PAYOUT_PROCESSING"
  | "SETTLED"
  | "ROOM_EXPIRED";

export interface RoomEvent {
  id: string;
  roomId: string;
  type: RoomEventType;
  actorLabel: string;
  message: string;
  details?: string;
  createdAt: string;
  sequence: number;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderPrincipalId: string;
  senderRole: ParticipantRole;
  senderName: string;
  text: string;
  createdAt: string;
  deliveryStatus: MessageDeliveryStatus;
  readAt?: string;
  sequence: number;
}

export interface AppNotification {
  id: string;
  roomId?: string;
  title: string;
  body: string;
  createdAt: string;
  readAt?: string;
  category: "ROOM" | "PAYMENT" | "CHAT" | "SYSTEM";
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  browserEnabled: boolean;
  emailEnabled: boolean;
  emailAddress: string;
  emailVerified: boolean;
}

export interface DemoState {
  schemaVersion: 2;
  principal: AnonymousPrincipal;
  participants: Participant[];
  rooms: TransactionRoom[];
  availableRoomCodes: string[];
  messages: ChatMessage[];
  events: RoomEvent[];
  notifications: AppNotification[];
  notificationPreferences: NotificationPreferences;
}

export interface RoomTermsInput {
  title: string;
  description: string;
  deliveryConditions: string;
  deliveryPeriodHours: number;
  inspectionPeriodHours: number;
  additionalTerms: string;
}

export interface UpdateRoomTermsInput extends RoomTermsInput {
  amount: number;
}

export interface BankDestinationInput {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolderName: string;
}

export interface CreateRoomInput extends RoomTermsInput {
  role: ParticipantRole;
  amount: number;
  displayName: string;
  phoneNumber: string;
  phoneShareConsent: boolean;
  bankDestination?: BankDestinationInput;
}

export interface JoinRoomInput {
  roomCode: string;
  displayName: string;
  phoneNumber: string;
  phoneShareConsent: boolean;
}
