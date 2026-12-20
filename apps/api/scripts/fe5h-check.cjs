"use strict";
const assert = require("node:assert/strict");
module.exports = async ({ root, room, cookie, db }) => {
  const url = root + "/chat-test/flow/" + room;
  const state = async () => {
    const res = await fetch(url, { headers: { cookie: cookie(0) } });
    assert.equal(res.status, 200);
    return res.json();
  };
  const send = async (i, action, version, origin = root) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { origin, cookie: cookie(i), "x-demo-action": action, "x-demo-version": String(version) },
    });
    return res.status;
  };
  const dispute = async (body) => {
    const res = await fetch(root + "/api/v1/rooms/" + room + "/dispute", {
      method: body ? "POST" : "GET",
      headers: { cookie: cookie(1), origin: root, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    assert.equal(res.status, body ? 201 : 200);
    return res.json();
  };
  const start = await state();
  assert.equal(start.status, "WAITING_FOR_PAYMENT");
  assert.equal((await fetch(url)).status, 401);
  for (const i of [2, 3]) assert.equal(await send(i, "SCENARIO", start.version), 403);
  assert.equal(await send(0, "SCENARIO", start.version, "https://invalid.example"), 403);
  assert.equal(await send(1, "SCENARIO", start.version), 409);
  assert.equal(await send(0, "REQUEST", start.version), 409);
  assert.equal(await send(0, "SCENARIO", start.version), 204);
  const before = await state();
  assert.equal(before.status, "AWAITING_RESOLUTION");
  assert.equal(await send(0, "REQUEST", before.version), 204);
  const first = await state();
  assert.equal(await send(0, "ACCEPT", first.version), 409);
  await dispute({ action: "OPEN", text: "Kiểm tra trạng thái phòng mẫu" });
  const opened = await dispute();
  assert.equal((await state()).status, "DISPUTED");
  assert.equal(await send(1, "ACCEPT", first.version), 409);
  assert.equal(await send(0, "REQUEST", (await state()).version), 409);
  await dispute({ action: "WITHDRAW", id: opened.dispute.id });
  const restored = await state();
  assert.equal(restored.status, "AWAITING_RESOLUTION");
  assert.equal(restored.proposer, null);
  assert.equal(await send(1, "ACCEPT", first.version), 409);
  assert.equal(await send(0, "REQUEST", restored.version), 204);
  const pending = await state();
  const results = await Promise.all([
    send(1, "ACCEPT", pending.version),
    send(1, "ACCEPT", pending.version),
  ]);
  assert.deepEqual(results.sort(), [204, 409]);
  assert.equal((await state()).status, "COMPLETED");
  const rows = await db.query(
    "SELECT seq FROM room_timeline WHERE room_id=$1 AND kind='STATUS' AND body='COMPLETED'",
    [room.slice(5)],
  );
  assert.equal(rows.rowCount, 1);
  console.log(
    "PASS FE5H: session and role checks, dispute pause, stale consent, one terminal event under concurrent replies",
  );
};
