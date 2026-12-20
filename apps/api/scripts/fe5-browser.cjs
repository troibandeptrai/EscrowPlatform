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
      import '../api/scripts/fe5i-demo.css';
      import {RoomOverview} from './src/features/room/RoomOverview';
      import {DemoStep} from '../api/scripts/fe5h-panel.jsx';
      import {RoomActivity} from './src/features/room/RoomActivity';
      import {useApiRoom} from './src/features/rooms/useApiRooms';
      import {ObserverDesk} from './src/features/disputes/ObserverDesk';
      function ParticipantRoom(){
        const {room,error}=useApiRoom("${room}");
        if (!room) return error ? <p role="alert">Không thể truy cập phòng.</p> : <p>Đang tải phòng…</p>;
        const role=room.participants.find(p=>p.isCurrentUser)?.role;
        if(!role) return <p role="alert">Không thể truy cập phòng.</p>;
        return <main className="lp-main">
          <header className="lp-top"><b>LowPay</b><small>Mô phỏng</small><span>{role==="BUYER"?"Người mua":"Người bán"}</span></header>
          <div className="lp-grid">
          <RoomOverview room={room}/>
          <RoomActivity room={room} key={room.roomId+role} demoStep={<DemoStep room={room} role={role}/>}/>
          </div>
        </main>
      }
      createRoot(document.getElementById('root')).render(location.hash==="#2"?<main className="lp-main"><header className="lp-top"><b>LowPay</b><small>Mô phỏng</small><span>Quản trị viên</span></header><ObserverDesk/></main>:<ParticipantRoom/>);`,
    },
    nodePaths: [path.join(web, "node_modules")],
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
      timeout: demo ? 1860000 : 120000,
    });
    child.once("error", reject);
    child.stdin.on("error", reject);
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(Error("FE5 browser regression failed")),
    );
    child.stdin.end(JSON.stringify({ root, cookies, demo, js: file(".js"), css: file(".css") }));
  });
};
