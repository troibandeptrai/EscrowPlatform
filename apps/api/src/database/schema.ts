import { sql } from "drizzle-orm";
import {
  boolean,
  bigint,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const principals = pgTable("principals", {
  id: uuid("id").defaultRandom().primaryKey(),
  accessLevel: varchar("access_level", { length: 16 }).notNull().default("USER"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const browserSessions = pgTable("browser_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  principalId: uuid("principal_id").notNull().references(() => principals.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("browser_sessions_principal_idx").on(table.principalId)]);

export const rooms = pgTable("rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 8 }).notNull(),
  creatorPrincipalId: uuid("creator_principal_id").notNull().references(() => principals.id),
  status: varchar("status", { length: 32 }).notNull().default("WAITING_FOR_PARTICIPANT"),
  amount: bigint("amount", { mode: "number" }).notNull(),
  terms: jsonb("terms").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  setupExpiresAt: timestamp("setup_expires_at", { withTimezone: true }).notNull(),
  joinCodeClaimedAt: timestamp("join_code_claimed_at", { withTimezone: true }),
  codeReleasedAt: timestamp("code_released_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("rooms_active_code_unique").on(table.code).where(sql`${table.codeReleasedAt} is null`),
  index("rooms_creator_idx").on(table.creatorPrincipalId),
]);

export const roomParticipants = pgTable("room_participants", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "cascade" }),
  principalId: uuid("principal_id").notNull().references(() => principals.id),
  role: varchar("role", { length: 8 }).notNull(),
  encryptedPersonalDataPayload: text("encrypted_personal_data_payload").notNull(),
  personalDataIv: varchar("personal_data_iv", { length: 16 }).notNull(),
  personalDataAuthTag: varchar("personal_data_auth_tag", { length: 24 }).notNull(),
  phoneShareConsent: boolean("phone_share_consent").notNull().default(false),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  isActive: boolean("is_active").notNull().default(true),
}, (table) => [
  uniqueIndex("room_participants_room_role_unique").on(table.roomId, table.role),
  uniqueIndex("room_participants_room_principal_unique").on(table.roomId, table.principalId),
  index("room_participants_principal_active_idx").on(table.principalId, table.isActive),
  uniqueIndex("room_participants_id_room_unique").on(table.id, table.roomId),
]);

export const participantBankDestinations = pgTable("participant_bank_destinations", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id").notNull(),
  participantId: uuid("participant_id").notNull(),
  bankCode: varchar("bank_code", { length: 32 }).notNull(),
  bankName: varchar("bank_name", { length: 120 }).notNull(),
  encryptedPayload: text("encrypted_payload").notNull(),
  iv: varchar("iv", { length: 24 }).notNull(),
  authTag: varchar("auth_tag", { length: 24 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "participant_bank_destinations_room_participant_fk",
    columns: [table.participantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("cascade"),
  uniqueIndex("participant_bank_destinations_room_participant_unique").on(table.roomId, table.participantId),
  uniqueIndex("participant_bank_destinations_participant_unique").on(table.participantId),
  index("participant_bank_destinations_room_idx").on(table.roomId),
]);

export const feeQuotes = pgTable("fee_quotes", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "restrict" }),
  buyerParticipantId: uuid("buyer_participant_id").notNull(),
  termsFingerprint: varchar("terms_fingerprint", { length: 64 }).notNull(),
  transactionAmount: bigint("transaction_amount", { mode: "number" }).notNull(),
  feeAmount: bigint("fee_amount", { mode: "number" }).notNull(),
  totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  policyVersion: varchar("policy_version", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [
  foreignKey({
    name: "fee_quotes_room_buyer_fk",
    columns: [table.buyerParticipantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("restrict"),
  uniqueIndex("fee_quotes_id_room_buyer_unique").on(
    table.id,
    table.roomId,
    table.buyerParticipantId,
  ),
  index("fee_quotes_room_created_idx").on(table.roomId, table.createdAt),
  index("fee_quotes_buyer_created_idx").on(table.buyerParticipantId, table.createdAt),
]);

export const paymentIntents = pgTable("payment_intents", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "restrict" }),
  buyerParticipantId: uuid("buyer_participant_id").notNull(),
  feeQuoteId: uuid("fee_quote_id").notNull(),
  termsFingerprint: varchar("terms_fingerprint", { length: 64 }).notNull(),
  transactionAmount: bigint("transaction_amount", { mode: "number" }).notNull(),
  feeAmount: bigint("fee_amount", { mode: "number" }).notNull(),
  totalAmount: bigint("total_amount", { mode: "number" }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  provider: varchar("provider", { length: 16 }).notNull(),
  providerReference: varchar("provider_reference", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull(),
  idempotencyKeyHash: varchar("idempotency_key_hash", { length: 64 }).notNull(),
  requestHash: varchar("request_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  detectedAt: timestamp("detected_at", { withTimezone: true }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "payment_intents_room_buyer_fk",
    columns: [table.buyerParticipantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("restrict"),
  foreignKey({
    name: "payment_intents_fee_quote_scope_fk",
    columns: [table.feeQuoteId, table.roomId, table.buyerParticipantId],
    foreignColumns: [feeQuotes.id, feeQuotes.roomId, feeQuotes.buyerParticipantId],
  }).onDelete("restrict"),
  uniqueIndex("payment_intents_id_room_unique").on(table.id, table.roomId),
  uniqueIndex("payment_intents_idempotency_unique").on(
    table.roomId,
    table.buyerParticipantId,
    table.idempotencyKeyHash,
  ),
  uniqueIndex("payment_intents_provider_reference_unique")
    .on(table.providerReference)
    .where(sql`${table.providerReference} is not null`),
  uniqueIndex("payment_intents_one_active_per_room_unique")
    .on(table.roomId)
    .where(sql`${table.status} in ('CREATED', 'PENDING', 'DETECTED')`),
  index("payment_intents_room_created_idx").on(table.roomId, table.createdAt),
  index("payment_intents_buyer_created_idx").on(table.buyerParticipantId, table.createdAt),
]);

export const paymentIntentEvents = pgTable("payment_intent_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  paymentIntentId: uuid("payment_intent_id").notNull(),
  roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "restrict" }),
  actorPrincipalId: uuid("actor_principal_id")
    .references(() => principals.id, { onDelete: "set null" }),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  fromStatus: varchar("from_status", { length: 32 }),
  toStatus: varchar("to_status", { length: 32 }).notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "payment_intent_events_intent_room_fk",
    columns: [table.paymentIntentId, table.roomId],
    foreignColumns: [paymentIntents.id, paymentIntents.roomId],
  }).onDelete("restrict"),
  index("payment_intent_events_intent_created_idx").on(table.paymentIntentId, table.createdAt),
  index("payment_intent_events_room_created_idx").on(table.roomId, table.createdAt),
]);

export const paymentProviderEventInbox = pgTable("payment_provider_event_inbox", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: varchar("provider", { length: 32 }).notNull(),
  providerEventId: varchar("provider_event_id", { length: 128 }).notNull(),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  providerReference: varchar("provider_reference", { length: 128 }).notNull(),
  amount: bigint("amount", { mode: "number" }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  payloadHash: varchar("payload_hash", { length: 64 }).notNull(),
  signedAt: timestamp("signed_at", { withTimezone: true }).notNull(),
  processingStatus: varchar("processing_status", { length: 24 }).notNull().default("RECEIVED"),
  attemptCount: integer("attempt_count").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  processingLeaseUntil: timestamp("processing_lease_until", { withTimezone: true }),
  processingClaimToken: uuid("processing_claim_token"),
  lastErrorCode: varchar("last_error_code", { length: 64 }),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("payment_provider_event_inbox_provider_event_unique")
    .on(table.provider, table.providerEventId),
  index("payment_provider_event_inbox_due_idx")
    .on(table.processingStatus, table.nextAttemptAt, table.receivedAt),
  index("payment_provider_event_inbox_reference_idx")
    .on(table.provider, table.providerReference, table.receivedAt),
]);
export const bankDestinationAuditLogs = pgTable("bank_destination_audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorPrincipalId: uuid("actor_principal_id").notNull()
    .references(() => principals.id, { onDelete: "restrict" }),
  roomId: uuid("room_id").notNull(),
  participantId: uuid("participant_id").notNull(),
  action: varchar("action", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "bank_destination_audit_logs_room_participant_fk",
    columns: [table.participantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("restrict"),
  index("bank_destination_audit_logs_room_created_idx").on(table.roomId, table.createdAt),
  index("bank_destination_audit_logs_actor_created_idx").on(table.actorPrincipalId, table.createdAt),
]);

export const availableRoomCodes = pgTable("available_room_codes", {
  code: varchar("code", { length: 8 }).primaryKey(),
  releasedAt: timestamp("released_at", { withTimezone: true }).notNull().defaultNow(),
});

export const roomCodeClaimRateLimits = pgTable("room_code_claim_rate_limits", {
  bucketHash: varchar("bucket_hash", { length: 64 }).primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
  attemptCount: integer("attempt_count").notNull().default(0),
});

export const adminAuditLogs = pgTable("admin_audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  adminPrincipalId: uuid("admin_principal_id").notNull()
    .references(() => principals.id, { onDelete: "restrict" }),
  roomId: uuid("room_id")
    .references(() => rooms.id, { onDelete: "restrict" }),
  action: varchar("action", { length: 64 }).notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("admin_audit_admin_created_idx").on(table.adminPrincipalId, table.createdAt),
  index("admin_audit_room_created_idx").on(table.roomId, table.createdAt),
]);

export const schema = {
  principals,
  browserSessions,
  rooms,
  roomParticipants,
  participantBankDestinations,
  feeQuotes,
  paymentIntents,
  paymentIntentEvents,
  paymentProviderEventInbox,
  bankDestinationAuditLogs,
  availableRoomCodes,
  roomCodeClaimRateLimits,
  adminAuditLogs,
};
