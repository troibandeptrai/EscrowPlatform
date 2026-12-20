"use strict";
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
  const open = { action: "OPEN", text: "Khác phiên bản" };
  await call(0, "rooms/" + closed + "/dispute", 409, open);
  await call(-1, member, 401);
  await call(2, member, 404, open);
  await call(3, member, 403, open);
  await call(0, list, 403);
  await call(0, member, 400, { ...open, text: "  " });
  assert.deepEqual((await Promise.all([0, 1].map((i) => call(i, member, 0, open)))).sort(), [201, 409]);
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
    "TERMS_PENDING",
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
