"use strict";
const confirmation = require("./fe6a1-fixture.cjs");
const { Client } = require("pg");
const { randomUUID, randomBytes, createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const WebSocket = require("ws");
const sleep = require("node:timers/promises").setTimeout;
const id = () => randomBytes(20).toString("hex");
const runDocker = (...args) => {
  const p = spawnSync("docker", args, { encoding: "utf8", timeout: 180000 });
  if (p.status !== 0)
    throw Error(
      "Docker " +
        args[0] +
        ": " +
        String(p.stderr || p.error?.code).replace(/[0-9a-f]{40}/g, "[hidden]"),
    );
  return p.stdout.trim();
};
async function suite(port, password, browser, mainWeb = false) {
  assert.match(String(port), /^\d+$/);
  const dbName = "chat_" + randomUUID().replaceAll("-", "");
  const url = "postgresql://postgres:" + encodeURIComponent(password) + "@127.0.0.1:" + port + "/";
  const admin = new Client({ connectionString: url + "postgres" });
  const db = new Client({ connectionString: url + dbName });
  let app, flow;
  await admin.connect();
  await admin.query("CREATE DATABASE " + dbName);
  try {
    await db.connect();
    const dir = path.resolve(__dirname, "../db/migrations");
    for (const name of fs
      .readdirSync(dir)
      .sort()
      .filter((n) => /^(000[1-9]|0011|0012)_/.test(n)))
      await db.query(fs.readFileSync(path.join(dir, name), "utf8"));
    await db.query(fs.readFileSync(path.join(dir,"0024_admin_security.sql"),"utf8"));
    await db.query(fs.readFileSync(path.join(dir,"0025_admin_soc.sql"),"utf8"));
    // Exercise the CHECK constraints without inserting any real audit events.
    await db.query("CREATE TEMP TABLE soc_probe (LIKE admin_auth_events INCLUDING CONSTRAINTS)");
    try {
      for (const action of ["VERIFIED", "DENIED", "LOCKED", "REVOKED", "LOGOUT"]) {
        for (const signal of [null, "REPEATED", "LOCKOUT", "INVALID"]) {
          const valid = signal === null || (action === "DENIED" && signal === "REPEATED")
            || (action === "LOCKED" && signal === "LOCKOUT");
          const attempt = db.query(
            "INSERT INTO soc_probe(id,principal_id,action,signal,created_at) VALUES(1,$1,$2,$3,now())",
            [randomUUID(), action, signal],
          );
          if (valid) await attempt;
          else await assert.rejects(attempt, e => e.code === "23514");
        }
      }
      console.log("PASS FE9.2 PostgreSQL audit signal matrix (20 cases)");
    } finally {
      await db.query("DROP TABLE pg_temp.soc_probe");
    }
    const keys = [];
    for (let i = 0; i < 4; i++) {
      const user = randomUUID(),
        token = id();
      keys.push({ user, token });
      await db.query("INSERT INTO principals(id,access_level) VALUES($1,$2)", [
        user,
        i === 3 ? "ADMIN" : "USER",
      ]);
      await db.query(
        "INSERT INTO browser_sessions(principal_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",
        [user, createHash("sha256").update(token).digest("hex")],
      );
    }
    process.env.PERSONAL_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const { encryptParticipantPersonalData } = require("../dist/common/personal-data.crypto");
    const seed = async (code) => {
      const room = randomUUID();
      await db.query(
        "INSERT INTO rooms(id,code,creator_principal_id,amount,terms,setup_expires_at) VALUES($1,$2,$3,1,jsonb_build_object('title','Tài liệu mẫu','description','Đối chiếu hai phiên bản','additionalTerms','Trao đổi trong phòng'),now()+interval '1 hour')",
        [room, code, keys[0].user],
      );
      for (const i of [0, 1]) {
        const member = randomUUID();
        const encrypted = encryptParticipantPersonalData(
          { displayName: "Mẫu", phoneNumber: i ? "0000000002" : "0000000001" },
          room,
          member,
        );
        await db.query(
          "INSERT INTO room_participants(id,room_id,principal_id,role,encrypted_personal_data_payload,personal_data_iv,personal_data_auth_tag,terms_accepted_at) VALUES($1,$2,$3,$4,$5,$6,$7,now())",
          [
            member,
            room,
            keys[i].user,
            i ? "SELLER" : "BUYER",
            encrypted.encryptedPersonalDataPayload,
            encrypted.personalDataIv,
            encrypted.personalDataAuthTag,
          ],
        );
      }
      return room;
    };
    const old = mainWeb ? null : await seed("LP-TEST1");
    await db.query(fs.readFileSync(path.join(dir, "0020_room_chat.sql"), "utf8"));
    await db.query(fs.readFileSync(path.join(dir, "0021_room_disputes.sql"), "utf8"));
    await db.query(fs.readFileSync(path.join(dir, "0022_dispute_withdrawal.sql"), "utf8"));
    await db.query(fs.readFileSync(path.join(dir, "0023_room_observation.sql"), "utf8"));
    const room = await seed("LP-TEST2");
    Object.assign(process.env, {
      NODE_ENV: "test",
      DATABASE_URL: url + dbName,
      FRONTEND_ORIGIN: "http://127.0.0.1:3000",
    });
    const verifyAdmin = require("./fe91-check.cjs")(keys,db);
    const { NestFactory } = require("@nestjs/core");
    app = await NestFactory.create(require("../dist/app.module").AppModule, {
      logger: false,
      abortOnError: false,
    });
    require("./fe9-diagnostic.cjs").install(app);
    app.use(require("cookie-parser")());
    app.setGlobalPrefix("api/v1");
    if (mainWeb) {
      await db.query(fs.readFileSync(path.join(dir, "0017_bank_destination_integrity_v2.sql"), "utf8"));
      process.env.BANK_DESTINATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");
      // Keep the normal DTO and catalogue checks, with a local-only fictional listing.
      const { BankCatalogueService } = require("../dist/rooms/bank-catalogue.service");
      app.get(BankCatalogueService).getBanks = async () =>
        new Map([["DEMO", {code:"DEMO", shortName:"Demo", name:"Demo"}],["DEMO2",{code:"DEMO2",shortName:"Demo B",name:"Demo B"}]]);
      let allowed = "";
      app.enableCors({ credentials: true, origin: (origin, done) => done(null, !!origin && origin === allowed) });
      flow = await require("./fe5h-flow.cjs")(app, url + dbName, true);
      await app.listen(0, "127.0.0.1");
      await verifyAdmin(await app.getUrl());
      await db.query("UPDATE rooms SET status='WAITING_FOR_PAYMENT',join_code_claimed_at=now() WHERE id=$1", [room]);
      const paid = await seed("LP-TEST3");
      await confirmation(db,paid);
      await db.query("UPDATE rooms SET status='AWAITING_RESOLUTION',join_code_claimed_at=now() WHERE id=$1",[paid]);
      await flow.includeConfirmed(paid,true);
      for (const [code, status] of [["LP-END01", "CANCELLED"], ["LP-END02", "EXPIRED"]]) {
        const archived = await seed(code);
        await db.query("UPDATE rooms SET status=$2 WHERE id=$1", [archived, status]);
      }
      // The fixed synthetic journey is seeded only by the child test runner.
      const sequence = ["JOURNEY", "DETECTED", "FAILED", "EXPIRED", "CONFIRMED"];
      const runPreview = process.argv.includes("--fe7k") ? require("./fe7k-check.cjs") : require("./fe6a-main.cjs");
      return await runPreview({
        async advanceFixture(step) {
          assert.equal(step, sequence.shift());
          if (step === "JOURNEY") {
            const { rows } = await db.query(`SELECT id FROM rooms r
              WHERE r.terms->>'title'='Tài liệu FE6B' AND r.amount=10000
              AND r.status='WAITING_FOR_PAYMENT'
              AND (SELECT count(*) FROM room_participants p WHERE p.room_id=r.id
                AND p.is_active AND p.terms_accepted_at IS NOT NULL)=2`);
            assert.equal(rows.length, 1);
            const freshId = rows[0].id;
            await confirmation(db, freshId, "CONFIRMED", true);
            await db.query("UPDATE rooms SET status='AWAITING_RESOLUTION' WHERE id=$1", [freshId]);
            await flow.includeConfirmed(freshId);
          } else if (step === "FAILED") {
            const result = await db.query("UPDATE payment_intents SET status='FAILED' WHERE room_id=$1 AND status='DETECTED'", [room]);
            assert.equal(result.rowCount, 1);
          } else {
            await confirmation(db, room, step);
            if (step === "CONFIRMED") {
              await db.query("UPDATE rooms SET status='AWAITING_RESOLUTION' WHERE id=$1", [room]);
              await flow.includeConfirmed(room,true);
            }
          }
        },
        api: await app.getUrl(),
        room: "room_" + paid, locked: "room_" + room,
        cookies: [0, 1, 3].map(i => keys[i].token),
        ready(origin) { process.env.FRONTEND_ORIGIN = allowed = origin; },
        demo: process.argv.includes("--demo"),
      });
    }
    flow = await require("./fe5h-flow.cjs")(app, url + dbName);
    // Serve a real loopback document so Chromium can classify the WebSocket origin.
    if (browser) {
      app.getHttpAdapter().getInstance().get("/chat-test", (_req, res) => {
        res.set("Cache-Control", "no-store").type("html").send(
          '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/chat-test.css"><title>nguoitrunggian · Mô phỏng</title><div id="root"></div><script src="/chat-test.js"></script></html>',
        );
      });
    }
    await app.listen(0, "127.0.0.1");
    const root = await app.getUrl(),
      base = root + "/api/v1/rooms/room_" + room;
    process.env.FRONTEND_ORIGIN = root;
    await verifyAdmin(root);
    const cookie = (i) => "escrow_session=" + keys[i].token;
    async function call(i, route, status = 200, body) {
      const r = await fetch(base + "/" + route, {
        method: body ? "POST" : "GET",
        headers: { cookie: i < 0 ? "" : cookie(i), "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      });
      assert.equal(r.status, status, route + " returned " + r.status);
      return r.json();
    }
    for (const [i, status] of [
      [-1, 401],
      [2, 404],
      [3, 403],
    ])
      await call(i, "timeline", status);
    assert.equal((await call(0, "timeline")).items.length, 5);
    assert.equal((await db.query("SELECT * FROM room_timeline WHERE room_id=$1", [old])).rows.length, 5);
    const connect = (i, origin = root) =>
      new WebSocket(base.replace("http:", "ws:") + "/live", {
        origin,
        headers: { cookie: cookie(i) },
        handshakeTimeout: 3000,
      });
    for (const [i, origin] of [
      [2, root],
      [0, "https://invalid.example"],
      [3, root],
    ]) {
      await assert.rejects(once(connect(i, origin), "open"), /403/);
    }
    const blocked = await seed("LP-TEST5");
    const endpoint = base.replace(room,blocked);
    async function deny() {
      for (const i of [0,1]) {
        const headers = { cookie: cookie(i), origin:root, "Content-Type":"application/json", "Idempotency-Key":randomUUID() };
        assert.equal((await (await fetch(endpoint,{headers})).json()).interactionAllowed,false);
        for (const [path,body] of [
          ["messages",{clientId:randomUUID(),text:"Chưa xác nhận"}],
          ["dispute",{action:"OPEN",text:"Chưa xác nhận"}],
          ["resolution/proposal",{type:"COMPLETION"}],["resolution/proposal",{type:"REFUND"}]
        ]) {
          const response = await fetch(endpoint+"/"+path,{method:"POST",headers,body:JSON.stringify(body)});
          assert.equal(response.status,409,path+" "+response.status);
        }
      }
    }
    await deny();
    await assert.rejects(once(connect(0), "open"), /403/);
    for (const state of ["TERMS_PENDING","WAITING_FOR_PAYMENT","AWAITING_RESOLUTION","PAYMENT_DETECTED"]) {
      await db.query("UPDATE rooms SET status=$2 WHERE id=$1",[blocked,state]);
      await deny();
    }
    await confirmation(db,blocked,"DETECTED");
    await deny();
    await db.query("UPDATE rooms SET status='AWAITING_RESOLUTION' WHERE id=$1",[blocked]);
    await deny();
    await db.query("UPDATE payment_intents SET status='FAILED' WHERE room_id=$1",[blocked]);
    await deny();
    await db.query("UPDATE room_participants SET terms_accepted_at=NULL WHERE room_id=$1 AND role='SELLER'",[blocked]);
    await confirmation(db,blocked);
    await deny();
    assert.equal((await db.query("SELECT 1 FROM room_timeline WHERE room_id=$1 AND kind='MESSAGE'",[blocked])).rowCount,0);
    console.log("PASS FE6A.1 both roles: missing consent, unpaid, detected, failed, incorrect state, blocked actions and socket");
    await db.query("UPDATE room_participants SET terms_accepted_at=now() WHERE room_id=$1 AND role='SELLER'",[blocked]);
    assert.equal((await (await fetch(endpoint,{headers:{cookie:cookie(0)}})).json()).interactionAllowed,true);
    await db.query("UPDATE payment_provider_event_inbox SET amount=2 WHERE provider_reference IN (SELECT provider_reference FROM payment_intents WHERE room_id=$1)",[blocked]);
    await deny();
    await confirmation(db,room);
    await db.query("UPDATE rooms SET status='AWAITING_RESOLUTION' WHERE id=$1",[room]);
    const ws = connect(1);
    await once(ws, "open");
    assert.equal((await call(0, "timeline")).online, true);
    const msg = { clientId: randomUUID(), text: "Xin chào <b>test</b>" };
    for (const bad of [
      { ...msg, kind: "CREATED" },
      { ...msg, text: " " },
      { ...msg, text: "x".repeat(1001) },
    ])
      await call(0, "messages", 400, bad);
    await call(1, "mail-preview", 201, { enabled: true });
    await call(2, "mail-preview", 404, { enabled: true });
    const signal = once(ws, "message", { signal: AbortSignal.timeout(4000) });
    const sent = await Promise.all(Array.from({ length: 8 }, () => call(0, "messages", 201, msg)));
    assert.equal(String((await signal)[0]), "refresh");
    assert.ok(sent.every((m) => m.seq === 7));
    await call(0, "messages", 409, { ...msg, text: "Khác" });
    assert.equal((await call(1, "timeline?after=5")).unread, 1);
    assert.deepEqual((await call(1, "timeline")).preview, { enabled: true, lastSeq: 7 });
    assert.deepEqual((await call(0, "timeline")).preview, { enabled: false, lastSeq: null });
    await call(1, "mail-preview", 201, { enabled: false });
    assert.equal((await call(1, "timeline")).preview.lastSeq, null);
    await call(1, "receipts", 400, { received: 8, seen: 8 });
    for (const seen of [0, 7, 3]) await call(1, "receipts", 201, { received: 7, seen });
    assert.equal((await call(0, "timeline")).peerSeen, 7);
    assert.equal((await call(1, "timeline")).unread, 0);
    await Promise.all(
      Array.from({ length: 9 }, () => call(0, "messages", 201, { ...msg, clientId: randomUUID() })),
    );
    await call(0, "messages", 429, { ...msg, clientId: randomUUID() });
    await assert.rejects(db.query("TRUNCATE room_timeline"), { code: "0A000" });
    for (const query of [
      "DELETE FROM room_timeline",
      "TRUNCATE room_timeline CASCADE",
      "UPDATE room_timeline SET body='x'",
    ])
      await assert.rejects(db.query(query), { code: "23514" });
    await db.query("UPDATE rooms SET status='CANCELLED' WHERE id=$1", [room]);
    await call(1, "messages", 409, msg);
    assert.equal((await call(1, "timeline")).items.at(-1).kind, "STATUS");
    await db.query("UPDATE browser_sessions SET revoked_at=now() WHERE principal_id=$1", [keys[1].user]);
    await call(1, "timeline", 401);
    assert.equal((await once(ws, "close", { signal: AbortSignal.timeout(20000) }))[0], 1008);
    await db.query("UPDATE browser_sessions SET revoked_at=NULL WHERE principal_id=$1", [keys[1].user]);
    // Exercise pagination without inventing contradictory room status transitions.
    await db.query(`INSERT INTO room_timeline(room_id,seq,kind,body)
      SELECT $1,n+5,'DEMO','Mốc kiểm thử lịch sử '||n FROM generate_series(1,52) n`, [old]);
    const history = async (suffix) =>
      (
        await fetch(base.replace(room, old) + "/timeline" + suffix, { headers: { cookie: cookie(0) } })
      ).json();
    const latest = await history("");
    assert.equal(latest.items.length, 50);
    assert.equal((await history("?before=" + latest.items[0].seq)).items.length, 7);
    assert.equal((await history("?after=50")).items.length, 7);
    console.log(
      "PASS FE5 API + SQL: bot, backfill, paging, identity, replay, rate limit, receipts, WebSocket, session revocation",
    );
    const disputeRoom = await seed("LP-TEST4");
    await flow.prepare(disputeRoom);
    await confirmation(db,disputeRoom);
    await db.query("UPDATE rooms SET status='AWAITING_RESOLUTION' WHERE id=$1",[disputeRoom]);
    await require("./fe5-disputes.cjs")({
      db,
      root,
      cookie,
      room: "room_" + disputeRoom,
      closed: "room_" + room,
    });
    const scenario = await seed("LP-TEST6");
    await flow.prepare(scenario);
    await require("./fe5h-check.cjs")({ root, cookie, db, room: "room_" + scenario });
    if (browser) {
      const cookies = keys.filter((_, i) => i !== 2).map((k) => k.token);
      await flow.prepare(old);
      await browser({ root, room: "room_" + old, cookies });
      const fresh = await seed("LP-TEST3");
      await flow.prepare(fresh);
      if (process.argv.includes("--demo"))
        await browser({ root, room: "room_" + fresh, cookies, demo: true });
    }
  } finally {
    if (flow) await flow.close();
    if (app) await app.close();
    await db.end();
    await admin.query("DROP DATABASE " + dbName);
    await admin.end();
  }
}
async function main() {
  const name = "fe5-" + id(),
    password = id();
  runDocker(
    "run",
    "-d",
    "--rm",
    "--name",
    name,
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD=" + password,
    "postgres:18",
  );
  try {
    const port = runDocker("port", name, "5432/tcp").match(/^127\.0\.0\.1:(\d+)$/)?.[1];
    for (let n = 0; n < 60; n++) {
      if (
        spawnSync("docker", ["exec", name, "pg_isready", "-q", "-h", "127.0.0.1", "-U", "postgres"])
          .status === 0
      )
        break;
      await sleep(1000);
    }
    await suite(port, password, require("./fe5-browser.cjs"), process.argv.includes("--main-web"));
  } finally {
    runDocker("stop", name);
  }
}
module.exports = { suite };
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
