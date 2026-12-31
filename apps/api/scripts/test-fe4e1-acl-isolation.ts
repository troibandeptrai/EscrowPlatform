import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { assertExpectedPostgresBackend, assertNoPostgresHostOverrides } from "../src/database/disposable-database.policy";

const name = "escrow_platform_test_fe4e";
const roles = ["fe4e1_test_api", "fe4e1_test_reconcile", "fe4e1_test_lifecycle"] as const;

// This is a disposable, read-only access-profile experiment on the actual
// schema. It is NOT a runtime provisioning or production migration script.
async function main() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_TEST_DATABASE, "true");
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_ACL_EXPERIMENT, "true");
  assert.equal(process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_DATABASE_NAME, name);
  const url = assertNoPostgresHostOverrides(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55433");
  assert.equal(url.pathname, "/" + name);
  assert.equal(url.search, "");
  const owner = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  const clients: Client[] = [];
  await owner.connect();
  let created = false;
  try {
    const target = (await owner.query("SELECT current_database() AS name, host(inet_server_addr()) AS ip, inet_server_port() AS port")).rows[0];
    assert.equal(target.name, name);
    assertExpectedPostgresBackend({
      serverAddress: target.ip, serverPort: target.port,
      expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
      expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT,
    });
    const migration = await owner.query("SELECT name FROM schema_migrations WHERE name='0019_resolution_proposals.sql'");
    assert.equal(migration.rowCount, 1);
    const existing = await owner.query("SELECT rolname FROM pg_roles WHERE rolname=ANY($1::text[])", [roles]);
    assert.equal(existing.rowCount, 0, "Refusing to modify existing test roles");

    const passwords = roles.map(() => randomBytes(32).toString("hex"));
    await owner.query("BEGIN");
    try {
      // Passwords are generated locally and sent as parameters; never logged.
      await owner.query("SELECT set_config('fe4e1_test.api_password',$1,true), set_config('fe4e1_test.reconcile_password',$2,true), set_config('fe4e1_test.lifecycle_password',$3,true)", passwords);
      await owner.query(`
        DO $acl$
        BEGIN
          EXECUTE format('CREATE ROLE fe4e1_test_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', current_setting('fe4e1_test.api_password'));
          EXECUTE format('CREATE ROLE fe4e1_test_reconcile LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', current_setting('fe4e1_test.reconcile_password'));
          EXECUTE format('CREATE ROLE fe4e1_test_lifecycle LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', current_setting('fe4e1_test.lifecycle_password'));
        END $acl$;
        GRANT USAGE ON SCHEMA public TO fe4e1_test_api, fe4e1_test_reconcile, fe4e1_test_lifecycle;
        GRANT SELECT (id,status,setup_expires_at) ON rooms TO fe4e1_test_api, fe4e1_test_lifecycle;
        GRANT SELECT (id,room_id,status) ON payment_intents TO fe4e1_test_api, fe4e1_test_reconcile, fe4e1_test_lifecycle;
        GRANT SELECT (payment_intent_id,version,status) ON payment_resolution_proposals TO fe4e1_test_api;
        GRANT SELECT (id,processing_status,attempt_count,next_attempt_at) ON payment_provider_event_inbox TO fe4e1_test_reconcile;
      `);
      await owner.query("COMMIT");
      created = true;
    } catch (error) {
      await owner.query("ROLLBACK");
      throw error;
    }

    for (let i = 0; i < roles.length; i++) {
      const login = new URL(url);
      login.username = roles[i]; login.password = passwords[i];
      const client = new Client({ connectionString: login.href, connectionTimeoutMillis: 5000 });
      clients.push(client);
      await client.connect();
      const flags = (await client.query("SELECT current_user AS role, session_user AS login, rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls FROM pg_roles WHERE rolname=current_user")).rows[0];
      assert.equal(flags.role, roles[i]);
      assert.equal(flags.login, roles[i]);
      for (const flag of ["rolsuper","rolcreaterole","rolcreatedb","rolreplication","rolbypassrls"]) assert.equal(flags[flag], false);
      const owned = await client.query("SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid WHERE n.nspname='public' AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)");
      assert.equal(owned.rows[0].n, 0);
    }

    async function denied(work: () => Promise<unknown>, label: string) {
      await assert.rejects(work, (error: unknown) =>
        typeof error === "object" && error !== null && "code" in error && error.code === "42501", label);
    }

    const [api, reconcile, lifecycle] = clients;
    await api.query("SELECT id,status,setup_expires_at FROM rooms LIMIT 1");
    await api.query("SELECT payment_intent_id,version,status FROM payment_resolution_proposals LIMIT 1");
    await reconcile.query("SELECT id,processing_status,attempt_count,next_attempt_at FROM payment_provider_event_inbox LIMIT 1");
    await lifecycle.query("SELECT id,status,setup_expires_at FROM rooms LIMIT 1");
    await denied(() => api.query("SELECT payload_hash FROM payment_provider_event_inbox LIMIT 1"), "API cannot read raw provider evidence");
    await denied(() => lifecycle.query("SELECT id FROM payment_provider_event_inbox LIMIT 1"), "Lifecycle cannot read inbox");
    await denied(() => reconcile.query("SELECT payment_intent_id FROM payment_resolution_proposals LIMIT 1"), "Reconciliation cannot read proposals");
    for (const client of clients) {
      await client.query("SELECT id,room_id,status FROM payment_intents LIMIT 1");
      await denied(() => client.query("SELECT token_hash FROM browser_sessions LIMIT 1"), "No session credentials");
      await denied(() => client.query("SELECT encrypted_payload FROM participant_bank_destinations LIMIT 1"), "No bank secrets");
      await denied(() => client.query("SELECT encrypted_personal_data_payload FROM room_participants LIMIT 1"), "No personal payload");
      // Always roll back even if an unexpected privilege allows a statement.
      await client.query("BEGIN");
      try {
        await denied(() => client.query("UPDATE principals SET access_level='ADMIN' WHERE false"), "No privilege escalation");
      } finally { await client.query("ROLLBACK"); }
      await client.query("BEGIN");
      try {
        await denied(() => client.query("UPDATE payment_intents SET status='CONFIRMED' WHERE false"), "No direct confirmation");
      } finally { await client.query("ROLLBACK"); }
      await client.query("BEGIN");
      try {
        await denied(() => client.query("DELETE FROM payment_intent_events WHERE false"), "No evidence deletion");
      } finally { await client.query("ROLLBACK"); }
      await client.query("BEGIN");
      try {
        await denied(() => client.query("TRUNCATE payment_resolution_proposals"), "No proposal truncation");
      } finally { await client.query("ROLLBACK"); }
      await client.query("BEGIN");
      try {
        await denied(() => client.query("UPDATE ledger_journals SET description=NULL WHERE false"), "No ledger update");
      } finally { await client.query("ROLLBACK"); }
      await client.query("BEGIN");
      try {
        if (client !== api) await denied(() => client.query("SET ROLE fe4e1_test_api"), "Cannot assume peer role");
        else await denied(() => client.query("SET ROLE fe4e1_test_reconcile"), "Cannot assume peer role");
      } finally { await client.query("ROLLBACK"); }
    }
    console.log("PASS: three independent read-only ACL test profiles; role isolation, column access and blocked writes verified.");
    console.log("ACL RUNTIME: OPEN - application runtime credentials and authenticated worker write roles are not validated by this experiment.");
  } finally {
    try {
      await Promise.allSettled(clients.map(client => client.end()));
      if (created) {
        await owner.query("BEGIN");
        try {
          await owner.query(`
            DROP OWNED BY fe4e1_test_api, fe4e1_test_reconcile, fe4e1_test_lifecycle;
            DROP ROLE fe4e1_test_api, fe4e1_test_reconcile, fe4e1_test_lifecycle;
          `);
          await owner.query("COMMIT");
        } catch (error) { await owner.query("ROLLBACK"); throw error; }
      }
    } finally { await owner.end(); }
  }
}

void main().catch(error => { console.error(error instanceof Error ? error.message : "ACL test failed"); process.exitCode = 1; });
