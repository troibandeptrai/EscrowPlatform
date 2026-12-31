"use strict";
const { createHash, randomBytes } = require("node:crypto");
const assert = require("node:assert/strict");
module.exports = async ({ db, root, cookie, room, closed }) => {
  const call = async (i, path, status, body) => {
    const r = await fetch(root + "/api/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: { cookie: i < 0 ? "" : cookie(i), "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (status) assert.equal(r.status, status, path + " " + body?.action + " returned " + r.status);
    if (!status) return r.status;
    if (status < 300) assert.match(r.headers.get("cache-control") || "", /no-store/);
    return r.json();
  };
  const member = "rooms/" + room + "/dispute",
    list = "observer/disputes",
    obs = list + "/" + room;
  const otherToken = randomBytes(20).toString("hex");
  const digest = (token) => createHash("sha256").update(token).digest("hex");
  const other = await db.query(
    "INSERT INTO browser_sessions(principal_id,token_hash,expires_at) SELECT principal_id,$1,now()+interval '10 minutes' FROM browser_sessions WHERE token_hash=$2 RETURNING id",
    [digest(otherToken), digest(cookie(3).split("=")[1])],
  );
  assert.equal(other.rowCount, 1);
  await db.query("INSERT INTO admin_grants(session_id,principal_id,role,config_id,expires_at) SELECT $1,g.principal_id,g.role,g.config_id,g.expires_at FROM admin_grants g JOIN browser_sessions s ON s.id=g.session_id WHERE s.token_hash=$2",[other.rows[0].id,digest(cookie(3).split("=")[1])]);
  async function denied(path, session, origin, payload, status) {
    const res = await fetch(root + "/api/v1/" + path, {
      method: "POST",
      headers: { cookie: session, origin, "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(res.status, status);
    assert.doesNotMatch(await res.text(), /000000000[12]|Khác phiên bản|Đối chiếu hai phiên bản/);
  }
  const second = "escrow_session=" + otherToken;
  const directory = list + "/all";
  await call(-1, directory, 401);
  await call(0, directory, 403);
  const all = await call(3, directory, 200);
  assert.ok(all.some(r => r.roomId === closed));
  assert.doesNotMatch(JSON.stringify(all), /000000000[12]|encryptedPersonalData|principalId/);
  const visit = (action, status = 201, extra = {}) =>
    call(3, obs, status, { id: room.slice(5), action, ...extra });
  await visit("READ", 403);
  await visit("PHONE", 403, { role: "BUYER" });
  await visit("JOIN", 404, { id: closed.slice(5) });
  await visit("JOIN");
  await denied(obs, second, root, {id:room.slice(5),action:"READ"},403);
  await denied(obs, second, root, {id:room.slice(5),action:"PHONE",role:"SELLER"},403);
  assert.equal((await db.query("SELECT * FROM admin_audit_logs WHERE room_id=$1 AND action='OBSERVER_JOIN'",[room.slice(5)])).rowCount,1);
  const first = await visit("READ");
  assert.equal(first.dispute, null);
  assert.equal(first.info.status, "AWAITING_RESOLUTION");
  assert.equal((await visit("PHONE", 201, {role:"BUYER"})).phone, "0000000001");
  await visit("NOTE", 201, {text:"Ghi chú FE6H"});
  const record = await visit("READ");
  assert.deepEqual(record.events.map(e => e.kind), ["JOIN","PHONE_BUYER","NOTE"]);
  assert.doesNotMatch(JSON.stringify(record), /0000000001/);
  await visit("LEAVE");
  await visit("READ",403);
  await visit("JOIN");
  await db.query("UPDATE room_observer_visits SET valid_until=now()-interval '1 second'");
  await visit("READ",403);
  assert.equal((await db.query("SELECT * FROM room_observer_events WHERE kind='TIMEOUT'")).rowCount,1);
  await visit("JOIN");
  await assert.rejects(db.query("DELETE FROM room_observer_events"), {code:"23514"});
  assert.equal((await db.query("SELECT count(*)::int AS n FROM room_disputes")).rows[0].n,0);
  const open = { action: "OPEN", text: "Khác phiên bản" };
  await call(0, "rooms/" + closed + "/dispute", 409, open);
  await call(-1, member, 401);
  await call(2, member, 404, open);
  await call(3, member, 403, open);
  await call(0, list, 403);
  await call(0, member, 400, { ...open, text: "  " });
  assert.deepEqual((await Promise.all([0, 1].map((i) => call(i, member, 0, open)))).sort(), [201, 409]);
  await visit("READ",404);
  assert.equal((await call(3, directory, 200))[0].roomId,room);
  assert.equal((await db.query("SELECT * FROM room_observer_visits")).rowCount,0);
  console.log("PASS FE6H directory, visit binding, private notes, phone audit, expiry and dispute handoff");
  const { id } = (await call(0, member, 200)).dispute;
  const admin = (action, status = 201, fields = {}) => call(3, obs, status, { id, action, ...fields });
  const act = (i, action, fields = {}, s = 201) => call(i, member, s, { id, action, ...fields });
  assert.equal((await call(3, list, 200)).length, 1);
  await call(3, "rooms/" + room, 404);

  await act(1, "INVITE");
  await act(0, "INVITE");
  assert.equal((await call(3, list, 200)).length, 1);
  await call(1, obs, 403, { id, action: "JOIN" });
  await admin("READ", 403);
  await admin("PHONE", 403, { role: "BUYER" });
  await Promise.all([admin("JOIN"), admin("JOIN")]);
  for (const payload of [
    { action: "READ" },
    { action: "PHONE", role: "SELLER" },
    { action: "NOTE", text: "Không lưu" },
  ])
    await denied(obs, second, root, { id, ...payload }, 403);
  await db.query("UPDATE browser_sessions SET revoked_at=now() WHERE id=$1", [other.rows[0].id]);
  await denied(obs, second, root, { id, action: "JOIN" }, 401);
  for (const origin of ["null", "https://invalid.example"]) {
    await denied(obs, cookie(3), origin, { id, action: "READ" }, 403);
    await denied(member, cookie(0), origin, { id, action: "INVITE" }, 403);
    await denied("rooms/" + room + "/mail-preview", cookie(1), origin, { enabled: true }, 403);
  }
  console.log("PASS FE5G: separate observer sessions, revocation, browser origin checks");
  await call(3, "rooms/" + room + "/messages", 403, { text: "deny" });
  await call(3, member, 403, { id, action: "PROPOSE", text: "deny" });
  await admin("NOTE", 201, { text: "Riêng tư" });
  const detail = await admin("READ");
  assert.equal(detail.info.code, "LP-TEST4");
  assert.equal(detail.info.accepted, 2);
  assert.equal(detail.info.description, "Đối chiếu hai phiên bản");
  assert.equal(detail.events.filter((e) => e.kind === "JOIN").length, 1);
  assert.equal(detail.events.filter((e) => e.kind === "INVITE").length, 1);
  assert.ok(!JSON.stringify(detail).includes("0000000001"));
  assert.equal((await admin("PHONE", 201, { role: "BUYER" })).phone, "0000000001");
  assert.equal((await admin("PHONE", 201, { role: "SELLER" })).phone, "0000000002");
  const audit = await admin("READ");
  assert.deepEqual(audit.events.filter(e => e.kind.startsWith("PHONE_")).map(e => e.kind),
    ["PHONE_BUYER", "PHONE_SELLER"]);
  assert.doesNotMatch(JSON.stringify(audit), /000000000[12]/);
  assert.equal(
    (await db.query("SELECT count(*) FROM room_dispute_events WHERE kind LIKE 'PHONE_%'")).rows[0].count,
    "2",
  );
  assert.ok(!JSON.stringify(await call(0, member, 200)).includes("Riêng tư"));
  assert.ok(!JSON.stringify(await call(1, "rooms/" + room + "/timeline", 200)).includes("Riêng tư"));
  await admin("LEAVE");
  await admin("READ", 403);
  await admin("JOIN");
  await db.query("UPDATE dispute_observers SET valid_until=now()-interval '1 second'");
  assert.equal((await call(0, member, 200)).observers, 0);
  await admin("NOTE", 403, { text: "x" });
  await admin("JOIN");
  const opener = detail.dispute.openedBy === "BUYER" ? 0 : 1;
  await act(1 - opener, "WITHDRAW", {}, 403);
  await call(3, member, 403, { id, action: "WITHDRAW" });
  for (const action of ["PROPOSE", "ACCEPT", "DECLINE"])
    await act(0, action, action === "PROPOSE" ? { text: "Test" } : { proposal: id }, 400);
  await assert.rejects(db.query("UPDATE room_disputes SET closed_at=now() WHERE id=$1", [id]), {
    code: "23514",
  });
  assert.deepEqual(
    (await Promise.all([0, 1].map(() => call(opener, member, 0, { action: "WITHDRAW", id })))).sort(),
    [201, 409],
  );
  await admin("READ", 404);
  await admin("PHONE", 404, { role: "SELLER" });
  assert.equal((await call(0, member, 200)).dispute.closed, true);
  assert.equal(
    (await db.query("SELECT status FROM rooms WHERE id=$1", [room.slice(5)])).rows[0].status,
    "AWAITING_RESOLUTION",
  );
  await call(0, member, 201, open);
  const next = (await call(0, member, 200)).dispute;
  assert.notEqual(next.id, id);
  await act(0, "WITHDRAW", {}, 409);
  await admin("JOIN", 404);
  await call(0, member, 201, { action: "WITHDRAW", id: next.id });
  assert.equal((await call(3, list, 200)).length, 0);
  await assert.rejects(db.query("UPDATE room_dispute_events SET body='x'"), { code: "23514" });
  await assert.rejects(db.query("DELETE FROM room_dispute_events"), { code: "23514" });
  await assert.rejects(db.query("TRUNCATE room_dispute_events"), { code: "23514" });
  console.log(
    "PASS FE5E/F: invite, concurrent open/join, scoped contacts, private notes, timeout, opener-only withdrawal, stale case rejection, immutable audit",
  );
};
