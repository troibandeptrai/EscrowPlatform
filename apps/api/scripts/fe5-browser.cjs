"use strict";
const { buildSync } = require("esbuild");
const { spawn } = require("node:child_process");
const path = require("node:path");
module.exports = async function check({ root, room, cookies, demo = false }) {
  const web = path.resolve(__dirname, "../../web");
  const out = buildSync({
    stdin: {
      resolveDir: web,
      loader: "tsx",
      contents: `
      import {createRoot} from 'react-dom/client';
      import {RoomChat} from './src/features/room/RoomChat';
      import {DisputePanel} from './src/features/disputes/DisputePanel';
      import {ObserverDesk} from './src/features/disputes/ObserverDesk';
      const who=location.hash.slice(1);
      const role=who==="1"?"SELLER":"BUYER";
      const title=who==="2"?"Quản trị viên":who==="1"?"Người bán":"Người mua";
      createRoot(document.getElementById('root')).render(<><div style={{padding:14,font:'bold 14px system-ui',color:'#134d3c'}}>LowPay · {title} · Dữ liệu mẫu</div>{who==="2"?<ObserverDesk/>:
      <main style={{maxWidth:820,margin:'auto',display:'grid',gap:14,gridTemplateColumns:'minmax(0,1fr)'}}>
       <DisputePanel showInfo role={role} roomId="${room}"/><RoomChat roomId="${room}"/></main>}</>);`,
    },
    tsconfig: path.join(web, "tsconfig.json"),
    jsx: "automatic",
    bundle: true,
    write: false,
    define: {
      "process.env.NEXT_PUBLIC_API_BASE_URL": '"/api/v1"',
      "process.env.NEXT_PUBLIC_APP_MODE": '"api"',
      "process.env.NODE_ENV": '"production"',
    },
    outfile: path.join(web, "out.js"),
  });
  const file = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text;
  await new Promise((resolve, reject) => {
    const child = spawn("python", ["-X", "utf8", path.join(__dirname, "fe5-browser.py")], {
      stdio: ["pipe", "inherit", "inherit"],
      timeout: demo ? 1860000 : 90000,
    });
    child.once("error", reject);
    child.stdin.on("error", reject);
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(Error("FE5 browser regression failed")),
    );
    child.stdin.end(JSON.stringify({ root, cookies, demo, js: file(".js"), css: file(".css") }));
  });
};
