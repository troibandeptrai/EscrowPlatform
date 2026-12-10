"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type Dispatch, type SetStateAction, type ReactNode,
} from "react";
import type { AppRepository } from "@/application/ports/AppRepository";
import type { PaymentGateway, MockPaymentScenario } from "@/application/ports/PaymentGateway";
import type {
  AppNotification, ChatMessage, CreateRoomInput, DemoState, ExtensionRequest,
  JoinRoomInput, NotificationPreferences, Participant, ParticipantRole, RoomEvent,
  TransactionRoom, UpdateRoomTermsInput,
} from "@/domain/models";
import { nextSequence } from "@/domain/rules";
import { estimatePrototypeFee } from "@/domain/policies/fee-policy";
import { createRoomAggregate } from "@/application/use-cases/create-room";
import { createDemoState } from "@/infrastructure/mock/seed";
import { appRepository } from "@/infrastructure/mock/LocalStorageAppRepository";
import { MockPaymentProvider } from "@/infrastructure/mock/MockPaymentProvider";
import { createId, createRoomCode, generateRecoveryCode, hashSecret } from "@/lib/ids";
import { getRoomCodeCandidate, isValidRoomCode } from "@/lib/room-reference";
import { APP_MODE, type AppMode, type IdentityAccessLevel } from "@/lib/app-runtime";
import { identityApi } from "@/infrastructure/http/identity-api";
import { roomsApi } from "@/infrastructure/http/room-api";

interface AppContextValue {
  appMode: AppMode;
  accessLevel: IdentityAccessLevel;
  runtimeError: string | null;
  state: DemoState | null;
  hydrated: boolean;
  persistenceWarning: boolean;
  pendingRecoveryCode: string | null;
  currentRooms: TransactionRoom[];
  unreadNotifications: number;
  createRoom: (input: CreateRoomInput) => Promise<string>;
  updateRoomTerms: (roomId: string, input: UpdateRoomTermsInput) => boolean;
  joinRoom: (input: JoinRoomInput) => { roomId?: string; error?: string };
  acceptTerms: (roomId: string) => void;
  declineTerms: (roomId: string) => void;
  createPaymentIntent: (roomId: string) => Promise<void>;
  confirmMockPayment: (roomId: string) => Promise<void>;
  submitDelivery: (roomId: string) => void;
  confirmBuyerReceived: (roomId: string) => void;
  requestDeliveryExtension: (roomId: string, additionalHours: number, reason: string) => void;
  respondToExtension: (roomId: string, requestId: string, approved: boolean) => void;
  confirmCompletion: (roomId: string) => void;
  checkRoomDeadline: (roomId: string) => void;
  openDispute: (roomId: string, reason: string) => void;
  sendMessage: (roomId: string, text: string) => void;
  markRoomRead: (roomId: string) => void;
  setPhoneShareConsent: (roomId: string, consent: boolean) => void;
  simulateNextStep: (roomId: string) => void;
  simulateOtherCompletion: (roomId: string) => void;
  simulateOtherRead: (roomId: string) => void;
  simulatePayoutSuccess: (roomId: string) => void;
  joinAsObserver: (roomId: string) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  updateNotificationPreferences: (preferences: Partial<NotificationPreferences>) => void;
  verifyDemoEmail: () => void;
  acknowledgeRecoveryCode: () => void;
  rotateRecoveryCode: () => Promise<void>;
  checkRecoveryCode: (code: string) => Promise<boolean>;
  resetDemoData: () => Promise<void>;
  getParticipantForCurrentPrincipal: (roomId: string) => Participant | undefined;
  getOtherParticipant: (roomId: string) => Participant | undefined;
  getRoomMessages: (roomId: string) => ChatMessage[];
  getRoomEvents: (roomId: string) => RoomEvent[];
  getRoomNotifications: (roomId: string) => AppNotification[];
}

const AppContext = createContext<AppContextValue | null>(null);

const nowIso = () => new Date().toISOString();
const mockPaymentProvider = new MockPaymentProvider();
const hourFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

function createEmptyApiState(principalId: string): DemoState {
  return {
    schemaVersion: 2,
    principal: {
      id: principalId,
      createdAt: "",
      recoveryCodeHash: "",
      recoveryCodeCreatedAt: "",
      recoveryCodeAcknowledged: true,
    },
    participants: [],
    rooms: [],
    availableRoomCodes: [],
    messages: [],
    events: [],
    notifications: [],
    notificationPreferences: {
      inAppEnabled: false,
      browserEnabled: false,
      emailEnabled: false,
      emailAddress: "",
      emailVerified: false,
    },
  };
}

function addEvent(state: DemoState, roomId: string, type: RoomEvent["type"], message: string, details?: string): RoomEvent {
  const event: RoomEvent = {
    id: createId("event"), roomId, type, actorLabel: "Bot hệ thống", message, details,
    createdAt: nowIso(), sequence: nextSequence(roomId, state.messages, state.events),
  };
  state.events.push(event);
  return event;
}

function addNotification(state: DemoState, roomId: string, title: string, body: string, category: AppNotification["category"]): void {
  state.notifications.unshift({ id: createId("notification"), roomId, title, body, createdAt: nowIso(), category });
}

function updateRoomActivity(room: TransactionRoom): void {
  room.lastActivityAt = nowIso();
}

function releaseRoomCode(state: DemoState, room: TransactionRoom): void {
  if (room.codeReleasedAt) return;
  room.codeReleasedAt = nowIso();
  if (!state.availableRoomCodes.includes(room.code)) state.availableRoomCodes.push(room.code);
}


function applyRoomDeadlineTransition(state: DemoState, roomId: string, now: number): boolean {
  const room = state.rooms.find((item) => item.id === roomId);
  if (!room || ["DISPUTED", "COMPLETED", "EXPIRED", "CANCELLED", "PAYOUT_PROCESSING"].includes(room.status)) return false;
  if (!room.paymentVerifiedAt && now >= new Date(room.setupExpiresAt).getTime()) {
    room.status = "EXPIRED";
    room.overduePhase = "SETUP";
    releaseRoomCode(state, room);
    addEvent(state, roomId, "ROOM_EXPIRED", "Phòng đã hết hạn vì chưa hoàn thành các bước trong một giờ thiết lập.");
    updateRoomActivity(room);
    return true;
  }
  if (room.status === "WAITING_FOR_DELIVERY" && room.deliveryDeadlineAt && now >= new Date(room.deliveryDeadlineAt).getTime()) {
    room.status = "OVERDUE";
    room.overduePhase = "DELIVERY";
    addEvent(state, roomId, "OVERDUE", "Đã quá thời hạn bàn giao. Hệ thống không tự động giải ngân hoặc hoàn tiền.");
    updateRoomActivity(room);
    return true;
  }
  if (room.status === "INSPECTION" && room.inspectionDeadlineAt && now >= new Date(room.inspectionDeadlineAt).getTime()) {
    room.status = "OVERDUE";
    room.overduePhase = "INSPECTION";
    addEvent(state, roomId, "OVERDUE", "Đã quá thời gian kiểm tra. Hệ thống không tự động giải ngân hoặc hoàn tiền.");
    updateRoomActivity(room);
    return true;
  }
  return false;
}

function participantForRole(state: DemoState, roomId: string, role: ParticipantRole): Participant | undefined {
  const room = state.rooms.find((item) => item.id === roomId);
  if (!room) return undefined;
  const id = role === "BUYER" ? room.buyerParticipantId : room.sellerParticipantId;
  return state.participants.find((participant) => participant.id === id);
}

function currentParticipant(state: DemoState, roomId: string): Participant | undefined {
  return state.participants.find((participant) => participant.roomId === roomId && participant.principalId === state.principal.id);
}

function otherRole(role: ParticipantRole): ParticipantRole {
  return role === "BUYER" ? "SELLER" : "BUYER";
}

function withStateUpdate(
  setter: Dispatch<SetStateAction<DemoState | null>>,
  updater: (state: DemoState) => void | boolean,
): void {
  setter((current) => {
    if (!current) return current;
    const next = structuredClone(current);
    const changed = updater(next);
    return changed === false ? current : next;
  });
}

export interface AppProviderProps {
  children: ReactNode;
  repository?: AppRepository;
  paymentGateway?: PaymentGateway;
  mockPaymentScenario?: MockPaymentScenario | null;
}

export function AppProvider({
  children,
  repository = appRepository,
  paymentGateway = mockPaymentProvider,
  mockPaymentScenario = mockPaymentProvider,
}: AppProviderProps) {
  const [state, setState] = useState<DemoState | null>(null);
  const stateRef = useRef<DemoState | null>(state);

  const [hydrated, setHydrated] = useState(false);
  const [pendingRecoveryCode, setPendingRecoveryCode] = useState<string | null>(null);
  const [persistenceWarning, setPersistenceWarning] = useState(false);
  const [accessLevel, setAccessLevel] = useState<IdentityAccessLevel>("USER");
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      if (APP_MODE === "api") {
        try {
          const identity = await identityApi.ensureCurrentIdentity();

          if (cancelled) return;

          const apiState = createEmptyApiState(identity.principalId);
          stateRef.current = apiState;
          setState(apiState);
          setAccessLevel(identity.accessLevel);
        } catch (error) {
          if (!cancelled) {
            setRuntimeError(
              error instanceof Error
                ? error.message
                : "Không thể khởi tạo phiên danh tính Backend.",
            );
          }
        } finally {
          if (!cancelled) setHydrated(true);
        }

        return;
      }

      try {
        const existing = await repository.load();
        if (cancelled) return;

        if (existing) {
          if (!existing.principal.recoveryCodeAcknowledged) {
            const replacementCode = generateRecoveryCode();
            const replacementHash = await hashSecret(replacementCode);
            if (cancelled) return;

            const recoveredState = {
              ...existing,
              principal: {
                ...existing.principal,
                recoveryCodeHash: replacementHash,
                recoveryCodeCreatedAt: nowIso(),
                recoveryCodeAcknowledged: false,
              },
            };

            setState(recoveredState);
            setPendingRecoveryCode(replacementCode);
          } else {
            setState(existing);
          }
        } else {
          const principalId = createId("principal");
          const recoveryCode = generateRecoveryCode();
          const recoveryHash = await hashSecret(recoveryCode);
          if (cancelled) return;

          setState(createDemoState(principalId, recoveryHash));
          setPendingRecoveryCode(recoveryCode);
        }

        setAccessLevel("USER");
        setHydrated(true);
      } catch (error) {
        if (!cancelled) {
          setRuntimeError(
            error instanceof Error
              ? error.message
              : "Không thể tải dữ liệu prototype.",
          );
          setHydrated(true);
        }
      }
    };

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [repository]);


  useEffect(() => {
    if (APP_MODE !== "mock" || !hydrated || !state) return;
    let cancelled = false;
    void repository.save(state).then(() => {
      if (!cancelled) setPersistenceWarning(false);
    }).catch(() => {
      if (!cancelled) setPersistenceWarning(true);
    });
    return () => { cancelled = true; };
  }, [hydrated, state, repository]);

  const currentRooms = useMemo(() => {
    if (!state) return [];
    const roomIds = new Set(state.participants.filter((item) => item.principalId === state.principal.id).map((item) => item.roomId));
    return state.rooms.filter((room) => roomIds.has(room.id)).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  }, [state]);

  const unreadNotifications = useMemo(() => {
    if (!state?.notificationPreferences.inAppEnabled) return 0;
    return state.notifications.filter((item) => !item.readAt).length;
  }, [state]);

  const createRoom = useCallback(async (input: CreateRoomInput): Promise<string> => {
    if (APP_MODE === "api") {
      const created = await roomsApi.create(input);
      return created.roomId;
    }

    const latest = stateRef.current;
    if (!latest) throw new Error("Ứng dụng chưa sẵn sàng.");

    const next = structuredClone(latest);
    const unavailableCodes = new Set(
      next.rooms
        .filter((room) => !room.codeReleasedAt && isValidRoomCode(room.code))
        .map((room) => room.code),
    );

    const reusableCodes = [...new Set(next.availableRoomCodes.filter(isValidRoomCode))]
      .filter((code) => !unavailableCodes.has(code));

    const roomCode = reusableCodes.pop()
      ?? createRoomCode(new Set([...unavailableCodes, ...reusableCodes]));

    next.availableRoomCodes = reusableCodes;

    const aggregate = createRoomAggregate(
      next.principal.id,
      input,
      new Date(),
      roomCode,
    );

    next.rooms.unshift(aggregate.room);
    next.participants.push(aggregate.participant);
    next.events.push(...aggregate.events);

    stateRef.current = next;
    setState(next);

    return aggregate.room.id;
  }, []);  const updateRoomTerms = useCallback((roomId: string, input: UpdateRoomTermsInput): boolean => {
    if (!state) return false;
    const currentRoom = state.rooms.find((item) => item.id === roomId);
    if (!currentRoom || currentRoom.creatorPrincipalId !== state.principal.id) return false;
    if (!(currentRoom.status === "WAITING_FOR_PARTICIPANT" || currentRoom.status === "TERMS_PENDING" || currentRoom.status === "WAITING_FOR_PAYMENT")) return false;
    if (currentRoom.payment.status !== "NOT_STARTED" || currentRoom.paymentVerifiedAt) return false;
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) return false;
    if (!Number.isSafeInteger(input.deliveryPeriodHours) || input.deliveryPeriodHours < 1) return false;
    if (!Number.isSafeInteger(input.inspectionPeriodHours) || input.inspectionPeriodHours < 1) return false;
    if (!input.title.trim() || !input.description.trim() || !input.deliveryConditions.trim()) return false;

    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || room.creatorPrincipalId !== next.principal.id || room.payment.status !== "NOT_STARTED" || room.paymentVerifiedAt) return false;
      const nextVersion = room.termsVersion + 1;
      room.terms = {
        title: input.title.trim(),
        description: input.description.trim(),
        amount: input.amount,
        deliveryConditions: input.deliveryConditions.trim(),
        deliveryPeriodHours: input.deliveryPeriodHours,
        inspectionPeriodHours: input.inspectionPeriodHours,
        additionalTerms: input.additionalTerms.trim(),
      };
      room.termsVersion = nextVersion;
      room.termsAcceptedBy = { BUYER: null, SELLER: null };
      room.termsAcceptedBy[participant.role] = nextVersion;
      participant.termsAcceptedVersion = nextVersion;
      const otherRoleValue = otherRole(participant.role);
      const other = participantForRole(next, roomId, otherRoleValue);
      if (other) other.termsAcceptedVersion = null;
      room.payment.amount = input.amount;
      room.payment.feeAmount = estimatePrototypeFee(input.amount);
      room.status = other ? "TERMS_PENDING" : "WAITING_FOR_PARTICIPANT";
      addEvent(next, roomId, "TERMS_ISSUED", `Người tạo đã công bố điều kiện phiên bản ${nextVersion}.`, "Các xác nhận phiên bản cũ không còn hiệu lực; hai bên cần xác nhận lại cùng phiên bản.");
      updateRoomActivity(room);
    });
    // Validation above is based on the current render snapshot. The queued state
    // updater repeats ownership/payment checks against the latest state before mutation.
    return true;
  }, [state]);

  const joinRoom = useCallback((input: JoinRoomInput): { roomId?: string; error?: string } => {
    if (APP_MODE === "api") {
      return { error: "Tham gia phòng qua Backend sẽ được tích hợp ở giai đoạn tiếp theo." };
    }

    const latest = stateRef.current;
    if (!latest) return { error: "Ứng dụng chưa sẵn sàng." };

    const roomCode = getRoomCodeCandidate(input.roomCode);
    if (!roomCode) return { error: "Mã phòng không đúng định dạng." };
    const room = latest.rooms.find((item) => item.code === roomCode && !item.codeReleasedAt);
    if (!room) return { error: "Không tìm thấy phòng hoặc mã không còn hiệu lực." };
    if (currentParticipant(latest, room.id)) return { error: "Danh tính hiện tại đã tham gia phòng này." };
    if (room.codeReleasedAt || room.joinCodeClaimedAt || (room.buyerParticipantId && room.sellerParticipantId)) {
      return { error: "Mã phòng đã được sử dụng hoặc không còn vị trí trống." };
    }
    const expiresAt = Date.parse(room.setupExpiresAt);
    if (room.status !== "WAITING_FOR_PARTICIPANT" || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      return { error: "Phòng đã hết hạn hoặc không còn nhận người tham gia." };
    }

    const displayName = input.displayName.trim();
    if (!displayName) return { error: "Tên hiển thị không được để trống." };
    const phoneDigits = input.phoneNumber.replace(/\D/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return { error: "Số điện thoại cần có từ 8 đến 15 chữ số." };
    }

    // Synchronous compare-and-claim for one browser JS runtime only.
    // Production must execute this as one atomic backend/database transaction.
    const next = structuredClone(latest);
    const target = next.rooms.find((item) => item.id === room.id);
    const targetExpiry = target ? Date.parse(target.setupExpiresAt) : Number.NaN;
    if (!target || target.code !== roomCode || target.codeReleasedAt || target.joinCodeClaimedAt
      || (target.buyerParticipantId && target.sellerParticipantId)
      || target.status !== "WAITING_FOR_PARTICIPANT" || !Number.isFinite(targetExpiry) || targetExpiry <= Date.now()) {
      return { error: "Mã phòng vừa được sử dụng hoặc không còn vị trí trống." };
    }

    const role: ParticipantRole = target.buyerParticipantId ? "SELLER" : "BUYER";
    const participantId = createId("participant");
    const joinedAt = nowIso();
    next.participants.push({
      id: participantId, roomId: target.id, principalId: next.principal.id, role,
      displayName, phoneNumber: input.phoneNumber.trim(), phoneShareConsent: input.phoneShareConsent,
      termsAcceptedVersion: null, joinedAt, isCurrentPrincipal: true,
    });
    if (role === "BUYER") target.buyerParticipantId = participantId;
    else target.sellerParticipantId = participantId;
    target.joinCodeClaimedAt = joinedAt;
    target.status = "TERMS_PENDING";
    updateRoomActivity(target);
    addEvent(next, target.id, role === "BUYER" ? "BUYER_JOINED" : "SELLER_JOINED", `${role === "BUYER" ? "Người mua" : "Người bán"} đã tham gia phòng.`);
    addNotification(next, target.id, "Có người tham gia phòng", `Phòng ${target.code} đã có thành viên mới. Mã tham gia đã được sử dụng.`, "ROOM");

    stateRef.current = next;
    setState(next);
    return { roomId: target.id };
  }, []);

  const acceptTerms = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || !room.buyerParticipantId || !room.sellerParticipantId || room.status !== "TERMS_PENDING" || room.termsAcceptedBy[participant.role] === room.termsVersion) return;
      room.termsAcceptedBy[participant.role] = room.termsVersion;
      participant.termsAcceptedVersion = room.termsVersion;
      addEvent(next, roomId, "TERMS_ACCEPTED", `${participant.role === "BUYER" ? "Người mua" : "Người bán"} đã chấp nhận điều kiện phiên bản ${room.termsVersion}.`);
      if (room.termsAcceptedBy.BUYER === room.termsVersion && room.termsAcceptedBy.SELLER === room.termsVersion) {
        room.status = "WAITING_FOR_PAYMENT";
        addNotification(next, roomId, "Điều kiện đã được thống nhất", `Phòng ${room.code} đang chờ người mua tạo yêu cầu thanh toán.`, "ROOM");
      }
      updateRoomActivity(room);
    });
  }, []);

  const declineTerms = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant) return;
      addEvent(next, roomId, "TERMS_DECLINED", `${participant.role === "BUYER" ? "Người mua" : "Người bán"} chưa đồng ý điều kiện. Người tạo có thể cập nhật lại điều kiện.`);
      updateRoomActivity(room);
    });
  }, []);

  const createPaymentIntent = useCallback(async (roomId: string) => {
    if (!state) return;
    const roomSnapshot = state.rooms.find((item) => item.id === roomId);
    const participantSnapshot = currentParticipant(state, roomId);
    if (!roomSnapshot || !participantSnapshot || participantSnapshot.role !== "BUYER" || roomSnapshot.status !== "WAITING_FOR_PAYMENT" || roomSnapshot.payment.status === "PENDING" || roomSnapshot.payment.status === "CONFIRMED") return;

    try {
      const intent = await paymentGateway.createIntent({
        roomId,
        roomCode: roomSnapshot.code,
        amountVnd: roomSnapshot.payment.amount,
        feeVnd: roomSnapshot.payment.feeAmount,
      });
      withStateUpdate(setState, (next) => {
        const room = next.rooms.find((item) => item.id === roomId);
        const participant = currentParticipant(next, roomId);
        if (!room || !participant || participant.role !== "BUYER" || room.status !== "WAITING_FOR_PAYMENT" || room.payment.status === "CONFIRMED") return false;
        room.payment.status = "PENDING";
        room.payment.reference = intent.reference;
        addEvent(next, roomId, "PAYMENT_CREATED", "Yêu cầu thanh toán mô phỏng đã được tạo.", "Không có giao dịch ngân hàng thật.");
        updateRoomActivity(room);
      });
    } catch {
      withStateUpdate(setState, (next) => {
        const room = next.rooms.find((item) => item.id === roomId);
        if (!room || room.status !== "WAITING_FOR_PAYMENT" || room.payment.status === "CONFIRMED") return false;
        room.payment.status = "FAILED";
        addEvent(next, roomId, "PAYMENT_FAILED", "Không thể tạo yêu cầu thanh toán mô phỏng. Người mua có thể thử lại.");
        addNotification(next, roomId, "Không thể tạo yêu cầu thanh toán", `Phòng ${room.code} chưa có yêu cầu thanh toán hợp lệ.`, "PAYMENT");
        updateRoomActivity(room);
      });
    }
  }, [state, paymentGateway]);

  const confirmMockPayment = useCallback(async (roomId: string) => {
    if (!state) return;
    const roomSnapshot = state.rooms.find((item) => item.id === roomId);
    const participantSnapshot = currentParticipant(state, roomId);
    if (!mockPaymentScenario || !roomSnapshot || !participantSnapshot || participantSnapshot.role !== "BUYER" || roomSnapshot.status !== "WAITING_FOR_PAYMENT" || roomSnapshot.payment.status !== "PENDING" || !roomSnapshot.payment.reference) return;

    try {
      const confirmation = await mockPaymentScenario.confirmIncomingPayment(roomSnapshot.payment.reference);
      withStateUpdate(setState, (next) => {
        const room = next.rooms.find((item) => item.id === roomId);
        const participant = currentParticipant(next, roomId);
        if (!room || !participant || !room.isDemo || participant.role !== "BUYER" || room.status !== "WAITING_FOR_PAYMENT" || room.payment.status !== "PENDING" || room.payment.reference !== roomSnapshot.payment.reference) return false;
        room.payment.status = "DETECTED";
        room.payment.detectedAt = confirmation.detectedAt;
        room.status = "PAYMENT_DETECTED";
        addEvent(next, roomId, "PAYMENT_DETECTED", "Đã phát hiện giao dịch thanh toán mô phỏng; đang xác minh.");
        addNotification(next, roomId, "Đã phát hiện thanh toán", `Phòng ${room.code} đang xác minh khoản thanh toán mẫu.`, "PAYMENT");
        updateRoomActivity(room);
      });

      // Keep DETECTED visible briefly so the UI demonstrates the separate
      // detection and verification states rather than collapsing both updates.
      await new Promise((resolve) => window.setTimeout(resolve, 650));
      withStateUpdate(setState, (next) => {
        const room = next.rooms.find((item) => item.id === roomId);
        if (!room || !room.isDemo || room.status !== "PAYMENT_DETECTED" || room.payment.reference !== roomSnapshot.payment.reference) return false;
        room.payment.status = "CONFIRMED";
        room.payment.confirmedAt = confirmation.confirmedAt;
        room.paymentVerifiedAt = confirmation.confirmedAt;
        room.status = "WAITING_FOR_DELIVERY";
        room.deliveryDeadlineAt = new Date(new Date(confirmation.confirmedAt).getTime() + room.terms.deliveryPeriodHours * 3_600_000).toISOString();
        addEvent(next, roomId, "PAYMENT_CONFIRMED", "Thanh toán mô phỏng đã được xác nhận.", "Đây không phải xác nhận từ ngân hàng hoặc payOS.");
        addNotification(next, roomId, "Thanh toán đã xác nhận (mô phỏng)", `Phòng ${room.code} đã chuyển sang giai đoạn bàn giao.`, "PAYMENT");
        updateRoomActivity(room);
      });
    } catch {
      withStateUpdate(setState, (next) => {
        const room = next.rooms.find((item) => item.id === roomId);
        if (!room || room.payment.reference !== roomSnapshot.payment.reference || room.status === "COMPLETED") return false;
        room.payment.status = "FAILED";
        room.status = "WAITING_FOR_PAYMENT";
        addEvent(next, roomId, "PAYMENT_FAILED", "Không thể xác minh thanh toán mô phỏng. Người mua có thể tạo yêu cầu mới.");
        addNotification(next, roomId, "Không thể xác minh thanh toán", `Phòng ${room.code} cần thử lại yêu cầu thanh toán mẫu.`, "PAYMENT");
        updateRoomActivity(room);
      });
    }
  }, [state, mockPaymentScenario]);

  const submitDelivery = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || participant.role !== "SELLER" || !(room.status === "WAITING_FOR_DELIVERY" || (room.status === "OVERDUE" && room.overduePhase === "DELIVERY"))) return;
      room.deliverySubmittedAt = nowIso();
      room.overduePhase = undefined;
      room.status = "INSPECTION";
      room.inspectionDeadlineAt = new Date(Date.now() + room.terms.inspectionPeriodHours * 3_600_000).toISOString();
      addEvent(next, roomId, "DELIVERY_SUBMITTED", "Người bán đã xác nhận bàn giao.");
      addEvent(next, roomId, "INSPECTION_STARTED", `Thời gian kiểm tra ${room.terms.inspectionPeriodHours} giờ đã bắt đầu.`);
      addNotification(next, roomId, "Hàng đã được bàn giao", `Phòng ${room.code} bắt đầu thời gian kiểm tra.`, "ROOM");
      updateRoomActivity(room);
    });
  }, []);

  const confirmBuyerReceived = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || participant.role !== "BUYER" || room.buyerReceivedAt || !(room.status === "INSPECTION" || (room.status === "OVERDUE" && room.overduePhase === "INSPECTION"))) return;
      room.buyerReceivedAt = nowIso();
      addEvent(next, roomId, "BUYER_CONFIRMED", "Người mua đã xác nhận nhận hàng.");
      addNotification(next, roomId, "Người mua đã xác nhận nhận hàng", `Phòng ${room.code} đã ghi nhận xác nhận.`, "ROOM");
      updateRoomActivity(room);
    });
  }, []);

  const requestDeliveryExtension = useCallback((roomId: string, additionalHours: number, reason: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || !room.deliveryDeadlineAt || room.deliverySubmittedAt || !(room.status === "WAITING_FOR_DELIVERY" || (room.status === "OVERDUE" && room.overduePhase === "DELIVERY"))) return;
      if (!Number.isSafeInteger(additionalHours) || additionalHours < 1 || !reason.trim()) return;
      if (room.extensionRequests.some((request) => request.status === "PENDING")) return;
      const oldDeadline = new Date(room.deliveryDeadlineAt).getTime();
      const proposed = oldDeadline + additionalHours * 3_600_000;
      if (!Number.isFinite(oldDeadline) || !Number.isFinite(proposed) || proposed <= oldDeadline || proposed <= Date.now()) return;
      const request: ExtensionRequest = {
        id: createId("extension"), requestedByRole: participant.role,
        currentDeadlineAt: room.deliveryDeadlineAt,
        requestedDeadlineAt: new Date(proposed).toISOString(),
        reason: reason.trim(), status: "PENDING", requestedAt: nowIso(),
      };
      room.extensionRequests.push(request);
      addEvent(next, roomId, "EXTENSION_REQUESTED", `${participant.role === "BUYER" ? "Người mua" : "Người bán"} đề nghị gia hạn thời gian bàn giao.`, `Thời hạn đề xuất: ${new Date(proposed).toLocaleString("vi-VN")}.`);
      addNotification(next, roomId, "Có yêu cầu gia hạn", `Phòng ${room.code} cần bạn phản hồi yêu cầu gia hạn.`, "ROOM");
      updateRoomActivity(room);
    });
  }, []);

  const respondToExtension = useCallback((roomId: string, requestId: string, approved: boolean) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      const request = room?.extensionRequests.find((item) => item.id === requestId);
      if (!room || !participant || !request || request.status !== "PENDING" || participant.role === request.requestedByRole) return;
      request.status = approved ? "APPROVED" : "DECLINED";
      request.respondedAt = nowIso();
      if (approved) {
        const oldDeadline = new Date(room.deliveryDeadlineAt ?? request.currentDeadlineAt).getTime();
        const newDeadline = new Date(request.requestedDeadlineAt).getTime();
        if (Number.isFinite(newDeadline) && newDeadline > oldDeadline && newDeadline > Date.now() && !room.deliverySubmittedAt) {
          room.deliveryDeadlineAt = request.requestedDeadlineAt;
          if (room.status === "OVERDUE" && room.overduePhase === "DELIVERY") {
            room.status = "WAITING_FOR_DELIVERY";
            room.overduePhase = undefined;
          }
          request.status = "APPLIED";
          request.appliedAt = nowIso();
          addEvent(next, roomId, "EXTENSION_APPROVED", "Hai bên đã đồng ý gia hạn thời gian bàn giao.");
          addEvent(next, roomId, "EXTENSION_APPLIED", `Thời hạn bàn giao mới: ${new Date(request.requestedDeadlineAt).toLocaleString("vi-VN")}.`, "Thời gian kiểm tra hàng không thay đổi.");
        } else {
          request.status = "DECLINED";
          addEvent(next, roomId, "EXTENSION_DECLINED", "Yêu cầu gia hạn không thể áp dụng vì thời hạn mới không còn hợp lệ.");
        }
      } else {
        addEvent(next, roomId, "EXTENSION_DECLINED", "Yêu cầu gia hạn thời gian bàn giao không được chấp thuận.");
      }
      updateRoomActivity(room);
    });
  }, []);

  const confirmCompletion = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || room.completionConsents[participant.role] || !(room.status === "INSPECTION" || (room.status === "OVERDUE" && room.overduePhase === "INSPECTION")) || !room.buyerReceivedAt) return;
      room.completionConsents[participant.role] = true;
      addEvent(next, roomId, "COMPLETION_CONFIRMED", `${participant.role === "BUYER" ? "Người mua" : "Người bán"} đã xác nhận hoàn tất giao dịch.`);
      if (room.completionConsents.BUYER && room.completionConsents.SELLER) {
        room.status = "PAYOUT_PROCESSING";
        addEvent(next, roomId, "PAYOUT_PROCESSING", "Hai bên đã xác nhận hoàn tất. Đang chờ kết quả thanh toán ra mô phỏng.");
      }
      updateRoomActivity(room);
    });
  }, []);

  const checkRoomDeadline = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => applyRoomDeadlineTransition(next, roomId, Date.now()));
  }, []);

  const checkAllRoomDeadlines = useCallback(() => {
    withStateUpdate(setState, (next) => {
      const now = Date.now();
      let changed = false;
      for (const room of next.rooms) changed = applyRoomDeadlineTransition(next, room.id, now) || changed;
      return changed;
    });
  }, []);

  const openDispute = useCallback((roomId: string, reason: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || !reason.trim() || ["COMPLETED", "EXPIRED", "CANCELLED", "DISPUTED"].includes(room.status)) return;
      room.status = "DISPUTED";
      room.dispute = { id: createId("dispute"), openedByRole: participant.role, reason: reason.trim(), openedAt: nowIso() };
      addEvent(next, roomId, "DISPUTE_OPENED", "Tranh chấp đã được mở. Các bước xử lý tài chính tự động được tạm dừng.", reason.trim());
      addNotification(next, roomId, "Giao dịch đang có tranh chấp", `Phòng ${room.code} đã tạm dừng các bước xử lý tự động.`, "ROOM");
      updateRoomActivity(room);
    });
  }, []);

  const sendMessage = useCallback((roomId: string, rawText: string) => {
    const text = rawText.trim();
    if (!text || text.length > 1000) return;
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !participant || ["EXPIRED", "CANCELLED"].includes(room.status)) return;
      const message: ChatMessage = {
        id: createId("message"), roomId, senderPrincipalId: next.principal.id,
        senderRole: participant.role, senderName: participant.displayName || "Bạn", text,
        createdAt: nowIso(), deliveryStatus: "SENT",
        sequence: nextSequence(roomId, next.messages, next.events),
      };
      next.messages.push(message);
      updateRoomActivity(room);
    });
  }, []);

  const markRoomRead = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const participant = currentParticipant(next, roomId);
      if (!participant) return;
      const stamp = nowIso();
      next.messages = next.messages.map((message) => message.roomId === roomId && message.senderPrincipalId !== next.principal.id && message.deliveryStatus !== "READ"
        ? { ...message, deliveryStatus: "READ", readAt: stamp }
        : message);
      next.notifications = next.notifications.map((notification) => notification.roomId === roomId && !notification.readAt
        ? { ...notification, readAt: stamp }
        : notification);
    });
  }, []);

  const setPhoneShareConsent = useCallback((roomId: string, consent: boolean) => {
    withStateUpdate(setState, (next) => {
      const participant = currentParticipant(next, roomId);
      const room = next.rooms.find((item) => item.id === roomId);
      if (!participant || !room) return;
      participant.phoneShareConsent = consent;
      updateRoomActivity(room);
    });
  }, []);

  const simulateNextStep = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      if (!room || !room.isDemo) return;
      const current = currentParticipant(next, roomId);
      if (!current) return;
      const role = otherRole(current.role);
      if (room.status === "WAITING_FOR_PARTICIPANT") {
        const participantId = createId("participant");
        const other: Participant = {
          id: participantId, roomId, principalId: createId("principal_demo"), role,
          displayName: role === "BUYER" ? "Người mua (mô phỏng)" : "Người bán (mô phỏng)",
          phoneNumber: "", phoneShareConsent: false, termsAcceptedVersion: room.termsVersion,
          joinedAt: nowIso(), isCurrentPrincipal: false,
        };
        next.participants.push(other);
        if (role === "BUYER") room.buyerParticipantId = participantId;
        else room.sellerParticipantId = participantId;
        room.joinCodeClaimedAt = nowIso();
        room.termsAcceptedBy[role] = room.termsVersion;
        room.status = "WAITING_FOR_PAYMENT";
        addEvent(next, roomId, role === "BUYER" ? "BUYER_JOINED" : "SELLER_JOINED", `${role === "BUYER" ? "Người mua" : "Người bán"} (mô phỏng) đã tham gia phòng.`);
        addEvent(next, roomId, "TERMS_ACCEPTED", `${role === "BUYER" ? "Người mua" : "Người bán"} (mô phỏng) đã đồng ý điều kiện.`);
        addNotification(next, roomId, "Hai bên đã thống nhất điều kiện", `Phòng ${room.code} có thể chuyển sang bước thanh toán mô phỏng.`, "ROOM");
      } else if (room.status === "TERMS_PENDING") {
        room.termsAcceptedBy[role] = room.termsVersion;
        const other = participantForRole(next, roomId, role);
        if (other) other.termsAcceptedVersion = room.termsVersion;
        if (room.termsAcceptedBy.BUYER === room.termsVersion && room.termsAcceptedBy.SELLER === room.termsVersion) room.status = "WAITING_FOR_PAYMENT";
        addEvent(next, roomId, "TERMS_ACCEPTED", `${role === "BUYER" ? "Người mua" : "Người bán"} (mô phỏng) đã đồng ý điều kiện.`);
      } else if (room.status === "WAITING_FOR_PAYMENT") {
        room.payment.status = "DETECTED";
        room.payment.detectedAt = nowIso();
        room.status = "PAYMENT_DETECTED";
        addEvent(next, roomId, "PAYMENT_DETECTED", "Đã phát hiện giao dịch thanh toán mô phỏng; đang xác minh.");
        room.payment.status = "CONFIRMED";
        room.payment.confirmedAt = nowIso();
        room.paymentVerifiedAt = nowIso();
        room.status = "WAITING_FOR_DELIVERY";
        room.deliveryDeadlineAt = hourFromNow(room.terms.deliveryPeriodHours);
        addEvent(next, roomId, "PAYMENT_CONFIRMED", "Thanh toán mô phỏng đã được xác nhận.");
      } else if (room.status === "WAITING_FOR_DELIVERY" && role === "SELLER") {
        room.deliverySubmittedAt = nowIso();
        room.status = "INSPECTION";
        room.inspectionDeadlineAt = hourFromNow(room.terms.inspectionPeriodHours);
        addEvent(next, roomId, "DELIVERY_SUBMITTED", "Người bán (mô phỏng) đã xác nhận bàn giao.");
        addEvent(next, roomId, "INSPECTION_STARTED", `Thời gian kiểm tra ${room.terms.inspectionPeriodHours} giờ đã bắt đầu.`);
      } else if (room.status === "INSPECTION" && role === "BUYER" && !room.buyerReceivedAt) {
        room.buyerReceivedAt = nowIso();
        addEvent(next, roomId, "BUYER_CONFIRMED", "Người mua (mô phỏng) đã xác nhận nhận hàng.");
        room.completionConsents[role] = true;
        addEvent(next, roomId, "COMPLETION_CONFIRMED", `${role === "BUYER" ? "Người mua" : "Người bán"} (mô phỏng) đã xác nhận hoàn tất.`);
      } else if (room.status === "PAYOUT_PROCESSING") {
        room.status = "COMPLETED";
        releaseRoomCode(next, room);
        addEvent(next, roomId, "SETTLED", "Kết quả thanh toán ra mô phỏng đã được xác nhận.", "Không có tiền thật được chuyển.");
      }
      updateRoomActivity(room);
    });
  }, []);

  const simulateOtherCompletion = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      const participant = currentParticipant(next, roomId);
      if (!room || !room.isDemo || !participant || !(room.status === "INSPECTION" || (room.status === "OVERDUE" && room.overduePhase === "INSPECTION")) || !room.buyerReceivedAt) return;
      const role = otherRole(participant.role);
      if (room.completionConsents[role]) return;
      room.completionConsents[role] = true;
      addEvent(next, roomId, "COMPLETION_CONFIRMED", `${role === "BUYER" ? "Người mua" : "Người bán"} (mô phỏng) đã xác nhận hoàn tất.`);
      if (room.completionConsents.BUYER && room.completionConsents.SELLER) {
        room.status = "PAYOUT_PROCESSING";
        addEvent(next, roomId, "PAYOUT_PROCESSING", "Hai bên đã xác nhận. Đang chờ kết quả thanh toán ra mô phỏng.");
      }
      updateRoomActivity(room);
    });
  }, []);

  const simulateOtherRead = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const participant = currentParticipant(next, roomId);
      const room = next.rooms.find((item) => item.id === roomId);
      if (!participant || !room?.isDemo) return false;
      const stamp = nowIso();
      let changed = false;
      next.messages = next.messages.map((message) => {
        if (message.roomId === roomId && message.senderPrincipalId === next.principal.id && message.deliveryStatus !== "READ") {
          changed = true;
          return { ...message, deliveryStatus: "READ", readAt: stamp };
        }
        return message;
      });
      return changed;
    });
  }, []);

  const simulatePayoutSuccess = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      if (!room || !room.isDemo || room.status !== "PAYOUT_PROCESSING" || !room.completionConsents.BUYER || !room.completionConsents.SELLER) return;
      room.status = "COMPLETED";
      releaseRoomCode(next, room);
      addEvent(next, roomId, "SETTLED", "Thanh toán ra mô phỏng đã được xác nhận.", "Chỉ là dữ liệu demo, không có tiền thật được chuyển.");
      updateRoomActivity(room);
    });
  }, []);

  const joinAsObserver = useCallback((roomId: string) => {
    withStateUpdate(setState, (next) => {
      const room = next.rooms.find((item) => item.id === roomId);
      if (!room || room.status !== "DISPUTED" || !room.dispute || room.dispute.observerJoinedAt) return;
      room.dispute.observerJoinedAt = nowIso();
      addEvent(next, roomId, "DISPUTE_OBSERVER_JOINED", "Quản trị viên đã tham gia quan sát phòng tranh chấp.");
      updateRoomActivity(room);
    });
  }, []);

  const markNotificationRead = useCallback((notificationId: string) => {
    withStateUpdate(setState, (next) => {
      next.notifications = next.notifications.map((item) => item.id === notificationId ? { ...item, readAt: nowIso() } : item);
    });
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    withStateUpdate(setState, (next) => {
      const stamp = nowIso();
      next.notifications = next.notifications.map((item) => item.readAt ? item : { ...item, readAt: stamp });
    });
  }, []);

  const updateNotificationPreferences = useCallback((preferences: Partial<NotificationPreferences>) => {
    if (APP_MODE === "api") return;

    withStateUpdate(setState, (next) => {
      next.notificationPreferences = { ...next.notificationPreferences, ...preferences };
    });
  }, []);

  const verifyDemoEmail = useCallback(() => {
    if (APP_MODE === "api") return;

    withStateUpdate(setState, (next) => {
      if (!next.notificationPreferences.emailAddress.trim()) return;
      next.notificationPreferences.emailVerified = true;
      next.notificationPreferences.emailEnabled = true;
    });
  }, []);

  const acknowledgeRecoveryCode = useCallback(() => {
    if (APP_MODE === "api") return;

    withStateUpdate(setState, (next) => { next.principal.recoveryCodeAcknowledged = true; });
    setPendingRecoveryCode(null);
  }, []);

  const rotateRecoveryCode = useCallback(async () => {
    if (APP_MODE === "api") return;

    const code = generateRecoveryCode();
    const hash = await hashSecret(code);
    withStateUpdate(setState, (next) => {
      next.principal.recoveryCodeHash = hash;
      next.principal.recoveryCodeCreatedAt = nowIso();
      next.principal.recoveryCodeAcknowledged = false;
    });
    setPendingRecoveryCode(code);
  }, []);

  const checkRecoveryCode = useCallback(async (code: string) => {
    if (APP_MODE === "api" || !state || !code.trim()) return false;
    const candidateHash = await hashSecret(code.replace(/\s+/g, "").toUpperCase());
    return candidateHash === state.principal.recoveryCodeHash;
  }, [state]);

  const resetDemoData = useCallback(async () => {
    if (APP_MODE === "api") return;

    const principalId = createId("principal");
    const code = generateRecoveryCode();
    const hash = await hashSecret(code);
    const next = createDemoState(principalId, hash);
    setState(next);
    setPendingRecoveryCode(code);
  }, []);

  const getParticipantForCurrentPrincipal = useCallback((roomId: string) => state ? currentParticipant(state, roomId) : undefined, [state]);
  const getOtherParticipant = useCallback((roomId: string) => {
    if (!state) return undefined;
    return state.participants.find((participant) => participant.roomId === roomId && participant.principalId !== state.principal.id);
  }, [state]);
  const getRoomMessages = useCallback((roomId: string) => state?.messages.filter((message) => message.roomId === roomId).sort((a, b) => a.sequence - b.sequence) ?? [], [state]);
  const getRoomEvents = useCallback((roomId: string) => state?.events.filter((event) => event.roomId === roomId).sort((a, b) => a.sequence - b.sequence) ?? [], [state]);
  const getRoomNotifications = useCallback((roomId: string) => state?.notifications.filter((notification) => notification.roomId === roomId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) ?? [], [state]);

  // The mock frontend checks all room deadlines while the app is open and again
  // when the tab becomes visible. Production deadlines must be enforced server-side.
  const deadlineMonitoringReady = hydrated && Boolean(state);

  useEffect(() => {
    if (!deadlineMonitoringReady) return;
    checkAllRoomDeadlines();
    const interval = window.setInterval(checkAllRoomDeadlines, 15_000);
    const onVisibilityChange = () => { if (document.visibilityState === "visible") checkAllRoomDeadlines(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [deadlineMonitoringReady, checkAllRoomDeadlines]);

  const lastBrowserNotificationId = useRef<string | null>(null);
  useEffect(() => {
    if (!hydrated || !state || !state.notificationPreferences.browserEnabled || !("Notification" in window)) return;
    const latest = state.notifications[0];
    if (!latest) return;
    if (lastBrowserNotificationId.current === null) {
      lastBrowserNotificationId.current = latest.id;
      return;
    }
    if (lastBrowserNotificationId.current === latest.id) return;
    lastBrowserNotificationId.current = latest.id;
    if (Notification.permission === "granted") {
      new Notification(latest.title, { body: "Có cập nhật mới trong không gian giao dịch của bạn." });
    }
  }, [hydrated, state]);

  const value: AppContextValue = {
    appMode: APP_MODE,
    accessLevel,
    runtimeError,
    state, hydrated, persistenceWarning, pendingRecoveryCode, currentRooms, unreadNotifications,
    createRoom, updateRoomTerms, joinRoom, acceptTerms, declineTerms,
    createPaymentIntent, confirmMockPayment, submitDelivery, confirmBuyerReceived,
    requestDeliveryExtension, respondToExtension, confirmCompletion, checkRoomDeadline, openDispute,
    sendMessage, markRoomRead, setPhoneShareConsent, simulateNextStep,
    simulateOtherCompletion, simulateOtherRead, simulatePayoutSuccess, joinAsObserver,
    markNotificationRead, markAllNotificationsRead, updateNotificationPreferences,
    verifyDemoEmail, acknowledgeRecoveryCode, rotateRecoveryCode, checkRecoveryCode,
    resetDemoData, getParticipantForCurrentPrincipal, getOtherParticipant,
    getRoomMessages, getRoomEvents, getRoomNotifications,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
