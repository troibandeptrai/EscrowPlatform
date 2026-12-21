// Serve the API-mode build on a private ephemeral port. Browser requests use fixtures.
const http = require("node:http");
const path = require("node:path");
const {spawn} = require("node:child_process");
const {once} = require("node:events");
const web = path.resolve(__dirname, "../../web");
process.chdir(web);
const next = require(require.resolve("next", {paths:[web]}));
async function main() {
  const app = next({dev:false, dir:web});
  const server = http.createServer(app.getRequestHandler());
  try {
    await app.prepare();
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
    const test = spawn("python",["-B",path.join(__dirname,"fe7_admin_preview.py")],{
      stdio:"inherit",env:{...process.env,FE7_PORT:String(server.address().port)}
    });
    const [code] = await once(test,"exit");
    if(code!==0) throw Error("Admin browser checks failed");
  } finally {
    server.close();
    server.closeAllConnections();
    await app.close();
  }
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1);});
