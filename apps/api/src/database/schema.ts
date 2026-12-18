import { sql } from "drizzle-orm";
import {
  check,
  boolean,
  bigint,
  foreignKey,
  index,
  integer,
  smallint,
  jsonb,
  pgTable,
  primaryKey,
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
  encryptionVersion: smallint("encryption_version").notNull().default(1),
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
    .references(() => principals.id, { onDelete: "restrict" }),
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
export const proposals = pgTable("payment_resolution_proposals", {
  paymentIntentId: uuid("payment_intent_id").notNull(),
  roomId: uuid("room_id").notNull(),
  version: integer("version").notNull(),
  proposalId: uuid("proposal_id").notNull(),
  kind: text("kind", { enum: ["COMPLETION", "REFUND"] }).notNull(),
  status: text("status", { enum: ["PENDING", "DECLINED", "CANCELLED", "REFUND_READY", "COMPLETION_READY"] }).notNull(),
  buyerId: uuid("buyer_id").notNull(),
  sellerId: uuid("seller_id").notNull(),
  initiatorRole: text("initiator_role").notNull(),
  actorId: uuid("actor_id").notNull().references(() => principals.id),
  keyHash: text("key_hash").notNull(),
  requestHash: text("request_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).default(sql`clock_timestamp()`).notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).default(sql`clock_timestamp()`).notNull(),
}, (t) => [
  primaryKey({ columns: [t.paymentIntentId, t.version] }),
  uniqueIndex("resolution_command_unique").on(t.paymentIntentId, t.actorId, t.keyHash),
  uniqueIndex("resolution_one_start").on(t.proposalId).where(sql`${t.status} = 'PENDING'`),
  uniqueIndex("resolution_one_response").on(t.proposalId).where(sql`${t.status} <> 'PENDING'`),
  uniqueIndex("resolution_one_ready").on(t.paymentIntentId).where(sql`${t.status} in ('REFUND_READY','COMPLETION_READY')`),
]);

export const paymentIntentResolutions = pgTable("payment_intent_resolutions", {
  id: uuid("id").defaultRandom().primaryKey(),
  paymentIntentId: uuid("payment_intent_id").notNull(),
  roomId: uuid("room_id").notNull(),
  buyerParticipantId: uuid("buyer_participant_id").notNull(),
  sellerParticipantId: uuid("seller_participant_id").notNull(),
  buyerChoice: varchar("buyer_choice", { length: 16 }),
  sellerChoice: varchar("seller_choice", { length: 16 }),
  status: varchar("status", { length: 24 }).notNull().default("PENDING"),
  outcome: varchar("outcome", { length: 16 }),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (table) => [
  foreignKey({
    name: "payment_intent_resolutions_payment_intent_room_fk",
    columns: [table.paymentIntentId, table.roomId],
    foreignColumns: [paymentIntents.id, paymentIntents.roomId],
  }).onDelete("restrict"),
  foreignKey({
    name: "payment_intent_resolutions_buyer_room_fk",
    columns: [table.buyerParticipantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("restrict"),
  foreignKey({
    name: "payment_intent_resolutions_seller_room_fk",
    columns: [table.sellerParticipantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("restrict"),
  uniqueIndex("payment_intent_resolutions_one_per_intent_unique").on(table.paymentIntentId),
  index("payment_intent_resolutions_room_created_idx").on(table.roomId, table.createdAt),
  check("payment_intent_resolutions_version_check", sql`${table.version} >= 0`),
]);

export const paymentIntentResolutionEvents = pgTable("payment_intent_resolution_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  resolutionId: uuid("resolution_id").notNull().references(() => paymentIntentResolutions.id, { onDelete: "restrict" }),
  paymentIntentId: uuid("payment_intent_id").notNull(),
  roomId: uuid("room_id").notNull(),
  actorParticipantId: uuid("actor_participant_id").notNull(),
  actorPrincipalId: uuid("actor_principal_id").notNull().references(() => principals.id, { onDelete: "restrict" }),
  actorRole: varchar("actor_role", { length: 8 }).notNull(),
  version: integer("version").notNull(),
  eventType: varchar("event_type", { length: 16 }).notNull(),
  choiceBefore: varchar("choice_before", { length: 16 }),
  choiceAfter: varchar("choice_after", { length: 16 }).notNull(),
  resultStatus: varchar("result_status", { length: 24 }).notNull(),
  resultOutcome: varchar("result_outcome", { length: 16 }),
  idempotencyKeyHash: varchar("idempotency_key_hash", { length: 64 }).notNull(),
  requestHash: varchar("request_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "payment_intent_resolution_events_intent_room_fk",
    columns: [table.paymentIntentId, table.roomId],
    foreignColumns: [paymentIntents.id, paymentIntents.roomId],
  }).onDelete("restrict"),
  foreignKey({
    name: "payment_intent_resolution_events_actor_room_fk",
    columns: [table.actorParticipantId, table.roomId],
    foreignColumns: [roomParticipants.id, roomParticipants.roomId],
  }).onDelete("restrict"),
  uniqueIndex("payment_intent_resolution_events_resolution_version_unique").on(table.resolutionId, table.version),
  uniqueIndex("payment_intent_resolution_events_actor_idempotency_unique").on(
    table.resolutionId, table.actorParticipantId, table.idempotencyKeyHash,
  ),
  index("payment_intent_resolution_events_room_created_idx").on(table.roomId, table.createdAt),
  index("payment_intent_resolution_events_actor_created_idx").on(table.actorPrincipalId, table.createdAt),
]);
export const ledgerAccounts = pgTable("ledger_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 64 }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  accountClass: varchar("account_class", { length: 16 }).notNull(),
  normalSide: varchar("normal_side", { length: 8 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("VND"),
  status: varchar("status", { length: 16 }).notNull().default("ACTIVE"),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("ledger_accounts_currency_code_unique").on(table.currency, table.code),
  index("ledger_accounts_status_class_idx").on(table.status, table.accountClass),
]);

export const ledgerJournals = pgTable("ledger_journals", {
  id: uuid("id").defaultRandom().primaryKey(),
  journalKind: varchar("journal_kind", { length: 16 }).notNull().default("STANDARD"),
  currency: varchar("currency", { length: 3 }).notNull(),
  totalAmount: bigint("total_amount", { mode: "bigint" }).notNull(),
  sourceType: varchar("source_type", { length: 64 }).notNull(),
  sourceId: varchar("source_id", { length: 128 }).notNull(),
  postingCode: varchar("posting_code", { length: 64 }).notNull(),
  sourceFingerprint: varchar("source_fingerprint", { length: 64 }).notNull(),
  postingFingerprint: varchar("posting_fingerprint", { length: 64 }).notNull(),
  postingRuleVersion: varchar("posting_rule_version", { length: 64 }).notNull(),
  description: varchar("description", { length: 240 }),
  effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
  postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
  createdTxId: bigint("created_txid", { mode: "bigint" }).notNull().default(sql`txid_current()`),
  reversalOfJournalId: uuid("reversal_of_journal_id"),
  adjustmentOfJournalId: uuid("adjustment_of_journal_id"),
  reasonCode: varchar("reason_code", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("ledger_journals_source_identity_unique").on(
    table.sourceType,
    table.sourceId,
    table.postingCode,
  ),
  uniqueIndex("ledger_journals_one_full_reversal_idx")
    .on(table.reversalOfJournalId)
    .where(sql`${table.reversalOfJournalId} is not null`),
  foreignKey({
    name: "ledger_journals_reversal_fk",
    columns: [table.reversalOfJournalId],
    foreignColumns: [table.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "ledger_journals_adjustment_fk",
    columns: [table.adjustmentOfJournalId],
    foreignColumns: [table.id],
  }).onDelete("restrict"),
  index("ledger_journals_effective_idx").on(table.effectiveAt, table.id),
  index("ledger_journals_source_idx").on(table.sourceType, table.sourceId),
  index("ledger_journals_kind_posted_idx").on(table.journalKind, table.postedAt),
  check(
    "ledger_journals_source_id_system_reference_check",
    sql`${table.sourceId} ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'`,
  ),
  check(
    "ledger_journals_description_system_code_check",
    sql`${table.description} IS NULL OR ${table.description} ~ '^[A-Z][A-Z0-9_]{0,63}$'`,
  ),
  check(
    "ledger_journals_posting_rule_version_system_code_check",
    sql`${table.postingRuleVersion} ~ '^[A-Z][A-Z0-9_]{0,63}$'`,
  ),
]);

export const ledgerEntryLines = pgTable("ledger_entry_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  journalId: uuid("journal_id").notNull(),
  lineNumber: integer("line_number").notNull(),
  accountId: uuid("account_id").notNull(),
  side: varchar("side", { length: 8 }).notNull(),
  amount: bigint("amount", { mode: "bigint" }).notNull(),
  memo: varchar("memo", { length: 240 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "ledger_entry_lines_journal_fk",
    columns: [table.journalId],
    foreignColumns: [ledgerJournals.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "ledger_entry_lines_account_fk",
    columns: [table.accountId],
    foreignColumns: [ledgerAccounts.id],
  }).onDelete("restrict"),
  uniqueIndex("ledger_entry_lines_journal_line_unique").on(table.journalId, table.lineNumber),
  index("ledger_entry_lines_account_created_idx").on(table.accountId, table.createdAt),
  index("ledger_entry_lines_journal_idx").on(table.journalId, table.lineNumber),
  check(
    "ledger_entry_lines_memo_system_code_check",
    sql`${table.memo} IS NULL OR ${table.memo} ~ '^[A-Z][A-Z0-9_]{0,63}$'`,
  ),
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
  paymentIntentResolutions,
  proposals,
  paymentIntentResolutionEvents,
  bankDestinationAuditLogs,
  availableRoomCodes,
  roomCodeClaimRateLimits,
  ledgerAccounts,
  ledgerJournals,
  ledgerEntryLines,
  adminAuditLogs,
};
