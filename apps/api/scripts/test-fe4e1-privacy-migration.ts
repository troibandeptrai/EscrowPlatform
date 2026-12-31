import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { assertNoPostgresHostOverrides, assertExpectedPostgresBackend } from "../src/database/disposable-database.policy";
import { decryptParticipantPersonalData, encryptParticipantPersonalData } from "../src/common/personal-data.crypto";

// Synthetic privacy migration experiment. Never run with real data.
async function main() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_PRIVACY_MIGRATION_TEST, "true");
  const name = "escrow_platform_test_privacy";
  const url = assertNoPostgresHostOverrides(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55434");
  assert.equal(url.pathname, "/" + name);
  assert.equal(url.search, "");
  assert.equal(process.env.NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME, name);
  const db = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await db.connect();
  try {
    const identity = (await db.query("SELECT current_database() AS name, host(inet_server_addr()) AS ip, inet_server_port() AS port")).rows[0];
    assert.equal(identity.name, name);
    assertExpectedPostgresBackend({serverAddress: identity.ip, serverPort: identity.port,
      expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
      expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT});
    const empty = (await db.query("SELECT (SELECT count(*)::int FROM rooms) AS rooms, (SELECT count(*)::int FROM principals) AS principals, (SELECT count(*)::int FROM room_participants) AS participants")).rows[0];
    assert.ok(Object.values(empty).every(v => v === 0), "Requires a fresh, empty test database");
    const migrations = (await db.query("SELECT name FROM schema_migrations")).rows.map(r => r.name);
    assert.ok(migrations.includes("0009_sensitive_data_encryption.sql"));
    assert.ok(!migrations.includes("0010_remove_legacy_plaintext_sensitive_data.sql"));

    const fixtures = new Map<string, {room: string; displayName: string; phoneNumber: string}>();
    let encryptedSnapshot: unknown;
    let encryptedId: string | undefined;
    // 101 legacy rows cross the existing 100-row batch boundary.
    for (let i = 0; i < 102; i++) {
      const principal = randomUUID(), room = randomUUID(), id = randomUUID();
      const displayName = "SYNTHETIC Nguyễn #" + i;
      const phoneNumber = "000000" + String(i).padStart(4, "0");
      fixtures.set(id, {room, displayName, phoneNumber});
      await db.query("INSERT INTO principals(id) VALUES ($1)", [principal]);
      await db.query("INSERT INTO rooms(id,code,creator_principal_id,amount,terms,setup_expires_at) VALUES ($1,$2,$3,1,$4,now()+interval '1 hour')", [room,"LP-"+String(i).padStart(5,"0"),principal,{fixture:"privacy"}]);
      if (i < 101) {
        await db.query("INSERT INTO room_participants(id,room_id,principal_id,role,display_name,phone_number) VALUES ($1,$2,$3,'BUYER',$4,$5)", [id,room,principal,displayName,phoneNumber]);
      } else {
        const c = encryptParticipantPersonalData({displayName,phoneNumber},room,id);
        await db.query("INSERT INTO room_participants(id,room_id,principal_id,role,encrypted_personal_data_payload,personal_data_iv,personal_data_auth_tag) VALUES ($1,$2,$3,'BUYER',$4,$5,$6)", [id,room,principal,c.encryptedPersonalDataPayload,c.personalDataIv,c.personalDataAuthTag]);
        encryptedId = id;
        encryptedSnapshot = c;
      }
    }
    const businessBefore = (await db.query("SELECT id,room_id,principal_id,role,joined_at,phone_share_consent FROM room_participants ORDER BY id")).rows;
    const termsBefore = (await db.query("SELECT id,terms FROM rooms ORDER BY id")).rows;
    function run(file: string, extras: Record<string,string>, expected: number) {
      const child = spawnSync(process.execPath, ["--import","tsx",file], {env:{...process.env,...extras}, encoding:"utf8", timeout:60000});
      assert.ifError(child.error);
      assert.equal(child.status,expected, file+" unexpected exit");
      return child.stdout + child.stderr;
    }
    const finalFlags = {NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_FINALIZATION:"true"};
    assert.match(run("scripts/finalize-sensitive-data.ts", finalFlags, 1), /legacy plaintext or incomplete ciphertext/);
    assert.match(run("scripts/backfill-sensitive-data.ts", {NGUOITRUNGGIAN_ALLOW_SENSITIVE_DATA_BACKFILL:"true"}, 0), /participants=101/);
    assert.match(run("scripts/backfill-sensitive-data.ts", {NGUOITRUNGGIAN_ALLOW_SENSITIVE_DATA_BACKFILL:"true"}, 0), /participants=0/);
    const counts = (await db.query("SELECT count(*)::int AS n FROM room_participants WHERE display_name IS NOT NULL OR phone_number IS NOT NULL")).rows[0];
    assert.equal(counts.n,0);
    const wrongKey = randomBytes(32).toString("base64");
    assert.match(run("scripts/finalize-sensitive-data.ts", {...finalFlags,PERSONAL_DATA_ENCRYPTION_KEY:wrongKey}, 1), /integrity verification failed/);
    assert.equal((await db.query("SELECT name FROM schema_migrations WHERE name='0010_remove_legacy_plaintext_sensitive_data.sql'")).rowCount,0);
    assert.equal((await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='room_participants' AND column_name IN ('display_name','phone_number')")).rowCount,2);
    assert.match(run("scripts/finalize-sensitive-data.ts", finalFlags, 0), /Verified 102 participant ciphertext records/);
    assert.match(run("scripts/finalize-sensitive-data.ts", finalFlags, 0), /SKIP/);
    const columns = (await db.query("SELECT column_name,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='room_participants'")).rows;
    assert.ok(!columns.some(c => ["display_name","phone_number"].includes(c.column_name)));
    for (const field of ["encrypted_personal_data_payload","personal_data_iv","personal_data_auth_tag"]) assert.equal(columns.find(c=>c.column_name===field)?.is_nullable,"NO");
    const records = (await db.query("SELECT id,room_id,encrypted_personal_data_payload,personal_data_iv,personal_data_auth_tag FROM room_participants")).rows;
    assert.equal(records.length,102);
    for (const row of records) {
      const data = {encryptedPersonalDataPayload:row.encrypted_personal_data_payload,personalDataIv:row.personal_data_iv,personalDataAuthTag:row.personal_data_auth_tag};
      const expected = fixtures.get(row.id)!;
      assert.equal(row.room_id,expected.room);
      assert.deepEqual(decryptParticipantPersonalData(data,row.room_id,row.id),{displayName:expected.displayName,phoneNumber:expected.phoneNumber});
      if (row.id === encryptedId) assert.deepEqual(data,encryptedSnapshot);
    }
    assert.deepEqual((await db.query("SELECT id,room_id,principal_id,role,joined_at,phone_share_consent FROM room_participants ORDER BY id")).rows,businessBefore);
    assert.deepEqual((await db.query("SELECT id,terms FROM rooms ORDER BY id")).rows,termsBefore);
    assert.equal((await db.query("SELECT name FROM schema_migrations WHERE name='0010_remove_legacy_plaintext_sensitive_data.sql'")).rowCount,1);
    console.log("PASS: synthetic 0010 privacy migration, 101 legacy + 1 encrypted, premature and wrong-key failure, exact roundtrip, unchanged business data, columns removed, idempotency");
  } finally { await db.end(); }
}
main().catch(e => { console.error(e instanceof Error ? e.message : "Test failed"); process.exitCode=1; });
