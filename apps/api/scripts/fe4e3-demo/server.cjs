'use strict';
const {Client}=require('pg');
const {audit,reject}=require('../fe4e4-demo/audit.cjs');
const http=require('node:http');
const {randomBytes}=require('node:crypto');
const read=f=>require('node:fs').readFileSync(__dirname+'/'+f,'utf8');
const secret=()=>randomBytes(24).toString('hex');
const assets=new Map([['/',['text/html',read('index.html')]],['/app.js',['text/javascript',read('app.js')]],['/style.css',['text/css',read('style.css')]]]);
async function start(config,ttl=900000){
  const db=new Client(config);
  await db.connect();
  try{
    const role=await db.query("SELECT 1 FROM pg_roles WHERE rolname=current_user AND current_user='review_demo' AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)");
    if(!role.rowCount)throw Error('Expected review_demo');
    await db.query(read('schema.sql'));
  }catch(e){await db.end();throw e}
  const codes={A:secret(),B:secret(),Observer:secret()},sessions=new Map(),log=[];
  let origin,tail=Promise.resolve(),offline=false;
  db.on('error',()=>{offline=true;sessions.clear()});
  // One shared temporary database. Queue each request as a unit on the connection.
  function serial(work){
    const next=tail.then(work);
    tail=next.catch(()=>{});
    return next;
  }
  const server=http.createServer(async(req,res)=>{
    const path=req.url,m=req.method;
    function send(status,data={},type='application/json'){
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
      res.end(type==='application/json'?JSON.stringify(data):data);
    }
    const match=/^\/cases\/(HS-0[123])(?:\/(CLAIM|PROCESS|RESULT)\/([0-2]))?$/.exec(path);
    const label=match?(match[2]||'DETAIL'):path==='/cases'?'LIST':path==='/session'?'SESSION':'OTHER';
    const identify=assets.has(path)?()=>{}:audit(res,log,m,label,match?.[1]);
    const denied=reject(req,origin);
    if(denied)return send(denied);
    if(m==='GET'&&assets.has(path)){
      const [type,body]=assets.get(path);return send(200,body,type);
    }
    if(offline)return send(503);
    const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
    for(const [k,v] of sessions)if(v.until<=Date.now())sessions.delete(k);
    if(path==='/session'&&m==='POST'){
      const actor=Object.keys(codes).find(a=>codes[a]===token);
      if(!actor)return send(403);
      if(sessions.size>=12)return send(429);
      const sid=secret();sessions.set(sid,{actor,until:Date.now()+ttl});
      identify(actor);
      return send(201,{sid,actor,ttl});
    }
    const session=sessions.get(token);
    if(!session)return send(401);
    const {actor}=session;
    identify(actor);
    if(path==='/session'&&m==='DELETE'){sessions.delete(token);return send(200)}
    if(!match&&path!=='/cases')return send(404);
    const [,id,action,version]=match||[];
    if(m!==(action?'POST':'GET'))return send(405);
    if(action&&actor==='Observer')return send(403);
    try{
      await serial(async()=>{
        if(!sessions.has(token)||session.until<=Date.now())return send(401);
        if(!id)return send(200,(await db.query('SELECT id,title,version,actor,state,reason FROM pg_temp.queue ORDER BY id')).rows);
        const row=(await db.query('SELECT id,title,version,actor,state,reason FROM pg_temp.queue WHERE id=$1',[id])).rows[0];
        if(!action){
          const events=(await db.query('SELECT version,actor,action,state,reason,created_at FROM pg_temp.history WHERE id=$1 ORDER BY version',[id])).rows;
          return send(200,{...row,events});
        }
        if(row.actor&&row.actor!==actor)return send(409);
        const n=Number(version)+1;
        const prior=(await db.query('SELECT actor,action,state,reason,version FROM pg_temp.history WHERE id=$1 AND version=$2',[id,n])).rows[0];
        if(prior)return prior.action===action&&prior.actor===actor?send(200,{...prior,replay:true}):send(409);
        const event=(await db.query('INSERT INTO pg_temp.history(id,version,actor,action) VALUES($1,$2,$3,$4) RETURNING actor,action,state,reason,version',[id,n,actor,action])).rows[0];
        return send(201,{...event,replay:false});
      });
    }catch(e){send(['23505','23514'].includes(e.code)?409:503)}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  origin='http://127.0.0.1:'+server.address().port;
  return {origin,codes,db,log,close:async()=>{server.close();server.closeAllConnections();await tail;await db.end()}};
}
module.exports={start};
