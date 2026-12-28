"use strict";
const { fork, spawn } = require("node:child_process");
const path = require("node:path");
const { once } = require("node:events");
const web = path.resolve(__dirname, "../../web");
const hostname = "127.0.0.1";

async function serve() {
  const next = require(path.join(web, "node_modules/next"));
  const app = next({ dev: true, webpack: true, dir: web, hostname });
  await app.prepare();
  const server = require("node:http").createServer(app.getRequestHandler());
  server.listen(0, hostname);
  await once(server, "listening");
  process.send(server.address().port);
}

if (require.main === module) {
  process.on("disconnect", () => process.exit(0));
  serve().catch(error => { console.error(error); process.exit(1); });
}

module.exports = async ({ api, cookies, room, locked, ready, demo, advanceFixture }) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(PATH|SystemRoot|COMSPEC|PATHEXT|TEMP|TMP|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|CHROMIUM_PATH|LANG|LD_LIBRARY_PATH)$/i.test(key)));
  const fs = require("node:fs");
  const types = path.join(web, "next-env.d.ts");
  const original = fs.readFileSync(types, "utf8");
  const generated = original.replaceAll(".next/types/", ".next/dev/types/");
  const child = fork(__filename, [], { cwd: web, env: {
    ...env, NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_APP_MODE: "api", NEXT_PUBLIC_API_BASE_URL: api + "/api/v1",
    NEXT_PUBLIC_ROOM_PREVIEW: "1",
  }});
  const stopped = once(child, "exit");
  try {
    const [port] = await Promise.race([
      once(child, "message", { signal: AbortSignal.timeout(120000) }),
      stopped.then(() => { throw Error("Next.js exited before startup"); }),
    ]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid Next port");
    const root = "http://" + hostname + ":" + port;
    ready(root);
    const manual = process.argv.includes("--manual");
    const browser = spawn("python", ["-B", "-X", "utf8", path.join(__dirname, "fe6a-main.py")], {
      env, stdio: ["pipe", "pipe", "inherit"], timeout: manual ? 3500000 : demo ? 2100000 : 720000,
    });
    const lines = require("node:readline").createInterface({ input: browser.stdout });
    let pending = Promise.resolve();
    lines.on("line", line => {
      const step = /^FE6C_FIXTURE (JOURNEY|DETECTED|FAILED|EXPIRED|CONFIRMED)$/.exec(line);
      if (!step) return console.log(line);
      pending = pending.then(() => advanceFixture(step[1]));
      pending.catch(() => browser.kill());
    });
    browser.stdin.on("error", () => browser.kill());
    browser.stdin.end(JSON.stringify({ root, room, locked, cookies, demo: manual || demo, api, manual }));
    const [code] = await once(browser, "close");
    await pending;
    if (code !== 0) throw Error("FE6A Next.js browser check failed");
  } finally {
    child.kill();
    await stopped;
    // Undo only the known dev type-path change if no one edited the file.
    if (fs.readFileSync(types, "utf8").replaceAll("\r\n", "\n") === generated.replaceAll("\r\n", "\n"))
      fs.writeFileSync(types, original);
  }
};
