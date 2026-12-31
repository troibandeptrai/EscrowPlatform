import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NestFactory } from "@nestjs/core";
import { sql } from "drizzle-orm";
import { Client } from "pg";
import { DatabaseModule } from "../src/database/database.module";
import { DatabaseService } from "../src/database/database.service";
import { assertExpectedPostgresBackend, assertNoPostgresHostOverrides } from "../src/database/disposable-database.policy";

// Educational access-control lab. The database has no application or financial
// tables. Use the real Nest database provider with unrelated synthetic tables.
async function main() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(process.env.NGUOITRUNGGIAN_CONFIRM_RUNTIME_ACL_LAB, "true");
  const dbName = "escrow_platform_test_acl_runtime";
  const original = process.env.DATABASE_URL!;
  const target = assertNoPostgresHostOverrides(original);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.port, "55435");
  assert.equal(target.pathname, "/" + dbName);
  assert.equal(target.search, "");
  const owner = new Client({ connectionString: target.href, connectionTimeoutMillis: 5000 });
  const contexts: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>[] = [];
  await owner.connect();
  let created = false;
  try {
    const identity = (await owner.query("SELECT current_database() AS name, host(inet_server_addr()) AS ip, inet_server_port() AS port")).rows[0];
    assert.equal(identity.name, dbName);
    assertExpectedPostgresBackend({serverAddress: identity.ip, serverPort: identity.port,
      expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
      expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT});
    const empty = (await owner.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')")).rows[0];
    assert.equal(empty.n, 0, "Requires an empty lab database");

    const names = ["acl_lab_reader", "acl_lab_editor", "acl_lab_maintainer"];
    const exists = await owner.query("SELECT 1 FROM pg_roles WHERE rolname=ANY($1::text[])", [names]);
    assert.equal(exists.rowCount, 0, "Refusing pre-existing roles");
    const passwords = names.map(() => randomBytes(32).toString("hex"));
    await owner.query("BEGIN");
    try {
      await owner.query("SELECT set_config('acl_lab.reader',$1,true),set_config('acl_lab.editor',$2,true),set_config('acl_lab.maintainer',$3,true)", passwords);
      await owner.query(`
        DO $lab$
        BEGIN
          EXECUTE format('CREATE ROLE acl_lab_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',current_setting('acl_lab.reader'));
          EXECUTE format('CREATE ROLE acl_lab_editor LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',current_setting('acl_lab.editor'));
          EXECUTE format('CREATE ROLE acl_lab_maintainer LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',current_setting('acl_lab.maintainer'));
        END $lab$;
        CREATE SCHEMA acl_runtime_lab;
        CREATE TABLE acl_runtime_lab.notes(id integer PRIMARY KEY, label text NOT NULL, private_label text NOT NULL);
        CREATE TABLE acl_runtime_lab.jobs(id integer PRIMARY KEY, stage text NOT NULL);
        CREATE TABLE acl_runtime_lab.history(id integer PRIMARY KEY, message text NOT NULL);
        INSERT INTO acl_runtime_lab.notes VALUES(1,'sample','synthetic hidden');
        INSERT INTO acl_runtime_lab.jobs VALUES(1,'new');
        INSERT INTO acl_runtime_lab.history VALUES(1,'sample created');
        GRANT USAGE ON SCHEMA acl_runtime_lab TO acl_lab_reader,acl_lab_editor,acl_lab_maintainer;
        GRANT SELECT(id,label) ON acl_runtime_lab.notes TO acl_lab_reader,acl_lab_editor;
        GRANT UPDATE(label) ON acl_runtime_lab.notes TO acl_lab_editor;
        GRANT SELECT(id,stage),UPDATE(stage) ON acl_runtime_lab.jobs TO acl_lab_maintainer;
      `);
      await owner.query("COMMIT"); created = true;
    } catch (e) { await owner.query("ROLLBACK"); throw e; }

    const providers: DatabaseService[] = [];
    for (let i=0; i<names.length; i++) {
      const login = new URL(target.href);
      login.username=names[i]; login.password=passwords[i];
      process.env.DATABASE_URL=login.href;
      const app=await NestFactory.createApplicationContext(DatabaseModule,{logger:false,abortOnError:false});
      contexts.push(app);
      const provider=app.get(DatabaseService); providers.push(provider);
      const result=await provider.db.execute(sql`SELECT current_user AS role,session_user AS login,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=current_user`);
      const row=result.rows[0]!;
      assert.equal(row.role,names[i]); assert.equal(row.login,names[i]);
      for (const flag of ["rolsuper","rolcreaterole","rolcreatedb","rolreplication","rolbypassrls"]) assert.equal(row[flag],false);
    }
    process.env.DATABASE_URL=original;
    const [reader,editor,maintainer]=providers;
    const denied=async(work:()=>Promise<unknown>)=>{
      await assert.rejects(work,(err:unknown)=>{
        let e:unknown=err;
        const seen=new Set<object>();
        while(typeof e==="object" && e!==null && !seen.has(e)) {
          seen.add(e);
          if ("code" in e && e.code==="42501") return true;
          e="cause" in e?e.cause:undefined;
        }
        return false;
      });
    };
    assert.equal((await reader.db.execute(sql`SELECT label FROM acl_runtime_lab.notes WHERE id=1`)).rows[0]?.label,"sample");
    await editor.db.execute(sql`UPDATE acl_runtime_lab.notes SET label='edited' WHERE id=1`);
    await maintainer.db.execute(sql`UPDATE acl_runtime_lab.jobs SET stage='done' WHERE id=1`);
    await denied(()=>reader.db.execute(sql`UPDATE acl_runtime_lab.notes SET label='forbidden' WHERE id=1`));
    await denied(()=>editor.db.execute(sql`UPDATE acl_runtime_lab.jobs SET stage='forbidden' WHERE id=1`));
    await denied(()=>maintainer.db.execute(sql`UPDATE acl_runtime_lab.notes SET label='forbidden' WHERE id=1`));
    await denied(()=>editor.db.execute(sql`UPDATE acl_runtime_lab.notes SET private_label='forbidden' WHERE id=1`));
    for (const p of providers) {
      await denied(()=>p.db.execute(sql`SELECT private_label FROM acl_runtime_lab.notes`));
      await denied(()=>p.db.execute(sql`DELETE FROM acl_runtime_lab.history`));
      await denied(()=>p.db.execute(sql`TRUNCATE acl_runtime_lab.history`));
      await denied(()=>p.db.execute(sql`CREATE TABLE acl_runtime_lab.forbidden(id integer)`));
    }
    const observed=await Promise.all(providers.map(p=>p.db.execute(sql`SELECT current_user AS role`)));
    assert.deepEqual(observed.map(r=>r.rows[0]?.role),names,"Pool identities must not mix");
    assert.deepEqual((await owner.query("SELECT * FROM acl_runtime_lab.notes")).rows,[{id:1,label:"edited",private_label:"synthetic hidden"}]);
    assert.deepEqual((await owner.query("SELECT * FROM acl_runtime_lab.jobs")).rows,[{id:1,stage:"done"}]);
    assert.deepEqual((await owner.query("SELECT * FROM acl_runtime_lab.history")).rows,[{id:1,message:"sample created"}]);
    console.log("PASS: three independent Nest DatabaseService pools, restricted synthetic reads/writes, blocked cross-role writes and DDL, unchanged history");
  } finally {
    process.env.DATABASE_URL=original;
    try { for(const ctx of contexts.reverse()) await ctx.close(); }
    finally {
      try {
        if(created) await owner.query("DROP SCHEMA acl_runtime_lab CASCADE; DROP ROLE acl_lab_reader,acl_lab_editor,acl_lab_maintainer");
      } finally { await owner.end(); }
    }
  }
}
void main().catch(e=>{ console.error(e instanceof Error ? e.message : "Runtime ACL lab failed"); process.exitCode=1; });
