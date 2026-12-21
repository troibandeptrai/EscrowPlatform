"use strict";
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");

// Used only by the isolated FE5/6 test harness. No endpoint in the web application.
module.exports = async function confirmation(db, room, status = "CONFIRMED", journey = false) {
  const {
    rows: [target],
  } = await db.query("SELECT current_database() AS name");
  assert.match(target.name, /^chat_[a-f0-9]{32}$/);
  assert.equal(db.host, "127.0.0.1");
  const reference = randomUUID(),
    event = randomUUID();
  const {
    rows: [intent],
  } = await db.query(
    `WITH q AS (
    INSERT INTO fee_quotes(room_id,buyer_participant_id,terms_fingerprint,transaction_amount,
      fee_amount,total_amount,currency,policy_version,expires_at)
    SELECT room_id,id,repeat('a',64),$5::bigint,$6::bigint,$7::bigint,'VND','fixture',now()+interval '1 hour'
    FROM room_participants WHERE room_id=$1 AND role='BUYER' AND is_active RETURNING *)
    INSERT INTO payment_intents(room_id,buyer_participant_id,fee_quote_id,terms_fingerprint,
      transaction_amount,fee_amount,total_amount,currency,provider,provider_reference,status,
      idempotency_key_hash,request_hash,expires_at,detected_at,confirmed_at)
    SELECT room_id,buyer_participant_id,id,terms_fingerprint,transaction_amount,fee_amount,total_amount,'VND','mock',$2,$3::text,
      $4,repeat('c',64),expires_at,now(),CASE WHEN $3::text='CONFIRMED' THEN now() END
    FROM q RETURNING id`,
    [room, reference, status, randomUUID(), journey ? 10000 : 1, journey ? 1000 : 0, journey ? 11000 : 1],
  );
  if (status !== "CONFIRMED") return;
  await db.query(
    `INSERT INTO payment_provider_event_inbox(provider,provider_event_id,event_type,
    provider_reference,amount,currency,occurred_at,payload_hash,signed_at,processing_status,processed_at)
    VALUES ('mock',$1,'PAYMENT_NOTIFICATION',$2,$3,'VND',now(),repeat('d',64),now(),'PROCESSED',now())`,
    [event, reference, journey ? 11000 : 1],
  );
  await db.query(
    `INSERT INTO payment_intent_events(payment_intent_id,room_id,event_type,from_status,to_status,metadata)
    VALUES ($1,$2,'PAYMENT_CONFIRMED','DETECTED','CONFIRMED',$3)`,
    [intent.id, room, { provider: "mock", providerEventId: event }],
  );
};
