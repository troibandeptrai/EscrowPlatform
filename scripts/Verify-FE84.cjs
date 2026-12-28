"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const web = path.resolve(__dirname, "../apps/web");
assert(!fs.existsSync(path.join(web, "public/admin-demo")), "Legacy public assets found");
assert(fs.existsSync(path.join(web, "test-fixtures/admin-demo/index.html")));
if (process.argv.includes("--built")) {
  const dir = path.join(web, ".next/static/chunks");
  const files = fs.readdirSync(dir, { recursive: true }).filter(p => p.endsWith(".js"));
  assert(files.length, "Build first");
  for (const f of files) {
    const code = fs.readFileSync(path.join(dir,f),"utf8");
    for (const marker of ["/preview/results","/preview/finish/","X-Demo-Room","/mail-preview","DU LIEU MAU B","DEMO-003"])
      assert(!code.includes(marker), f + " contains " + marker);
  }
  console.log("PASS production client markers");
}
async function verify() {
  const { RoomChatService } = require("../apps/api/dist/rooms/room-chat.service.js");
  for (const mode of [undefined,"development","production"]) {
    if (!mode) delete process.env.NODE_ENV;
    else process.env.NODE_ENV=mode;
    await assert.rejects(RoomChatService.prototype.preference.call({}, "invalid","invalid",{}),e=>e.getStatus?.()===404);
  }
  process.env.NODE_ENV="test";
  await assert.rejects(RoomChatService.prototype.preference.call({}, "invalid","invalid",{}),e=>e.getStatus?.()===400);
  console.log("PASS legacy assets outside public, mail preview restricted to tests");
}
verify().catch(e=>{console.error(e);process.exitCode=1});
