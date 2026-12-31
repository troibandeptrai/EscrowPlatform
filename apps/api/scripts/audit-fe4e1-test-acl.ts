import assert from "node:assert/strict";
import { Client } from "pg";
import { assertExpectedPostgresBackend, assertNoPostgresHostOverrides } from "../src/database/disposable-database.policy";

// Read-only. Show effective permissions of the isolated connection, including owner privileges.
async function main() {
  const url = assertNoPostgresHostOverrides(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_TEST_DATABASE, "true");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55433");
  assert.equal(url.pathname, "/escrow_platform_test_fe4e");
  assert.equal(url.search, "");
  const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const target = await client.query("SELECT current_database() AS name, host(inet_server_addr()) AS ip, inet_server_port() AS port");
    assert.equal(target.rows[0].name, "escrow_platform_test_fe4e");
    assertExpectedPostgresBackend({
      serverAddress: target.rows[0].ip, serverPort: target.rows[0].port,
      expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
      expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT,
    });
    const flags = await client.query("SELECT current_user AS role, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls FROM pg_roles WHERE rolname = current_user");
    const tables = await client.query(
      "SELECT c.relname AS table_name, pg_get_userbyid(c.relowner) = current_user AS is_owner, has_table_privilege(c.oid,'INSERT') AS can_insert, has_table_privilege(c.oid,'UPDATE') AS can_update, has_table_privilege(c.oid,'DELETE') AS can_delete, has_table_privilege(c.oid,'TRUNCATE') AS can_truncate FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1::text[]) ORDER BY c.relname",
      [["payment_intents","payment_intent_events","payment_provider_event_inbox","payment_resolution_proposals","participant_bank_destinations","rooms","ledger_journals"]]
    );
    assert.equal(tables.rowCount, 7);
    console.table(flags.rows);
    console.table(tables.rows);
    const broad = flags.rows[0].rolsuper || flags.rows[0].rolcreaterole || flags.rows[0].rolbypassrls ||
      tables.rows.some(row => row.is_owner || row.can_truncate) ||
      tables.rows.filter(row => ["payment_provider_event_inbox","payment_intent_events","ledger_journals"].includes(row.table_name)).some(row => row.can_insert);
    console.log(broad ? "ACL AUDIT: OPEN - broad database credentials. Runtime role separation is not verified."
      : "ACL AUDIT: REVIEW - no listed broad privileges, but process-specific grants and identity binding still need verification.");
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
