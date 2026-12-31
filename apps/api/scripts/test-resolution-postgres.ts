import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { Client } from "pg";
import { assertExpectedPostgresBackend, assertNoPostgresHostOverrides } from "../src/database/disposable-database.policy";
import { DatabaseModule } from "../src/database/database.module";
import { SessionGuard } from "../src/identity/session.guard";
import { SESSION_COOKIE_NAME } from "../src/identity/session-cookie";
import { ResolutionModule } from "../src/resolutions/resolution.module";
import { encryptBankDestination } from "../src/rooms/bank-destination.crypto";
import { toPublicRoomId } from "../src/rooms/room-id";

// Deliberately omit the lifecycle and payment workers. Only synthetic fixtures are used.
// This suite leaves immutable evidence in a disposable database and never runs migrations.
@Module({
  imports: [DatabaseModule, ResolutionModule],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
class ResolutionTestModule {}

const testName = "escrow_platform_test_fe4e";
const digest = (input: string) => createHash("sha256").update(input).digest("hex");

async function createSession(db: Client, level = "USER") {
  const principal = randomUUID();
  const token = randomUUID();
  await db.query("INSERT INTO principals(id, access_level) VALUES ($1,$2)", [principal, level]);
  await db.query(`INSERT INTO browser_sessions(principal_id,token_hash,expires_at)
                  VALUES ($1,$2,now()+interval '1 hour')`, [principal, digest(token)]);
  return { principal, token };
}

async function fixture(db: Client, mode: "normal" | "bad-inbox" | "bad-bank" = "normal") {
  const buyer = await createSession(db);
  const seller = await createSession(db);
  const room = randomUUID();
  const buyerId = randomUUID();
  const intent = randomUUID();
  const reference = randomUUID();
  const providerEvent = randomUUID();
  const quote = randomUUID();
  await db.query(`INSERT INTO rooms(id,code,creator_principal_id,status,amount,terms,setup_expires_at,join_code_claimed_at)
    VALUES ($1,$2,$3,'WAITING_FOR_PAYMENT',100000,'{}',now()+interval '1 hour',now())`,
    [room, "LP-" + randomBytes(4).readUInt32BE().toString(36).padStart(7,"0").slice(-5), buyer.principal]);
  // The disposable schema may still defer migrations 0009 and 0010.
  const encrypted = (await db.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='room_participants' AND column_name='encrypted_personal_data_payload'`)).rowCount;
  for (const [id, principal, role] of [
    [buyerId, buyer.principal, "BUYER"], [randomUUID(), seller.principal, "SELLER"],
  ]) {
    if (encrypted) {
      await db.query(`INSERT INTO room_participants(id,room_id,principal_id,role,terms_accepted_at,
        encrypted_personal_data_payload,personal_data_iv,personal_data_auth_tag)
        VALUES ($1,$2,$3,$4,now(),'fixture',repeat('a',16),repeat('b',24))`, [id, room, principal, role]);
    } else {
      await db.query(`INSERT INTO room_participants(id,room_id,principal_id,role,terms_accepted_at,display_name,phone_number)
        VALUES ($1,$2,$3,$4,now(),'fixture','0000000000')`, [id, room, principal, role]);
    }
  }
  const bank = encryptBankDestination({
    bankCode: "VCB", bankName: "Vietcombank", accountHolderName: "TEST FIXTURE", accountNumber: "123456789012",
  }, room, buyerId);
  await db.query(`INSERT INTO participant_bank_destinations
    (room_id,participant_id,bank_code,bank_name,encrypted_payload,iv,auth_tag,encryption_version)
    VALUES ($1,$2,$3,$4,$5,$6,$7,2)`, [room, buyerId, mode === "bad-bank" ? "MB" : bank.bankCode,
    bank.bankName, bank.encryptedPayload, bank.iv, bank.authTag]);
  await db.query(`INSERT INTO fee_quotes(id,room_id,buyer_participant_id,terms_fingerprint,
    transaction_amount,fee_amount,total_amount,currency,policy_version,expires_at)
    VALUES ($1,$2,$3,$4,100000,5000,105000,'VND','fixture',now()+interval '1 hour')`,
    [quote, room, buyerId, digest(room)]);
  await db.query(`INSERT INTO payment_intents(id,room_id,buyer_participant_id,fee_quote_id,terms_fingerprint,
    transaction_amount,fee_amount,total_amount,currency,provider,provider_reference,status,
    idempotency_key_hash,request_hash,expires_at,detected_at,confirmed_at)
    VALUES ($1,$2,$3,$4,$5,100000,5000,105000,'VND','mock',$6,'CONFIRMED',$7,$8,
    now()+interval '1 hour',now()-interval '1 minute',now())`,
    [intent, room, buyerId, quote, digest(room), reference, digest(intent), digest(reference)]);
  await db.query(`INSERT INTO payment_provider_event_inbox(provider,provider_event_id,event_type,
    provider_reference,amount,currency,occurred_at,payload_hash,signed_at,processing_status,processed_at)
    VALUES ('mock',$1,'PAYMENT_NOTIFICATION',$2,$3,'VND',now(),$4,now(),'PROCESSED',now())`,
    [providerEvent, reference, mode === "bad-inbox" ? 100000 : 105000, digest(providerEvent)]);
  await db.query(`INSERT INTO payment_intent_events(payment_intent_id,room_id,event_type,from_status,to_status,metadata)
    VALUES ($1,$2,'PAYMENT_CONFIRMED','DETECTED','CONFIRMED',$3)`,
    [intent, room, { provider: "mock", providerEventId: providerEvent }]);
  return { room, buyer: buyer.token, seller: seller.token, buyerId: buyer.principal, sellerId: seller.principal };
}

async function exercise(db: Client, base: string) {
  const { room, buyer, seller, buyerId, sellerId } = await fixture(db);
  const admin = await createSession(db, "ADMIN");
  const stranger = await createSession(db);

  async function send(token: string, path = "", body?: object, key: string = randomUUID(), roomId = room) {
    const response = await fetch(`${base}/rooms/${toPublicRoomId(roomId)}/resolution${path}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key, Cookie: SESSION_COOKIE_NAME + "=" + token },
      body: JSON.stringify(body),
    });
    const raw = await response.text();
    assert.doesNotMatch(raw, /123456789012|TEST FIXTURE|encryptedPayload|principalId|authTag|providerReference/i);
    assert.ok(response.status < 500, raw);
    return { status: response.status, data: JSON.parse(raw) };
  }
  const refund = { type: "REFUND" };
  const completion = { type: "COMPLETION" };
  assert.equal((await send("")).status, 401);
  assert.equal((await send(admin.token, "/proposal", refund)).status, 403);
  assert.equal((await send(stranger.token, "/proposal", refund)).status, 404);
  assert.equal((await send(buyer, "/proposal", { ...refund, amount: 500 })).status, 400);
  assert.equal((await send(buyer, "/proposal", refund, "short")).status, 400);
  const snapshot = await send(buyer);
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.data.transactionAmount, 100000);
  assert.equal(snapshot.data.proposal, null);
  assert.equal(snapshot.data.refundAvailable, true);

  const key = randomUUID();
  const submit = () => send(buyer, "/proposal", refund, key);
  const [first, duplicate] = await Promise.all([submit(), submit()]);
  assert.ok(first.status < 300);
  assert.deepEqual(first, duplicate);
  assert.equal(first.data.initiatorRole, "BUYER");
  assert.equal(first.data.status, "PENDING");
  assert.equal((await send(buyer, "/proposal", completion, key)).status, 409);
  assert.equal((await send(seller, "/proposal", completion)).status, 409);
  const old = { proposalId: first.data.id };
  // Exercise the database trigger independently of HTTP validation. Any successful
  // speculative response is rolled back before the real counterpart responds.
  const insertResponse = (actor: string, status: string) => db.query(`
    INSERT INTO payment_resolution_proposals(payment_intent_id,room_id,version,proposal_id,
      kind,status,buyer_id,seller_id,initiator_role,actor_id,key_hash,request_hash)
    SELECT payment_intent_id,room_id,version+1,proposal_id,kind,$1,buyer_id,seller_id,initiator_role,$2,$3,$4
    FROM payment_resolution_proposals WHERE proposal_id=$5 AND status='PENDING'`,
    [status, actor, digest(randomUUID()), digest(randomUUID()), old.proposalId]);
  await assert.rejects(insertResponse(stranger.principal, "REFUND_READY"), { code: "23514" });
  await assert.rejects(insertResponse(buyerId, "REFUND_READY"), { code: "23514" });
  await assert.rejects(insertResponse(sellerId, "COMPLETION_READY"), { code: "23514" });
  await db.query("BEGIN");
  try {
    assert.equal((await insertResponse(sellerId, "DECLINED")).rowCount, 1);
  } finally {
    await db.query("ROLLBACK");
  }
  assert.equal((await send(seller)).data.proposal.status, "PENDING");
  const decline = { ...old, decision: "DECLINE" };
  assert.equal((await send(buyer, "/respond", { ...old, decision: "ACCEPT" })).status, 403);
  assert.equal((await send(seller, "/cancel", old)).status, 403);
  assert.equal((await send(seller, "/respond", decline)).data.status, "DECLINED");
  assert.deepEqual(await submit(), first);

  const second = await send(seller, "/proposal", completion);
  assert.equal(second.data.initiatorRole, "SELLER");
  assert.notEqual(second.data.id, old.proposalId);
  assert.equal((await send(seller, "/respond", decline)).status, 409);
  assert.equal((await send(seller, "/cancel", { proposalId: second.data.id })).data.status, "CANCELLED");
  const competing = await Promise.all([send(buyer, "/proposal", refund), send(seller, "/proposal", refund)]);
  assert.equal(competing.filter(result => result.status === 409).length, 1);
  const winner = competing.find(result => result.status < 300)!.data;
  const other = winner.initiatorRole === "SELLER" ? buyer : seller;
  const respond = { proposalId: winner.id, decision: "ACCEPT" };
  // Failure after proposal must not authorize a refund based on an earlier successful check.
  const workingKey = process.env.BANK_DESTINATION_ENCRYPTION_KEY!;
  process.env.BANK_DESTINATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  try {
    assert.equal((await send(other, "/respond", respond)).status, 409);
  } finally {
    process.env.BANK_DESTINATION_ENCRYPTION_KEY = workingKey;
  }
  assert.equal((await send(other)).data.proposal.status, "PENDING");
  const acceptKey = randomUUID();
  const accept = () => send(other, "/respond", respond, acceptKey);
  const [accepted, retry] = await Promise.all([accept(), accept()]);
  assert.deepEqual(accepted, retry);
  assert.equal(accepted.data.status, "REFUND_READY");
  assert.equal((await send(buyer, "/proposal", completion)).status, 409);
  assert.equal((await send(seller)).data.proposal.status, "REFUND_READY");
  const audit = await db.query(`SELECT version,status FROM payment_resolution_proposals
    WHERE room_id=$1 ORDER BY version`, [room]);
  assert.deepEqual(audit.rows, ["PENDING", "DECLINED", "PENDING", "CANCELLED", "PENDING", "REFUND_READY"]
    .map((status, index) => ({ status, version: index + 1 })));
  await assert.rejects(db.query("UPDATE payment_resolution_proposals SET status='DECLINED' WHERE proposal_id=$1", [winner.id]),
    { code: "23514" });
  await assert.rejects(db.query("DELETE FROM payment_resolution_proposals WHERE proposal_id=$1", [winner.id]),
    { code: "23514" });
  await assert.rejects(db.query("UPDATE participant_bank_destinations SET bank_code='MB' WHERE room_id=$1", [room]),
    { code: "23514" });

  for (const mode of ["bad-bank", "bad-inbox"] as const) {
    const invalid = await fixture(db, mode);
    const result = await send(invalid.seller, "/proposal", refund, randomUUID(), invalid.room);
    assert.equal(result.status, 409);
    assert.equal((await send(invalid.buyer, "", undefined, randomUUID(), invalid.room)).data.proposal, null);
  }

  const completed = await fixture(db);
  const request = await send(completed.seller, "/proposal", completion, randomUUID(), completed.room);
  const reply = { proposalId: request.data.id, decision: "ACCEPT" };
  const confirmed = await send(completed.buyer, "/respond", reply, randomUUID(), completed.room);
  assert.equal(confirmed.data.status, "COMPLETION_READY");
  assert.equal((await send(completed.buyer, "/proposal", refund, randomUUID(), completed.room)).status, 409);

  const valid = await fixture(db);
  const proposal = await send(valid.seller, "/proposal", completion, randomUUID(), valid.room);
  const responses = await Promise.all(["ACCEPT", "DECLINE"].map(decision =>
    send(valid.buyer, "/respond", { decision, proposalId: proposal.data.id }, randomUUID(), valid.room)));
  assert.equal(responses.filter(result => result.status === 409).length, 1);
  assert.ok(["COMPLETION_READY", "DECLINED"].includes(responses.find(result => result.status < 300)!.data.status));
}

// Historical preservation experiment only. Reuse the existing synthetic fixture,
// and exercise read-only HTTP views after the actual upgrade. No provider calls.
async function exerciseLegacyUpgrade(db: Client) {
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_LEGACY_UPGRADE_TEST, "true");
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_PROPOSALS, "false");
  const migrations = await db.query("SELECT name FROM schema_migrations ORDER BY name");
  assert.ok(migrations.rows.some(row => row.name === "0018_payment_intent_resolution.sql"));
  assert.ok(!migrations.rows.some(row => row.name === "0019_resolution_proposals.sql"), "Requires the pre-0019 test schema");
  const empty = await db.query(`SELECT
    (SELECT count(*)::int FROM rooms) AS rooms,
    (SELECT count(*)::int FROM principals) AS principals,
    (SELECT count(*)::int FROM payment_provider_event_inbox) AS inbox,
    (SELECT count(*)::int FROM ledger_journals) AS journals,
    (SELECT count(*)::int FROM payment_intent_resolutions) AS legacy`);
  assert.ok(Object.values(empty.rows[0]).every(value => value === 0), "Refusing a nonempty database");
  const historical = await fixture(db);
  const old = await db.query(`INSERT INTO payment_intent_resolutions(payment_intent_id,room_id,buyer_participant_id,seller_participant_id)
    SELECT p.id,p.room_id,b.id,s.id FROM payment_intents p
    JOIN room_participants b ON b.room_id=p.room_id AND b.role='BUYER'
    JOIN room_participants s ON s.room_id=p.room_id AND s.role='SELLER'
    WHERE p.room_id=$1 RETURNING id`, [historical.room]);
  assert.equal(old.rowCount, 1);
  const id = old.rows[0].id;
  const before = await db.query("SELECT to_jsonb(r) AS snapshot FROM payment_intent_resolutions r WHERE id=$1", [id]);
  assert.equal(before.rows[0].snapshot.status, "PENDING");
  assert.equal(before.rows[0].snapshot.version, 0);
  const result = spawnSync(process.execPath, ["--import", "tsx", "src/database/migrate.ts"], {
    env: { ...process.env, NGUOITRUNGGIAN_CONFIRM_FE4E1_PROPOSALS: "true" },
    stdio: "inherit", timeout: 60000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, "Migration subprocess failed");
  const applied = await db.query("SELECT name FROM schema_migrations WHERE name='0019_resolution_proposals.sql'");
  assert.equal(applied.rowCount, 1);
  const after = await db.query("SELECT to_jsonb(r) AS snapshot FROM payment_intent_resolutions r WHERE id=$1", [id]);
  assert.deepEqual(after.rows, before.rows, "Migration must preserve existing legacy record byte-equivalent JSON values");
  const proposed = await db.query("SELECT count(*)::int AS n FROM payment_resolution_proposals WHERE room_id=$1", [historical.room]);
  assert.equal(proposed.rows[0].n, 0, "Upgrade must not invent a proposal");
  const guard = await db.query("SELECT tgenabled FROM pg_trigger WHERE tgrelid='payment_intent_resolutions'::regclass AND tgname='resolution_legacy_closed'");
  assert.equal(guard.rows[0]?.tgenabled, "O", "Legacy write guard must be enabled");
  await db.query("BEGIN");
  try {
    await assert.rejects(
      () => db.query("UPDATE payment_intent_resolutions SET updated_at=updated_at WHERE id=$1", [id]),
      (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "23514",
      "Legacy update should reject after migration",
    );
  } finally {
    await db.query("ROLLBACK");
  }
  const retained = await db.query("SELECT to_jsonb(r) AS snapshot FROM payment_intent_resolutions r WHERE id=$1", [id]);
  assert.deepEqual(retained.rows, before.rows);

  const app = await NestFactory.create(ResolutionTestModule, { logger: false, abortOnError: false });
  try {
    app.use(cookieParser());
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    for (const [token, role] of [[historical.buyer, "BUYER"], [historical.seller, "SELLER"]]) {
      const response = await fetch(`${base}/rooms/${toPublicRoomId(historical.room)}/resolution`, {
        method: "GET", headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
        signal: AbortSignal.timeout(10000),
      });
      assert.equal(response.status, 200);
      const view = await response.json();
      assert.equal(view.currentUserRole, role);
      assert.equal(view.reason, "LEGACY_REVIEW");
      assert.equal(view.eligible, false);
      assert.equal(view.refundAvailable, false);
      assert.equal(view.proposal, null);
    }
  } finally { await app.close(); }
  console.log("FE-4E.1 legacy upgrade: PASS (existing pending record retained; append-only guard; no new proposal; read-only legacy review on both sides)");
}

async function main() {
  const target = process.env.DATABASE_URL;
  if (!target || process.env.NODE_ENV !== "test" || process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_TEST_DATABASE !== "true"
      || process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_DATABASE_NAME !== testName) {
    throw new Error("Explicit FE-4E.1 test confirmation required.");
  }
  const url = assertNoPostgresHostOverrides(target);
  if (url.hostname !== "127.0.0.1" || url.port !== "55433" || url.pathname !== "/" + testName || url.search) {
    throw new Error("Requires the isolated FE-4E.1 local test cluster with its exact test URL.");
  }
  const db = new Client({ connectionString: target });
  await db.connect();
  try {
    const result = await db.query(`SELECT current_database() AS name, host(inet_server_addr()) AS ip, inet_server_port() AS port`);
    assert.equal(result.rows[0].name, testName);
    assertExpectedPostgresBackend({
      serverAddress: result.rows[0].ip, serverPort: result.rows[0].port,
      expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
      expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT,
    });
    process.env.BANK_DESTINATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    if (process.argv.includes("--legacy-upgrade")) {
      await exerciseLegacyUpgrade(db);
      return;
    }
    const app = await NestFactory.create(ResolutionTestModule, { logger: ["error"], abortOnError: false });
    try {
      app.use(cookieParser());
      await app.listen(0, "127.0.0.1");
      await exercise(db, await app.getUrl());
      console.log("FE-4E.1 PostgreSQL and Nest HTTP tests: PASS");
    } finally {
      await app.close();
    }
  } finally {
    await db.end();
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
